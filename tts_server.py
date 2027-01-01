# -*- coding: utf-8 -*-
"""本地语音服务：
  /api/tts          Windows SAPI 中文整句合成（兼容旧链路）
  /api/asr          语音识别：录音 → ffmpeg 转 16k PCM → 讯飞听写（经典/大模型版）或 SiliconFlow SenseVoice（免费）→ 文本
  /api/asr/status   探测服务与 ASR / LLM 配置状态
  /api/config/asr   读取/保存讯飞听写密钥与引擎（存本地 .xfyun_asr.local）
  /api/config/llm   读取/保存大模型配置（OpenAI 兼容，存本地 .llm_config.local）
  /api/llm/parse    大模型把识别文本转成标准算式（可选，失败时前端回退本地解析器）
  静态文件服务（根目录页面与语音包）

启动：python tts_server.py              （默认端口 8766，可用 PORT 环境变量覆盖）
访问：http://127.0.0.1:8766/index.html
依赖：pywin32、websocket-client（pip install pywin32 websocket-client）；ffmpeg 在 PATH。
"""
import base64
import hashlib
import hmac
import http.server
import json
import os
import ssl
import subprocess
import threading
import time
import urllib.parse

import win32com.client

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get('PORT', '8766'))
ASR_CONF_FILE = os.path.join(ROOT, '.xfyun_asr.local')
LLM_CONF_FILE = os.path.join(ROOT, '.llm_config.local')
IAT_HOST = 'iat-api.xfyun.cn'
IAT_PATH = '/v2/iat'
IAT_LLM_HOST = 'iat.cn-huabei-1.xf-yun.com'   # 语音听写大模型（中英）V2.0
IAT_LLM_PATH = '/v1'

tts_lock = threading.Lock()

MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.wav': 'audio/wav',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
}


# ---------------- TTS ----------------

def synthesize(text):
    """SAPI 合成。COM 是线程绑定的：每个请求线程先 CoInitialize，
    在本线程内创建 voice 对象，用完 CoUninitialize。"""
    text = text[:200].strip()
    if not text:
        return b''
    import tempfile
    import pythoncom
    fd, path = tempfile.mkstemp(suffix='.wav')
    os.close(fd)
    try:
        pythoncom.CoInitialize()
        with tts_lock:
            voice = win32com.client.Dispatch('SAPI.SpVoice')
            for token in voice.GetVoices():
                desc = token.GetDescription()
                if 'Huihui' in desc or 'Chinese' in desc or 'zh-CN' in desc:
                    voice.Voice = token
                    break
            voice.Rate = 0
            voice.Volume = 100
            stream = win32com.client.Dispatch('SAPI.SpFileStream')
            stream.Open(path, 3, False)
            voice.AudioOutputStream = stream
            voice.Speak(text)
            stream.Close()
        with open(path, 'rb') as f:
            return f.read()
    finally:
        try:
            pythoncom.CoUninitialize()
        except Exception:
            pass
        if os.path.exists(path):
            os.remove(path)


# ---------------- 讯飞语音听写（ASR） ----------------

def load_asr_conf():
    try:
        conf = json.load(open(ASR_CONF_FILE, encoding='utf-8'))
        if conf.get('engine') == 'sf':
            key = str(conf.get('sf_key') or '').strip()
            if key:
                return {'engine': 'sf', 'sf_key': key}
        if all(conf.get(k) for k in ('app_id', 'api_key', 'api_secret')):
            conf['engine'] = 'iat_llm' if conf.get('engine') == 'iat_llm' else 'iat'
            return conf
    except Exception:
        pass
    return None


def save_asr_conf(conf):
    json.dump(conf, open(ASR_CONF_FILE, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)


def build_iat_ws_url(conf):
    """讯飞听写 WebSocket 鉴权：HMAC-SHA256 签名（host date request-line）；
    经典听写与大模型版签名机制相同，仅 host/path 不同"""
    engine = conf.get('engine', 'iat')
    host = IAT_LLM_HOST if engine == 'iat_llm' else IAT_HOST
    path = IAT_LLM_PATH if engine == 'iat_llm' else IAT_PATH
    from email.utils import formatdate
    date = formatdate(usegmt=True)
    origin = 'host: %s\ndate: %s\nGET %s HTTP/1.1' % (host, date, path)
    sig = base64.b64encode(
        hmac.new(conf['api_secret'].encode(), origin.encode(), hashlib.sha256).digest()).decode()
    auth_origin = ('api_key="%s", algorithm="hmac-sha256", headers="host date request-line", '
                   'signature="%s"' % (conf['api_key'], sig))
    q = urllib.parse.urlencode({
        'authorization': base64.b64encode(auth_origin.encode()).decode(),
        'date': date, 'host': host,
    })
    return 'wss://%s%s?%s' % (host, path, q)


def iat_recognize(pcm):
    """16k/16bit/mono PCM → 讯飞听写（经典 / 大模型版）→ 文本"""
    import websocket
    conf = load_asr_conf()
    if not conf:
        raise RuntimeError('讯飞听写未配置')
    engine = conf.get('engine', 'iat')
    ws = websocket.create_connection(build_iat_ws_url(conf), timeout=15,
                                     sslopt={'cert_reqs': ssl.CERT_NONE})
    text = ''
    try:
        def send(audio, status):
            if engine == 'iat_llm':
                msg = {
                    'header': {'app_id': conf['app_id'], 'status': status},
                    'payload': {'audio': {'encoding': 'raw', 'sample_rate': 16000,
                                          'channels': 1, 'bit_depth': 16, 'status': status,
                                          'audio': base64.b64encode(audio).decode()}},
                }
                if status == 0:
                    msg['parameter'] = {'iat': {
                        'domain': 'spark_asr_v2', 'language': 'zh_cn', 'accent': 'mandarin',
                        'result': {'encoding': 'utf8', 'compress': 'raw', 'format': 'json'}}}
                ws.send(json.dumps(msg))
            else:
                ws.send(json.dumps({
                    'common': {'app_id': conf['app_id']},
                    'business': {'language': 'zh_cn', 'domain': 'iat', 'accent': 'mandarin',
                                 'vad_eos': 2000, 'ptt': 1},
                    'data': {'status': status, 'format': 'audio/L16;rate=16000',
                             'encoding': 'raw', 'audio': base64.b64encode(audio).decode()},
                }))

        frame, i = 1280, 0
        while i < len(pcm):
            send(pcm[i:i + frame], 0 if i == 0 else 1)
            i += frame
            time.sleep(0.02)
        send(b'', 2)
        while True:
            r = json.loads(ws.recv())
            if r.get('code') != 0:
                raise RuntimeError('讯飞错误 %s: %s' % (r.get('code'), r.get('message')))
            if engine == 'iat_llm':
                res = (r.get('payload') or {}).get('result') or {}
                if res.get('text'):
                    obj = json.loads(base64.b64decode(res['text']).decode('utf-8', 'ignore'))
                    for seg in obj.get('ws', []):
                        for cw in seg.get('cw', []):
                            text += cw.get('w', '')
                if res.get('status') == 2:
                    break
            else:
                data = r.get('data') or {}
                for seg in (data.get('result') or {}).get('ws', []):
                    for cw in seg.get('cw', []):
                        text += cw.get('w', '')
                if data.get('status') == 2:
                    break
    finally:
        try:
            ws.close()
        except Exception:
            pass
    return text


def to_pcm16k(raw):
    """任意音频字节（webm/opus 等）→ 16k s16le mono PCM"""
    p = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error',
                        '-i', 'pipe:0', '-f', 's16le', '-ar', '16000', '-ac', '1', 'pipe:1'],
                       input=raw, capture_output=True)
    if p.returncode != 0:
        raise RuntimeError('ffmpeg 转码失败: %s' % p.stderr.decode('utf-8', 'ignore')[:200])
    return p.stdout


def iat_test(conf):
    """仅验证鉴权与连接（发送空结束帧，预期返回 code=0）"""
    import websocket
    engine = conf.get('engine', 'iat')
    ws = websocket.create_connection(build_iat_ws_url(conf), timeout=10,
                                     sslopt={'cert_reqs': ssl.CERT_NONE})
    try:
        if engine == 'iat_llm':
            ws.send(json.dumps({
                'header': {'app_id': conf['app_id'], 'status': 2},
                'parameter': {'iat': {'domain': 'spark_asr_v2', 'language': 'zh_cn',
                                      'accent': 'mandarin',
                                      'result': {'encoding': 'utf8', 'compress': 'raw',
                                                 'format': 'json'}}},
                'payload': {'audio': {'encoding': 'raw', 'sample_rate': 16000,
                                      'channels': 1, 'bit_depth': 16, 'status': 2,
                                      'audio': ''}},
            }))
        else:
            ws.send(json.dumps({
                'common': {'app_id': conf['app_id']},
                'business': {'language': 'zh_cn', 'domain': 'iat', 'accent': 'mandarin'},
                'data': {'status': 2, 'format': 'audio/L16;rate=16000', 'encoding': 'raw',
                         'audio': ''},
            }))
        r = json.loads(ws.recv())
        if r.get('code') != 0:
            raise RuntimeError('讯飞错误 %s: %s' % (r.get('code'), r.get('message')))
        return True
    finally:
        try:
            ws.close()
        except Exception:
            pass


# ---------------- SiliconFlow SenseVoice（免费 ASR） ----------------

SF_ASR_URL = 'https://api.siliconflow.cn/v1/audio/transcriptions'
SF_ASR_MODEL = 'FunAudioLLM/SenseVoiceSmall'


def pcm_to_wav(pcm, rate=16000):
    """16k s16le mono PCM → WAV 容器（内存）"""
    import io
    import wave
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    return buf.getvalue()


def _sf_multipart(files, fields):
    import uuid
    boundary = '----voicalc' + uuid.uuid4().hex
    parts = []
    for name, value in fields:
        parts.append(('--%s\r\nContent-Disposition: form-data; name="%s"\r\n\r\n%s\r\n'
                      % (boundary, name, value)).encode('utf-8'))
    for name, filename, ctype, data in files:
        parts.append(('--%s\r\nContent-Disposition: form-data; name="%s"; filename="%s"\r\n'
                      'Content-Type: %s\r\n\r\n'
                      % (boundary, name, filename, ctype)).encode('utf-8'))
        parts.append(data + b'\r\n')
    parts.append(('--%s--\r\n' % boundary).encode('utf-8'))
    return boundary, b''.join(parts)


def sf_transcribe(pcm, api_key, timeout=30):
    """PCM → SiliconFlow SenseVoiceSmall → 文本（免费模型，账户需余额>0）"""
    import urllib.error
    import urllib.request
    if not api_key:
        raise RuntimeError('SiliconFlow API Key 未配置')
    boundary, body = _sf_multipart(
        [('file', 'audio.wav', 'audio/wav', pcm_to_wav(pcm))],
        [('model', SF_ASR_MODEL)])
    req = urllib.request.Request(SF_ASR_URL, data=body, headers={
        'Content-Type': 'multipart/form-data; boundary=' + boundary,
        'Authorization': 'Bearer ' + api_key,
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode('utf-8', 'ignore'))
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', 'ignore')[:300]
        hint = {401: '（API Key 无效）',
                402: '（账户余额不足：SiliconFlow 免费模型也要求余额大于 0）'}.get(e.code, '')
        raise RuntimeError('HTTP %d %s %s' % (e.code, hint, detail)) from None
    return str(data.get('text') or '').strip()


def sf_test(api_key):
    """发送 0.3 秒静音验证 Key 与 SenseVoice 模型可用"""
    sf_transcribe(b'\x00' * 9600, api_key, timeout=20)
    return True


# ---------------- 大模型（OpenAI 兼容）：算式解析 ----------------

LLM_SYSTEM_PROMPT = (
    '你是计算器算式转换器。把语音识别文本转换成算式，只输出算式本身，不要解释、不要等号。\n'
    '规则：\n'
    '1. 中文数字必须逐位换算：一百二十=120，二百零五=205，一千零一十=1010，三点五=3.5，十五=15。'
    '整十数按位数组合：「一百二十」即1*100+2*10=120，绝不能写成123。\n'
    '2. 运算词映射：加/加上→+，减/减去→-，乘/乘以→*，除以→/，次方→^，开方→sqrt()，阶乘→!。\n'
    '3. 百分比：八百的百分之二十→800*20%；百分之二十→20%。\n'
    '4. 不要计算结果，不要输出单位、标点或任何多余字符。\n'
    '5. 若文本不是数学计算请求，只输出空。\n'
    '英文：plus→+, minus→-, times/multiplied by→*, divided by→/, '
    'twenty percent of eight hundred→800*20%。\n'
    '示例：\n'
    '一百二十除以四，再减十五 → 120/4-15\n'
    '三乘以七加十二 → 3*7+12\n'
    '八百的百分之二十 → 800*20%\n'
    '一千零一十乘以二 → 1010*2'
)


def load_llm_conf():
    try:
        conf = json.load(open(LLM_CONF_FILE, encoding='utf-8'))
        if all(str(conf.get(k) or '').strip() for k in ('base_url', 'api_key', 'model')):
            return {k: str(conf[k]).strip() for k in ('base_url', 'api_key', 'model')}
    except Exception:
        pass
    return None


def save_llm_conf(conf):
    json.dump(conf, open(LLM_CONF_FILE, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)


def llm_chat(messages, max_tokens=512, timeout=30, conf=None):
    """调用 OpenAI 兼容 chat/completions，返回文本（conf 缺省用已保存配置）"""
    import urllib.request
    import urllib.error
    conf = conf or load_llm_conf()
    if not conf:
        raise RuntimeError('大模型未配置')
    # 容错：Base URL 填到任何一层都能自动纠正
    base = conf['base_url'].strip().rstrip('/')
    for suffix in ('/chat/completions', '/completions'):
        if base.endswith(suffix):
            base = base[: -len(suffix)]
    url = base + '/chat/completions'
    req = urllib.request.Request(url, data=json.dumps({
        'model': conf['model'],
        'messages': messages,
        'temperature': 0,
        'max_tokens': max_tokens,
        'stream': False,
    }).encode('utf-8'), headers={
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + conf['api_key'],
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode('utf-8', 'ignore'))
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', 'ignore')[:300]
        hint = ''
        if e.code == 402:
            hint = '（账户余额不足，请充值或换免费接口）'
        elif e.code == 404:
            hint = '（模型名或路径不对，请检查模型名是否已在服务商控制台开通）'
        elif e.code == 401:
            hint = '（API Key 无效）'
        raise RuntimeError(('HTTP %d %s %s' % (e.code, hint, detail)).rstrip()) from None
    content = ((data.get('choices') or [{}])[0].get('message') or {}).get('content', '')
    return str(content or '').strip()


def llm_parse_expression(text):
    """识别文本 → 标准算式；不可转换时返回空串"""
    content = llm_chat([
        {'role': 'system', 'content': LLM_SYSTEM_PROMPT},
        {'role': 'user', 'content': str(text)[:500]},
    ], max_tokens=200)
    expr = content.strip().strip('"\'「」`')
    expr = expr.splitlines()[0].strip() if expr else ''
    # 常见符号归一化：模型可能输出 × ÷ − 等变体
    for a, b in (('×', '*'), ('÷', '/'), ('−', '-'), ('－', '-')):
        expr = expr.replace(a, b)
    # 部分模型喜欢在结尾补 "="，剥掉
    expr = expr.strip().rstrip('=').strip()
    # 基本合法性过滤：只允许算式字符
    if expr and not all(c in '0123456789.+-*/()^!% ' for c in expr):
        return ''
    return expr


# ---------------- HTTP ----------------

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def _send_json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _read_body(self):
        length = int(self.headers.get('Content-Length') or 0)
        return self.rfile.read(length) if length > 0 else b''

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/api/tts':
            text = urllib.parse.parse_qs(parsed.query).get('text', [''])[0]
            try:
                data = synthesize(text)
            except Exception as exc:
                self.send_error(500, 'tts failed: %s' % exc)
                return
            self.send_response(200)
            self.send_header('Content-Type', 'audio/wav')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if parsed.path == '/api/asr/status':
            conf = load_asr_conf()
            self._send_json({'ok': True, 'configured': conf is not None,
                             'engine': (conf or {}).get('engine', 'iat'),
                             'llm': load_llm_conf() is not None})
            return
        if parsed.path == '/api/config/asr':
            conf = load_asr_conf()
            if conf and conf.get('engine') == 'sf':
                self._send_json({'ok': True, 'engine': 'sf', 'sf_key': conf['sf_key'],
                                 'app_id': '', 'api_key': '', 'api_secret': ''})
            elif conf:
                self._send_json({'ok': True, 'app_id': conf['app_id'],
                                 'api_key': conf['api_key'], 'api_secret': conf['api_secret'],
                                 'engine': conf.get('engine', 'iat'), 'sf_key': ''})
            else:
                self._send_json({'ok': True, 'app_id': '', 'api_key': '', 'api_secret': '',
                                 'engine': 'iat', 'sf_key': ''})
            return
        if parsed.path == '/api/config/llm':
            conf = load_llm_conf()
            if conf:
                self._send_json({'ok': True, 'base_url': conf['base_url'],
                                 'api_key': conf['api_key'], 'model': conf['model']})
            else:
                self._send_json({'ok': True, 'base_url': '', 'api_key': '', 'model': ''})
            return
        self.path = urllib.parse.unquote(parsed.path)
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        body = self._read_body()
        try:
            if parsed.path == '/api/config/asr':
                try:
                    conf = json.loads(body.decode('utf-8'))
                except Exception:
                    return self._send_json({'ok': False, 'message': '配置格式错误'})
                engine = str(conf.get('engine') or 'iat')
                if engine == 'sf':
                    sf_key = str(conf.get('sf_key') or '').strip()
                    if not sf_key:
                        return self._send_json({'ok': False,
                                                'message': '缺少参数: SiliconFlow API Key'})
                    sf_test(sf_key)  # 保存前实测 SenseVoice 可用
                    save_asr_conf({'engine': 'sf', 'sf_key': sf_key})
                    return self._send_json({'ok': True,
                                            'message': '配置已保存，SiliconFlow SenseVoice 连接成功'})
                missing = [k for k in ('app_id', 'api_key', 'api_secret') if not str(conf.get(k, '')).strip()]
                if missing:
                    return self._send_json({'ok': False, 'message': '缺少参数: %s' % ', '.join(missing)})
                conf = {k: str(conf[k]).strip() for k in ('app_id', 'api_key', 'api_secret')}
                conf['engine'] = 'iat_llm' if engine == 'iat_llm' else 'iat'
                iat_test(conf)  # 保存前先验证
                save_asr_conf(conf)
                engine_name = '语音听写大模型版' if conf['engine'] == 'iat_llm' else '讯飞听写（经典）'
                return self._send_json({'ok': True, 'message': '配置已保存，%s连接成功' % engine_name})
            if parsed.path == '/api/config/llm':
                try:
                    conf = json.loads(body.decode('utf-8'))
                except Exception:
                    return self._send_json({'ok': False, 'message': '配置格式错误'})
                conf = {k: str(conf.get(k, '')).strip() for k in ('base_url', 'api_key', 'model')}
                if any(conf.values()):  # 填了任意一项就要求三项齐全
                    missing = [k for k, v in conf.items() if not v]
                    if missing:
                        return self._send_json({'ok': False, 'message': '缺少参数: %s' % ', '.join(missing)})
                    if not conf['base_url'].startswith(('http://', 'https://')):
                        return self._send_json({'ok': False, 'message': 'Base URL 需以 http(s):// 开头'})
                    llm_chat([{'role': 'user', 'content': '1'}], max_tokens=8, timeout=20, conf=conf)
                    save_llm_conf(conf)
                    return self._send_json({'ok': True, 'message': '大模型配置已保存，连接成功'})
                # 全空 = 清除配置
                if os.path.exists(LLM_CONF_FILE):
                    os.remove(LLM_CONF_FILE)
                return self._send_json({'ok': True, 'message': '大模型配置已清除'})
            if parsed.path == '/api/llm/parse':
                if not load_llm_conf():
                    return self._send_json({'ok': False, 'message': '大模型未配置'})
                try:
                    payload = json.loads(body.decode('utf-8'))
                except Exception:
                    return self._send_json({'ok': False, 'message': '请求格式错误'})
                text = str(payload.get('text') or '').strip()
                if not text:
                    return self._send_json({'ok': False, 'message': '文本为空'})
                expr = llm_parse_expression(text)
                return self._send_json({'ok': True, 'expression': expr, 'raw': text})
            if parsed.path == '/api/asr':
                conf = load_asr_conf()
                if not conf:
                    return self._send_json({'ok': False, 'message': '语音识别未配置'})
                pcm = to_pcm16k(body)
                if len(pcm) < 3200:
                    return self._send_json({'ok': False, 'message': '录音太短，请重试'})
                if conf.get('engine') == 'sf':
                    # SiliconFlow Key：优先 ASR 配置里存的，缺省回退大模型配置里的 Key
                    key = conf.get('sf_key') or (load_llm_conf() or {}).get('api_key')
                    text = sf_transcribe(pcm, key)
                else:
                    text = iat_recognize(pcm)
                return self._send_json({'ok': True, 'text': text})
            self.send_error(404)
        except Exception as exc:
            self._send_json({'ok': False, 'message': str(exc)}, status=200)

    def guess_type(self, path):
        ext = os.path.splitext(path)[1].lower()
        return MIME.get(ext, super().guess_type(path))

    def log_message(self, fmt, *args):
        print('[%s] %s' % (self.address_string(), fmt % args))


class ThreadingHTTPServer(http.server.ThreadingHTTPServer):
    daemon_threads = True


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    print('声算本地语音服务已启动：http://127.0.0.1:%d/index.html' % PORT)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

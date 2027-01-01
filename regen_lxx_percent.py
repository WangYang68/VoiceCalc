# -*- coding: utf-8 -*-
"""重做聆小璇「百分之」v3：多变体生成 + 讯飞 ASR 校验读音后择优替换。"""
import array, base64, hashlib, json, ssl, os, time
import gen_voice_pack_xfyun as G

KEY = open(G.KEY_FILE, encoding='utf-8').read().strip()
APPID = open(G.APPID_FILE, encoding='utf-8').read().strip()
VOICE = 'x6_lingxiaoxuan_pro'
TEXT = '百分之'


def synth(text, speed=50, use_oral=False, pitch=50):
    param = {'tts': {'vcn': VOICE, 'speed': speed, 'volume': 50, 'pitch': pitch,
                     'bgs': 0, 'reg': 0, 'rdn': 0, 'rhy': 0,
                     'audio': {'encoding': 'raw', 'sample_rate': G.SRC_RATE,
                               'channels': 1, 'bit_depth': 16, 'frame_size': 0}}}
    if use_oral:
        param['oral'] = {'oral_level': 'mid', 'spark_assist': 0}
    body = {'header': {'app_id': APPID, 'status': 2}, 'parameter': param,
            'payload': {'text': {'encoding': 'utf8', 'compress': 'raw', 'format': 'plain',
                                 'status': 2, 'seq': 0,
                                 'text': base64.b64encode(text.encode('utf-8')).decode()}}}
    ws = G.websocket.create_connection(G.WS_URL, header={'x-api-key': KEY}, timeout=30,
                                       sslopt={'cert_reqs': ssl.CERT_NONE})
    try:
        ws.send(json.dumps(body))
        audio = b''
        while True:
            resp = json.loads(ws.recv())
            hdr = resp.get('header', {})
            if hdr.get('code') != 0:
                raise RuntimeError('code %s: %s' % (hdr.get('code'), hdr.get('message')))
            a = (resp.get('payload') or {}).get('audio')
            if a and a.get('audio'):
                audio += base64.b64decode(a['audio'])
            if a and a.get('status') == 2:
                return audio
    finally:
        ws.close()


def asr_check(pcm_22k):
    """讯飞语音听写校验：22.05k WAV 样本 → 16k PCM → 转写文本。"""
    import subprocess, tempfile, websocket as wsc
    fd, tmp = tempfile.mkstemp(suffix='.raw')
    os.close(fd)
    try:
        with open(tmp, 'wb') as f:
            f.write(pcm_22k.tobytes())
        r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(G.RATE),
                            '-ac', '1', '-i', tmp, '-ar', '16000', '-ac', '1',
                            '-f', 's16le', '-'], capture_output=True, check=True)
    finally:
        os.remove(tmp)
    body = {'common': {'app_id': APPID},
            'business': {'language': 'zh_cn', 'domain': 'iat', 'accent': 'mandarin',
                         'vad_eos': 2000},
            'data': {'status': 2, 'format': 'audio/L16;rate=16000', 'encoding': 'raw',
                     'audio': base64.b64encode(r.stdout).decode()}}
    try:
        ws = wsc.create_connection('wss://iat-api.xfyun.cn/v2/iat',
                                   header={'x-api-key': KEY}, timeout=15,
                                   sslopt={'cert_reqs': ssl.CERT_NONE})
        ws.send(json.dumps(body))
        text = ''
        while True:
            resp = json.loads(ws.recv())
            if resp.get('code') != 0:
                ws.close()
                return 'ERR %s %s' % (resp['code'], resp.get('message'))
            d = resp.get('data') or {}
            if d.get('result'):
                for w in d['result']['ws']:
                    for cw in w['cw']:
                        text += cw['w']
            if d.get('status') == 2:
                ws.close()
                return text
    except Exception as e:
        return 'EXC %s: %s' % (type(e).__name__, e)


VARIANTS = []
for sp in (44, 46, 47, 49, 50, 51, 52, 54, 55, 56):
    VARIANTS.append(('speed%d' % sp, dict(speed=sp, use_oral=False)))

cands = {}
for name, kw in VARIANTS:
    try:
        s = array.array('h')
        s.frombytes(G.resample_24k_to_22k(synth(TEXT, **kw)))
        s = G.normalize(G.trim_silence(s))
        dur = len(s) / G.RATE
        h = hashlib.md5(s.tobytes()).hexdigest()[:10]
        t = asr_check(s)
        print('%-10s %.3fs md5=%s asr=%r' % (name, dur, h, t))
        if t.rstrip('。，,') == TEXT and 0.4 <= dur <= 1.1:
            cands[name] = (dur, s)
    except Exception as e:
        print('%-10s FAIL %s' % (name, str(e)[:120]))

if not cands:
    raise SystemExit('没有通过 ASR 校验的候选')

# 整包为 speed50 生成，选 speed49 保持语速一致；改名 percent2 绕过浏览器缓存
name = 'speed49'
dur, s = cands[name]
print('picked:', name, '%.3fs' % dur)

for out_dir in ('voice-pack', 'voice-pack-lxx-backup'):
    G.write_wav(os.path.join(out_dir, 'percent2.wav'), s)
    mp = os.path.join(out_dir, 'manifest.json')
    m = json.load(open(mp, encoding='utf-8'))
    c = m['clips']['percent']
    c['file'] = 'percent2.wav'
    c['sec'] = round(dur, 3)
    c['note'] = '重制版 v3（%s，ASR 校验通过，改名绕缓存）' % name
    json.dump(m, open(mp, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    old = os.path.join(out_dir, 'percent.wav')
    if os.path.exists(old):
        os.remove(old)
print('percent2.wav 已写入 voice-pack/ 与备份，旧文件已删除')

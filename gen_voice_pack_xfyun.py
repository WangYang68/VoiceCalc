# -*- coding: utf-8 -*-
"""用讯飞超拟人语音合成（services/uts）生成 voice-pack/ 全部 40 个片段。

前置条件：
1. 讯飞开放平台开通「超拟人语音合成」（console.xfyun.cn/services/uts）；
2. APIPassword 写入 .xfyun_api_key.local，APPID 写入 .xfyun_app_id.local；
3. 免费发音人（聆小璇等）已在「发音人授权管理」添加。

产物：22050 Hz / 16 bit / mono WAV，统一 -22 dBFS RMS；运行时不依赖网络。

运行：python gen_voice_pack_xfyun.py
可选：XFYUN_VOICE=x6_lingfeiyi_pro python gen_voice_pack_xfyun.py
"""
import array
import base64
import concurrent.futures
import json
import math
import os
import shutil
import ssl
import wave
import websocket

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, os.environ.get('XFYUN_OUT', 'voice-pack'))
BACKUP = os.path.join(ROOT, 'voice-pack-prev-backup')
KEY_FILE = os.path.join(ROOT, '.xfyun_api_key.local')
APPID_FILE = os.path.join(ROOT, '.xfyun_app_id.local')
RATE = 22050
SRC_RATE = 24000
TARGET_RMS_DB = -22.0
MAX_PEAK = int(32767 * 0.89)
WS_URL = 'wss://cbm01.cn-huabei-1.xf-yun.com/v1/private/mcd9m97e6'
VOICE = os.environ.get('XFYUN_VOICE', 'x6_lingxiaoxuan_pro')  # 聆小璇（免费）

TEXTS = {
    'd0': '零', 'd1': '一', 'd2': '二', 'd3': '三', 'd4': '四',
    'd5': '五', 'd6': '六', 'd7': '七', 'd8': '八', 'd9': '九',
    'point': '点', 'minus': '负', 'ten': '十', 'hundred': '百',
    'thousand': '千', 'wan': '万', 'yi': '亿', 'percent': '百分之',
    'de': '的', 'plus': '加', 'minus_op': '减', 'times': '乘',
    'divide': '除以', 'equals': '等于', 'lparen': '括号', 'rparen': '括号',
    'power': '次方', 'sqrt': '根号', 'pi': '圆周率', 'factorial': '阶乘',
    'pct': '百分比', 'clear': '清除', 'back': '退格', 'sign': '变号',
    'result_is': '结果是', 'tts_on': '语音播报已开启',
    'tts_off': '语音播报已关闭', 'cleared': '已清除',
    'copied': '已复制结果', 'error': '算式有误',
}

ATTRIBUTION = {
    'name': 'iFLYTEK 超拟人语音合成（%s）' % VOICE,
    'author': '科大讯飞开放平台（超拟人语音合成）',
    'license': '讯飞开放平台服务条款（API 一次性离线生成，运行时不依赖网络）',
    'url': 'https://www.xfyun.cn/doc/spark/super%20smart-tts.html',
    'note': '40 个片段全部由 %s 生成，22050 Hz / 16 bit 单声道 WAV，统一 -22 dBFS RMS。' % VOICE,
}


def trim_silence(samples, rel_threshold=0.06, min_threshold=200, pad_ms=12):
    hop = int(RATE * 0.01)
    frames = []
    for i in range(0, len(samples), hop):
        chunk = samples[i:i + hop]
        rms = math.sqrt(sum(float(x) * x for x in chunk) / max(len(chunk), 1))
        frames.append(rms)
    if not frames:
        return samples
    threshold = max(min_threshold, max(frames) * rel_threshold)
    first_f = next((i for i, v in enumerate(frames) if v >= threshold), 0)
    last_f = next((i for i in range(len(frames) - 1, -1, -1) if frames[i] >= threshold),
                  len(frames) - 1)
    pad = int(RATE * pad_ms / 1000)
    return samples[max(0, first_f * hop - pad):min(len(samples), (last_f + 1) * hop + pad)]


def rms_db(samples):
    if not samples:
        return -120.0
    rms = math.sqrt(sum(float(x) * x for x in samples) / len(samples))
    return 20 * math.log10(max(rms, 1.0) / 32768.0)


def normalize(samples):
    cur = rms_db(samples)
    gain_db = max(-20.0, min(15.0, TARGET_RMS_DB - cur))
    gain = 10 ** (gain_db / 20.0)
    return array.array('h', (max(-MAX_PEAK, min(MAX_PEAK, int(round(x * gain)))) for x in samples))


def write_wav(path, samples):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(samples.tobytes())
    return len(samples) / RATE


def resample_24k_to_22k(pcm_bytes):
    """24kHz s16le mono -> 22050Hz s16le mono（ffmpeg 重采样）。"""
    import subprocess, tempfile
    fd, tmp = tempfile.mkstemp(suffix='.raw')
    os.close(fd)
    try:
        with open(tmp, 'wb') as f:
            f.write(pcm_bytes)
        r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(SRC_RATE),
                            '-ac', '1', '-i', tmp, '-ar', str(RATE), '-ac', '1',
                            '-f', 's16le', '-'], capture_output=True, check=True)
        return r.stdout
    finally:
        os.remove(tmp)


def ensure_backup():
    if os.environ.get('XFYUN_OUT'):  # 指定子目录输出时跳过整体备份
        os.makedirs(OUT, exist_ok=True)
        return
    os.makedirs(BACKUP, exist_ok=True)
    for fn in os.listdir(OUT):
        if fn.endswith('.wav') or fn == 'manifest.json':
            shutil.copy2(os.path.join(OUT, fn), os.path.join(BACKUP, fn))
    print('已备份当前语音包至 %s' % BACKUP)


def tts_once(key, app_id, text, retries=2):
    body = {
        'header': {'app_id': app_id, 'status': 2},
        'parameter': {
            'oral': {'oral_level': 'mid'},
            'tts': {'vcn': VOICE, 'speed': 50, 'volume': 50, 'pitch': 50,
                    'bgs': 0, 'reg': 0, 'rdn': 0, 'rhy': 0,
                    'audio': {'encoding': 'raw', 'sample_rate': SRC_RATE,
                              'channels': 1, 'bit_depth': 16, 'frame_size': 0}},
        },
        'payload': {'text': {'encoding': 'utf8', 'compress': 'raw', 'format': 'plain',
                             'status': 2, 'seq': 0,
                             'text': base64.b64encode(text.encode('utf-8')).decode()}},
    }
    last_err = None
    for attempt in range(retries + 1):
        ws = None
        try:
            ws = websocket.create_connection(WS_URL, header={'x-api-key': key},
                                             timeout=30,
                                             sslopt={'cert_reqs': ssl.CERT_NONE})
            ws.send(json.dumps(body))
            audio = b''
            while True:
                resp = json.loads(ws.recv())
                hdr = resp.get('header', {})
                if hdr.get('code') != 0:
                    raise RuntimeError('TTS code %s: %s' % (hdr.get('code'), hdr.get('message')))
                a = (resp.get('payload') or {}).get('audio')
                if a and a.get('audio'):
                    audio += base64.b64decode(a['audio'])
                if a and a.get('status') == 2:
                    return audio
        except RuntimeError:
            raise
        except Exception as e:  # 网络抖动重试
            last_err = e
        finally:
            if ws is not None:
                try:
                    ws.close()
                except Exception:
                    pass
    raise RuntimeError('重试 %d 次仍失败: %s' % (retries + 1, last_err))


def main():
    key = open(KEY_FILE, encoding='utf-8').read().strip()
    app_id = open(APPID_FILE, encoding='utf-8').read().strip()
    ensure_backup()

    clips = {}
    print('生成 40 个词条（讯飞超拟人 %s）…' % VOICE)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = {pool.submit(tts_once, key, app_id, t): k for k, t in TEXTS.items()}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            key_name = futs[fut]
            done += 1
            try:
                pcm24 = fut.result()
            except Exception as e:
                raise SystemExit('%s 生成失败: %s' % (key_name, str(e)[:200]))
            s = array.array('h')
            s.frombytes(resample_24k_to_22k(pcm24))
            s = normalize(trim_silence(s))
            sec = write_wav(os.path.join(OUT, key_name + '.wav'), s)
            clips[key_name] = {'file': key_name + '.wav', 'text': TEXTS[key_name],
                               'sec': round(sec, 3), 'source': 'xfyun super-smart-tts',
                               'speaker': VOICE}
            print('  [%02d/40] %-10s %-8s %5.3fs' % (done, key_name, TEXTS[key_name], sec))

    manifest = {
        'voice': 'iFLYTEK 超拟人语音合成（%s，40 片段同一音色）' % VOICE,
        'format': 'WAV 22050 Hz / 16 bit / mono，统一 -22 dBFS RMS，原生正常语速',
        'attribution': ATTRIBUTION,
        'clips': clips,
    }
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    total = sum(os.path.getsize(os.path.join(OUT, k + '.wav')) for k in clips)
    print('\n完成：%d 个 WAV 全部为讯飞超拟人音色，共 %.1f KB' % (len(clips), total / 1024))


if __name__ == '__main__':
    main()

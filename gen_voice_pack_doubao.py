# -*- coding: utf-8 -*-
"""用火山豆包语音合成大模型 2.0（seed-tts-2.0）生成 voice-pack/ 全部 40 个片段。

前置条件（控制台开通后无需联网改动）：
1. 在火山引擎控制台开通「豆包语音合成模型 2.0」试用（免费 2 万字符，需实名账号）；
2. API Key 写入项目根目录 .tts_api_key.local（勿提交、勿分发）；
   - 方舟 Agent Plan 专属 Key 走 /api/v3/plan/tts/unidirectional；
   - 语音控制台 API Key 走 /api/v3/tts/unidirectional（脚本自动尝试）。

产物：22050 Hz / 16 bit / mono WAV，统一 -22 dBFS RMS；运行时与分发不依赖网络。

运行：python gen_voice_pack_doubao.py
"""
import array
import asyncio
import base64
import json
import math
import os
import shutil
import urllib.error
import urllib.request
import uuid
import wave

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'voice-pack')
BACKUP = os.path.join(ROOT, 'voice-pack-prev-backup')
KEY_FILE = os.path.join(ROOT, '.tts_api_key.local')
RATE = 22050
SRC_RATE = 24000
TARGET_RMS_DB = -22.0
MAX_PEAK = int(32767 * 0.89)
SPEAKER = os.environ.get('DOUBAO_SPEAKER', 'zh_female_vv_uranus_bigtts')  # Vivi 2.0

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

ENDPOINTS = [
    'https://openspeech.bytedance.com/api/v3/plan/tts/unidirectional',   # 方舟 Agent Plan
    'https://openspeech.bytedance.com/api/v3/tts/unidirectional',        # 语音控制台
]

ATTRIBUTION = {
    'name': 'Volcengine Doubao Seed-TTS 2.0 (%s)' % SPEAKER,
    'author': '火山引擎（豆包语音合成大模型）',
    'license': '火山引擎语音服务条款（API 一次性离线生成，运行时不依赖网络）',
    'url': 'https://www.volcengine.com/docs/6561/116635',
    'note': '40 个片段全部由 %s 生成，22050 Hz / 16 bit 单声道 WAV，统一 -22 dBFS RMS。' % SPEAKER,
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
    """24kHz s16le mono -> 22050Hz s16le mono（ffmpeg 线性插值重采样）。"""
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
    if os.path.isdir(BACKUP):
        print('上一版语音包备份已存在，跳过')
        return
    os.makedirs(BACKUP, exist_ok=True)
    for fn in os.listdir(OUT):
        if fn.endswith('.wav') or fn == 'manifest.json':
            shutil.copy2(os.path.join(OUT, fn), os.path.join(BACKUP, fn))
    print('已备份当前语音包至 %s' % BACKUP)


def tts_once(key, endpoint, text):
    body = {'req_params': {
        'text': text,
        'speaker': SPEAKER,
        'audio_params': {'format': 'pcm', 'sample_rate': SRC_RATE},
    }}
    req = urllib.request.Request(endpoint, data=json.dumps(body).encode('utf-8'),
        method='POST', headers={'X-Api-Key': key, 'X-Api-Resource-Id': 'seed-tts-2.0',
                                'X-Api-Request-Id': str(uuid.uuid4())})
    with urllib.request.urlopen(req, timeout=60) as r:
        o = json.loads(r.read())
    if o.get('code') != 0:
        raise RuntimeError('TTS code %s: %s' % (o.get('code'), o.get('message')))
    return base64.b64decode(o['data'])


def pick_endpoint(key):
    for ep in ENDPOINTS:
        try:
            audio = tts_once(key, ep, '你好')
            if len(audio) > 800:
                print('使用接口: %s' % ep)
                return ep
        except (RuntimeError, urllib.error.HTTPError) as e:
            msg = str(e)[:160]
            print('接口不可用: %s (%s)' % (ep.split('/api/')[1], msg))
    raise SystemExit('两个接口均不可用：请确认已在控制台开通「豆包语音合成模型 2.0」，'
                     '且 Key 与接口路径匹配（详见脚本头部说明）。')


def main():
    key = open(KEY_FILE).read().strip()
    ensure_backup()
    endpoint = pick_endpoint(key)

    import concurrent.futures
    clips = {}
    print('生成 40 个词条（%s）…' % SPEAKER)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = {pool.submit(tts_once, key, endpoint, t): k for k, t in TEXTS.items()}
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
                               'sec': round(sec, 3), 'source': 'doubao seed-tts-2.0',
                               'speaker': SPEAKER}
            print('  [%02d/40] %-10s %-8s %5.3fs' % (done, key_name, TEXTS[key_name], sec))

    manifest = {
        'voice': 'Volcengine Doubao Seed-TTS 2.0（%s，40 片段同一音色）' % SPEAKER,
        'format': 'WAV 22050 Hz / 16 bit / mono，统一 -22 dBFS RMS，原生正常语速',
        'attribution': ATTRIBUTION,
        'clips': clips,
    }
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    total = sum(os.path.getsize(os.path.join(OUT, k + '.wav')) for k in clips)
    print('\n完成：%d 个 WAV 全部为豆包音色，共 %.1f KB' % (len(clips), total / 1024))


if __name__ == '__main__':
    main()

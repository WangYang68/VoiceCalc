# -*- coding: utf-8 -*-
"""用开源真人语音包 audio-cmn 生成根目录 voice-pack/ 的统一 WAV 语音片段。

来源：https://github.com/Andrew12345-create/audio-cmn （64k/hsk，CC-BY-SA）
作者：Yue Tan（HSK_2000 词集录音），项目管理：Hugo Lopez

处理流程：
1. 首次运行将原始 40 个 SAPI 片段备份到 voice-pack-sapi-backup/，保证可回滚与幂等重跑；
2. 下载真人词条 MP3（缓存于系统临时目录），ffmpeg 解码为 22050Hz/16bit/mono PCM；
3. 按 10ms 帧 RMS 裁首尾静音，并归一化到 -22 dBFS RMS（峰值 ≤ -1 dBFS）；
4. 词库缺失的词条由同库真人词条拼接（词间 60ms 静音），40 个片段全部来自同一真人；
5. 写入 voice-pack/<key>.wav 并更新 manifest.json（含署名与来源）。

运行：python replace_voice_pack.py
依赖：ffmpeg（PATH 中可用）。
"""
import array
import base64
import concurrent.futures
import json
import math
import os
import shutil
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
import wave

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'voice-pack')
BACKUP = os.path.join(ROOT, 'voice-pack-sapi-backup')
CACHE = os.path.join(tempfile.gettempdir(), 'audio_cmn_mp3')
RATE = 22050
TARGET_RMS_DB = -22.0
MAX_PEAK = int(32767 * 0.89)
JOIN_GAP_MS = 40
TEMPO = 1.50  # 变速不变调倍速：源录音约为正常语速的 75%，1.3x 后接近正常语速

REPO = 'Andrew12345-create/audio-cmn'
DIR = '64k/hsk'

# key -> audio-cmn 词库整词（直接使用）
REAL_MAP = {
    'd0': '零', 'd1': '一', 'd2': '二', 'd3': '三', 'd4': '四',
    'd5': '五', 'd6': '六', 'd7': '七', 'd8': '八', 'd9': '九',
    'ten': '十', 'hundred': '百', 'thousand': '千', 'wan': '万', 'yi': '亿',
    'point': '点', 'minus': '负', 'plus': '加', 'minus_op': '减',
    'times': '乘', 'equals': '等于', 'de': '的', 'pct': '百分比',
}

# key -> 词库缺失时的真人词条拼接序列（词间 40ms 静音）
COMPOSE_MAP = {
    'percent': ['百', '分', '之'],          # 词库无「百分之」，逐词拼
    'divide': ['除', '以'],                 # 无「除以」
    'power': ['次', '方'],                  # 无「次方」
    'sqrt': ['根', '号'],                   # 无「根号」
    'pi': ['圆', '周', '率'],               # 无「圆周率」
    'factorial': ['叹', '号'],              # 无「阶」；阶乘符号 ! 俗称叹号
    'clear': ['清', '除'],                  # 读「清除」（词库无「清空」）
    'back': ['退', '格'],                   # 无「退格」
    'sign': ['变', '号'],                   # 无「变号」
    'result_is': ['结果', '是'],            # 无「结果是」
    'tts_on': ['语音', '播', '报', '已', '开'],
    'tts_off': ['语音', '播', '报', '已', '关闭'],
    'cleared': ['已', '清', '除'],
    'copied': ['已', '复制', '结果'],
    'error': ['算', '式', '有', '误'],      # 无「算式」
}

# 词库完全缺失、无法真人拼接的词条 -> 用本机 SAPI Huihui 生成（低频键）
SAPI_MAP = {
    'lparen': '括号',   # 词库无「括」「括号」二字
    'rparen': '括号',
}

# manifest 中按用户要求修正的朗读文本
TEXT_OVERRIDE = {
    'clear': '清除',
    'cleared': '已清除',
}

ATTRIBUTION = {
    'name': 'audio-cmn (HSK_2000 / SWAC Recorder)',
    'author': 'Yue Tan（录音）；Hugo Lopez（整理与压缩）',
    'license': 'CC-BY-SA',
    'url': 'https://github.com/Andrew12345-create/audio-cmn',
    'note': '38 个片段来自同一真人录音：23 个整词直接使用，15 个由同库词条拼接（MP3 解码为 22050 Hz / 16 bit 单声道 WAV，统一 -22 dBFS RMS）；仅左右括号「括号」一词词库缺失，由 Microsoft Huihui SAPI 生成。依 CC-BY-SA 署名并以相同方式共享。',
}


def api_get(path, retries=3):
    url = 'https://api.github.com/repos/%s/contents/%s' % (REPO, path)
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'workbuddy-voice-pack'})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.load(r)
        except Exception:
            if i == retries - 1:
                raise
            time.sleep(1.5 * (i + 1))


def fetch_mp3(word):
    fn = 'cmn-%s.mp3' % word
    cache = os.path.join(CACHE, fn)
    if os.path.exists(cache) and os.path.getsize(cache) > 1000:
        return open(cache, 'rb').read()
    data = api_get('%s/%s' % (DIR, urllib.parse.quote(fn)))
    raw = base64.b64decode(data['content'])
    os.makedirs(CACHE, exist_ok=True)
    with open(cache, 'wb') as f:
        f.write(raw)
    return raw


def decode_mp3(raw, tempo=TEMPO):
    cmd = ['ffmpeg', '-v', 'error', '-i', 'pipe:0',
           '-af', 'atempo=%.2f' % tempo,
           '-ar', str(RATE), '-ac', '1', '-f', 's16le', '-']
    r = subprocess.run(cmd, input=raw, capture_output=True, check=True)
    return r.stdout


def trim_silence(samples, rel_threshold=0.06, min_threshold=200, pad_ms=12):
    """按 10ms 帧 RMS 裁首尾静音，避免 MP3 解码前导脉冲与持续底噪干扰。"""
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
    start = max(0, first_f * hop - pad)
    end = min(len(samples), (last_f + 1) * hop + pad)
    return samples[start:end]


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


def ensure_backup():
    if os.path.isdir(BACKUP):
        return
    os.makedirs(BACKUP, exist_ok=True)
    for fn in os.listdir(OUT):
        if fn.endswith('.wav') or fn == 'manifest.json':
            shutil.copy2(os.path.join(OUT, fn), os.path.join(BACKUP, fn))
    print('已备份原始 SAPI 语音包至 %s' % BACKUP)


def sapi_pcm(text):
    """用本机 SAPI Huihui 生成文本 PCM（22050Hz/mono/s16le），仅用于词库缺失词条。"""
    import tempfile as _tf
    import win32com.client
    fd, path = _tf.mkstemp(suffix='.wav')
    os.close(fd)
    try:
        voice = win32com.client.Dispatch('SAPI.SpVoice')
        for t in voice.GetVoices():
            if 'Huihui' in t.GetDescription() or 'Chinese' in t.GetDescription():
                voice.Voice = t
                break
        voice.Rate = 0
        voice.Volume = 100
        stream = win32com.client.Dispatch('SAPI.SpFileStream')
        stream.Open(path, 3, False)
        voice.AudioOutputStream = stream
        voice.Speak(text)
        stream.Close()
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ar', str(RATE),
                            '-ac', '1', '-f', 's16le', '-'], capture_output=True, check=True)
        return r.stdout
    finally:
        if os.path.exists(path):
            os.remove(path)


def main():
    ensure_backup()
    manifest_path = os.path.join(OUT, 'manifest.json')
    with open(manifest_path, encoding='utf-8') as f:
        old = json.load(f)

    words = set(REAL_MAP.values())
    for parts in COMPOSE_MAP.values():
        words.update(parts)
    print('下载 %d 个 audio-cmn 真人词条…' % len(words))
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = {pool.submit(fetch_mp3, w): w for w in words}
        pcm_by_word = {}
        for fut in concurrent.futures.as_completed(futs):
            w = futs[fut]
            try:
                raw = fut.result()
                pcm_by_word[w] = raw
            except Exception as e:
                raise SystemExit('下载失败 %s: %s' % (w, e))
    print('已就绪 %d 个词条' % len(pcm_by_word))

    # 逐词条预处理：解码 -> 裁静音 -> 归一（保证拼接内部响度一致）
    print('解码与预处理…')
    ready = {}
    lock_pool = [(w, pcm_by_word[w]) for w in words]

    def prep(item):
        w, raw = item
        s = array.array('h')
        s.frombytes(decode_mp3(raw))
        return w, normalize(trim_silence(s))

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for w, samples in pool.map(prep, lock_pool):
            ready[w] = samples

    clips = {}
    for key, meta in old['clips'].items():
        text = TEXT_OVERRIDE.get(key, meta['text'])
        if key in SAPI_MAP:
            s = array.array('h')
            s.frombytes(sapi_pcm(SAPI_MAP[key]))
            s = normalize(trim_silence(s))
            sec = write_wav(os.path.join(OUT, key + '.wav'), s)
            clips[key] = {
                'file': key + '.wav',
                'text': text,
                'sec': round(sec, 3),
                'source': 'SAPI Huihui',
                'parts': [SAPI_MAP[key]],
            }
            print('  %-10s %-6s %-14s %5.3fs' % (key, text, 'SAPI:' + SAPI_MAP[key], sec))
            continue
        if key in REAL_MAP:
            parts = [REAL_MAP[key]]
            label = REAL_MAP[key]
        elif key in COMPOSE_MAP:
            parts = COMPOSE_MAP[key]
            label = '+'.join(parts)
        else:
            raise SystemExit('词条缺失且无拼接方案: %s' % key)
        gap = array.array('h', [0] * int(RATE * JOIN_GAP_MS / 1000))
        merged = array.array('h')
        for i, p in enumerate(parts):
            if p not in ready:
                raise SystemExit('词库缺少词条: %s (key=%s)' % (p, key))
            if i:
                merged.extend(gap)
            merged.extend(ready[p])
        sec = write_wav(os.path.join(OUT, key + '.wav'), merged)
        clips[key] = {
            'file': key + '.wav',
            'text': text,
            'sec': round(sec, 3),
            'source': 'audio-cmn',
            'parts': parts,
        }
        print('  %-10s %-6s %-14s %5.3fs' % (key, text, label, sec))

    new = {
        'voice': 'audio-cmn 真人录音（Yue Tan，38 片段）+ Microsoft Huihui SAPI（左右括号 2 片段）',
        'format': 'WAV 22050 Hz / 16 bit / mono，统一 -22 dBFS RMS，%.2fx 变速不变调' % TEMPO,
        'attribution': ATTRIBUTION,
        'clips': clips,
    }
    with open(manifest_path, 'w', encoding='utf-8') as f:
        json.dump(new, f, ensure_ascii=False, indent=2)
    total = sum(os.path.getsize(os.path.join(OUT, k + '.wav')) for k in clips)
    print('\n完成：%d 个 WAV（真人 %d + SAPI %d），共 %.1f KB'
          % (len(clips), sum(1 for c in clips.values() if c['source'] == 'audio-cmn'),
             sum(1 for c in clips.values() if c['source'] != 'audio-cmn'), total / 1024))


if __name__ == '__main__':
    main()

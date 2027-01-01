# -*- coding: utf-8 -*-
"""用 Microsoft YunxiNeural（Edge/Azure 神经网络音色）重新生成 voice-pack/ 全部 40 个片段。

依赖：edge-tts（pip install edge-tts）、ffmpeg（PATH 中可用）。生成时需联网；
产物为本地 WAV，运行时与分发不依赖网络。

处理流程：
1. 首次运行将当前 audio-cmn 真人语音包备份到 voice-pack-realvoice-backup/（可回滚）；
2. edge-tts 生成 MP3（原生正常语速，无拼接、无变速），ffmpeg 解码为 22050Hz/16bit/mono PCM；
3. 按 10ms 帧 RMS 裁首尾静音，归一化到 -22 dBFS RMS（峰值 ≤ -1 dBFS）；
4. 写入 voice-pack/<key>.wav 并更新 manifest.json。

读法说明：
- clear=清除、cleared=已清除（用户指定）；
- lparen/rparen 都读「括号」（用户指定，Yunxi 可直接合成，无需再借 SAPI）。

运行：python gen_voice_pack_yunxi.py
"""
import asyncio
import array
import json
import math
import os
import shutil
import subprocess
import tempfile
import wave

# 绕过本机代理直连（本机代理 127.0.0.1:3252 会拒绝该请求）
for _k in ('HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy'):
    os.environ.pop(_k, None)
import edge_tts

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'voice-pack')
BACKUP = os.path.join(ROOT, 'voice-pack-realvoice-backup')
CACHE = os.path.join(tempfile.gettempdir(), 'yunxi_mp3')
RATE = 22050
TARGET_RMS_DB = -22.0
MAX_PEAK = int(32767 * 0.89)
VOICE = 'zh-CN-YunxiNeural'

# key -> 朗读文本（40 个，与 voice-pack.js / 用户指定读法一致）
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
    'name': 'Microsoft YunxiNeural',
    'author': 'Microsoft（语音）',
    'license': '微软语音服务条款（经 edge-tts 一次性离线生成，非官方接口，商用分发前请自行评估）',
    'url': 'https://learn.microsoft.com/azure/ai-services/speech-service/index-service',
    'note': '40 个片段全部由 zh-CN-YunxiNeural 生成，原生正常语速、无拼接无变速；'
            '22050 Hz / 16 bit 单声道 WAV，统一 -22 dBFS RMS。',
}


def trim_silence(samples, rel_threshold=0.06, min_threshold=200, pad_ms=12):
    """按 10ms 帧 RMS 裁首尾静音。"""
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
        print('真人包备份已存在，跳过')
        return
    os.makedirs(BACKUP, exist_ok=True)
    for fn in os.listdir(OUT):
        if fn.endswith('.wav') or fn == 'manifest.json':
            shutil.copy2(os.path.join(OUT, fn), os.path.join(BACKUP, fn))
    print('已备份当前真人语音包至 %s' % BACKUP)


def decode_pcm(path):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path,
                        '-ar', str(RATE), '-ac', '1', '-f', 's16le', '-'],
                       capture_output=True, check=True)
    return r.stdout


async def synth(key, text, sem):
    """生成单个词条：edge-tts -> MP3 缓存 -> PCM。"""
    mp3 = os.path.join(CACHE, key + '.mp3')
    if not (os.path.exists(mp3) and os.path.getsize(mp3) > 800):
        async with sem:
            await edge_tts.Communicate(text, VOICE, proxy=None).save(mp3)
    return key, decode_pcm(mp3)


async def synth_all():
    os.makedirs(CACHE, exist_ok=True)
    sem = asyncio.Semaphore(4)
    tasks = [synth(k, t, sem) for k, t in TEXTS.items()]
    out = {}
    for i, (key, pcm) in enumerate(await asyncio.gather(*tasks), 1):
        out[key] = pcm
        print('  [%02d/40] %s %s' % (i, key, TEXTS[key]))
    return out


def main():
    ensure_backup()
    print('edge-tts 生成 40 个词条（%s）…' % VOICE)
    pcm_by_key = asyncio.run(synth_all())

    clips = {}
    for key, text in TEXTS.items():
        s = array.array('h')
        s.frombytes(pcm_by_key[key])
        s = normalize(trim_silence(s))
        sec = write_wav(os.path.join(OUT, key + '.wav'), s)
        clips[key] = {
            'file': key + '.wav',
            'text': text,
            'sec': round(sec, 3),
            'source': 'edge-tts YunxiNeural',
        }
        print('  %-10s %-8s %5.3fs' % (key, text, sec))

    manifest = {
        'voice': 'Microsoft zh-CN-YunxiNeural（edge-tts 离线生成，40 片段同一音色）',
        'format': 'WAV 22050 Hz / 16 bit / mono，统一 -22 dBFS RMS，原生正常语速',
        'attribution': ATTRIBUTION,
        'clips': clips,
    }
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    total = sum(os.path.getsize(os.path.join(OUT, k + '.wav')) for k in clips)
    print('\n完成：%d 个 WAV 全部为 Yunxi 音色，共 %.1f KB' % (len(clips), total / 1024))


if __name__ == '__main__':
    main()

# -*- coding: utf-8 -*-
"""使用本机 Windows SAPI 中文语音包（Microsoft Huihui）生成根目录 voice-pack/ 静态语音片段。

运行：python build_voice_pack.py
依赖：pywin32（pip install pywin32）；仅 Windows。
生成的 WAV 完全随项目分发，浏览器无需系统 TTS 即可播报计算结果。
注意：本脚本会覆盖 voice-pack/ 中的真人片段；如需恢复「真人 + SAPI 统一 WAV」包，请运行 replace_voice_pack.py。
"""
import json
import os
import wave
import array

import win32com.client

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'voice-pack')

CLIPS = {
    'd0': '零', 'd1': '一', 'd2': '二', 'd3': '三', 'd4': '四',
    'd5': '五', 'd6': '六', 'd7': '七', 'd8': '八', 'd9': '九',
    'point': '点', 'minus': '负', 'ten': '十', 'hundred': '百',
    'thousand': '千', 'wan': '万', 'yi': '亿', 'percent': '百分之',
    # 运算符、括号与函数（按键播报 / 算式过程播报）
    'de': '的', 'plus': '加', 'minus_op': '减', 'times': '乘',
    'divide': '除以', 'equals': '等于', 'lparen': '左括号', 'rparen': '右括号',
    'power': '次方', 'sqrt': '根号', 'pi': '圆周率', 'factorial': '阶乘',
    'pct': '百分比', 'clear': '清空', 'back': '退格', 'sign': '变号',
    # 状态提示语
    'result_is': '结果是', 'tts_on': '语音播报已开启',
    'tts_off': '语音播报已关闭', 'cleared': '已清空',
    'copied': '已复制结果', 'error': '算式有误',
}


def pick_chinese_voice(voice):
    for token in voice.GetVoices():
        desc = token.GetDescription()
        if 'Huihui' in desc or 'Chinese' in desc or 'zh-CN' in desc:
            return token
    return None


def trim_silence(path, threshold=250, pad_ms=18):
    """裁掉 SAPI 首尾静音，避免片段拼接时停顿过长。"""
    with wave.open(path, 'rb') as wf:
        params = wf.getparams()
        raw = wf.readframes(params.nframes)
    samples = array.array('h')
    samples.frombytes(raw)
    rate = params.framerate
    first = next((i for i, s in enumerate(samples) if abs(s) > threshold), 0)
    last = next((i for i in range(len(samples) - 1, -1, -1) if abs(samples[i]) > threshold), len(samples) - 1)
    pad = int(rate * pad_ms / 1000)
    first = max(0, first - pad)
    last = min(len(samples) - 1, last + pad)
    trimmed = samples[first:last + 1]
    with wave.open(path, 'wb') as wf:
        wf.setnchannels(params.nchannels)
        wf.setsampwidth(params.sampwidth)
        wf.setframerate(rate)
        wf.writeframes(trimmed.tobytes())
    return len(trimmed) / rate


def main():
    os.makedirs(OUT, exist_ok=True)
    voice = win32com.client.Dispatch('SAPI.SpVoice')
    cn = pick_chinese_voice(voice)
    if cn is None:
        raise RuntimeError('未找到中文 SAPI 语音包，请在 Windows 设置中安装中文语音')
    voice.Voice = cn
    voice.Rate = 0
    voice.Volume = 100

    manifest = {'voice': cn.GetDescription(), 'clips': {}}
    for key, text in CLIPS.items():
        path = os.path.join(OUT, key + '.wav')
        stream = win32com.client.Dispatch('SAPI.SpFileStream')
        stream.Open(path, 3, False)  # SSFMCreateForWrite
        voice.AudioOutputStream = stream
        voice.Speak(text)
        stream.Close()
        seconds = trim_silence(path)
        manifest['clips'][key] = {'file': key + '.wav', 'text': text, 'sec': round(seconds, 3)}
        print(f'{key:10s} {text:8s} {seconds:.2f}s')

    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    total = sum(os.path.getsize(os.path.join(OUT, k + '.wav')) for k in CLIPS)
    print(f'\n完成：{len(CLIPS)} 个片段，共 {total / 1024:.1f} KB，语音：{cn.GetDescription()}')


if __name__ == '__main__':
    main()

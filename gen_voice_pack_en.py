# -*- coding: utf-8 -*-
"""用讯飞超拟人 Grant 英文音色生成 voice-pack/en/ 全部英文片段。

运行：python gen_voice_pack_en.py
"""
import array
import base64
import concurrent.futures
import json
import os
import ssl

import gen_voice_pack_xfyun as G  # 复用裁静音/归一/写WAV/重采样

KEY = open(G.KEY_FILE, encoding='utf-8').read().strip()
APPID = open(G.APPID_FILE, encoding='utf-8').read().strip()
OUT = os.path.join(G.ROOT, 'voice-pack', os.environ.get('EN_OUT', 'en'))
VOICE = os.environ.get('EN_VOICE', 'x5_EnUs_Grant_flow')
SRC_RATE = G.SRC_RATE

TEXTS = {
    'd0': 'zero', 'd1': 'one', 'd2': 'two', 'd3': 'three', 'd4': 'four',
    'd5': 'five', 'd6': 'six', 'd7': 'seven', 'd8': 'eight', 'd9': 'nine',
    'point': 'point', 'plus': 'plus', 'minus_op': 'minus', 'minus': 'negative',
    'ten': 'ten', 'hundred': 'hundred', 'thousand': 'thousand',
    'million': 'million', 'billion': 'billion',
    'e11': 'eleven', 'e12': 'twelve', 'e13': 'thirteen', 'e14': 'fourteen',
    'e15': 'fifteen', 'e16': 'sixteen', 'e17': 'seventeen', 'e18': 'eighteen',
    'e19': 'nineteen',
    't20': 'twenty', 't30': 'thirty', 't40': 'forty', 't50': 'fifty',
    't60': 'sixty', 't70': 'seventy', 't80': 'eighty', 't90': 'ninety',
    'percent': 'percent', 'pct': 'percent', 'times': 'times',
    'divide': 'divided by', 'equals': 'equals',
    'lparen': 'open parenthesis', 'rparen': 'close parenthesis',
    'power': 'to the power of', 'sqrt': 'square root of', 'pi': 'pi',
    'factorial': 'factorial', 'clear': 'clear', 'back': 'delete', 'sign': 'negate',
    'result_is': 'the result is', 'tts_on': 'voice enabled',
    'tts_off': 'voice disabled', 'cleared': 'cleared', 'copied': 'copied',
    'error': 'invalid expression',
}


def tts_once(text, retries=2):
    body = {
        'header': {'app_id': APPID, 'status': 2},
        'parameter': {
            'tts': {'vcn': VOICE, 'speed': 50, 'volume': 50, 'pitch': 50,
                    'bgs': 0, 'reg': 0, 'rdn': 0, 'rhy': 0,
                    'audio': {'encoding': 'raw', 'sample_rate': SRC_RATE,
                              'channels': 1, 'bit_depth': 16, 'frame_size': 0}},
        },
        'payload': {'text': {'encoding': 'utf8', 'compress': 'raw', 'format': 'plain',
                             'status': 2, 'seq': 0,
                             'text': base64.b64encode(text.encode('utf-8')).decode()}},
    }
    last = None
    for _ in range(retries + 1):
        ws = None
        try:
            ws = G.websocket.create_connection(G.WS_URL, header={'x-api-key': KEY},
                                               timeout=30,
                                               sslopt={'cert_reqs': ssl.CERT_NONE})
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
        except RuntimeError:
            raise
        except Exception as e:
            last = e
        finally:
            if ws is not None:
                try:
                    ws.close()
                except Exception:
                    pass
    raise RuntimeError('重试失败: %s' % last)


def main():
    os.makedirs(OUT, exist_ok=True)
    clips = {}
    print('生成 %d 个英文词条（Grant）…' % len(TEXTS))
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = {pool.submit(tts_once, t): k for k, t in TEXTS.items()}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            key_name = futs[fut]
            done += 1
            try:
                pcm24 = fut.result()
            except Exception as e:
                raise SystemExit('%s 生成失败: %s' % (key_name, str(e)[:200]))
            s = array.array('h')
            s.frombytes(G.resample_24k_to_22k(pcm24))
            s = G.normalize(G.trim_silence(s))
            sec = G.write_wav(os.path.join(OUT, key_name + '.wav'), s)
            clips[key_name] = {'file': key_name + '.wav', 'text': TEXTS[key_name],
                               'sec': round(sec, 3), 'source': 'xfyun super-smart-tts',
                               'speaker': VOICE}
            print('  [%02d/%02d] %-10s %-18s %5.3fs' % (done, len(TEXTS), key_name,
                                                        TEXTS[key_name], sec))
    manifest = {
        'voice': 'iFLYTEK 超拟人语音合成（%s，英文片段同一音色）' % VOICE,
        'format': 'WAV 22050 Hz / 16 bit / mono，统一 -22 dBFS RMS',
        'attribution': {
            'name': 'iFLYTEK 超拟人语音合成（%s）' % VOICE,
            'author': '科大讯飞开放平台（超拟人语音合成）',
            'license': '讯飞开放平台服务条款（API 一次性离线生成，运行时不依赖网络）',
            'url': 'https://www.xfyun.cn/doc/spark/super%20smart-tts.html',
        },
        'clips': clips,
    }
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    total = sum(os.path.getsize(os.path.join(OUT, k + '.wav')) for k in clips)
    print('\n完成：%d 个英文 WAV，共 %.1f KB' % (len(clips), total / 1024))


if __name__ == '__main__':
    main()

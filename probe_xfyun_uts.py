# -*- coding: utf-8 -*-
"""讯飞超拟人语音合成（UTS）连通性探测"""
import base64, json, ssl, sys, websocket

KEY = open('.xfyun_api_key.local', encoding='utf-8').read().strip()
URL = 'wss://cbm01.cn-huabei-1.xf-yun.com/v1/private/mcd9m97e6'

def synth(text, vcn='x6_lingxiaoxuan_pro', text_b64=True, app_id=None):
    tval = base64.b64encode(text.encode('utf-8')).decode() if text_b64 else text
    header = {'status': 2}
    if app_id is not None:
        header['app_id'] = app_id
    body = {
        'header': header,
        'parameter': {
            'oral': {'oral_level': 'mid'},
            'tts': {'vcn': vcn, 'speed': 50, 'volume': 50, 'pitch': 50,
                    'bgs': 0, 'reg': 0, 'rdn': 0, 'rhy': 0,
                    'audio': {'encoding': 'raw', 'sample_rate': 24000,
                              'channels': 1, 'bit_depth': 16, 'frame_size': 0}},
        },
        'payload': {'text': {'encoding': 'utf8', 'compress': 'raw', 'format': 'plain',
                             'status': 2, 'seq': 0, 'text': tval}},
    }
    ws = websocket.create_connection(URL, header={'x-api-key': KEY}, timeout=20,
                                     sslopt={'cert_reqs': ssl.CERT_NONE})
    try:
        ws.send(json.dumps(body))
        audio = b''
        while True:
            resp = json.loads(ws.recv())
            hdr = resp.get('header', {})
            if hdr.get('code') != 0:
                return False, f"code={hdr.get('code')} msg={hdr.get('message')}"
            pl = resp.get('payload') or {}
            a = pl.get('audio')
            if a and a.get('audio'):
                audio += base64.b64decode(a['audio'])
            if a and a.get('status') == 2:
                return True, audio
    finally:
        ws.close()

CASES = [
    ('base64 text, no app_id', dict(text_b64=True, app_id=None)),
    ('plain text, no app_id',  dict(text_b64=False, app_id=None)),
    ('base64 text, app_id=""', dict(text_b64=True, app_id='')),
]

for name, kw in CASES:
    try:
        ok, r = synth('一二三', **kw)
        if ok:
            print(f'[{name}] OK, pcm bytes={len(r)} (~{len(r)/48000:.2f}s @24k16bit)')
        else:
            print(f'[{name}] FAIL {r}')
    except Exception as e:
        print(f'[{name}] EXC {type(e).__name__}: {e}')

# -*- coding: utf-8 -*-
"""讯飞 TTS 参数矩阵测试：定位 10165 缺参数原因"""
import base64, json, ssl, websocket

KEY = open('.xfyun_api_key.local', encoding='utf-8').read().strip()
URL = 'wss://tts-api.xfyun.cn/v2/tts'
TEXT_B64 = base64.b64encode('一二三'.encode()).decode()

CASES = {
    'A: aue=raw, auf=audio/L16;rate=16000': {'aue': 'raw', 'auf': 'audio/L16;rate=16000', 'vcn': 'xiaoyan', 'tte': 'UTF8'},
    'B: aue=raw, auf=16k':                  {'aue': 'raw', 'auf': '16k', 'vcn': 'xiaoyan', 'tte': 'UTF8'},
    'C: aue=raw, no auf':                   {'aue': 'raw', 'vcn': 'xiaoyan', 'tte': 'UTF8'},
    'D: aue=lame sfl=1':                    {'aue': 'lame', 'sfl': 1, 'vcn': 'xiaoyan', 'tte': 'UTF8'},
    'E: aue=raw, x4_xiaoyan':               {'aue': 'raw', 'auf': 'audio/L16;rate=16000', 'vcn': 'x4_xiaoyan', 'tte': 'UTF8'},
    'F: D+common(app_id empty)':            None,  # special
}

for name, biz in CASES.items():
    body = {'business': biz, 'data': {'status': 2, 'text': TEXT_B64}}
    if name.startswith('F'):
        body['common'] = {'app_id': ''}
    try:
        ws = websocket.create_connection(URL, header={'x-api-key': KEY}, timeout=15,
                                        sslopt={'cert_reqs': ssl.CERT_NONE})
        ws.send(json.dumps(body))
        got = ''
        for _ in range(30):
            resp = json.loads(ws.recv())
            if resp.get('code') == 0:
                got += base64.b64decode(resp['data']['audio']).hex()[:8]
                if resp['data'].get('status') == 2:
                    print(f'{name}: OK, got audio data')
                    break
            else:
                print(f'{name}: FAIL code={resp["code"]} msg={resp.get("message")}')
                break
        ws.close()
    except Exception as e:
        print(f'{name}: EXC {type(e).__name__} {e}')

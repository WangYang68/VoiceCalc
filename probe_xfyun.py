# -*- coding: utf-8 -*-
"""讯飞 TTS 连通性探测：HTTP POST 与 WebSocket 两种方式都试"""
import base64, json, ssl, sys, urllib.request, urllib.error

KEY = open('.xfyun_api_key.local', encoding='utf-8').read().strip()
URL_HTTP = 'https://tts-api.xfyun.cn/v2/tts'
URL_WS = 'wss://tts-api.xfyun.cn/v2/tts'

TEXT = '一二三'
BODY = {
    # 鉴权方式一（x-api-key）无需 app_id
    'business': {'aue': 'raw', 'auf': 'audio/L16;rate=16000', 'vcn': 'x4_xiaoyan',
                 'speed': 50, 'volume': 50, 'pitch': 50, 'tte': 'UTF8'},
    'data': {'status': 2, 'text': base64.b64encode(TEXT.encode('utf-8')).decode()},
}

def probe_http():
    req = urllib.request.Request(URL_HTTP, data=json.dumps(BODY).encode('utf-8'), method='POST')
    req.add_header('Content-Type', 'application/json')
    req.add_header('x-api-key', KEY)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read()
            print(f'[HTTP] {r.status}, bytes={len(raw)}')
            print('[HTTP head]', raw[:300])
            return True
    except urllib.error.HTTPError as e:
        print(f'[HTTP] HTTP {e.code}: {e.read()[:300]}')
    except Exception as e:
        print('[HTTP] error:', e)
    return False

def probe_ws():
    import websocket
    try:
        ws = websocket.create_connection(
            URL_WS, header={'x-api-key': KEY}, timeout=20,
            sslopt={'cert_reqs': ssl.CERT_NONE})
    except Exception as e:
        print('[WS] handshake error:', type(e).__name__, e)
        return False
    try:
        ws.send(json.dumps(BODY))
        audio = b''
        for _ in range(50):
            resp = json.loads(ws.recv())
            if resp.get('code') != 0:
                print(f"[WS] code={resp['code']} msg={resp.get('message')}")
                return False
            audio += base64.b64decode(resp['data']['audio'])
            if resp['data'].get('status') == 2:
                dur = len(audio) / 32000.0
                print(f'[WS] OK, pcm bytes={len(audio)} (~{dur:.2f}s @16k16bit)')
                return True
        print('[WS] ended without status=2')
        return False
    finally:
        ws.close()

if __name__ == '__main__':
    ok = probe_http()
    if not ok:
        ok = probe_ws()
    sys.exit(0 if ok else 1)

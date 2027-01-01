# -*- coding: utf-8 -*-
"""临时测试：glm-4-flash 中文数字转算式精度（测完可删）
密钥从 .llm_config.local 读取（gitignore，勿提交）"""
import json
import os
import sys
import urllib.request

CONF = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.llm_config.local')
try:
    KEY = json.load(open(CONF, encoding='utf-8'))['api_key']
except Exception:
    sys.exit('未找到 .llm_config.local 或缺少 api_key，无法测试')
URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'

PROMPT = (
    '你是计算器算式转换器。把语音识别文本转换成算式，只输出算式本身，不要解释、不要等号。\n'
    '规则：\n'
    '1. 中文数字必须逐位换算：一百二十=120，二百零五=205，一千零一十=1010，三点五=3.5，十五=15。'
    '整十数按位数组合：一百二十是「一百二十」即1*100+2*10=120，绝不能写成123。\n'
    '2. 运算词：加→+，减→-，乘→*，除以→/，次方→^，开方→sqrt()，阶乘→!。\n'
    '3. 百分比：八百的百分之二十→800*20%。\n'
    '4. 不要计算结果，不要输出单位、标点或任何多余字符。\n'
    '5. 若文本不是数学计算请求，只输出空。\n'
    '示例：\n'
    '一百二十除以四，再减十五 → 120/4-15\n'
    '三乘以七加十二 → 3*7+12\n'
    '八百的百分之二十 → 800*20%\n'
    '一千零一十乘以二 → 1010*2'
)

CASES = [
    ('一百二十除以四，再减十五', '120/4-15'),
    ('二百零五加三百三十', '205+330'),
    ('一千零一十乘以二', '1010*2'),
    ('三乘以七加十二等于多少', '3*7+12'),
    ('2的十次方', '2^10'),
    ('八百的百分之二十', '800*20%'),
    ('三点五乘以二', '3.5*2'),
]


def chat(text):
    body = json.dumps({
        'model': 'glm-4-flash',
        'messages': [
            {'role': 'system', 'content': PROMPT},
            {'role': 'user', 'content': text},
        ],
        'max_tokens': 100,
        'temperature': 0,
    }).encode('utf-8')
    req = urllib.request.Request(URL, data=body, headers={
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + KEY,
    })
    with urllib.request.urlopen(req, timeout=40) as resp:
        data = json.loads(resp.read().decode('utf-8', 'ignore'))
    return str((data.get('choices') or [{}])[0].get('message', {}).get('content', '')).strip()


ok = 0
for text, expect in CASES:
    got = chat(text).strip().rstrip('=').strip()
    mark = 'PASS' if got == expect else 'FAIL'
    if mark == 'PASS':
        ok += 1
    print('%s  %-20s  expect=%-12s got=%s' % (mark, text, expect, got))
print('--- %d/%d' % (ok, len(CASES)))

/* 中文/英文口语算式解析：将语音转写文本转换为安全表达式，不执行任意代码 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VoiceParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CN_DIGITS = Object.freeze({
    '零': 0, '〇': 0, '○': 0, '〇': 0,
    '一': 1, '壹': 1, '二': 2, '贰': 2, '两': 2, '俩': 2,
    '三': 3, '叁': 3, '四': 4, '肆': 4, '五': 5, '伍': 5,
    '六': 6, '陆': 6, '七': 7, '柒': 7, '八': 8, '捌': 8, '九': 9, '玖': 9
  });

  const CN_UNITS = Object.freeze({
    '十': 10, '拾': 10, '百': 100, '佰': 100,
    '千': 1000, '仟': 1000, '万': 10000, '亿': 100000000
  });

  const DIGIT_KEYS = Object.keys(CN_DIGITS);
  const UNIT_KEYS = Object.keys(CN_UNITS);

  const FILLERS = [
    '请帮我算一下', '帮我算一下', '请帮我计算一下', '帮我计算一下',
    '计算一下', '算一下', '请计算', '帮我计算', '请问一下', '请问',
    '告诉我', '结果是多少', '答案是多少', '等于多少', '是多少', '等于几',
    '等于', '结果', '答案', '什么', '啊', '嗯', '呢', '嘛', '那个', '一下', '请', '帮我'
  ].sort((a, b) => b.length - a.length);

  const OPERATORS = [
    { match: '加上', value: '+' }, { match: '加号', value: '+' }, { match: '加', value: '+' },
    { match: '减去', value: '-' }, { match: '减号', value: '-' }, { match: '减', value: '-' },
    { match: '乘以', value: '*' }, { match: '乘号', value: '*' }, { match: '乘', value: '*' },
    { match: '除以', value: '/' }, { match: '除号', value: '/' }, { match: '除', value: '/' },
    { match: '乘方', value: '^' }, { match: '次方', value: '^' }, { match: '的幂', value: '^' }, { match: '幂', value: '^' },
    { match: '平方', literal: '^2' }, { match: '立方', literal: '^3' }, { match: '阶乘', literal: '!' },
    { match: '+', value: '+' }, { match: '＋', value: '+' },
    { match: '-', value: '-' }, { match: '－', value: '-' }, { match: '−', value: '-' },
    { match: '*', value: '*' }, { match: '×', value: '*' }, { match: 'x', value: '*' }, { match: 'X', value: '*' },
    { match: '/', value: '/' }, { match: '÷', value: '/' },
    { match: '^', value: '^' }, { match: '!', literal: '!' }
  ];

  const PREFIX_FUNCS = [
    { match: '算术平方根', name: 'sqrt' }, { match: '开根号', name: 'sqrt' },
    { match: '平方根', name: 'sqrt' }, { match: '根号', name: 'sqrt' },
    { match: '绝对值', name: 'abs' },
    { match: '自然对数', name: 'ln' }, { match: '常用对数', name: 'log' },
    { match: '正弦', name: 'sin' }, { match: '余弦', name: 'cos' }, { match: '正切', name: 'tan' }
  ];

  const COMMANDS = [
    { re: /清空历史|清除历史|删除历史/, command: 'clearHistory' },
    { re: /复制结果|复制答案/, command: 'copy' },
    { re: /播报结果|读出结果|念出结果/, command: 'speak' },
    { re: /停止录音|停止聆听|关闭麦克风|停止识别/, command: 'stopListening' },
    { re: /开始录音|开始聆听|打开麦克风|开始识别/, command: 'startListening' },
    { re: /清空|清除|归零|重置/, command: 'clear' },
    { re: /退格|删除一位|删掉一位|删一个|删掉/, command: 'backspace' }
  ];

  function normalizeFullWidth(text) {
    return String(text == null ? '' : text)
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[．。]/g, '.')
      .replace(/[％]/g, '%')
      .replace(/[＋]/g, '+')
      .replace(/[－−]/g, '-')
      .replace(/[×✕✖]/g, '*')
      .replace(/[÷]/g, '/')
      .replace(/[（]/g, '(')
      .replace(/[）]/g, ')')
      .replace(/[，、；;：:！!？?“”"'~～]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function removeFillers(text) {
    let s = normalizeFullWidth(text);
    for (const word of FILLERS) {
      s = s.split(word).join(' ');
    }
    return s.replace(/\s+/g, ' ').trim();
  }

  function formatRaw(value) {
    if (!Number.isFinite(value)) return '0';
    const clean = Number(value.toPrecision(12));
    return Object.is(clean, -0) ? '0' : String(clean);
  }

  /** 解析一段中文数字（含单位、连读、小数、负号），返回 { value, end } */
  function consumeChineseNumber(s, start) {
    let i = start;
    let sign = 1;
    if (s[i] === '负' || s[i] === '負') { sign = -1; i++; }

    let intStart = i;
    while (i < s.length && (CN_DIGITS[s[i]] !== undefined || CN_UNITS[s[i]] !== undefined)) i++;
    const intSeg = s.slice(intStart, i);
    if (!intSeg) {
      if (s[i] === '半') return { value: sign * 0.5, end: i + 1 };
      return null;
    }

    let integerPart = 0;
    const hasUnit = UNIT_KEYS.some((u) => intSeg.includes(u));
    if (!hasUnit) {
      integerPart = parseInt([...intSeg].map((c) => CN_DIGITS[c]).join(''), 10);
    } else {
      let total = 0;
      let section = 0;
      let digit = 0;
      for (const ch of intSeg) {
        if (CN_DIGITS[ch] !== undefined) {
          digit = CN_DIGITS[ch];
        } else {
          const unit = CN_UNITS[ch];
          if (unit === 10000 || unit === 100000000) {
            section = (section + digit) * unit;
            total += section;
            section = 0;
            digit = 0;
          } else {
            if (digit === 0 && unit === 10) digit = 1; // 十五 -> 15
            section += digit * unit;
            digit = 0;
          }
        }
      }
      integerPart = total + section + digit;
    }

    let fraction = 0;
    if (s[i] === '点') {
      let decStart = i + 1;
      let j = decStart;
      while (j < s.length && (CN_DIGITS[s[j]] !== undefined || /[0-9]/.test(s[j]))) j++;
      if (j > decStart) {
        const digits = [...s.slice(decStart, j)].map((c) => (CN_DIGITS[c] !== undefined ? CN_DIGITS[c] : c)).join('');
        fraction = parseFloat('0.' + digits);
        i = j;
      }
    }

    if (s[i] === '半') {
      fraction += 0.5;
      i++;
    }

    return { value: sign * (integerPart + fraction), end: i };
  }

  function consumeNumberAt(s, start) {
    const ascii = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(s.slice(start));
    if (ascii) return { value: parseFloat(ascii[0]), end: start + ascii[0].length };
    return consumeChineseNumber(s, start);
  }

  function detectCommand(text) {
    const s = normalizeFullWidth(text);
    const hasArithmetic = /(加|减|乘|除|平方|立方|次方|根号|百分|\+|\-|\*|×|÷|\/|\^)/.test(s);
    if (hasArithmetic) return null;
    for (const item of COMMANDS) {
      if (item.re.test(s)) return { kind: 'command', command: item.command, transcript: text };
    }
    return null;
  }

  function assemble(tokens) {
    const parts = [];
    const funcStack = []; // { depth } 记录函数括号开启时的显式括号深度
    let parenDepth = 0;
    let expectOperand = true;
    let operandStart = 0;

    const closeFuncs = (minDepth) => {
      while (funcStack.length && funcStack[funcStack.length - 1].depth >= minDepth) {
        parts.push(')');
        funcStack.pop();
      }
    };

    for (const t of tokens) {
      if (t.kind === 'func') {
        if (!expectOperand) {
          closeFuncs(parenDepth);
          parts.push('*');
        }
        parts.push(t.name + '(');
        funcStack.push({ depth: parenDepth });
        expectOperand = true;
        operandStart = parts.length;
      } else if (t.kind === 'lparen') {
        if (!expectOperand) {
          closeFuncs(parenDepth);
          parts.push('*');
        }
        parts.push('(');
        parenDepth++;
        expectOperand = true;
        operandStart = parts.length;
      } else if (t.kind === 'rparen') {
        if (parenDepth <= 0) continue;
        parenDepth--;
        closeFuncs(parenDepth + 1);
        parts.push(')');
        expectOperand = false;
        operandStart = parts.length;
      } else if (t.kind === 'number') {
        if (!expectOperand) parts.push('*');
        parts.push(t.text);
        expectOperand = false;
      } else if (t.kind === 'op' || t.kind === 'opLiteral') {
        if (t.kind === 'opLiteral') {
          // 平方、立方、阶乘紧贴前一个操作数
          closeFuncs(parenDepth);
          parts.push(t.value);
          expectOperand = false;
        } else if (expectOperand && t.value !== '+' && t.value !== '-') {
          continue;
        } else {
          closeFuncs(parenDepth);
          parts.push(t.value);
          expectOperand = true;
          operandStart = parts.length;
        }
      } else if (t.kind === 'postSqrt') {
        closeFuncs(parenDepth);
        const segment = parts.slice(operandStart).join('');
        if (segment) {
          parts.length = operandStart;
          parts.push('sqrt(' + segment + ')');
          expectOperand = false;
        }
      }
    }

    closeFuncs(0);
    return parts.join('');
  }

  function parseChinese(rawText) {
    const command = detectCommand(rawText);
    if (command) return command;

    let s = removeFillers(rawText);
    const tokens = [];
    let i = 0;
    let bareParenOpen = 0;

    while (i < s.length) {
      const ch = s[i];

      if (ch === '(') { tokens.push({ kind: 'lparen' }); i++; continue; }
      if (ch === ')') { tokens.push({ kind: 'rparen' }); i++; continue; }
      if (/\s/.test(ch)) { i++; continue; }

      if (s.startsWith('百分之', i)) {
        i += 3;
        const num = consumeNumberAt(s, i);
        if (num) {
          tokens.push({ kind: 'number', text: formatRaw(num.value) + '%' });
          i = num.end;
        } else {
          tokens.push({ kind: 'number', text: '0.01' });
        }
        continue;
      }

      if (ch === '的') {
        if (s.startsWith('百分之', i + 1)) {
          tokens.push({ kind: 'op', value: '*' });
          i++;
          continue;
        }
        if (s.startsWith('算术平方根', i + 1)) { tokens.push({ kind: 'postSqrt' }); i += 6; continue; }
        if (s.startsWith('平方根', i + 1)) { tokens.push({ kind: 'postSqrt' }); i += 4; continue; }
        if (s.startsWith('开方', i + 1)) { tokens.push({ kind: 'postSqrt' }); i += 3; continue; }
        if (s.startsWith('平方', i + 1)) { tokens.push({ kind: 'opLiteral', value: '^2' }); i += 3; continue; }
        if (s.startsWith('立方', i + 1)) { tokens.push({ kind: 'opLiteral', value: '^3' }); i += 3; continue; }
        if (s.startsWith('阶乘', i + 1)) { tokens.push({ kind: 'opLiteral', value: '!' }); i += 3; continue; }
        const powMatch = /^([一二两三四五六七八九十百\d]+)次方/.exec(s.slice(i + 1));
        if (powMatch) {
          const exp = consumeNumberAt(powMatch[1], 0);
          if (exp) tokens.push({ kind: 'opLiteral', value: '^' + formatRaw(exp.value) });
          i += 1 + powMatch[0].length;
          continue;
        }
        if (s.startsWith('次方', i + 1)) { tokens.push({ kind: 'op', value: '^' }); i += 3; continue; }
        i++;
        continue;
      }

      if (s.startsWith('左括号', i) || s.startsWith('开括号', i)) { tokens.push({ kind: 'lparen' }); i += 3; continue; }
      if (s.startsWith('右括号', i) || s.startsWith('闭括号', i)) { tokens.push({ kind: 'rparen' }); i += 3; continue; }
      if (s.startsWith('括号', i)) {
        if (bareParenOpen > 0) { tokens.push({ kind: 'rparen' }); bareParenOpen--; }
        else { tokens.push({ kind: 'lparen' }); bareParenOpen++; }
        i += 2;
        continue;
      }

      let matched = false;
      for (const fn of PREFIX_FUNCS) {
        if (s.startsWith(fn.match, i)) {
          tokens.push({ kind: 'func', name: fn.name });
          i += fn.match.length;
          if (s[i] === '下' || s[i] === '号') i++;
          matched = true;
          break;
        }
      }
      if (matched) continue;

      for (const op of OPERATORS) {
        if (s.startsWith(op.match, i)) {
          tokens.push(op.literal ? { kind: 'opLiteral', value: op.literal } : { kind: 'op', value: op.value });
          i += op.match.length;
          matched = true;
          break;
        }
      }
      if (matched) continue;

      const num = consumeNumberAt(s, i);
      if (num && num.end > i) {
        let text = formatRaw(num.value);
        let percent = false;
        if (s[num.end] === '%') {
          text += '%';
          percent = true;
          i = num.end + 1;
        } else if (s.startsWith('percent', num.end)) {
          text += '%';
          percent = true;
          i = num.end + 7;
        } else {
          i = num.end;
        }
        tokens.push({ kind: 'number', text, percent });
        continue;
      }

      i++;
    }

    return { kind: 'expression', expression: assemble(tokens), transcript: rawText };
  }

  const EN_ONES = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19
  };
  const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const EN_SCALES = { hundred: 100, thousand: 1000, million: 1e6, billion: 1e9 };

  function englishWordsToNumbers(s) {
    const words = s.split(/\s+/);
    const out = [];
    let i = 0;
    const isNumWord = (w) => w === 'minus' || w === 'point' ||
      EN_ONES[w] !== undefined || EN_TENS[w] !== undefined || EN_SCALES[w] !== undefined;

    while (i < words.length) {
      if (!isNumWord(words[i])) { out.push(words[i]); i++; continue; }
      const start = i;
      let sign = 1;
      if (words[i] === 'minus') { sign = -1; i++; }
      let total = 0;
      let section = 0;
      let current = 0;
      let decimal = '';
      let inDecimal = false;
      let consumed = false;

      while (i < words.length) {
        const w = words[i];
        if (w === 'point' && !inDecimal) { inDecimal = true; consumed = true; i++; continue; }
        if (inDecimal) {
          const d = EN_ONES[w] !== undefined ? EN_ONES[w] : EN_TENS[w];
          if (d === undefined) break;
          decimal += String(d).padStart(w in EN_TENS ? 2 : 1, '0');
          consumed = true;
          i++;
          continue;
        }
        if (EN_ONES[w] !== undefined) { current += EN_ONES[w]; consumed = true; i++; continue; }
        if (EN_TENS[w] !== undefined) { current += EN_TENS[w]; consumed = true; i++; continue; }
        if (EN_SCALES[w] !== undefined) {
          const scale = EN_SCALES[w];
          if (scale === 100) current = (current || 1) * 100;
          else { section = (section + current) * scale; total += section; section = 0; current = 0; }
          consumed = true;
          i++;
          continue;
        }
        break;
      }

      if (consumed) {
        const value = sign * (total + section + current + (decimal ? parseFloat('0.' + decimal) : 0));
        out.push(formatRaw(value));
      } else {
        out.push(words[start]);
        i = start + 1;
      }
    }
    return out.join(' ');
  }

  function parseEnglish(rawText) {
    const command = detectCommand(rawText);
    if (command) return command;
    let s = String(rawText || '')
      .toLowerCase()
      .replace(/[，。！？]/g, ' ')
      .replace(/\b(what is|how much is|calculate|compute|please|tell me|equals?|is equal to|the result is)\b/g, ' ')
      .replace(/\b(multiplied by|times|multiply|plus|add)\b/g, (m) =>
        /plus|add/.test(m) ? ' + ' : ' * ')
      .replace(/\b(divided by|divide by|over)\b/g, ' / ')
      .replace(/\b(minus|subtract)\b/g, ' - ')
      .replace(/\b(to the power of|raised to|power)\b/g, ' ^ ')
      .replace(/\bsquared\b/g, ' ^ 2 ')
      .replace(/\bcubed\b/g, ' ^ 3 ')
      .replace(/\bsquare root of\b/g, 'sqrt(')
      .replace(/\bpercent of\b/g, '% * ')
      .replace(/\bpercent\b/g, '%')
      .replace(/\s+/g, ' ')
      .trim();
    s = englishWordsToNumbers(s).replace(/\s+/g, ' ').trim();
    // 为 sqrt(9 这类简单形式补全右括号
    s = s.replace(/sqrt\(\s*([0-9.]+%?)(?=\s|$|[+\-*/^)])/g, 'sqrt($1)');
    return { kind: 'expression', expression: s, transcript: rawText };
  }

  function parse(text, lang = 'zh-CN') {
    if (/^en/i.test(lang)) return parseEnglish(text);
    return parseChinese(text);
  }

  return { parse, consumeChineseNumber, removeFillers, normalizeFullWidth };
});

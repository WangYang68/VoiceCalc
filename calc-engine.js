/* 安全算式计算引擎：不依赖 eval / Function，支持四则、括号、乘方、百分比、阶乘、常用函数与常量 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CalcEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PRECISION = 12;

  class CalcError extends Error {
    constructor(message) {
      super(message);
      this.name = 'CalcError';
    }
  }

  const CONSTANTS = Object.freeze({
    'π': Math.PI,
    'pi': Math.PI,
    'e': Math.E,
    'τ': Math.PI * 2,
    'tau': Math.PI * 2
  });

  const FUNCTIONS = Object.freeze({
    sqrt: {
      min: 1, max: 1,
      fn: ([x]) => {
        if (x < 0) throw new CalcError('负数不能开平方');
        return Math.sqrt(x);
      }
    },
    cbrt: { min: 1, max: 1, fn: ([x]) => Math.cbrt(x) },
    abs: { min: 1, max: 1, fn: ([x]) => Math.abs(x) },
    round: { min: 1, max: 1, fn: ([x]) => Math.round(x) },
    floor: { min: 1, max: 1, fn: ([x]) => Math.floor(x) },
    ceil: { min: 1, max: 1, fn: ([x]) => Math.ceil(x) },
    sin: { min: 1, max: 1, fn: ([x]) => Math.sin(x) },
    cos: { min: 1, max: 1, fn: ([x]) => Math.cos(x) },
    tan: { min: 1, max: 1, fn: ([x]) => Math.tan(x) },
    asin: { min: 1, max: 1, fn: ([x]) => Math.asin(x) },
    acos: { min: 1, max: 1, fn: ([x]) => Math.acos(x) },
    atan: { min: 1, max: 1, fn: ([x]) => Math.atan(x) },
    ln: {
      min: 1, max: 1,
      fn: ([x]) => {
        if (x <= 0) throw new CalcError('自然对数的真数必须大于 0');
        return Math.log(x);
      }
    },
    log: {
      min: 1, max: 1,
      fn: ([x]) => {
        if (x <= 0) throw new CalcError('常用对数的真数必须大于 0');
        return Math.log10(x);
      }
    },
    exp: { min: 1, max: 1, fn: ([x]) => Math.exp(x) },
    pow: { min: 2, max: 2, fn: ([a, b]) => Math.pow(a, b) },
    min: { min: 1, max: 8, fn: (args) => Math.min(...args) },
    max: { min: 1, max: 8, fn: (args) => Math.max(...args) }
  });

  function normalize(input) {
    return String(input == null ? '' : input)
      .replace(/[＋]/g, '+')
      .replace(/[－−—–]/g, '-')
      .replace(/[×✕✖·•]/g, '*')
      .replace(/[÷∕]/g, '/')
      .replace(/[（]/g, '(')
      .replace(/[）]/g, ')')
      .replace(/[％]/g, '%')
      .replace(/[，]/g, ',')
      .replace(/[=＝]\s*[?？]?\s*$/, '')
      .trim();
  }

  function cleanNumber(value) {
    if (!Number.isFinite(value)) return value;
    if (Object.is(value, -0) || value === 0) return 0;
    const rounded = Number(value.toPrecision(PRECISION));
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function formatNumber(value, group = true) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
    const n = cleanNumber(value);
    if (n === 0) return '0';
    const abs = Math.abs(n);
    if (abs >= 1e12 || abs < 1e-9) {
      return n.toExponential(6).replace(/\.?0+e/, 'e');
    }
    const str = String(n);
    if (!group) return str;
    const dot = str.indexOf('.');
    let intPart = dot === -1 ? str : str.slice(0, dot);
    const decPart = dot === -1 ? '' : str.slice(dot);
    const sign = intPart.startsWith('-') ? '-' : '';
    if (sign) intPart = intPart.slice(1);
    return sign + intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + decPart;
  }

  function tokenize(input) {
    const s = normalize(input);
    const tokens = [];
    let i = 0;

    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }

      if (/[0-9.]/.test(ch)) {
        const m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
        if (!m) throw new CalcError('数字格式不正确');
        let raw = m[0];
        i += raw.length;
        if ((raw.match(/\./g) || []).length > 1) throw new CalcError('数字格式不正确');
        let percent = false;
        if (s[i] === '%') { percent = true; i++; raw += '%'; }
        tokens.push({ type: 'number', value: parseFloat(m[0]), raw, percent, isConst: false });
        continue;
      }

      if (ch === '√') {
        tokens.push({ type: 'func', value: 'sqrt', raw: '√' });
        i++;
        continue;
      }

      if (/[a-zA-Zπτ]/.test(ch)) {
        const m = /^[a-zA-Zπτ]+/.exec(s.slice(i));
        let word = m[0];
        i += word.length;
        let percent = false;
        if (s[i] === '%') { percent = true; i++; }
        const lower = word.toLowerCase();
        if (CONSTANTS[word] !== undefined) {
          tokens.push({ type: 'number', value: CONSTANTS[word], raw: word + (percent ? '%' : ''), percent, isConst: true });
        } else if (FUNCTIONS[lower]) {
          if (percent) throw new CalcError('函数后不能使用百分号：' + word);
          tokens.push({ type: 'func', value: lower, raw: word });
        } else {
          throw new CalcError('无法识别的符号：' + word);
        }
        continue;
      }

      if ('+-*/^!'.includes(ch)) {
        tokens.push({ type: 'op', value: ch, raw: ch });
        i++;
        continue;
      }
      if (ch === '(') { tokens.push({ type: 'lparen', raw: '(' }); i++; continue; }
      if (ch === ')') { tokens.push({ type: 'rparen', raw: ')' }); i++; continue; }
      if (ch === ',') { tokens.push({ type: 'comma', raw: ',' }); i++; continue; }
      if (ch === '%') { tokens.push({ type: 'postop', value: '%', raw: '%' }); i++; continue; }

      throw new CalcError('不支持的字符：' + ch);
    }

    return insertImplicitMultiply(tokens);
  }

  function insertImplicitMultiply(tokens) {
    const out = [];
    const endsOperand = (t) => t && (t.type === 'number' || t.type === 'rparen' || t.type === 'postop' ||
      (t.type === 'op' && t.value === '!'));
    const startsOperand = (t) => t && (t.type === 'number' || t.type === 'func' || t.type === 'lparen');

    for (const t of tokens) {
      const prev = out[out.length - 1];
      if (prev && endsOperand(prev) && startsOperand(t)) {
        out.push({ type: 'op', value: '*', raw: '*', implicit: true });
      }
      out.push(t);
    }
    return out;
  }

  function divide(a, b) {
    if (b === 0) throw new CalcError('除数不能为零');
    return a / b;
  }

  function factorial(n) {
    if (!Number.isInteger(n) || n < 0) throw new CalcError('阶乘仅支持非负整数');
    if (n > 170) throw new CalcError('阶乘数值过大');
    let result = 1;
    for (let k = 2; k <= n; k++) result *= k;
    return result;
  }

  function parseTokens(tokens) {
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    function parseExpression() {
      let left = parseTerm();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = next().value;
        const right = parseTerm();
        // 计算器百分比语义：200 + 20% = 200 + 200×20%，200 - 20% = 200 - 200×20%
        if (right.barePercent !== null) {
          const delta = left.value * right.barePercent;
          left = { value: op === '+' ? left.value + delta : left.value - delta, barePercent: null };
        } else {
          left = { value: op === '+' ? left.value + right.value : left.value - right.value, barePercent: null };
        }
      }
      return left;
    }

    function parseTerm() {
      let node = parseUnary();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
        const op = next().value;
        const right = parseUnary();
        node = { value: op === '*' ? node.value * right.value : divide(node.value, right.value), barePercent: null };
      }
      return node;
    }

    function parseUnary() {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
        next();
        const operand = parseUnary();
        return {
          value: t.value === '-' ? -operand.value : operand.value,
          barePercent: operand.barePercent === null ? null : (t.value === '-' ? -operand.barePercent : operand.barePercent)
        };
      }
      return parsePower();
    }

    function parsePower() {
      const base = parsePostfix();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        next();
        const exponent = parseUnary();
        return { value: Math.pow(base.value, exponent.value), barePercent: null };
      }
      return base;
    }

    function parsePostfix() {
      let node = parsePrimary();
      while (peek() && (peek().type === 'postop' || (peek().type === 'op' && peek().value === '!'))) {
        const t = next();
        if (t.type === 'postop' && t.value === '%') {
          node = {
            value: node.value / 100,
            barePercent: node.barePercent === null ? null : node.barePercent / 100
          };
        } else {
          node = { value: factorial(node.value), barePercent: null };
        }
      }
      return node;
    }

    function parsePrimary() {
      const t = peek();
      if (!t) throw new CalcError('算式不完整，缺少数字');

      if (t.type === 'number') {
        next();
        const val = t.percent ? t.value / 100 : t.value;
        return { value: val, barePercent: t.percent ? val : null };
      }

      if (t.type === 'func') {
        next();
        const spec = FUNCTIONS[t.value];
        let argNodes;
        if (peek() && peek().type === 'lparen') {
          next();
          argNodes = [parseExpression()];
          while (peek() && peek().type === 'comma') {
            next();
            argNodes.push(parseExpression());
          }
          if (!peek() || peek().type !== 'rparen') throw new CalcError('函数括号未闭合');
          next();
        } else {
          argNodes = [parseUnary()];
        }
        const args = argNodes.map((n) => n.value);
        if (args.length < spec.min || args.length > spec.max) {
          throw new CalcError(t.value + ' 需要 ' + spec.min + (spec.max === spec.min ? '' : '~' + spec.max) + ' 个参数');
        }
        return { value: spec.fn(args), barePercent: null };
      }

      if (t.type === 'lparen') {
        next();
        const inner = parseExpression();
        if (!peek() || peek().type !== 'rparen') throw new CalcError('括号未闭合');
        next();
        return { value: inner.value, barePercent: null };
      }

      if (t.type === 'rparen') throw new CalcError('多余的右括号');
      throw new CalcError('此处缺少数字或左括号');
    }

    const result = parseExpression();
    if (pos < tokens.length) throw new CalcError('算式末尾有多余内容：' + tokens[pos].raw);
    if (Number.isNaN(result.value)) throw new CalcError('无法得到实数结果');
    if (!Number.isFinite(result.value)) throw new CalcError('结果超出可计算范围');
    return cleanNumber(result.value);
  }

  function evaluate(input) {
    const expression = normalize(input);
    if (!expression) return { ok: false, error: '请输入算式', expression: '' };
    try {
      const tokens = tokenize(expression);
      if (!tokens.length) return { ok: false, error: '请输入算式', expression };
      const value = parseTokens(tokens);
      return {
        ok: true,
        value,
        raw: String(value),
        formatted: formatNumber(value),
        expression
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof CalcError ? err.message : '算式无法解析，请检查输入',
        expression
      };
    }
  }

  return { evaluate, normalize, tokenize, formatNumber, cleanNumber, CalcError };
});

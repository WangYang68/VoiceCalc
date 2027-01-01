/* 根目录静态中文语音包播放器：按片段拼接 WAV，支持按键、算式过程与结果播报 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VoicePack = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BASE = 'voice-pack/';
  /* 多音色支持：目录名 -> 展示名；默认聆飞逸；'en' 为英文 Grant 包 */
  const VOICES = {
    lfx: '聆飞逸（男声）',
    lxx: '聆小璇（女声）',
    lyz: '聆玉昭（知性女声）',
    lxt: '聆小糖（活泼女声）',
    en: 'Grant（English 男声）',
    enl: 'Lila（English 女声）'
  };
  const VOICE_KEY = 'voicecalc.voice';
  let voiceId = (function () {
    let id = 'lfx';
    try { id = localStorage.getItem(VOICE_KEY) || 'lfx'; } catch (_) {}
    return VOICES[id] ? id : 'lfx';
  })();
  let zhStash = isEnId(voiceId) ? 'lfx' : voiceId;
  function isEnId(id) { return /^en/.test(String(id)); }
  const isEn = function () { return isEnId(voiceId); };
  const UNIT_AT = [null, 'ten', 'hundred', 'thousand'];
  const GROUP_UNITS = [null, 'wan', 'yi'];
  const KEY_TEXT = {
    d0: '零', d1: '一', d2: '二', d3: '三', d4: '四',
    d5: '五', d6: '六', d7: '七', d8: '八', d9: '九',
    point: '点', minus: '负', ten: '十', hundred: '百',
    thousand: '千', wan: '万', yi: '亿', percent: '百分之',
    de: '的', plus: '加', minus_op: '减', times: '乘', divide: '除以',
    equals: '等于', lparen: '括号', rparen: '括号',
    power: '次方', sqrt: '根号', pi: '圆周率', factorial: '阶乘',
    pct: '百分比', clear: '清除', back: '退格', sign: '变号',
    result_is: '结果是', tts_on: '语音播报已开启',
    tts_off: '语音播报已关闭', cleared: '已清空',
    copied: '已复制结果', error: '算式有误'
  };
  /* 英文片段文案（voice-pack/en/ 由 Grant 音色生成） */
  const EN_TEXT = {
    d0: 'zero', d1: 'one', d2: 'two', d3: 'three', d4: 'four',
    d5: 'five', d6: 'six', d7: 'seven', d8: 'eight', d9: 'nine',
    point: 'point', plus: 'plus', minus_op: 'minus', minus: 'negative',
    ten: 'ten', hundred: 'hundred', thousand: 'thousand',
    million: 'million', billion: 'billion', de: '', wan: '', yi: '',
    e11: 'eleven', e12: 'twelve', e13: 'thirteen', e14: 'fourteen', e15: 'fifteen',
    e16: 'sixteen', e17: 'seventeen', e18: 'eighteen', e19: 'nineteen',
    t20: 'twenty', t30: 'thirty', t40: 'forty', t50: 'fifty',
    t60: 'sixty', t70: 'seventy', t80: 'eighty', t90: 'ninety',
    percent: 'percent', pct: 'percent', times: 'times', divide: 'divided by',
    equals: 'equals', lparen: 'open parenthesis', rparen: 'close parenthesis',
    power: 'to the power of', sqrt: 'square root of', pi: 'pi', factorial: 'factorial',
    clear: 'clear', back: 'delete', sign: 'negate',
    result_is: 'the result is', tts_on: 'voice enabled', tts_off: 'voice disabled',
    cleared: 'cleared', copied: 'copied', error: 'invalid expression'
  };

  const bufferCache = new Map();
  let audioCtx = null;
  let currentToken = 0;
  let queue = [];
  let draining = false;
  let queueGeneration = 0;

  function getContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function keyToUrl(key) {
    return BASE + voiceId + '/' + key + '.wav';
  }

  /** 切换音色：清空已缓存片段，返回切换后的音色 id */
  function setVoice(id) {
    if (!VOICES[id]) return voiceId;
    if (isEnId(id)) {
      if (!isEnId(voiceId)) zhStash = voiceId;
    } else {
      zhStash = id;
    }
    if (id === voiceId) return voiceId;
    voiceId = id;
    bufferCache.clear();
    try { localStorage.setItem(VOICE_KEY, id); } catch (_) {}
    return voiceId;
  }

  function getVoice() { return voiceId; }

  function listVoices() {
    return Object.keys(VOICES).map(function (id) { return { id: id, name: VOICES[id] }; });
  }

  /** 按识别语言自动切换语音包：英文用 Grant，中文恢复上次中文音色 */
  function setLang(lang) {
    const target = /^en/i.test(String(lang)) ? 'en' : (zhStash || 'lfx');
    if (target !== voiceId) setVoice(target);
    return voiceId;
  }

  async function loadBuffer(ctx, key) {
    if (bufferCache.has(key)) return bufferCache.get(key);
    const res = await fetch(keyToUrl(key));
    if (!res.ok) throw new Error('voice clip missing: ' + key);
    const data = await res.arrayBuffer();
    const buf = await ctx.decodeAudioData(data);
    bufferCache.set(key, buf);
    return buf;
  }

  function groupToKeys(group, allowLeadingSkip) {
    const keys = [];
    let zeroPending = false;
    let hasHigher = false; // 组内十位之前是否已有非零数字（百位及以上）
    for (let i = 0; i < group.length; i++) {
      const d = Number(group[i]);
      if (!Number.isInteger(d) || d < 0 || d > 9) continue;
      if (d === 0) { zeroPending = true; continue; }
      if (zeroPending && keys.length) keys.push('d0');
      zeroPending = false;
      const unit = UNIT_AT[group.length - 1 - i];
      // 十位的「一」只在整串数字的领头位置省略：15 -> 十五；
      // 有百/千/万在前必须读出：110 -> 一百一十，111 -> 一百一十一，215 -> 二百一十五
      if (!(d === 1 && unit === 'ten' && !hasHigher && allowLeadingSkip)) keys.push('d' + d);
      if (unit) keys.push(unit);
      hasHigher = true;
    }
    return keys;
  }

  /** 英文数字转片段：千分位进位（hundred/thousand/million/billion） */
  function numberToEnKeys(raw) {
    let s = String(raw == null ? '' : raw).trim().replace(/[,，\s]/g, '');
    if (!s) return [];
    const keys = [];
    if (s[0] === '-' || s[0] === '−') { keys.push('minus'); s = s.slice(1); }
    else if (s[0] === '+') s = s.slice(1);
    if (/e/i.test(s)) {
      const n = Number(s);
      if (!Number.isFinite(n)) return [];
      s = n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 12 });
    }
    if (!/^\d+(\.\d+)?$/.test(s)) return [];
    const [intPart, decPart] = s.split('.');
    const groups = [];
    for (let end = intPart.length; end > 0; end -= 3) {
      groups.unshift(intPart.slice(Math.max(0, end - 3), end));
    }
    const SCALE_BY_REMAINING = { 1: 'thousand', 2: 'million', 3: 'billion' };
    let started = false;
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      const h = g.length === 3 ? Number(g[0]) : 0;
      const rest = g.length === 3 ? Number(g.slice(1)) : Number(g);
      const gKeys = [];
      if (h >= 1 && h <= 9) gKeys.push('d' + h, 'hundred');
      if (rest >= 1 && rest <= 99) {
        if (rest < 10) gKeys.push('d' + rest);
        else if (rest === 10) gKeys.push('ten');
        else if (rest < 20) gKeys.push('e' + rest);
        else {
          gKeys.push('t' + Math.floor(rest / 10) * 10);
          if (rest % 10) gKeys.push('d' + (rest % 10));
        }
      }
      if (!gKeys.length) {
        if (started && groups.slice(gi + 1).some((x) => Number(x) > 0)) keys.push('d0');
        continue;
      }
      keys.push(...gKeys);
      const remaining = groups.length - 1 - gi;
      if (remaining > 0) keys.push(SCALE_BY_REMAINING[Math.min(remaining, 3)]);
      started = true;
    }
    if (!started) keys.push('d0');
    if (decPart) {
      keys.push('point');
      for (const ch of decPart) keys.push('d' + ch);
    }
    return keys;
  }

  /** 将数值字符串转换为语音片段序列（按当前语言自动分流） */
  function numberToKeys(raw) {
    if (isEn()) return numberToEnKeys(raw);
    let s = String(raw == null ? '' : raw).trim().replace(/[,，\s]/g, '');
    if (!s) return [];
    const keys = [];
    if (s[0] === '-' || s[0] === '−') { keys.push('minus'); s = s.slice(1); }
    else if (s[0] === '+') s = s.slice(1);

    // 科学计数法先展开为普通数字字符串
    if (/e/i.test(s)) {
      const n = Number(s);
      if (!Number.isFinite(n)) return [];
      s = n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 12 });
    }
    if (!/^\d+(\.\d+)?$/.test(s)) return [];

    const [intPart, decPart] = s.split('.');
    const groups = [];
    for (let end = intPart.length; end > 0; end -= 4) {
      groups.unshift(intPart.slice(Math.max(0, end - 4), end));
    }
    let started = false;
    const total = groups.length;
    for (let gi = 0; gi < total; gi++) {
      const g = groups[gi];
      const gKeys = groupToKeys(g, !started);
      if (!gKeys.length) continue;
      if (started && /^0+/.test(g)) keys.push('d0');
      keys.push(...gKeys);
      const remaining = total - 1 - gi;
      const unit = GROUP_UNITS[remaining] || (remaining > 0 ? GROUP_UNITS[2] : null);
      if (unit) keys.push(unit);
      started = true;
    }
    if (!started) keys.push('d0');

    if (decPart) {
      keys.push('point');
      for (const ch of decPart) keys.push('d' + ch);
    }
    return keys;
  }

  /** 单个按键对应的语音片段；'-' 在计算/按键时一律读「减」 */
  function keyToClips(key, options) {
    const k = String(key == null ? '' : key);
    const unary = !!(options && options.unary);
    if (/^[0-9]$/.test(k)) return ['d' + k];
    if (k === '.') return ['point'];
    if (k === '+') return ['plus'];
    if (k === '-') return ['minus_op'];
    if (k === '*') return ['times'];
    if (k === '/') return ['divide'];
    if (k === '=') return ['equals'];
    if (k === '(') return ['lparen'];
    if (k === ')') return ['rparen'];
    if (k === '%') return ['pct'];
    if (k === '^') return ['power'];
    if (k === '!') return ['factorial'];
    if (k === 'π' || k === 'pi') return ['pi'];
    if (k === 'sqrt(' || k === '√') return ['sqrt'];
    if (k === 'AC') return ['clear'];
    if (k === 'BACK') return ['back'];
    if (k === 'SIGN') return ['sign'];
    return [];
  }

  /** 完整算式转换为语音片段（如 123+456 -> 一百二十三 加 四百五十六） */
  function expressionToKeys(raw) {
    const s = String(raw == null ? '' : raw).replace(/\s+/g, '');
    if (!s) return [];
    const keys = [];
    const parenTypes = [];
    let i = 0;
    let unary = true;

    while (i < s.length) {
      const ch = s[i];
      if (/[0-9.]/.test(ch)) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        let num = s.slice(i, j);
        const trailingDot = num.endsWith('.');
        if (trailingDot) num = num.replace(/\.+$/, '');
        if (!num) {
          keys.push('point');
        } else if (s[j] === '%') {
          // 数字后的百分号读作「百分之二十」
          keys.push('percent', ...numberToKeys(num));
          j++;
        } else {
          keys.push(...numberToKeys(num));
          if (trailingDot) keys.push('point');
        }
        i = j;
        unary = false;
        continue;
      }
      if (ch === '-' && unary) {
        // 算式中的负号也读「减」，只有结果数值的负号读「负」（见 numberToKeys）
        keys.push('minus_op');
        i++;
        continue;
      }
      if (ch === '^') {
        // 5^2 -> 五的二次方
        keys.push('de');
        i++;
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        if (j > i) {
          keys.push(...expressionToKeys(s.slice(i, j)));
          i = j;
        }
        keys.push('power');
        unary = true;
        continue;
      }
      if (ch === '!') {
        keys.push('de', 'factorial');
        i++;
        unary = false;
        continue;
      }
      if (s.startsWith('sqrt(', i) || ch === '√') {
        keys.push('sqrt');
        parenTypes.push('sqrt');
        i += ch === '√' ? 1 : 5;
        unary = true;
        continue;
      }
      if (ch === ')') {
        const type = parenTypes.pop();
        if (type !== 'sqrt') keys.push('rparen');
        i++;
        unary = false;
        continue;
      }
      if (ch === '(') parenTypes.push('normal');
      const op = keyToClips(ch);
      if (op.length) {
        keys.push(...op);
        i++;
        unary = ch !== ')' && ch !== '%' && ch !== '!' && ch !== 'π';
        continue;
      }
      // 跳过未配置中文片段的函数名（sin/log/abs 等），保留参数朗读
      if (/[a-zA-Zπτ]/.test(ch)) {
        const m = /^[a-zA-Zπτ]+/.exec(s.slice(i));
        if (m[0] === 'pi' || m[0] === 'π') keys.push('pi');
        i += m[0].length;
        unary = false;
        continue;
      }
      i++;
    }
    return keys;
  }

  function keysToText(keys) {
    const map = isEn() ? EN_TEXT : KEY_TEXT;
    return (keys || []).map((k) => map[k] || '').join('');
  }

  function expressionToText(raw) {
    return keysToText(expressionToKeys(raw));
  }

  function playWithAudio(keys, token) {
    return new Promise((resolve, reject) => {
      let idx = 0;
      const next = () => {
        if (token !== currentToken) return resolve(false);
        if (idx >= keys.length) return resolve(true);
        const audio = new Audio(keyToUrl(keys[idx++]));
        audio.onended = next;
        audio.onerror = () => reject(new Error('voice clip load failed'));
        const p = audio.play();
        if (p && p.catch) p.catch(reject);
      };
      next();
    });
  }

  function playSequence(keys, token) {
    return new Promise((resolve, reject) => {
      if (token !== currentToken) return resolve(false);
      if (!keys.length) return resolve(true);
      const ctx = getContext();
      if (!ctx) {
        playWithAudio(keys, token).then(resolve, reject);
        return;
      }
      Promise.all(keys.map((key) => loadBuffer(ctx, key)))
        .then((buffers) => {
          if (token !== currentToken) return resolve(false);
          let at = ctx.currentTime + 0.015;
          for (const buf of buffers) {
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            src.start(at);
            at += buf.duration + 0.012;
          }
          resolve(true);
        })
        .catch(() => {
          if (token !== currentToken) return resolve(false);
          playWithAudio(keys, token).then(resolve, reject);
        });
    });
  }

  /** 英文模式下剔除无对应片段的连接键（de/wan/yi 仅用于中文读法） */
  function sanitizeKeys(list) {
    const arr = (Array.isArray(list) ? list : []).filter(Boolean);
    if (!isEn()) return arr;
    const drop = { de: 1, wan: 1, yi: 1 };
    return arr.filter((k) => !drop[k]);
  }

  /** 立即播报并打断当前语音（用于结果 / 算式过程） */
  async function play(keys) {
    const list = sanitizeKeys(keys);
    if (!list.length) return false;
    queue = [];
    queueGeneration++;
    draining = false;
    const token = ++currentToken;
    return playSequence(list, token);
  }

  /** 队列播报，快速连按不丢片段（用于按键反馈） */
  function enqueue(keys) {
    const list = sanitizeKeys(keys);
    if (!list.length) return;
    queue.push(...list);
    if (draining) return;
    draining = true;
    const gen = ++queueGeneration;
    const token = ++currentToken;
    (async () => {
      while (gen === queueGeneration && queue.length) {
        const batch = queue.splice(0, queue.length);
        try {
          await playSequence(batch, token);
        } catch (_) {
          break;
        }
      }
      if (gen === queueGeneration) draining = false;
    })();
  }

  function stop() {
    currentToken++;
    queue = [];
    queueGeneration++;
    draining = false;
    if (audioCtx) {
      try { audioCtx.close(); } catch (_) {}
      audioCtx = null;
    }
  }

  function speakResult(raw) {
    return play(['result_is', ...numberToKeys(raw)]);
  }

  return {
    play, enqueue, stop, speakResult,
    numberToKeys, keyToClips, expressionToKeys, expressionToText, keysToText,
    keyToUrl, getContext, setVoice, getVoice, listVoices, setLang
  };
});

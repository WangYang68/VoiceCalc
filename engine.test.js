const assert = require('node:assert/strict');
const Engine = require('./calc-engine.js');
const Voice = require('./voice-parser.js');

let passed = 0;
let failed = 0;

function check(label, actual, expected, tolerance = 1e-9) {
  try {
    if (typeof expected === 'number') {
      assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: 期望 ${expected}，实际 ${actual}`);
    } else {
      assert.deepEqual(actual, expected);
    }
    passed++;
  } catch (err) {
    failed++;
    console.error('FAIL', label, '-', err.message);
  }
}

console.log('--- 计算引擎 ---');
const directCases = [
  ['2+3*4', 14],
  ['(2+3)*4', 20],
  ['2^3^2', 512],
  ['-2^2', -4],
  ['(-2)^2', 4],
  ['200+20%', 240],
  ['200-20%', 160],
  ['20%*800', 160],
  ['100%', 1],
  ['sqrt(16)', 4],
  ['5!', 120],
  ['0.1+0.2', 0.3],
  ['2(3+4)', 14],
  ['(1+2)(3+4)', 21],
  ['2π', Math.PI * 2],
  ['sin(0)', 0],
  ['min(3,1,2)', 1],
  ['1.5e2+50', 200]
];
for (const [expr, expected] of directCases) {
  const res = Engine.evaluate(expr);
  check(`eval ${expr}`, res.ok ? res.value : `ERROR: ${res.error}`, expected);
}

const errorCases = ['1/0', 'sqrt(-1)', '2+', '(1+2', 'abc', 'ln(0)', '(-1)!'];
for (const expr of errorCases) {
  const res = Engine.evaluate(expr);
  check(`error ${expr}`, res.ok, false);
}

console.log('--- 中文语音解析 ---');
const voiceCases = [
  ['一百二十三加四百五十六', '123+456', 579],
  ['三点一四乘以五的平方', '3.14*5^2', 78.5],
  ['八百的百分之二十是多少', '800*20%', 160],
  ['百分之二十乘以八百', '20%*800', 160],
  ['二百加百分之二十', '200+20%', 240],
  ['根号一百四十四加十二', 'sqrt(144)+12', 24],
  ['括号一加二括号乘以三', '(1+2)*3', 9],
  ['一千二百三十四减五百六十七', '1234-567', 667],
  ['负五加八', '-5+8', 3],
  ['二点五除以零点五', '2.5/0.5', 5],
  ['二的三次方', '2^3', 8],
  ['十的阶乘', '10!', 3628800],
  ['一百的百分之二十五', '100*25%', 25],
  ['左括号十二加八右括号除以四', '(12+8)/4', 5],
  ['零点一加零点二', '0.1+0.2', 0.3],
  ['三百万加五十万', '3000000+500000', 3500000],
  ['两亿加三万', '200000000+30000', 200030000],
  ['十五乘十六', '15*16', 240],
  ['五平方加三', '5^2+3', 28],
  ['根号括号九加七括号', 'sqrt((9+7))', 4],
  ['请帮我算一下一加一等于多少', '1+1', 2],
  ['绝对值负七加二', 'abs(-7)+2', 9]
];
for (const [text, expectedExpr, expectedVal] of voiceCases) {
  const p = Voice.parse(text, 'zh-CN');
  check(`parse "${text}"`, [p.kind, p.expression], ['expression', expectedExpr]);
  const res = Engine.evaluate(p.expression);
  check(`eval "${text}"`, res.ok ? res.value : `ERROR: ${res.error}`, expectedVal);
}

console.log('--- 语音指令 ---');
const commandCases = [
  ['清空', 'clear'],
  ['归零', 'clear'],
  ['退格', 'backspace'],
  ['复制结果', 'copy'],
  ['清空历史', 'clearHistory'],
  ['开始录音', 'startListening']
];
for (const [text, expected] of commandCases) {
  check(`cmd "${text}"`, Voice.parse(text).command, expected);
}

console.log('--- 英文语音 ---');
const enCases = [
  ['what is twenty plus five', '20+5', 25],
  ['20 percent of 800', '20% * 800', 160],
  ['square root of 81 plus 1', 'sqrt(81)+1', 10]
];
for (const [text, expectedExpr, expectedVal] of enCases) {
  const p = Voice.parse(text, 'en-US');
  check(`en parse "${text}"`, p.expression.replace(/\s+/g, ''), expectedExpr.replace(/\s+/g, ''));
  const res = Engine.evaluate(p.expression);
  check(`en eval "${text}"`, res.ok ? res.value : `ERROR: ${res.error}`, expectedVal);
}

console.log('--- 数字语音读法（voice-pack） ---');
const T9 = {ten: '十', hundred: '百', thousand: '千', wan: '万', yi: '亿', d0: '零', d1: '一',
  d2: '二', d3: '三', d4: '四', d5: '五', d6: '六', d7: '七', d8: '八', d9: '九'};
const numReadingCases = [
  ['0', '零'], ['10', '十'], ['11', '十一'], ['15', '十五'], ['20', '二十'],
  ['100', '一百'], ['101', '一百零一'], ['105', '一百零五'], ['110', '一百一十'],
  ['111', '一百一十一'], ['215', '二百一十五'], ['1000', '一千'], ['1011', '一千零一十一'],
  ['1100', '一千一百'], ['1110', '一千一百一十'], ['11111', '一万一千一百一十一'],
  ['31511', '三万一千五百一十一'], ['100000', '十万'], ['150000', '十五万'],
  ['10015', '一万零一十五']
];
if (typeof require !== 'undefined' && (() => { try { require.resolve('./voice-pack.js'); return true; } catch (_) { return false; } })()) {
  const VP = require('./voice-pack.js');
  for (const [n, expected] of numReadingCases) {
    check(`num ${n}`, VP.numberToKeys(n).map((k) => T9[k] || '').join(''), expected);
  }
}

console.log(`\n结果: ${passed} 通过, ${failed} 失败`);
process.exit(failed ? 1 : 0);

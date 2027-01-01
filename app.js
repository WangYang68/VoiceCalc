(function () {
  'use strict';

  const Engine = window.CalcEngine;
  const Voice = window.VoiceParser;
  const $ = (id) => document.getElementById(id);

  const KEYS = {
    history: 'voicecalc.history.v1',
    settings: 'voicecalc.settings.v1'
  };

  /* ---------------- 国际化字典 ---------------- */
  const I18N = {
    'zh-CN': {
      title: '声算 · 在线语音计算器',
      tagline: '说出口算，即刻得到结果',
      langTitle: '语音识别语言', langLabel: '识别语言',
      voiceTitle: '播报音色（讯飞超拟人）', voiceLabel: '音色',
      optZh: '中文（普通话）', optEn: 'English (US)',
      soundTitle: '按键提示音（播报关闭时生效）', sound: '音效',
      keySpeakTitle: '按下按键时朗读数字与运算符', keySpeak: '按键语音',
      speakTitle: '朗读计算过程与结果', announce: '播报',
      autoTitle: '页面加载后自动联网识别，静默或网络中断后自动重试', auto: '自动识别',
      autoOn: '已开启自动识别（联网）', autoOff: '已关闭自动识别',
      autoFatal: '自动识别已停止：',
      hotkeyTitle: '配置快捷键（当前支持：语音识别）', hotkeyBtn: '快捷键',
      hotkeyConfigTitle: '快捷键配置', hotkeyListenLabel: '语音识别',
      hotkeyCaptureHint: '点击此处，然后按下快捷键',
      hotkeyNote: '点击输入框后按下组合键（如 Alt+V、F2）完成录制；「清除」后仅能通过话筒按钮启动识别。后续会在此增加更多可配置快捷键。',
      hkSave: '保存', hkClear: '清除',
      hotkeyNone: '未设置', hotkeySaved: '快捷键已保存', hotkeyCleared: '快捷键已清除',
      hotkeyCaptureOn: '正在录制，请按下快捷键…',
      configBtn: '识别配置', configTitle: '语音识别配置',
      asrGuide: '<strong>接入讯飞语音听写（免费，每天 500 次，国内网络直连可用）</strong><ol><li>打开 <a href="https://console.xfyun.cn/services/iat" target="_blank" rel="noopener">讯飞控制台 · 语音听写</a>，确认服务已开通</li><li>到 <a href="https://console.xfyun.cn/app/myapp" target="_blank" rel="noopener">我的应用</a> 页面复制应用的 <strong>APPID、APIKey、APISecret</strong> 三个值</li><li>粘贴到下方输入框，点击「保存并测试」，连接成功后即可使用</li></ol><p class="guide-note">配置保存在本机服务端（<code>.xfyun_asr.local</code>），不会上传。配置后：浏览器联网识别不可用（如无代理）时自动改走本地讯飞识别；内置浏览器不支持识别时同样可用。需保持 <code>python tts_server.py</code> 运行。</p>',
      asrSave: '保存并测试', close: '关闭',
      asrNotConfigured: '当前未配置本地讯飞识别。优先使用浏览器联网识别；失败且已配置时自动切换本地讯飞识别。',
      asrConfigured: '已配置本地讯飞识别（每天免费 500 次）。浏览器联网识别失败时自动切换，无需代理。',
      asrStatusOk: '✓ 连接成功，语音识别可用',
      asrSending: '识别中…',
      asrSwitched: '浏览器联网识别不可用，已自动切换本地讯飞识别',
      recCancelled: '已取消本次语音输入',
      asrServerDown: '本地语音服务未运行：请先在项目目录执行 python tts_server.py，再打开此配置。',
      asrFillAll: '请填写 APPID、APIKey、APISecret 三项',
      asrEngineLabel: '识别引擎',
      engineIat: '讯飞听写（经典）',
      engineIatLlm: '语音听写大模型版（更准，需单独开通）',
      engineSf: 'SiliconFlow SenseVoice（免费）',
      sfKeyLabel: 'SiliconFlow API Key',
      sfFillKey: '请填写 SiliconFlow API Key（pk- 开头）',
      llmGuide: '<strong>大模型算式解析（可选）：识别文本先经大模型转成标准算式再计算，口误、口语化表达容错更强</strong><p class="guide-note">填入任意一个 OpenAI 兼容接口（星火 / 豆包 / DeepSeek / 通义 / OpenAI 等）：<code>https://api.deepseek.com/v1</code> 等形式。三项都留空则不启用，识别结果直接走本地解析器。</p>',
      llmBaseUrlLabel: 'Base URL',
      llmModelLabel: '模型名',
      llmFillAll: '大模型三项需全部填写，或全部留空（不启用）',
      themeTitle: '切换深浅主题', themeToLight: '浅色', themeToDark: '深色',
      on: '开', off: '关',
      statusReady: '语音就绪',
      hintLabel: '提示',
      hintText: '点击下方麦克风，试试说「一百二十三加四百五十六」',
      micHint: '点击开始语音输入 · 快捷键 Alt + M',
      manualPh: '也可直接输入算式，如 128×0.85+36',
      calc: '计算',
      sciOpen: '展开科学按键 ▾', sciClose: '收起科学按键 ▴',
      examplesTitle: '试试这样说', examplesSub: '点击自动计算',
      historyTitle: '历史记录', clearHistory: '清空',
      historyEmpty: '暂无记录，完成一次计算后会自动保存在本机',
      helpTitle: '支持的说法',
      help1: '<strong>四则运算</strong>：一百二十三加四百五十六、二点五除以零点五',
      help2: '<strong>百分比</strong>：八百的百分之二十、二百加百分之二十',
      help3: '<strong>幂与开方</strong>：五的平方、二的三次方、根号一百四十四',
      help4: '<strong>括号与指令</strong>：括号一加二括号乘以三、清空、退格、复制结果',
      help5: '<strong>全程语音</strong>：按键即时朗读数字与运算符，提交时朗读「等于 结果」；默认调用根目录 <code>voice-pack/</code> 统一 WAV 语音包（讯飞超拟人音色，可切换），无需系统 TTS，运行 <code>tts_server.py</code> 可启用整句自然合成',
      privacy2: '语音素材：4 套音色各 40 个片段，全部由讯飞超拟人语音合成离线生成（聆飞逸 / 聆小璇 / 聆玉昭 / 聆小糖，22050 Hz WAV、统一响度），详见 <code>voice-pack/&lt;音色&gt;/manifest.json</code>。',
      examples: [
        '一百二十三加四百五十六',
        '八百的百分之二十是多少',
        '三点一四乘以五的平方',
        '根号一百四十四加十二',
        '括号一加二括号乘以三',
        '二百加百分之二十'
      ],
      clearedTip: '已清空，可以说「一百二十三加四百五十六」',
      noExpr: '没有识别到算式，请再说一次',
      incomplete: '（算式未完整，请补充数字）',
      waitForMore: '等待补充算式',
      labelRecResult: '识别结果', labelVoice: '语音识别', labelCalcResult: '计算结果',
      labelCommand: '语音指令', labelInterim: '实时识别', labelRecFail: '识别失败',
      labelDemo: '示例演示', labelTextExpr: '文字算式',
      cleared: '已清空', copied: '已复制结果', copiedToast: '已复制结果：',
      copyFail: '复制失败，请手动选中结果复制',
      invalidExpr: '算式有误',
      speaking: '正在播报…', speakingResult: '正在播报结果…', calcDone: '计算完成',
      speakFail: '播报失败', speakFailToast: '语音播报失败，请检查浏览器音频设置',
      speakUnavailable: '语音播报不可用', audioFailToast: '当前浏览器无法播放语音，请检查音频设备',
      resultIs: '结果是',
      listening: '正在聆听，请说出算式…',
      recFail: '语音识别失败，请重试',
      retrying: '自动重试中',
      recUnsupported: '当前环境不支持语音识别，请使用文字或键盘输入',
      recStarting: '语音识别正在启动，请稍候再试',
      histCleared: '历史记录已清空',
      titleRecalc: '点击重新计算', titleDelete: '删除此条', titleDeleteAria: '删除此条记录',
      spokenTag: ' · 语音',
      switched: '已切换中文识别，试试说「八百的百分之二十」',
      voiceSwitched: '已切换音色：',
      keySpeakOn: '已开启按键语音', keySpeakOff: '已关闭按键语音（恢复按键提示音）',
      announceOn: '已开启语音播报（含计算过程）', announceOff: '已关闭语音播报',
      announceOnPhrase: '语音播报已开启',
      stopListenAria: '停止语音输入', startListenAria: '开始语音输入',
      bannerNoSupport: '当前浏览器不支持语音识别（Web Speech API），建议使用 Chrome 或 Edge；计算器仍可通过文字输入、示例和键盘正常使用。',
      bannerInsecure: '语音识别需要 HTTPS 或 localhost 安全环境；当前页面仅可使用文字输入和键盘。',
      micHintNoSupport: '语音识别不可用 · 请使用文字或键盘输入',
      micHintInsecure: '需 HTTPS 环境启用语音 · 可使用文字输入',
      errors: {
        'not-allowed': '麦克风权限被拒绝，请在浏览器地址栏允许麦克风访问',
        'service-not-allowed': '浏览器禁止了语音服务，请检查站点权限设置',
        'no-speech': '未检测到语音，请靠近麦克风后重试',
        'audio-capture': '未检测到可用麦克风，请检查设备连接',
        'network': '语音识别服务网络异常，请检查网络或改用文字输入',
        'language-not-supported': '当前浏览器不支持所选识别语言'
      }
    },
    'en-US': {
      title: 'VoiceCalc · Online Voice Calculator',
      tagline: 'Speak a calculation, get the result instantly',
      langTitle: 'Speech recognition language', langLabel: 'Language',
      voiceTitle: 'Voice (iFlytek super-human TTS)', voiceLabel: 'Voice',
      optZh: '中文（普通话）', optEn: 'English (US)',
      soundTitle: 'Key click sound (used when announce is off)', sound: 'Sound',
      keySpeakTitle: 'Read digits and operators as keys are pressed', keySpeak: 'Key voice',
      speakTitle: 'Read calculation results aloud', announce: 'Announce',
      autoTitle: 'Start online recognition on load; retry automatically after silence or network loss', auto: 'Auto',
      autoOn: 'Auto recognition enabled (online)', autoOff: 'Auto recognition disabled',
      autoFatal: 'Auto recognition stopped: ',
      hotkeyTitle: 'Configure shortcuts (currently: voice recognition)', hotkeyBtn: 'Hotkey',
      hotkeyConfigTitle: 'Hotkey settings', hotkeyListenLabel: 'Voice recognition',
      hotkeyCaptureHint: 'Click here, then press the shortcut',
      hotkeyNote: 'Click the input box and press a key combo (e.g. Alt+V, F2) to record it; "Clear" removes the shortcut (mic button still works). More configurable shortcuts will be added here later.',
      hkSave: 'Save', hkClear: 'Clear',
      hotkeyNone: 'Not set', hotkeySaved: 'Hotkey saved', hotkeyCleared: 'Hotkey cleared',
      hotkeyCaptureOn: 'Recording… press the shortcut now',
      configBtn: 'ASR Setup', configTitle: 'Speech recognition setup',
      asrGuide: '<strong>Connect iFlytek speech dictation (free, 500 calls/day, works in mainland China without a proxy)</strong><ol><li>Open the <a href="https://console.xfyun.cn/services/iat" target="_blank" rel="noopener">iFlytek console · Speech dictation</a> and make sure the service is enabled</li><li>On the <a href="https://console.xfyun.cn/app/myapp" target="_blank" rel="noopener">My apps</a> page, copy the app\'s <strong>APPID, APIKey and APISecret</strong></li><li>Paste them below and click "Save &amp; test". Once connected, recognition is ready</li></ol><p class="guide-note">The configuration is stored on the local server (<code>.xfyun_asr.local</code>) and never uploaded. After setup: if browser online recognition fails (e.g. no proxy), it automatically switches to the local iFlytek engine. Keep <code>python tts_server.py</code> running.</p>',
      asrSave: 'Save &amp; test', close: 'Close',
      asrNotConfigured: 'Local iFlytek recognition is not configured yet. Browser online recognition is used first; when it fails and iFlytek is configured, it switches automatically.',
      asrConfigured: 'Local iFlytek recognition is configured (free, 500 calls/day). It takes over automatically when browser online recognition fails — no proxy needed.',
      asrStatusOk: '✓ Connected. Speech recognition is ready',
      asrSending: 'Recognizing…',
      asrSwitched: 'Browser online recognition unavailable. Switched to local iFlytek recognition',
      recCancelled: 'Voice input cancelled',
      asrServerDown: 'Local voice server is not running. Start it with "python tts_server.py" first, then open this setup.',
      asrFillAll: 'Please fill in APPID, APIKey and APISecret',
      asrEngineLabel: 'ASR engine',
      engineIat: 'iFlytek classic dictation',
      engineIatLlm: 'LLM dictation V2.0 (more accurate, separate activation)',
      engineSf: 'SiliconFlow SenseVoice (free)',
      sfKeyLabel: 'SiliconFlow API Key',
      sfFillKey: 'Please fill in the SiliconFlow API Key (starts with pk-)',
      llmGuide: '<strong>LLM expression parsing (optional): recognized text is converted to a standard expression by an LLM first — more tolerant of slips and colloquial speech</strong><p class="guide-note">Fill in any OpenAI-compatible API (Spark / Doubao / DeepSeek / Qwen / OpenAI etc.), e.g. <code>https://api.deepseek.com/v1</code>. Leave all three fields empty to disable; results then go straight to the local parser.</p>',
      llmBaseUrlLabel: 'Base URL',
      llmModelLabel: 'Model',
      llmFillAll: 'Fill all three LLM fields, or leave all empty to disable',
      themeTitle: 'Toggle dark / light theme', themeToLight: 'Light', themeToDark: 'Dark',
      on: 'On', off: 'Off',
      statusReady: 'Voice ready',
      hintLabel: 'Tip',
      hintText: 'Tap the microphone below, try saying "one hundred twenty three plus four hundred fifty six"',
      micHint: 'Click to start voice input · Shortcut Alt + M',
      manualPh: 'Or type an expression, e.g. 128*0.85+36',
      calc: 'Calculate',
      sciOpen: 'Show scientific keys ▾', sciClose: 'Hide scientific keys ▴',
      examplesTitle: 'Try saying', examplesSub: 'Click to calculate',
      historyTitle: 'History', clearHistory: 'Clear',
      historyEmpty: 'No records yet. Calculations are saved locally automatically',
      helpTitle: 'Supported phrases',
      help1: '<strong>Basic operations</strong>: one hundred twenty three plus four hundred fifty six, two point five divided by zero point five',
      help2: '<strong>Percentage</strong>: twenty percent of eight hundred, two hundred plus twenty percent',
      help3: '<strong>Power &amp; root</strong>: five squared, two cubed, square root of one hundred forty four',
      help4: '<strong>Parentheses &amp; commands</strong>: clear, backspace, copy result',
      help5: '<strong>Full voice</strong>: keys are read aloud as you press them and the result is announced on submit; uses the offline <code>voice-pack/</code> WAV clips (iFlytek super-human voices, switchable) with no system TTS needed. Run <code>tts_server.py</code> to enable whole-sentence synthesis.',
      privacy2: 'Voice assets: 4 voice sets × 40 clips, generated offline with iFlytek super-human speech synthesis (Ling Feiyi / Ling Xiaoxuan / Ling Yuzhao / Ling Xiaotang, 22050 Hz WAV, unified loudness). See <code>voice-pack/&lt;voice&gt;/manifest.json</code>.',
      examples: [
        'one hundred twenty three plus four hundred fifty six',
        'twenty percent of eight hundred',
        'three point one four times five squared',
        'square root of one hundred forty four plus twelve',
        'one thousand two hundred thirty four minus five hundred',
        'fifteen divided by zero point five'
      ],
      clearedTip: 'Cleared. Try saying "one hundred twenty three plus four hundred fifty six"',
      noExpr: 'No expression recognized, please try again',
      incomplete: ' (expression incomplete, add more digits)',
      waitForMore: 'Waiting for the rest of the expression',
      labelRecResult: 'Recognition', labelVoice: 'Voice input', labelCalcResult: 'Result',
      labelCommand: 'Voice command', labelInterim: 'Listening', labelRecFail: 'Recognition failed',
      labelDemo: 'Demo', labelTextExpr: 'Typed expression',
      cleared: 'Cleared', copied: 'Result copied', copiedToast: 'Result copied: ',
      copyFail: 'Copy failed, please select the result manually',
      invalidExpr: 'Invalid expression',
      speaking: 'Speaking…', speakingResult: 'Speaking result…', calcDone: 'Done',
      speakFail: 'Speech failed', speakFailToast: 'Speech playback failed. Check your browser audio settings',
      speakUnavailable: 'Speech unavailable', audioFailToast: 'This browser cannot play audio. Check your audio devices',
      resultIs: 'The result is ',
      listening: 'Listening… speak your calculation',
      recFail: 'Speech recognition failed, please retry',
      retrying: 'Auto-retrying',
      recUnsupported: 'Speech recognition is not supported here. Use typing or the keyboard instead',
      recStarting: 'Speech recognition is starting, please wait and retry',
      histCleared: 'History cleared',
      titleRecalc: 'Click to recalculate', titleDelete: 'Delete this entry', titleDeleteAria: 'Delete this entry',
      spokenTag: ' · voice',
      switched: 'Switched to English. Try "twenty percent of eight hundred"',
      voiceSwitched: 'Voice switched: ',
      keySpeakOn: 'Key voice enabled', keySpeakOff: 'Key voice disabled (key click sound restored)',
      announceOn: 'Speech announcement enabled', announceOff: 'Speech announcement disabled',
      announceOnPhrase: 'Voice enabled',
      stopListenAria: 'Stop voice input', startListenAria: 'Start voice input',
      bannerNoSupport: 'This browser does not support speech recognition (Web Speech API). Chrome or Edge is recommended; the calculator still works via typing, examples and the keyboard.',
      bannerInsecure: 'Speech recognition requires HTTPS or localhost. Only typing and the keyboard are available on this page.',
      micHintNoSupport: 'Speech recognition unavailable · Use typing or the keyboard',
      micHintInsecure: 'HTTPS required for speech · Typing available',
      errors: {
        'not-allowed': 'Microphone access denied. Allow microphone access in the browser address bar',
        'service-not-allowed': 'Speech service blocked by the browser. Check site permissions',
        'no-speech': 'No speech detected. Move closer to the microphone and retry',
        'audio-capture': 'No microphone found. Check your device connection',
        'network': 'Speech recognition network error. Check the connection or type instead',
        'language-not-supported': 'The selected recognition language is not supported by this browser'
      }
    }
  };

  /* 音色展示名（按界面语言显示） */
  const VOICE_DISPLAY = {
    'zh-CN': {
      lfx: '聆飞逸（男声）', lxx: '聆小璇（女声）', lyz: '聆玉昭（知性女声）',
      lxt: '聆小糖（活泼女声）', en: 'Grant（English 男声）', enl: 'Lila（English 女声）'
    },
    'en-US': {
      lfx: 'Ling Feiyi (male)', lxx: 'Ling Xiaoxuan (female)', lyz: 'Ling Yuzhao (female)',
      lxt: 'Ling Xiaotang (female)', en: 'Grant (English male)', enl: 'Lila (English female)'
    }
  };

  const state = {
    expression: '',
    result: '0',
    lastRaw: null,
    justCalculated: false,
    listening: false,
    hadError: false,
    recognition: null,
    autoListen: false, // 自动识别开关已移除，改为快捷键手动触发
    manualStop: false,
    autoFatal: false,
    hotkeyListen: 'Alt+M', // 语音识别快捷键（可在「快捷键」配置中修改）
    recMode: 'auto', // auto: 浏览器联网识别优先 / server: 本地讯飞听写
    asrAvailable: false,
    asrBase: '',
    lang: 'zh-CN',
    sound: true,
    speakResult: true,
    speakKeys: true,
    theme: 'dark',
    history: []
  };

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  /** 这些错误重试也无意义（权限/设备/语言不支持），触发后停止自动识别 */
  const FATAL_REC_ERRORS = ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'];
  let audioCtx = null;
  let toastTimer = null;
  let speechToken = 0;
  let activeUtterance = null;
  let keySpeakActive = false;
  let compatMode = 'none'; // none / nosupport / insecure

  function t(key) {
    const dict = I18N[state.lang] || I18N['zh-CN'];
    const v = dict[key];
    return v != null ? v : (I18N['zh-CN'][key] != null ? I18N['zh-CN'][key] : key);
  }

  function q(text) {
    return state.lang === 'en-US' ? '"' + text + '"' : '「' + text + '」';
  }

  /** 将 data-i18n 标记的静态文案切换为当前语言 */
  function applyI18n() {
    document.documentElement.lang = state.lang;
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.innerHTML = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
      el.placeholder = t(el.dataset.i18nPh);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      el.title = t(el.dataset.i18nTitle);
    });
    const row = $('sciRow');
    $('sciToggle').textContent = row.hidden ? t('sciOpen') : t('sciClose');
    // 兼容模式下麦克风提示随语言切换刷新
    if (compatMode === 'nosupport') $('micHint').textContent = t('micHintNoSupport');
    else if (compatMode === 'insecure') $('micHint').textContent = t('micHintInsecure');
  }

  /** 重置状态行与提示文案（初始加载 / 切换语言后） */
  function resetHints() {
    if (!state.listening) setStatus(t('statusReady'), 'idle');
    setTranscript(t('hintLabel'), t('hintText'));
  }

  function loadStorage() {
    try {
      const settings = JSON.parse(localStorage.getItem(KEYS.settings) || '{}');
      state.lang = settings.lang === 'en-US' ? 'en-US' : 'zh-CN';
      // 自动识别开关已移除，改为快捷键手动触发
      state.autoListen = false;
      try { state.recMode = localStorage.getItem('voicecalc.recmode') === 'server' ? 'server' : 'auto'; } catch (_) {}
      state.sound = settings.sound !== false;
      state.speakResult = settings.speakResult !== false;
      // 按键语音随「播报」开关联动，不再单独配置
      state.speakKeys = state.speakResult;
      state.hotkeyListen = typeof settings.hotkeyListen === 'string' ? settings.hotkeyListen : 'Alt+M';
      state.theme = settings.theme === 'light' ? 'light' : 'dark';
      const history = JSON.parse(localStorage.getItem(KEYS.history) || '[]');
      state.history = Array.isArray(history) ? history.slice(0, 50) : [];
    } catch (_) {
      // 隐私模式或存储不可用时静默降级
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(KEYS.settings, JSON.stringify({
        lang: state.lang, sound: state.sound,
        speakResult: state.speakResult, hotkeyListen: state.hotkeyListen, theme: state.theme
      }));
    } catch (_) {}
  }

  function saveHistory() {
    try {
      localStorage.setItem(KEYS.history, JSON.stringify(state.history.slice(0, 50)));
    } catch (_) {}
  }

  function pretty(expr) {
    return String(expr || '').replace(/\*/g, '×').replace(/\//g, '÷');
  }

  function beep(type = 'tap') {
    if (!state.sound) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = audioCtx || new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const freq = { start: 660, done: 880, error: 240, tap: 520 }[type] || 520;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.045, audioCtx.currentTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.11);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.12);
    } catch (_) {}
  }

  function toast(message, duration = 2600) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), duration);
  }

  function setStatus(text, mode = 'idle') {
    $('statusText').textContent = text;
    const panel = $('calcPanel');
    panel.classList.toggle('is-listening', mode === 'listening');
    panel.classList.toggle('is-error', mode === 'error');
    const btn = $('micButton');
    btn.setAttribute('aria-pressed', mode === 'listening' ? 'true' : 'false');
    btn.setAttribute('aria-label', mode === 'listening' ? t('stopListenAria') : t('startListenAria'));
  }

  function setTranscript(label, text) {
    $('transcriptLabel').textContent = label;
    $('transcriptText').textContent = text;
  }

  function setDisplay(expression, result, error) {
    const exprEl = $('expressionDisplay');
    const resEl = $('resultDisplay');
    const errEl = $('errorDisplay');

    exprEl.textContent = expression ? pretty(expression) : (result || '0');
    const shown = result === '' || result == null ? '0' : String(result);
    resEl.textContent = shown;
    resEl.classList.toggle('is-long', shown.length > 12 && shown.length <= 18);
    resEl.classList.toggle('is-xlong', shown.length > 18);
    if (error) {
      errEl.textContent = error;
      errEl.hidden = false;
    } else {
      errEl.textContent = '';
      errEl.hidden = true;
    }
  }

  function livePreview(expr) {
    if (!expr || /[+\-*/^(,!%]$/.test(expr)) return '';
    const res = Engine.evaluate(expr);
    if (!res.ok) return '';
    if (!/[+\-*/^%!√π]/.test(expr)) return '';
    return res.formatted;
  }

  function clearAll() {
    state.expression = '';
    state.result = '0';
    state.lastRaw = null;
    state.justCalculated = false;
    $('manualInput').value = '';
    ++speechToken;
    stopActiveAudio();
    setDisplay('', '0');
    setTranscript(t('hintLabel'), t('clearedTip'));
    setStatus(t('statusReady'), 'idle');
  }

  function backspace() {
    state.expression = state.expression.slice(0, -1);
    state.justCalculated = false;
    setDisplay(state.expression, livePreview(state.expression));
  }

  function addHistory(expression, result, raw, spoken) {
    state.history.unshift({
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      expression,
      result,
      raw,
      spoken: spoken || '',
      time: new Date().toLocaleTimeString(state.lang, { hour: '2-digit', minute: '2-digit' })
    });
    state.history = state.history.slice(0, 50);
    saveHistory();
    renderHistory();
  }

  function submitExpression(expression, spoken) {
    const expr = String(expression || '').trim();
    if (!expr) {
      setTranscript(t('hintLabel'), t('noExpr'));
      return;
    }
    if (/[+\-*/^(,]$/.test(expr)) {
      setDisplay(expr, '');
      setTranscript(t('labelRecResult'), `${spoken ? q(spoken) + ' → ' : ''}${expr}${t('incomplete')}`);
      setStatus(t('waitForMore'), 'error');
      return;
    }

    const res = Engine.evaluate(expr);
    if (!res.ok) {
      setDisplay(expr, '', res.error);
      setTranscript(t('labelRecResult'), `${spoken ? q(spoken) + ' → ' : ''}${expr}`);
      setStatus(res.error, 'error');
      beep('error');
      if (state.speakResult) speakPhrase('error', t('invalidExpr'));
      return;
    }

    state.expression = expr;
    state.result = res.formatted;
    state.lastRaw = res.value;
    state.justCalculated = true;
    $('manualInput').value = expr;
    setDisplay(expr, res.formatted);
    setStatus(t('calcDone'), 'idle');
    setTranscript(spoken ? t('labelVoice') : t('labelCalcResult'),
      spoken ? `${q(spoken)} → ${expr} = ${res.formatted}` : `${expr} = ${res.formatted}`);
    addHistory(expr, res.formatted, res.raw, spoken || '');
    if (!state.speakResult) beep('done');
    speakProcess(expr, res.formatted);
  }

  let localTtsBase = undefined; // undefined 未探测 / null 不可用 / string 服务地址
  let activeAudio = null;

  function stopActiveAudio() {
    keySpeakActive = false;
    if (activeAudio) {
      try { activeAudio.pause(); activeAudio.src = ''; } catch (_) {}
      activeAudio = null;
    }
    try { if (window.VoicePack) window.VoicePack.stop(); } catch (_) {}
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (_) {}
  }

  async function detectLocalTts() {
    if (localTtsBase !== undefined) return localTtsBase;
    const bases = [];
    if (location.protocol === 'http:') {
      bases.push(location.origin);
      if (location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') {
        bases.push('http://127.0.0.1:8766');
      }
    }
    for (const base of bases) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 450);
        const res = await fetch(base + '/api/tts?text=', { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.ok) { localTtsBase = base; return base; }
      } catch (_) {}
    }
    localTtsBase = null;
    return null;
  }

  function playWavUrl(url, token) {
    return new Promise((resolve, reject) => {
      if (token !== speechToken) return resolve(false);
      const audio = new Audio(url);
      activeAudio = audio;
      audio.onended = () => {
        if (activeAudio === audio) activeAudio = null;
        resolve(true);
      };
      audio.onerror = () => {
        if (activeAudio === audio) activeAudio = null;
        reject(new Error('local tts failed'));
      };
      const p = audio.play();
      if (p && p.catch) p.catch(reject);
    });
  }

  function browserSpeak(content, token) {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return false;
    const syn = window.speechSynthesis;
    try { syn.cancel(); syn.resume(); } catch (_) {}
    const u = new SpeechSynthesisUtterance(content);
    u.lang = state.lang;
    u.rate = 1.02;
    const voices = syn.getVoices() || [];
    const primary = state.lang.split('-')[0].toLowerCase();
    const voice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(primary))
      || voices.find((v) => v.default);
    if (voice) u.voice = voice;
    activeUtterance = u;
    u.onend = () => {
      activeUtterance = null;
      if (token === speechToken && !state.listening) setStatus(t('statusReady'), 'idle');
    };
    u.onerror = (e) => {
      activeUtterance = null;
      if (token !== speechToken || !e.error || e.error === 'canceled' || e.error === 'interrupted') return;
      setStatus(t('speakFail'), 'error');
      toast(t('speakFailToast'), 4000);
    };
    syn.speak(u);
    setTimeout(() => { try { syn.resume(); } catch (_) {} }, 30);
    return true;
  }

  /** 优先顺序：静态语音包（统一音色，保证同一个人）→ 本地 TTS 服务兜底 → 浏览器内置 TTS */
  async function speak(options = {}) {
    if (!state.speakResult && !options.force) return;
    let keys = Array.isArray(options.keys) ? options.keys : null;
    let content = options.content || '';
    if (options.result != null) {
      const resultRaw = String(options.result).replace(/,/g, '');
      keys = ['result_is', ...(window.VoicePack ? window.VoicePack.numberToKeys(resultRaw) : [])];
      content = t('resultIs') + resultRaw;
    } else if (!keys && options.phraseKey) {
      keys = [options.phraseKey];
      content = options.phraseText || options.phraseKey;
    }
    if (!keys && !content) return;

    const token = ++speechToken;
    stopActiveAudio();
    // 在用户手势链路中提前解锁 Web Audio
    try { if (window.VoicePack) window.VoicePack.getContext(); } catch (_) {}
    if (!options.silentStatus) setStatus(options.statusText || t('speaking'), 'idle');

    const finish = () => {
      if (token === speechToken && !state.listening && !options.silentStatus) {
        setStatus(t('calcDone'), 'idle');
      }
    };

    // 1. 根目录静态语音包（离线 WAV 片段拼接，音色统一，中文/英文均支持）
    if (window.VoicePack && keys && keys.length) {
      try {
        const ok = await window.VoicePack.play(keys);
        if (token !== speechToken) return;
        if (ok) {
          finish();
          return;
        }
      } catch (_) {}
    }

    // 2. 本地 TTS 服务兜底（整句合成，仅中文；音色为系统 Huihui，与语音包不同人）
    if (!/^en/i.test(state.lang) && content && !options.preferPack) {
      const base = await detectLocalTts();
      if (token !== speechToken) return;
      if (base) {
        try {
          await playWavUrl(base + '/api/tts?text=' + encodeURIComponent(content), token);
          finish();
          return;
        } catch (_) {
          localTtsBase = null;
        }
      }
    }

    // 3. 浏览器内置语音合成兜底
    if (token === speechToken && (!content || !browserSpeak(content, token))) {
      if (!options.silentStatus) {
        setStatus(t('speakUnavailable'), 'error');
        toast(t('audioFailToast'), 4000);
      }
    }
  }

  function speakResult(text, force = false) {
    if (!state.speakResult && !force) return;
    speak({ result: text, force });
  }

  /** 结果播报：只朗读「等于 结果」 */
  function speakProcess(expression, result) {
    if (!state.speakResult) return;
    const VP = window.VoicePack;
    if (/^en/i.test(state.lang)) {
      if (VP) {
        const keys = ['equals', ...VP.numberToKeys(String(result).replace(/,/g, ''))];
        speak({ keys, content: VP.keysToText(keys), force: true, statusText: t('speakingResult') });
        return;
      }
      speak({ content: `equals ${String(result).replace(/,/g, '')}`, force: true });
      return;
    }
    if (!VP) { speakResult(result); return; }
    const resultKeys = VP.numberToKeys(String(result).replace(/,/g, ''));
    const keys = ['equals', ...resultKeys];
    if (!keys.length) { speakResult(result); return; }
    speak({ keys, content: VP.keysToText(keys), force: true, statusText: t('speakingResult') });
  }

  function speakPhrase(key, text) {
    speak({ keys: [key], content: text, force: true, silentStatus: true });
  }

  /** 按键即时反馈：用队列拼接 WAV，连按不丢失（中文/英文语音包均支持） */
  function speakKeyFeedback(key, unary) {
    if (!state.speakResult || !state.speakKeys) return false;
    const VP = window.VoicePack;
    if (!VP) return false;
    const clips = VP.keyToClips(key, { unary });
    if (!clips.length) return false;
    try { VP.getContext(); } catch (_) {}
    if (!keySpeakActive) {
      ++speechToken;
      stopActiveAudio();
      keySpeakActive = true;
    }
    VP.enqueue(clips);
    return true;
  }

  function speakKeyOrBeep(key, unary) {
    if (!speakKeyFeedback(key, unary)) beep('tap');
  }

  function initSpeech() {
    // 首次用户手势解锁音频上下文 / 浏览器 TTS
    const unlock = () => {
      try { if (window.VoicePack) window.VoicePack.getContext(); } catch (_) {}
      try {
        if ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window) {
          window.speechSynthesis.resume();
          const primer = new SpeechSynthesisUtterance('');
          primer.volume = 0;
          window.speechSynthesis.speak(primer);
        }
      } catch (_) {}
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('keydown', unlock, true);
    };
    document.addEventListener('pointerdown', unlock, true);
    document.addEventListener('keydown', unlock, true);
  }

  async function copyResult() {
    const text = state.lastRaw != null ? String(state.lastRaw) : state.result;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast(t('copiedToast') + text);
      beep('done');
      if (state.speakResult) speakPhrase('copied', t('copied'));
    } catch (_) {
      toast(t('copyFail'));
    }
  }

  function handleVoiceText(text) {
    const raw = String(text || '').trim();
    if (!raw) return;
    const parsed = Voice.parse(raw, state.lang);

    if (parsed.kind === 'command') {
      setTranscript(t('labelCommand'), raw);
      switch (parsed.command) {
        case 'clear': clearAll(); toast(t('cleared')); if (state.speakResult) speakPhrase('cleared', t('cleared')); break;
        case 'backspace': backspace(); break;
        case 'copy': copyResult(); break;
        case 'speak': speak({ result: state.result, force: true }); break;
        case 'clearHistory': clearHistory(); break;
        case 'startListening': startListening(); break;
        case 'stopListening': stopListening(); break;
      }
      return;
    }

    setTranscript(t('labelVoice'), `${q(raw)} → ${parsed.expression}`);
    submitExpression(parsed.expression, raw);
  }

  /* ---------------- 本地讯飞听写（服务器 ASR） ---------------- */
  let asrStream = null;
  let asrRecorder = null;
  let asrChunks = [];
  let asrCancelled = false; // 话筒按钮取消：丢弃本次录音，不送识别
  let asrSource = null;
  let asrAnalyserRAF = 0;
  let asrAudioCtx = null;
  let asrSpeaking = false;
  let asrLastSound = 0;
  let asrStartedAt = 0;

  /** 探测本地服务的 ASR 配置状态 */
  async function probeAsrService() {
    state.asrAvailable = false;
    const base = await detectLocalTts();
    if (!base) return null;
    try {
      const res = await fetch(base + '/api/asr/status', { cache: 'no-store' });
      const j = await res.json();
      state.asrAvailable = !!j.configured;
      state.asrEngine = ['iat', 'iat_llm', 'sf'].includes(j.engine) ? j.engine : 'iat';
      state.llmEnabled = !!j.llm;
      state.asrBase = base;
    } catch (_) {}
    return state.asrBase;
  }

  /** 记录一次识别失败（去重提示 + 计数供退避） */
  function noteRecFailure(key, detail) {
    state.hadError = true;
    if (key === state.lastRecError) state.recFailStreak = (state.recFailStreak || 0) + 1;
    else { state.lastRecError = key; state.recFailStreak = 1; }
    const message = (t('errors') || {})[key] || detail || t('recFail');
    const retrying = state.autoListen && !FATAL_REC_ERRORS.includes(key);
    setStatus(retrying && state.recFailStreak > 1
      ? `${message} · ${t('retrying')}(${state.recFailStreak})`
      : message, 'error');
    setTranscript(t('labelRecFail'), message);
    if (state.recFailStreak === 1) { toast(message); beep('error'); }
  }

  /** 本地讯飞识别：录音 → /api/asr → 文本 → 交给解析器 */
  async function startServerAsr() {
    if (state.listening) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      toast(t('recUnsupported'));
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true }
      });
    } catch (err) {
      const mapped = err && (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError')
        ? 'audio-capture' : 'not-allowed';
      state.autoFatal = true;
      if (state.autoListen) {
        state.autoListen = false;
        saveSettings();
        applySettings();
      }
      noteRecFailure(mapped);
      toast(t('autoFatal') + ((t('errors') || {})[mapped] || ''));
      return;
    }
    asrStream = stream;
    asrChunks = [];
    state.listening = true;
    state.hadError = false;
    state.recFailStreak = 0;
    state.lastRecError = null;
    setStatus(t('listening'), 'listening');
    beep('start');
    asrRecorder = new MediaRecorder(stream);
    asrRecorder.ondataavailable = (e) => { if (e.data && e.data.size) asrChunks.push(e.data); };
    asrRecorder.onstop = onAsrRecordingStop;
    asrRecorder.start(250);
    startAsrSilenceMonitor(stream);
  }

  /** 静音监测：开口后停顿 1.6s 或总时长 15s 自动结束录音并送识别 */
  function startAsrSilenceMonitor(stream) {
    try {
      asrAudioCtx = asrAudioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (asrAudioCtx.state === 'suspended') asrAudioCtx.resume();
      asrSource = asrAudioCtx.createMediaStreamSource(stream);
      const analyser = asrAudioCtx.createAnalyser();
      analyser.fftSize = 512;
      asrSource.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      asrSpeaking = false;
      asrLastSound = performance.now();
      asrStartedAt = performance.now();
      const tick = () => {
        if (!asrRecorder || asrRecorder.state === 'inactive') return;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        if (Math.sqrt(sum / buf.length) > 0.02) {
          asrSpeaking = true;
          asrLastSound = performance.now();
        }
        const now = performance.now();
        if ((asrSpeaking && now - asrLastSound > 1600) || now - asrStartedAt > 15000) {
          stopServerAsr();
          return;
        }
        asrAnalyserRAF = requestAnimationFrame(tick);
      };
      asrAnalyserRAF = requestAnimationFrame(tick);
    } catch (_) {}
  }

  function stopServerAsr() {
    cancelAnimationFrame(asrAnalyserRAF);
    try { if (asrSource) asrSource.disconnect(); } catch (_) {}
    try { if (asrRecorder && asrRecorder.state !== 'inactive') asrRecorder.stop(); } catch (_) {}
  }

  async function onAsrRecordingStop() {
    const cancelled = asrCancelled;
    asrCancelled = false;
    state.listening = false;
    try { if (asrStream) asrStream.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
    if (cancelled) {
      asrChunks = [];
      setStatus(t('statusReady'), 'idle');
      // 话筒手动取消不重启；切语言等自动取消场景由自动识别接管重启
      if (state.autoListen && !state.manualStop) scheduleServerAsrRestart();
      else toast(t('recCancelled'));
      return;
    }
    const chunks = asrChunks;
    const mime = (asrRecorder && asrRecorder.mimeType) || 'audio/webm';
    const hadSound = asrSpeaking;
    if (!chunks.length || !hadSound) {
      noteRecFailure('no-speech');
      scheduleServerAsrRestart();
      return;
    }
    setStatus(t('asrSending'), 'idle');
    try {
      const blob = new Blob(chunks, { type: mime });
      const res = await fetch((state.asrBase || '') + '/api/asr', {
        method: 'POST', body: blob, headers: { 'Content-Type': 'text/plain' }
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j.message || 'asr failed');
      state.recFailStreak = 0;
      state.lastRecError = null;
      const text = String(j.text || '').trim();
      if (text) {
        // 已配置大模型时：识别文本先经 LLM 转成标准算式，失败回退本地解析器
        let expr = null;
        if (state.llmEnabled) {
          try {
            const r2 = await fetch((state.asrBase || '') + '/api/llm/parse', {
              method: 'POST', body: JSON.stringify({ text }),
              headers: { 'Content-Type': 'text/plain' }
            });
            const j2 = await r2.json();
            if (j2.ok && j2.expression) expr = String(j2.expression).trim();
          } catch (_) {}
        }
        if (expr) {
          setTranscript(t('labelVoice'), `${q(text)} → ${expr}`);
          submitExpression(expr, text);
        } else {
          setTranscript(t('labelVoice'), `${q(text)} → ${text}`);
          handleVoiceText(text);
        }
      } else {
        noteRecFailure('no-speech');
      }
    } catch (err) {
      noteRecFailure('network', err && err.message);
    }
    scheduleServerAsrRestart();
  }

  /** 成功后等播报结束再听（避免麦克风拾到扬声器声音）；失败按退避重试 */
  function scheduleServerAsrRestart() {
    if (state.autoListen && !state.autoFatal) {
      const streak = state.recFailStreak || 0;
      const delay = streak ? Math.min(1000 * Math.pow(2, streak - 1), 10000) : 2600;
      setTimeout(() => {
        if (state.autoListen && !state.listening && !state.autoFatal) startListening();
      }, delay);
    }
  }

  /* ---------------- 识别配置弹窗 ---------------- */

  function updateAsrStatusLine() {
    const line = $('asrStatusLine');
    line.className = 'privacy-note';
    line.textContent = state.asrAvailable ? t('asrConfigured') : t('asrNotConfigured');
  }

  function updateEngineRows() {
    const sf = $('asrEngine').value === 'sf';
    $('sfKeyRow').hidden = !sf;
    document.querySelectorAll('.xfyun-row').forEach((row) => { row.hidden = sf; });
  }

  async function openAsrConfig() {
    $('configMask').hidden = false;
    const line = $('asrStatusLine');
    line.className = 'privacy-note';
    line.textContent = '';
    const base = await probeAsrService();
    try {
      const res = await fetch((base || '') + '/api/config/asr', { cache: 'no-store' });
      const j = await res.json();
      $('asrAppId').value = j.app_id || '';
      $('asrApiKey').value = j.api_key || '';
      $('asrApiSecret').value = j.api_secret || '';
      $('asrSfKey').value = j.sf_key || '';
      $('asrEngine').value = ['iat', 'iat_llm', 'sf'].includes(j.engine) ? j.engine : 'iat';
      updateEngineRows();
    } catch (_) {}
    try {
      const res = await fetch((base || '') + '/api/config/llm', { cache: 'no-store' });
      const j = await res.json();
      $('llmBaseUrl').value = j.base_url || '';
      $('llmApiKey').value = j.api_key || '';
      $('llmModel').value = j.model || '';
    } catch (_) {}
    if (!base) {
      line.textContent = t('asrServerDown');
      line.className = 'privacy-note is-bad';
      return;
    }
    updateAsrStatusLine();
  }

  function closeAsrConfig() {
    $('configMask').hidden = true;
  }

  // ---------------- 快捷键配置（列表式，后续在此追加新条目） ----------------

  let hkCapturing = false;

  function comboFromEvent(e) {
    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    if (e.metaKey) mods.push('Meta');
    let key = e.key;
    if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return null;
    if (key === ' ') key = 'Space';
    else if (key.length === 1) key = key.toUpperCase();
    mods.push(key);
    return mods.join('+');
  }

  function hotkeyMatches(e, combo) {
    if (!combo) return false;
    const parts = combo.split('+').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return false;
    const key = parts.pop();
    const need = {
      ctrl: parts.some((p) => p.toLowerCase() === 'ctrl'),
      alt: parts.some((p) => p.toLowerCase() === 'alt'),
      shift: parts.some((p) => p.toLowerCase() === 'shift'),
      meta: parts.some((p) => p.toLowerCase() === 'meta')
    };
    if (!!e.ctrlKey !== need.ctrl || !!e.altKey !== need.alt
      || !!e.shiftKey !== need.shift || !!e.metaKey !== need.meta) return false;
    let k = e.key === ' ' ? 'Space' : e.key;
    if (k.length === 1) k = k.toUpperCase();
    return k.toLowerCase() === key.toLowerCase();
  }

  function openHotkeyConfig() {
    $('hotkeyMask').hidden = false;
    hkCapturing = false;
    $('hkListen').value = state.hotkeyListen || '';
    $('hkListen').placeholder = t('hotkeyCaptureHint');
  }

  function closeHotkeyConfig() {
    hkCapturing = false;
    $('hotkeyMask').hidden = true;
  }

  function startHotkeyCapture() {
    hkCapturing = true;
    $('hkListen').placeholder = t('hotkeyCaptureOn');
    $('hkListen').value = '';
  }

  function stopHotkeyCapture() {
    hkCapturing = false;
    $('hkListen').placeholder = t('hotkeyCaptureHint');
    if (!$('hkListen').value) $('hkListen').value = state.hotkeyListen || '';
  }

  function saveHotkeyConfig() {
    state.hotkeyListen = $('hkListen').value.trim();
    saveSettings();
    applySettings();
    hkCapturing = false;
    $('hotkeyMask').hidden = true;
    toast(state.hotkeyListen ? t('hotkeySaved') : t('hotkeyCleared'));
  }

  function clearHotkeyConfig() {
    state.hotkeyListen = '';
    saveSettings();
    applySettings();
    $('hkListen').value = '';
    hkCapturing = false;
    $('hotkeyMask').hidden = true;
    toast(t('hotkeyCleared'));
  }

  async function saveAsrConfig() {
    const line = $('asrStatusLine');
    const engine = ['iat', 'iat_llm', 'sf'].includes($('asrEngine').value) ? $('asrEngine').value : 'iat';
    const payload = {
      app_id: $('asrAppId').value.trim(),
      api_key: $('asrApiKey').value.trim(),
      api_secret: $('asrApiSecret').value.trim(),
      sf_key: $('asrSfKey').value.trim(),
      engine
    };
    const llm = {
      base_url: $('llmBaseUrl').value.trim(),
      api_key: $('llmApiKey').value.trim(),
      model: $('llmModel').value.trim()
    };
    line.className = 'privacy-note';
    if (engine === 'sf') {
      if (!payload.sf_key) {
        line.textContent = t('sfFillKey');
        line.className = 'privacy-note is-bad';
        return;
      }
    } else if (!payload.app_id || !payload.api_key || !payload.api_secret) {
      line.textContent = t('asrFillAll');
      line.className = 'privacy-note is-bad';
      return;
    }
    if (llm.base_url || llm.api_key || llm.model) {
      if (!llm.base_url || !llm.api_key || !llm.model) {
        line.textContent = t('llmFillAll');
        line.className = 'privacy-note is-bad';
        return;
      }
    }
    line.textContent = t('asrSending');
    try {
      const base = state.asrBase || (await detectLocalTts());
      if (!base) throw new Error(t('asrServerDown'));
      const res = await fetch(base + '/api/config/asr', {
        method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain' }
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j.message || 'config failed');
      // 大模型配置：三项都填才保存；全空则清除
      let llmMsg = '';
      const res2 = await fetch(base + '/api/config/llm', {
        method: 'POST', body: JSON.stringify(llm), headers: { 'Content-Type': 'text/plain' }
      });
      const j2 = await res2.json();
      if (!j2.ok) throw new Error(j2.message || 'llm config failed');
      llmMsg = j2.message || '';
      state.asrAvailable = true;
      await probeAsrService();
      line.textContent = t('asrStatusOk') + (llm.base_url ? ' · ' + llmMsg : '');
      line.className = 'privacy-note is-ok';
      toast(t('asrStatusOk'));
      beep('done');
      // 若浏览器识别此前一直失败，配置好立即恢复识别
      if (!state.listening && state.autoListen && !state.autoFatal) startListening();
    } catch (err) {
      line.textContent = err && err.message ? err.message : t('recFail');
      line.className = 'privacy-note is-bad';
    }
  }

  function startListening() {
    const canBrowser = !!(SpeechRecognition && window.isSecureContext);
    if (!canBrowser && !state.asrAvailable) {
      toast(t('recUnsupported'));
      return;
    }
    if (state.listening) return;
    state.manualStop = false;
    state.autoFatal = false;
    if (state.recMode === 'server' && !state.asrAvailable) state.recMode = 'auto';
    if (state.recMode === 'server' || (!canBrowser && state.asrAvailable)) {
      startServerAsr();
      return;
    }

    if (!state.recognition) {
      state.recognition = new SpeechRecognition();
      const rec = state.recognition;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        state.listening = true;
        state.hadError = false;
        state.recFailStreak = 0;
        state.lastRecError = null;
        setStatus(t('listening'), 'listening');
        beep('start');
      };

      rec.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const r = event.results[i];
          if (r.isFinal) finalText += r[0].transcript;
          else interimText += r[0].transcript;
        }
        if (interimText.trim()) {
          const preview = Voice.parse(interimText.trim(), state.lang);
          setTranscript(t('labelInterim'), preview.kind === 'expression'
            ? `${interimText.trim()} → ${preview.expression}`
            : interimText.trim());
        }
        if (finalText.trim()) {
          state.recFailStreak = 0;
          state.lastRecError = null;
          handleVoiceText(finalText.trim());
        }
      };

      rec.onerror = (event) => {
        if (event.error === 'aborted') return;
        // 浏览器联网识别网络异常且本地讯飞可用 → 自动切换到本地识别
        if (event.error === 'network' && state.asrAvailable) {
          state.recMode = 'server';
          try { localStorage.setItem('voicecalc.recmode', 'server'); } catch (_) {}
          toast(t('asrSwitched'));
          state.listening = false;
          startServerAsr();
          return;
        }
        state.hadError = true;
        // 连续同类错误计数：用于退避重试与去重提示
        if (event.error === state.lastRecError) state.recFailStreak = (state.recFailStreak || 0) + 1;
        else { state.lastRecError = event.error; state.recFailStreak = 1; }
        const streak = state.recFailStreak;
        const message = (t('errors') || {})[event.error] || t('recFail');
        const retrying = !FATAL_REC_ERRORS.includes(event.error) && state.autoListen;
        setStatus(retrying && streak > 1
          ? `${message} · ${t('retrying')}(${streak})`
          : message, 'error');
        setTranscript(t('labelRecFail'), message);
        if (streak === 1) { toast(message); beep('error'); } // 连续失败只提示一次，避免刷屏
        // 权限/设备类致命错误：自动识别停止，重试无意义
        if (FATAL_REC_ERRORS.includes(event.error)) {
          state.autoFatal = true;
          if (state.autoListen) {
            state.autoListen = false;
            saveSettings();
            applySettings();
            toast(t('autoFatal') + message);
          }
        }
      };

      rec.onend = () => {
        state.listening = false;
        if (state.hadError) {
          setTimeout(() => {
            if (!state.listening) setStatus(t('statusReady'), 'idle');
          }, 3000);
        } else {
          setStatus(t('statusReady'), 'idle');
        }
        // 自动识别：非人为停止且无致命错误时，按连续失败次数退避后重试（1s→2s→5s→10s）
        if (state.autoListen && !state.autoFatal && !state.manualStop) {
          const delay = Math.min(1000 * Math.pow(2, Math.max(0, (state.recFailStreak || 0) - 1)), 10000);
          setTimeout(() => {
            if (state.autoListen && !state.listening && !state.autoFatal) startListening();
          }, delay);
        }
        state.manualStop = false;
      };
    }

    state.recognition.lang = state.lang;
    try {
      state.recognition.start();
    } catch (_) {
      toast(t('recStarting'));
    }
  }

  function stopListening() {
    if (state.recognition && state.listening) {
      try { state.recognition.stop(); } catch (_) {}
    }
    if (state.listening) stopServerAsr(); // 本地讯飞录音路径：停止录音并提交已录内容
    state.listening = false;
    setStatus(t('statusReady'), 'idle');
  }

  function toggleListening() {
    if (state.listening) {
      state.manualStop = true; // 人为操作：不让 onend 自动重启
      cancelListening();
    } else {
      startListening();
    }
  }

  /** 取消本次语音输入：丢弃录音/中断识别，不产生结果（话筒按钮再次点击时触发） */
  function cancelListening() {
    if (state.recognition && state.listening) {
      try { state.recognition.abort(); } catch (_) {}
    }
    if (state.listening) {
      asrCancelled = true;
      stopServerAsr(); // 触发 recorder.onstop → onAsrRecordingStop 走取消分支
    }
    state.listening = false;
    setStatus(t('statusReady'), 'idle');
  }

  function handleKey(key) {
    if (key === 'AC') { clearAll(); speakKeyOrBeep('AC'); return; }
    if (key === 'BACK') { backspace(); speakKeyOrBeep('BACK'); return; }
    if (key === '=') {
      submitExpression(state.expression || state.result);
      return;
    }

    if (state.justCalculated) {
      if (/^[0-9.(π]/.test(key)) {
        state.expression = '';
      } else if ('+-*/^%'.includes(key)) {
        state.expression = state.lastRaw != null ? String(state.lastRaw) : state.result.replace(/,/g, '');
      }
      state.justCalculated = false;
    }

    const unary = key === '-' && (state.expression === '' || /[+\-*/^(]/.test(state.expression));
    if (key === 'SIGN') {
      const m = /(^|[+\-*/^(])(-?\d+(?:\.\d+)?%?)$/.exec(state.expression);
      if (m) {
        const num = m[2];
        const replacement = num.startsWith('-') ? num.slice(1) : '-' + num;
        state.expression = state.expression.slice(0, state.expression.length - num.length) + replacement;
      } else if (state.expression === '' || /[+\-*/^(]/.test(state.expression)) {
        state.expression += '-';
      }
    } else {
      state.expression += key;
    }

    setDisplay(state.expression, livePreview(state.expression));
    speakKeyOrBeep(key, unary);
  }

  function clearHistory() {
    state.history = [];
    saveHistory();
    renderHistory();
    toast(t('histCleared'));
  }

  function renderHistory() {
    const list = $('historyList');
    const empty = $('historyEmpty');
    list.textContent = '';
    empty.hidden = state.history.length > 0;

    for (const item of state.history) {
      const li = document.createElement('li');
      li.className = 'history-item';

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'history-main';
      main.title = t('titleRecalc');
      const expr = document.createElement('span');
      expr.className = 'history-expr';
      expr.textContent = pretty(item.expression) + (item.spoken ? t('spokenTag') : '');
      const val = document.createElement('span');
      val.className = 'history-val';
      val.textContent = '= ' + item.result;
      main.append(expr, val);
      main.addEventListener('click', () => {
        state.justCalculated = false;
        submitExpression(item.expression);
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'history-del';
      del.textContent = '×';
      del.title = t('titleDelete');
      del.setAttribute('aria-label', t('titleDeleteAria'));
      del.addEventListener('click', () => {
        state.history = state.history.filter((x) => x.id !== item.id);
        saveHistory();
        renderHistory();
      });

      li.append(main, del);
      list.appendChild(li);
    }
  }

  function renderExamples() {
    const box = $('exampleChips');
    box.textContent = '';
    for (const text of (t('examples') || [])) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.textContent = text;
      btn.addEventListener('click', () => {
        const parsed = Voice.parse(text, state.lang);
        setTranscript(t('labelDemo'), `${q(text)} → ${parsed.expression}`);
        submitExpression(parsed.expression, text);
      });
      box.appendChild(btn);
    }
  }

  function applySettings() {
    document.documentElement.dataset.theme = state.theme;
    $('themeToggle').textContent = state.theme === 'dark' ? t('themeToLight') : t('themeToDark');
    $('soundToggle').setAttribute('aria-pressed', String(state.sound));
    $('soundToggle').textContent = t('sound') + ' ' + (state.sound ? t('on') : t('off'));
    // 按键语音随「播报」开关联动
    state.speakKeys = state.speakResult;
    $('speakToggle').setAttribute('aria-pressed', String(state.speakResult));
    $('speakToggle').textContent = t('announce') + ' ' + (state.speakResult ? t('on') : t('off'));
    const hkBtn = $('hotkeyBtn');
    if (hkBtn) {
      hkBtn.textContent = t('hotkeyBtn') + ' ' + (state.hotkeyListen || t('hotkeyNone'));
    }
    $('langSelect').value = state.lang;
    if (window.VoicePack && window.VoicePack.setLang) window.VoicePack.setLang(state.lang);
    const voiceSel = $('voiceSelect');
    if (window.VoicePack && window.VoicePack.listVoices) {
      const current = window.VoicePack.getVoice();
      const names = VOICE_DISPLAY[state.lang] || {};
      voiceSel.innerHTML = window.VoicePack.listVoices()
        .map((v) => '<option value="' + v.id + '">' + (names[v.id] || v.name) + '</option>').join('');
      voiceSel.value = current;
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#0a0f1d' : '#eef2f9');
  }

  function setupCompatibility() {
    const banner = $('compatBanner');
    const mic = $('micButton');
    if (!SpeechRecognition) {
      compatMode = 'nosupport';
      banner.textContent = t('bannerNoSupport');
      banner.hidden = false;
      mic.disabled = true;
      $('micHint').textContent = t('micHintNoSupport');
    } else if (!window.isSecureContext) {
      compatMode = 'insecure';
      banner.textContent = t('bannerInsecure');
      banner.hidden = false;
      mic.disabled = true;
      $('micHint').textContent = t('micHintInsecure');
    }
  }

  function bindEvents() {
    $('micButton').addEventListener('click', toggleListening);

    $('manualForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = $('manualInput').value.trim();
      if (!raw) return;
      if (/[\u4e00-\u9fff]/.test(raw)) {
        const parsed = Voice.parse(raw, state.lang);
        if (parsed.kind === 'command') { handleVoiceText(raw); return; }
        setTranscript(t('labelTextExpr'), `${q(raw)} → ${parsed.expression}`);
        submitExpression(parsed.expression, raw);
      } else {
        submitExpression(raw);
      }
    });

    $('keypad').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-key]');
      if (btn) handleKey(btn.dataset.key);
    });

    $('sciRow').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-key]');
      if (btn) handleKey(btn.dataset.key);
    });

    $('sciToggle').addEventListener('click', () => {
      const row = $('sciRow');
      row.hidden = !row.hidden;
      $('sciToggle').setAttribute('aria-expanded', String(!row.hidden));
      $('sciToggle').textContent = row.hidden ? t('sciOpen') : t('sciClose');
    });

    $('langSelect').addEventListener('change', (e) => {
      state.lang = e.target.value;
      saveSettings();
      if (window.VoicePack && window.VoicePack.setLang) window.VoicePack.setLang(state.lang);
      applyI18n();
      applySettings();
      renderExamples();
      renderHistory();
      resetHints();
      setTranscript(t('hintLabel'), t('switched'));
      // 识别中切换语言：取消当前录音，由自动识别以新语言重启
      if (state.listening) cancelListening();
    });

    $('voiceSelect').addEventListener('change', (e) => {
      if (!window.VoicePack || !window.VoicePack.setVoice) return;
      const id = window.VoicePack.setVoice(e.target.value);
      window.VoicePack.stop();
      $('voiceSelect').value = id;
      const names = VOICE_DISPLAY[state.lang] || {};
      const name = names[id]
        || ((window.VoicePack.listVoices().find((v) => v.id === id) || {}).name) || id;
      toast(t('voiceSwitched') + name);
      window.VoicePack.enqueue(['tts_on']);
    });

    $('soundToggle').addEventListener('click', () => {
      state.sound = !state.sound;
      saveSettings();
      applySettings();
      if (state.sound) beep('tap');
    });

    $('speakToggle').addEventListener('click', () => {
      state.speakResult = !state.speakResult;
      saveSettings();
      applySettings();
      if (state.speakResult) {
        toast(t('announceOn'));
        if (state.lastRaw != null) speak({ result: state.result, force: true });
        else speakPhrase('tts_on', t('announceOnPhrase'));
      } else {
        ++speechToken;
        stopActiveAudio();
        toast(t('announceOff'));
      }
    });

    $('hotkeyBtn').addEventListener('click', openHotkeyConfig);
    $('hkCloseBtn').addEventListener('click', closeHotkeyConfig);
    $('hkSaveBtn').addEventListener('click', saveHotkeyConfig);
    $('hkClearBtn').addEventListener('click', clearHotkeyConfig);
    $('hotkeyMask').addEventListener('click', (e) => {
      if (e.target.id === 'hotkeyMask') closeHotkeyConfig();
    });
    $('hkListen').addEventListener('focus', startHotkeyCapture);
    $('hkListen').addEventListener('blur', stopHotkeyCapture);

    $('asrConfigBtn').addEventListener('click', openAsrConfig);
    $('configCloseBtn').addEventListener('click', closeAsrConfig);
    $('asrSaveBtn').addEventListener('click', saveAsrConfig);
    $('asrEngine').addEventListener('change', updateEngineRows);
    $('configMask').addEventListener('click', (e) => {
      if (e.target.id === 'configMask') closeAsrConfig();
    });

    $('themeToggle').addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      saveSettings();
      applySettings();
    });

    $('clearHistory').addEventListener('click', clearHistory);

    document.addEventListener('keydown', (e) => {
      // 快捷键录制中：捕获按键，不触发任何计算器功能（Esc 取消录制）
      if (hkCapturing) {
        e.preventDefault();
        if (e.key === 'Escape') {
          hkCapturing = false;
          $('hkListen').blur();
          return;
        }
        const combo = comboFromEvent(e);
        if (combo) {
          $('hkListen').value = combo;
          hkCapturing = false;
          $('hkListen').blur();
        }
        return;
      }
      // 语音识别快捷键（可配置，默认 Alt+M）
      if (hotkeyMatches(e, state.hotkeyListen)) {
        e.preventDefault();
        toggleListening();
        return;
      }
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key;
      if (/^[0-9.]$/.test(k) || '+-*/^()%'.includes(k)) {
        e.preventDefault();
        handleKey(k);
      } else if (k === 'Enter' || k === '=') {
        e.preventDefault();
        handleKey('=');
      } else if (k === 'Backspace') {
        e.preventDefault();
        handleKey('BACK');
      } else if (k === 'Delete') {
        e.preventDefault();
        handleKey('AC');
      } else if (k === 'Escape') {
        e.preventDefault();
        if (!$('hotkeyMask').hidden) { closeHotkeyConfig(); return; }
        if (!$('configMask').hidden) { closeAsrConfig(); return; }
        handleKey('AC');
      } else if (k === 'p' || k === 'P') {
        e.preventDefault();
        handleKey('π');
      }
    });
  }

  function init() {
    loadStorage();
    applyI18n();
    applySettings();
    renderExamples();
    renderHistory();
    setupCompatibility();
    initSpeech();
    bindEvents();
    setDisplay('', '0');
    resetHints();
    probeAsrService();
    // 语音识别改为手动触发：话筒按钮或「快捷键」配置的按键（默认 Alt+M）
  }

  init();
})();

# VoiceCalc 在线语音计算器

一款纯前端 + 本地服务的语音计算器：说话即可算账，按键有真人语音播报，支持中英双语界面与多种语音识别 / 大模型后端。

## 功能特性

### 计算与播报
- **安全计算引擎**：递归下降解析器，不使用 `eval`，支持 `+ - * / ^ % ! π` 与括号，含 101 项回归测试
- **真人语音包**：离线 WAV 片段拼接播报，内置 6 套音色
  - 中文：聆飞逸（默认）/ 聆小璇 / 聆玉昭 / 聆小糖（讯飞超拟人）
  - 英文：Grant / Lila
- **双语播报**：中文数字读法（`111` → 一百一十一）、英文千分位读法均已处理
- **播报开关**：播报关闭时可用「音效」作为按键提示音

### 语音识别（三引擎可选）
| 引擎 | 说明 | 费用 |
|---|---|---|
| 浏览器 Web Speech | Chrome/Edge 内置，零配置 | 免费 |
| 讯飞听写 | 经典版 / 大模型版，识别准 | 免费额度 |
| SiliconFlow SenseVoice | 免费不限量，自动转换中文数字 | 免费 |

### 大模型算式解析（可选）
口述文本 → 大模型转成标准算式 → 计算。兼容 OpenAI 协议的服务均可接入：
- 智谱 GLM-4-Flash（永久免费）、SiliconFlow 免费 Qwen、火山方舟等
- 未配置或调用失败时自动回退内置本地解析器

### 其他
- 中英双语 UI（跟随语音语言切换）、深浅主题、历史记录
- 快捷键：语音识别默认 `Alt+M`，可在「快捷键」配置中改绑；数字 / 运算符 / 回车 / 退格 / Delete 均有键盘映射
- 点击话筒按钮可取消录音

## 快速开始

静态页面可直接打开，接入本地服务后功能更完整：

```bash
pip install pywin32          # Windows SAPI 合成（可选）
python tts_server.py         # 启动本地语音服务，默认 http://127.0.0.1:8765
```

浏览器访问 `http://127.0.0.1:8765/index.html`。

本地服务提供：

| 接口 | 功能 |
|---|---|
| `/api/tts` | Windows SAPI 语音合成（兜底音色） |
| `/api/asr` | 语音识别（WebM 录音 → ffmpeg 转 16k PCM → 所配引擎） |
| `/api/config/asr` | 识别引擎配置（保存前自动试连） |
| `/api/config/llm` | 大模型配置（保存前自动试连） |
| `/api/llm/parse` | 口述文本 → 算式（带白名单过滤与符号归一化） |

依赖（可选）：`ffmpeg`（录音转码）、`pywin32`（SAPI 合成）。

## 配置说明

页面顶栏「识别配置」弹窗中填写。**密钥只保存在本地 `*.local` 文件，不会提交到仓库**：

| 本地文件 | 内容 |
|---|---|
| `.xfyun_asr.local` | 讯飞听写 APPID / APIKey / APISecret |
| `.siliconflow_key.local` | SiliconFlow API Key |
| `.llm_config.local` | 大模型 Base URL / Key / 模型名 |

## 测试

```bash
node engine.test.js          # 计算引擎 + 口述解析 101 项用例
python test_glm_prompt.py    # 大模型提示词精度回归（需先配置 .llm_config.local）
```

## 目录结构

```
├── index.html / styles.css / app.js    前端页面与逻辑（含 i18n）
├── calc-engine.js                      安全计算引擎
├── voice-parser.js                     中文口述算式解析
├── voice-pack.js                       语音包加载 / 数字转读法 / 播放队列
├── voice-pack/                         离线语音包（按音色分目录的 WAV）
├── tts_server.py                       本地语音服务（TTS / ASR / 配置 / LLM）
├── gen_voice_pack_*.py                 各平台语音包生成脚本
└── engine.test.js                      回归测试
```

## 安全说明

- 计算引擎白名单过滤，无 `eval`、无远程代码执行面
- 所有密钥走本地 `*.local` 文件（已加入 `.gitignore`），代码与仓库不含任何密钥
- 大模型解析结果经算式字符白名单二次过滤后才进入计算

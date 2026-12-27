<p align="right"><a href="README.md">English</a> · <a href="README.ja.md">日本語</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.png">
  <img src="assets/readme/hero-light.png" width="100%" alt="Polyglot Helper：一枚邮票，票面是一篇日文笔记，选中了 駅前，旁边弹出词卡：读音 えきまえ、意思 in front of a station 和 Add to word list 按钮；邮票一角盖着蓝色邮戳。">
</picture>

<p align="center"><a href="https://community.obsidian.md/plugins/polyglot-helper"><b>在 Obsidian 里安装</b></a> · <a href="https://rexxall.github.io/polyglot-helper/">看它怎么用</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/demo-dark.svg">
  <img src="assets/readme/demo-light.svg" width="100%" alt="Polyglot Helper 的三步：在日文笔记里选中 駅前，弹出读音、意思和 Add to word list 按钮；说法本打开就是今天该复习的说法，第一条放大，带读音和原句；复习卡翻到答案，显示 timetable 的音标和意思。">
</picture>

## 三步上手

1. 在“设置 → 第三方插件 → 浏览”里搜索 **Polyglot Helper**，安装并启用。
2. 在笔记里选中一个词，右键选 **查词小卡**。
3. 点 **收进生词本**。它会按时回来让你复习，以后读到它也会加下划线。

**需要** Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> 或更新，<!-- DOCS-SYNC:START platform -->电脑和手机都能用<!-- DOCS-SYNC:END -->。**费用** 插件和词典不要钱，不用注册。完整词条、“本句里的意思”和“从笔记学说法”要用你自己的 AI 服务：OpenAI、Anthropic、Gemini、DeepSeek 等服务商的密钥，由服务商按用量收费，查一个词是一次很短的请求；也可以直接用电脑上已登录的 Claude Code、Codex 或 Antigravity。

截图是英文界面。Obsidian 设为中文时，插件界面也是中文。

## 其余内容

<details>
<summary><b>让你的 AI agent 调用</b></summary>

[`skills/polyglot-helper/`](skills/polyglot-helper/) 说明了 agent 可以调用的命令和读写的文件格式。
把这个文件夹复制到 Claude Code 的 `~/.claude/skills/` 或 Codex 的 `~/.codex/skills/`。
在 Obsidian 桌面版的「设置 → 通用」中启用命令行界面。

</details>

<details>
<summary><b>遇到问题？</b></summary>

遇到问题？[复制一段排查提示词](docs/troubleshooting.zh-CN.md) 给你的 AI 助手。

</details>

<details>
<summary><b>第一次使用的完整步骤</b></summary>

1. 安装并启用 Polyglot Helper，点左侧功能区的书本图标打开侧栏。
2. 点 **先看示例**：插件会写一篇标着“演示，可删除”的短笔记，并把 postpone 填进查词框。
3. 在 **设置 → Polyglot Helper → 翻译与模型** 里选服务商，从 Obsidian 钥匙串里选一把密钥，点 **检查**。
4. 点 **查词典**（输入一句话时，这个按钮会变成 **翻译成中文**；旁边可以改成另一种）。以后在任何笔记里选中一个词，同样查；点 **加入生词本** 就会进入复习。

</details>

<details>
<summary><b>生词本</b></summary>

- **从笔记学说法：** 在自己的中文笔记里运行，AI 挑出 5–8 条值得学会用日语或英语说的词句（长笔记最多 12 条），每条给出地道说法、读音和一句为什么，能跳回原句。勾选后存成说法卡：复习时先看自己的中文和原句，说出来再翻面。
- **说法本：** 存过的词句都在一个标签页里。打开先是 **今天**：第一条该复习的放大，连同原句；窗口够宽时，右边直接展开它的意思、原句和出处；**书架** 按来源笔记分，**潮汐** 按离记住还有多远分，**分类** 按想表达的意思分。可以搜索、修改、删除、手动添加。读音小字标在汉字上方。
- **这篇的说法：** 侧栏列出从当前笔记存下的词句，指针停在一条上，笔记里那句就亮起来。在侧栏的框里输入，或运行“反查我存过的说法”，用中文或外语都能找到存过的说法，回车插进笔记。
- 加词时记下来自哪篇笔记和日期（`收自 [[笔记]] · 日期`）；光标在某一行时，那句话会作为例句一起存下。
- 同一个词再加一次是合并，不是覆盖：你改过的释义保留，空着的栏补上，例句、标签和来源去重后合在一起。
- 收过的词再收一次时，可以把这句并进已有的某个义项，或者另存为新义项；每个义项单独复习，复习时正面给出原句。
- 把 **复习卡面** 改成“原句”，单词卡就放回你读到它的句子里考，词在句中标出；存了几句就轮流出，没存句子的词照旧显示单词。
- 阅读视图里，生词本里的词自动加下划线，日语动词、形容词变了形也认得（食べた 对应 食べる）；指针停上去看读音和意思。
- “发送词库到 Anki”经 AnkiConnect 插件一步送进 Anki：新词新建卡片，改过的更新，不会重复。
- “导出词库为闪卡笔记”生成 Spaced Repetition 插件能复习的笔记，卡片背面带例句和出处回链；每张卡有稳定 ID，重新导出会保留复习排程。也可以导出为 Anki 导入文件，再次导入时更新原卡，不会多出重复卡。遇到不是它自己导出的同名文件，会先问再替换。

完整功能、联网说明和更新记录见 [英文说明](README.md) 和 [CHANGELOG.md](CHANGELOG.md)。

<table>
<tr>
<td width="50%"><img src="docs/screenshots/first-open.png" alt="还没配置 AI 服务时的侧栏"><br>还没配置时，侧栏会说缺什么，并给出“打开 AI 设置”和“先看示例”。</td>
<td width="50%"><img src="docs/screenshots/ai-settings.png" alt="一套 AI 配置：服务商 OpenAI，还没选密钥，旁边是 Link 和 Check 按钮，模型 gpt-6-luna"><br>选服务商、从钥匙串选密钥、选模型；<b>检查</b> 会试一下这把密钥。</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/learn.png" alt="学习页：今天的复习有 10 个到期，下面是 Learn to say it from this note 一栏和今天要复习的词"><br>学习页：今天到期的词，和从当前笔记学说法的入口。</td>
<td width="50%"><img src="docs/screenshots/review.jpg" alt="翻面后的说法卡：中文原句的空里填上了 転入届を出す，下面是读音、为什么这么说，以及 Forgot、Unsure、Knew it 三个按钮"><br>说法卡：先看自己写的那句话，翻面时空里填上外语说法，再按记得的程度打分。</td>
</tr>
</table>

</details>

<details>
<summary><b>需要什么、花多少钱</b></summary>

| | |
|---|---|
| 插件本身 | 免费，不用注册账号，电脑和手机都能用，需要 Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> 或更新。 |
| AI 服务 | 一把密钥，来自 OpenAI、Anthropic、Gemini、DeepSeek、OpenRouter、通义千问、Kimi、智谱、硅基流动或任何兼容 OpenAI 的服务器，费用由服务商按用量收取，查一个词是一次很短的请求。不想用密钥的话：Ollama、LM Studio，或者电脑上已登录的 Claude Code、Codex、Antigravity（只限电脑版）。硅基流动账户余额为 0 时，连免费模型也会拒绝。 |
| 词典和发音 | 免费公开来源，不需要密钥。可选：Merriam-Webster 密钥（同义词、医学释义），以及 OpenAI、Gemini 或有道的日语语音密钥。 |

</details>

<details>
<summary><b>AI 服务</b></summary>

每套 AI 配置就是三样：服务商、Obsidian 钥匙串（**设置 → 钥匙串**）里的一把密钥、一个模型。密钥按通用的名字存，比如 `openai-api-key`，存一次，用同一个名字的插件都能用。新建的配置默认是 OpenAI `gpt-6-luna`；在 **翻译与模型** 里还能分别指定快速翻译、英语分析、日语分析和“从笔记学说法”用哪一套。完整词条的释义、例句翻译和辨析用什么语言写，由 **翻译与模型 → 完整词条的解释语言** 决定：新装默认跟界面语言（中文 Obsidian 写中文，其余写英文），以前用过的保持中文。

| 服务商 | 推荐模型 | 在哪里拿密钥 |
|---|---|---|
| OpenAI | `gpt-6-luna`、`gpt-6.1-terra`、`gpt-6.2-sol` | [platform.openai.com](https://platform.openai.com/api-keys) |
| Anthropic（Claude） | `claude-haiku-5-5`、`claude-sonnet-5-6`、`claude-opus-5-6` | [platform.claude.com](https://platform.claude.com/settings/keys) |
| Google Gemini | `gemini-3.5-flash-lite`、`gemini-3.8-flash` | [aistudio.google.com](https://aistudio.google.com/apikey) |
| DeepSeek | `deepseek-flash` | [platform.deepseek.com](https://platform.deepseek.com/api_keys) |
| OpenRouter | 从服务商的列表里选 | [openrouter.ai](https://openrouter.ai/keys) |
| 通义千问（阿里云百炼） | `qwen-plus` | [百炼控制台](https://bailian.console.aliyun.com/?apiKey=1) |
| Kimi（Moonshot） | 从服务商的列表里选 | [platform.moonshot.cn](https://platform.moonshot.cn/console/api-keys) |
| 智谱 GLM | `glm-5.3-flash`、`glm-5.3` | [open.bigmodel.cn](https://open.bigmodel.cn/usercenter/apikeys) |
| 硅基流动 | `deepseek-ai/DeepSeek-V4.1-Flash` | [cloud.siliconflow.cn](https://cloud.siliconflow.cn/account/ak) |
| Ollama、LM Studio | 你本机的模型 | 不用密钥 |
| 本机的 Claude Code、Codex、Antigravity（agy） | 程序自己的模型 | 不用密钥，只限电脑版，用你自己的登录 |
| 其他（OpenAI 兼容） | 任意 | 你的服务器给的 |

**检查** 会确认密钥能不能用，列出它能用的模型，服务商提供余额的话也一并显示。**高级** 里可以填服务器地址，走代理或自建服务。分析失败时，提示会说清是哪个服务、什么原因：没选密钥、密钥被拒、额度用完、模型不存在、超时、断网。在手机上，“从笔记学说法”遇到本机程序时改用分析用的那套配置。

</details>

<details>
<summary><b>数据发到哪里、存在哪里</b></summary>

| 内容 | 发给谁 | 存在哪里 |
|---|---|---|
| 你查的词或句子 | 你启用的词典和 AI 服务。查词小卡还会把这个词所在的那一句发给 AI 服务，注释除外 | 插件文件夹里的查词缓存 |
| **从笔记学说法：** 笔记正文 | 你的 AI 服务（设置里给“从笔记学说法”选的那套；没选时，翻成日语用“日语分析”那套，翻成英语用“英语分析”那套），只在你运行这个命令时发送，打开笔记时不会。有选中就只发选中部分，否则发正文，都最多 6000 字；frontmatter、代码块、注释（`%%` 和 `<!-- -->`）和链接地址不发。正文里出现的已存词句会一并告诉 AI，免得重复挑。每个服务第一次用时，先说明发什么、发给谁，等你点“开始”；换了服务会再问一次，手机用不了本机程序而改用别的服务也算。 | 不存；结果只留在内存里，关掉 Obsidian 就没了。你勾选加入的存进生词本 |
| API 密钥 | 只发给它所属的服务商 | 存在本机 Obsidian 的钥匙串里（**设置 → 钥匙串**）。`data.json` 只记密钥的名字，比如 `deepseek-api-key`，用同一个名字的其他插件可以直接选这把密钥。密钥不随库同步，换设备后要重新选一次。 |
| 本机程序（Claude Code、Codex、Antigravity） | 用你登录的账号发给该程序自己的服务 | **Antigravity（agy）** 会把每次对话连同发出的文字存进 `~/.gemini/antigravity-cli`。插件默认用完即删：每次请求结束后，按 agy 这次输出的 id 只删这一条，不碰你自己的其他对话；想留着就关掉“用完删除 agy 对话记录”。插件从不读取任何程序的登录信息。 |
| 生词本和复习记录 | 不会自己发送。在说法本的“分类”里点“分组”，每次都会把存过的说法和释义发给那里写明的 AI 服务；用“发送词库到 Anki”时，只发给本机的 AnkiConnect（`127.0.0.1:8765`） | 插件文件夹里的 `data.json`。搬旧版（1.12.0 及更早）生词本之前，先在同一处存一份 `old-word-list-backup-<日期>.json`。这台设备还会在库外面、Obsidian 自己的存储（IndexedDB）里留一份副本，用来补回被同步工具丢掉的词 |
| 调试日志 | 不发送 | 只在开启调试模式时写；密钥和查询的原文不写进日志 |

</details>

<details>
<summary><b>安装</b></summary>

1. 从 [最新版本](https://github.com/Rexxall/obsidian-polyglot-helper/releases/latest) 下载 `main.js`、`manifest.json`、`styles.css`，放进 `<库>/.obsidian/plugins/polyglot-helper/`。（一般直接在 **设置 → 第三方插件 → 浏览** 里安装，这几步只用于手动安装。）
2. 在 **设置 → 第三方插件** 里启用 **Polyglot Helper**。
3. 在插件设置里选服务商、选密钥、点 **检查**。
4. 在侧栏查词，或在命令面板运行“英语分析”“日语分析”。常用的话可以设快捷键。

从 1.9.1 起，Release 里的三个文件都由发布工作流附上签名的构建来源证明（build provenance attestation）。核对下载的文件：`gh attestation verify main.js --repo Rexxall/obsidian-polyglot-helper`。

**从 1.5 及更早版本升级：** 插件 ID 改为 `polyglot-helper`。先停用旧版再启用新版，新版首次启动会自动导入旧目录里的设置、API 密钥和两个生词本；确认无误后删除旧版，快捷键需要重设一次。

**多台设备：** 每台设备上新加、改过、复习过、删掉的词，会在 `data.json` 同步过来时合并。所有设备都要更新插件：还在用 1.14.2 或更早版本的设备，可能抹掉别的设备上的词，或者让删掉的词回来。其他设置不合并，以最后保存的那台为准。`data.json` 损坏、读不出来时，会先在插件文件夹里另存为 `data-unreadable-<日期>.json`，再保存。

</details>

MIT

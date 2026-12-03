<p align="right"><a href="README.md">English</a> · <a href="README.ja.md">日本語</a></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/icon-dark.svg"><img src="assets/readme/icon-light.svg" width="96" height="96" alt="Polyglot Helper icon"></picture></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-zh-dark.svg">
  <img src="assets/readme/hero-zh-light.svg" width="100%" alt="Polyglot Helper：在读的地方查词，存下来，下次读到还认得。图中是 蔵書（ぞうしょ，藏书）的词卡和“加入生词本”按钮。">
</picture>

<p align="center"><a href="https://community.obsidian.md/plugins/polyglot-helper"><b>在 Obsidian 里安装</b></a> · <a href="https://rexxall.github.io/polyglot-helper/">看它怎么用</a></p>

<img src="assets/readme/demo.webp" width="100%" alt="一篇 Ithaca 日记里有一段写 Kaede Books 的日文。在编辑视图选中“蔵書”，从命令面板选“查词小卡”，卡片显示 ぞうしょ、collection of books; (personal) library。点“加入生词本”后，阅读视图里“蔵書”带上下划线，指针停上去显示读音和意思，并注明出自那天的日记。">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/cards-zh-dark.svg">
  <img src="assets/readme/cards-zh-light.svg" width="100%" alt="就地查词：读音、意思和一条例句。日语优先：存了 食べる，读到 食べた 也认得。随处复习：到期复习，或者一键送进 Anki。">
</picture>

## 三步上手

1. 在“设置 → 第三方插件 → 浏览”里搜索 **Polyglot Helper**，安装并启用。
2. 在笔记里选中一个词，右键选 **查词小卡**。
3. 点 **加入生词本**。它会按时回来让你复习，以后读到它也会加下划线。

**需要** Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> 或更新，<!-- DOCS-SYNC:START platform -->电脑和手机都能用<!-- DOCS-SYNC:END -->。**费用** 插件和词典不要钱，不用注册。完整词条和“本句里的意思”要用你自己的一个兼容 OpenAI 格式的密钥（默认 DeepSeek），由服务商按用量收费，查一个词是一次很短的请求。

截图是英文界面。Obsidian 设为中文时，插件界面也是中文。

遇到问题？[复制一段排查提示词](docs/troubleshooting.zh-CN.md) 给你的 AI 助手。

## 让你的 AI agent 调用

[`skills/polyglot-helper/`](skills/polyglot-helper/) 说明了 agent 可以调用的命令和读写的文件格式。
把这个文件夹复制到 Claude Code 的 `~/.claude/skills/` 或 Codex 的 `~/.codex/skills/`。
在 Obsidian 桌面版的「设置 → 通用」中启用命令行界面。

## 其余内容

<details>
<summary><b>第一次使用的完整步骤</b></summary>

1. 安装并启用 Polyglot Helper，点左侧功能区的书本图标打开侧栏。
2. 点 **载入示例**：插件会写一篇标着“演示，可删除”的短笔记，并把 postpone 填进查词框。
3. 选择或新建一个 AI 密钥：**设置 → Polyglot Helper → 翻译与模型**。默认已选 DeepSeek，填好后点 **测试**。
4. 点 **查词**。以后在任何笔记里选中一个词，同样查；点 **加入生词本** 就会进入复习。

</details>

<details>
<summary><b>生词本</b></summary>

- **从笔记学说法：** 在自己的中文笔记里运行，AI 挑出 5–8 条值得学会用日语或英语说的词句（长笔记最多 12 条），每条给出地道说法、读音和一句为什么，能跳回原句。勾选后存成说法卡：复习时先看自己的中文和原句，说出来再翻面。
- **说法本：** 存过的词句都在一个标签页里。打开先是 **今天**：第一条该复习的放大，连同原句；**书架** 按来源笔记分，**潮汐** 按离记住还有多远分，**分类** 按想表达的意思分。可以搜索、修改、删除、手动添加。读音小字标在汉字上方。
- **这篇的说法：** 侧栏列出从当前笔记存下的词句，指针停在一条上，笔记里那句就亮起来。在侧栏的框里输入，或运行“反查我存过的说法”，用中文或外语都能找到存过的说法，回车插进笔记。
- 加词时记下来自哪篇笔记和日期（`收自 [[笔记]] · 日期`）；光标在某一行时，那句话会作为例句一起存下。
- 同一个词再加一次是合并，不是覆盖：你改过的释义保留，空着的栏补上，例句、标签和来源去重后合在一起。
- 收过的词再收一次时，可以把这句并进已有的某个义项，或者另存为新义项；每个义项单独复习，复习时正面给出原句。
- 阅读视图里，生词本里的词自动加下划线，日语动词、形容词变了形也认得（食べた 对应 食べる）；指针停上去看读音和意思。
- “发送词库到 Anki”经 AnkiConnect 插件一步送进 Anki：新词新建卡片，改过的更新，不会重复。
- “导出词库为闪卡笔记”生成 Spaced Repetition 插件能复习的笔记，卡片背面带例句和出处回链；每张卡有稳定 ID，重新导出会保留复习排程。也可以导出为 Anki 导入文件，再次导入时更新原卡，不会多出重复卡。

完整功能、联网说明和更新记录见 [英文说明](README.md) 和 [CHANGELOG.md](CHANGELOG.md)。

<table>
<tr>
<td width="50%"><img src="docs/screenshots/first-open.png" alt="还没配置 AI 服务时的侧栏"><br>还没配置时，侧栏会说缺什么，并给出“打开 AI 设置”和“先看示例”。</td>
<td width="50%"><img src="docs/screenshots/ai-settings.png" alt="服务商、密钥、接口地址、模型分开填，测试连接成功"><br>服务商、密钥、接口地址和模型分开填；<b>测试</b> 会直接说出哪里不对。</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/learn.png" alt="学习页显示今天要复习的词"><br>加进生词本的词，到期后出现在学习页。</td>
<td width="50%"><img src="docs/screenshots/review.jpg" alt="复习卡片"><br>一次复习一张卡，按记得的程度打分。</td>
</tr>
</table>

</details>

<details>
<summary><b>需要什么、花多少钱</b></summary>

| | |
|---|---|
| 插件本身 | 免费，不用注册账号，电脑和手机都能用，需要 Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> 或更新。 |
| AI 服务 | 一个兼容 OpenAI 格式的密钥。预设有 DeepSeek（默认）、通义千问、硅基流动、Kimi、智谱、OpenRouter、OpenAI，也可以填任何兼容接口。费用由服务商按用量收取，查一个词是一次很短的请求；**测试** 一次花费不到一分钱。硅基流动账户余额为 0 时，连免费模型也会拒绝。 |
| 词典和发音 | 免费公开来源，不需要密钥。可选：Merriam-Webster 密钥（同义词、医学释义），以及 OpenAI、Gemini 或有道的日语语音密钥。 |

</details>

<details>
<summary><b>AI 服务</b></summary>

在 **设置 → 翻译与模型** 里选服务商，接口地址和模型会自动填好，你只需要选好密钥。接口地址写到 `/v1` 也可以，插件会补上 `/chat/completions`。

| 服务商 | 默认模型 | 在哪里拿密钥 |
|---|---|---|
| DeepSeek（默认） | `deepseek-flash` | [platform.deepseek.com](https://platform.deepseek.com/api_keys) |
| 通义千问 | `qwen-plus` | [百炼控制台](https://bailian.console.aliyun.com/?apiKey=1) |
| 硅基流动 | `deepseek-ai/DeepSeek-V4.1-Flash` | [cloud.siliconflow.cn](https://cloud.siliconflow.cn/account/ak) |
| Kimi | `kimi-k3` | [platform.kimi.com](https://platform.kimi.com/console/api-keys) |
| 智谱 | `glm-5.3` | [bigmodel.cn](https://bigmodel.cn/usercenter/proj-mgmt/apikeys) |
| OpenRouter | `google/gemini-2.5-flash` | [openrouter.ai](https://openrouter.ai/keys) |
| OpenAI | `gpt-4o-mini` | [platform.openai.com](https://platform.openai.com/api-keys) |

**测试** 能分清这几种情况，并说该怎么办：还没填密钥；密钥被拒（401／403）；余额或额度不足；模型名不存在；等太久没回应；连不上接口地址。

</details>

<details>
<summary><b>数据发到哪里、存在哪里</b></summary>

| 内容 | 发给谁 | 存在哪里 |
|---|---|---|
| 你查的词或句子 | 你启用的词典和 AI 服务 | 插件文件夹里的查词缓存 |
| **从笔记学说法：** 笔记正文 | 你的 AI 服务（设置里给“从笔记学说法”选的那套；没选时，翻成日语用“日语分析”那套，翻成英语用“英语分析”那套），只在你点“开始”时发送。有选中就只发选中部分，否则发正文，最多 6000 字；frontmatter、代码块、`%%` 注释和链接地址不发。正文里出现的已存词句会一并告诉 AI，免得重复挑。第一次运行会先说明再发送。 | 不存；结果只留在内存里，关掉 Obsidian 就没了。你勾选加入的存进生词本 |
| API 密钥 | 只发给它所属的服务商 | 存在本机 Obsidian 的钥匙串里（**设置 → 钥匙串**）。`data.json` 只记密钥的名字，比如 `deepseek-api-key`，用同一个名字的其他插件可以直接选这把密钥。密钥不随库同步，换设备后要重新选一次。 |
| 本机程序（Claude Code、Codex、Antigravity） | 用你登录的账号发给该程序自己的服务 | **Antigravity（agy）** 会把每次对话连同发出的文字存进 `~/.gemini/antigravity-cli`。插件默认用完即删：每次请求结束后，按 agy 这次输出的 id 只删这一条，不碰你自己的其他对话；想留着就关掉“用完删除 agy 对话记录”。插件从不读取任何程序的登录信息。 |
| 生词本和复习记录 | 不发送；用“发送词库到 Anki”时，只发给本机的 AnkiConnect（`127.0.0.1:8765`） | 插件文件夹里的 `data.json` |
| 调试日志 | 不发送 | 只在开启调试模式时写；密钥和查询的原文不写进日志 |

</details>

<details>
<summary><b>安装</b></summary>

1. 从 [最新版本](https://github.com/Rexxall/obsidian-polyglot-helper/releases/latest) 下载 `main.js`、`manifest.json`、`styles.css`，放进 `<库>/.obsidian/plugins/polyglot-helper/`。（一般直接在 **设置 → 第三方插件 → 浏览** 里安装，这几步只用于手动安装。）
2. 在 **设置 → 第三方插件** 里启用 **Polyglot Helper**。
3. 在插件设置里选服务商、选密钥、点 **测试**。
4. 在侧栏查词，或在命令面板运行“英语分析”“日语分析”。常用的话可以设快捷键。

从 1.9.1 起，Release 里的三个文件都由发布工作流附上签名的构建来源证明（build provenance attestation）。核对下载的文件：`gh attestation verify main.js --repo Rexxall/obsidian-polyglot-helper`。

**从 1.5 及更早版本升级：** 插件 ID 改为 `polyglot-helper`。先停用旧版再启用新版，新版首次启动会自动导入旧目录里的设置、API 密钥和两个生词本；确认无误后删除旧版，快捷键需要重设一次。

</details>

MIT

# 从笔记学说法：哪个模型挑得好（实测 2026-12-01）

同一份 prompt、同样三篇脱敏示例笔记（面试复盘、组会记录、搬家手续），翻成日语各跑一次，组会记录另外翻成英语跑一次，每组共 4 条结果。示例笔记放在测试库 seed 的 `05 - 插件试用/Polyglot Helper/从笔记学说法/` 里。

## 结论

| | 推荐 | 理由 |
|---|---|---|
| 桌面端默认 | **Codex（本机）gpt-6.1-sol** | 一分钟以内能出结果的几组里，它的盲评分最高（7.75），平均 34 秒，4 次都是合格的 JSON |
| 要最好的质量 | Gemini 4 Neon xhigh（agy） | 两位评审都给了第一（8.50），8 次评审里 5 次被选为最好；但一次要 3–5 分钟，不适合点完就等的场景 |
| 要最快 | Codex gpt-6.1-terra | 11–16 秒，但盲评分最低（6.00）：挑的词偏基础，理由常常只是把答案复述一遍 |
| 手机端 | 跟随“日语分析／英语分析”那套 API | 手机跑不了本机 CLI，插件会自动改用这套。这次 API 模型都没测，原因见下 |

设置里已经加了单独的「从笔记学说法」选项，和查词用的配置分开。选了本机 CLI 的话，手机上会自动退回分析那套。

## 对比表

质量分来自盲评，满分 10 分。6 组结果按每篇笔记分别打乱、标成 A–F，交给 Codex gpt-6.1-sol 和 Gemini 4 Neon（agy，medium）两位评审各打一次，表里取 8 次评分（4 篇 × 2 位）的平均。评分标准写在给评审的 prompt 里：挑得是否有用、程度是否合适；外语是否地道；理由有没有讲出直译陷阱；最后给总分。

| 模型（怎么跑的） | 总分 | 有用 | 地道 | 理由 | JSON 合格 | 原文找得到 | 条数 | 耗时（4 次） | 费用 |
|---|---|---|---|---|---|---|---|---|---|
| Gemini 4 Neon **xhigh**（agy CLI） | **8.50** | 8.88 | 8.62 | 8.00 | 4/4 | 32/32 | 8,8,8,8 | 181–269 s，平均约 240 s | 订阅内；每次约 1.1 万输入、2.6 万输出，几乎全是思考 |
| Codex **gpt-6.1-sol**（codex CLI） | 7.75 | 7.88 | 8.62 | 6.88 | 4/4 | 30/30 | 7,8,7,8 | 22–54 s，平均 34 s | 订阅内；每次约 2.9 万输入（大半是 Codex 自带的说明）、1100 输出 |
| Claude **Opus 5.5** | 7.62 | 8.38 | 8.25 | 6.62 | 4/4 | 32/32 | 8,8,8,8 | 没测 | 没测 |
| Gemini 4 Neon **low**（agy CLI） | 7.50 | 8.00 | 7.75 | 6.88 | 4/4 | 30/30 | 8,7,8,7 | 25–33 s，平均 30 s | 订阅内；每次约 1.1 万输入、2500 输出 |
| Claude **Sonnet 5.5** | 7.00 | 8.00 | 7.25 | 6.25 | 4/4 | 31/31 | 7,8,8,8 | 没测 | 没测 |
| Codex **gpt-6.1-terra**（codex CLI） | 6.00 | 6.50 | 7.50 | 5.00 | 4/4 | 33/33 | 8,8,8,9 | 11–16 s，平均 14 s | 订阅内；每次约 2.9 万输入、440 输出 |
| DeepSeek、Anthropic API、Gemini API | 没测 | | | | | | | | |

- **JSON：** 6 组全部 4/4 输出了严格 JSON，没有包代码块，也没有多余的话。agy 加上 `--json-schema` 后在 1 条上同样合格，耗时没变（287 s）。
- **原文定位：** 所有模型给的原文片段都能在笔记里逐字找到，所以每条都能跳回原句。
- **按评审拆开看：** Codex 评审把 agy xhigh 和 Codex sol 并列第一（都是 8.5），agy 评审把 agy xhigh 排第一、Codex sol 排第五。agy xhigh 在两位评审那里都是第一；其余名次有偏自家的迹象，所以表里取平均。
- **Claude 没测耗时：** 本机 `claude` 命令行的登录已过期，插件里的 Claude Code 跑不了。这两组改用 Claude Code 子代理，读同一份 system 和 user prompt 作答，所以只能比质量。Rex 在终端登录一次之后就能补测耗时。
- **API 没测：** 运行环境里没有 DeepSeek、Anthropic、Gemini 的 API key。插件的 key 存在 Obsidian 的钥匙串里，这次没有去读。

## 评审指出的共性问题，已改进 prompt

1. **私人笔记的语体。** agy low 和 Sonnet 给日记体的笔记用了です/ます。prompt 现在写明：日记和个人笔记用简体，笔记本身是敬体或写给别人看时才用敬体。
2. **官方名称。** 所有模型都把邮局的「転居届」写成了「転送届」。prompt 现在要求手续、表格、机构用官方名称。
3. **编造禁令。** 有的理由说某个直译“不能说”，其实能说（例如「結論を下す」）。prompt 现在要求：直译确实错了才这样写。

改完后用 Codex sol 重跑了搬家笔记（30 秒），结果是「郵便局に転居届を出す」「転入届を出す」，全部是简体。其他组没有重跑。

## 把 agy 加进 rex-ai-kit：可行，改动约 80–120 行加测试

照 `src/cli.ts` 里 claude 和 codex 的写法：

| 要改的地方 | 内容 |
|---|---|
| `types.ts` | `localAgent` 的取值加上 `'agy'` |
| `catalog.ts` | 新增一条 provider：`Gemini（本机 Antigravity）`，常用模型 `gemini-4-neon`，推理强度分 low、medium、xhigh 三档 |
| `cli.ts` → `cliSpec` | 命令行 `agy --print=<prompt> --output-format json --model … --effort … --disable-slash-commands`。要求 JSON 时加 `--json-schema`。agy 没有 system prompt 参数，只能把 system 拼在 prompt 前面 |
| `cli.ts` → `applyCliLine` | 读 `--output-format json` 的一个对象：`response` 是正文，`usage` 是用量，`status` 是成败 |
| `node.ts` | 不用改，`find('agy')` 已经会搜 `/opt/homebrew/bin` |
| 测试 | `cliSpec` 和输出解析各补几条 |

要先定下来的风险：

- **提示词放在命令行参数里。** `--input-format stream-json` 能从 stdin 读，但它要的消息格式和 Claude 的不同（报错说缺少 `event` 字段），这次没摸清。macOS 上参数够长，Windows 的命令行有约 3.2 万字符的上限。
- **会存对话。** agy 会把对话存进 `~/.gemini/antigravity-cli/conversations`，没有找到类似 Claude 的 `--no-session-persistence` 的开关。也就是说，笔记内容会留在本机的 agy 历史里。插件不碰这个目录，符合“不读登录数据”的约束，但隐私说明要写上这一条。
- **自带工具。** agy 是带工具的 agent，没有 `--tools ''` 这样的开关，要靠 `--sandbox` 或 `--mode plan` 限制，具体效果还没测。
- **启动开销。** 每次固定约 1 万输入 token（agy 自带的说明），比 Claude Code 精简后的约 880 多，比 Codex 的约 2.9 万少。
- **速度取决于推理强度。** xhigh 质量最好但要 3–5 分钟；low 只要 30 秒，质量和 Codex sol 接近。medium 和 high 没测，可能是两者之间的平衡点。

**Gemini（xhigh）质量胜出，但慢到不适合做默认。** 要不要把 agy 加进 rex-ai-kit，请插件线和 Rex 定。如果加，建议默认档位用 medium 或 high，先补测这两档的耗时。

## 原始数据

每组输出、用量、评审原文和打乱对照表存在插件线共享笔记目录的 `PG挑词模型实测_2026-12-01/`，没有提交进仓库。

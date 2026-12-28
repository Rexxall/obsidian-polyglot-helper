<p align="right"><a href="README.zh-CN.md">中文</a> · <a href="README.ja.md">日本語</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.png">
  <img src="assets/readme/hero-light.png" width="100%" alt="Polyglot Helper: a postage stamp printed with a Japanese note, 駅前 selected and its word card open with the reading えきまえ, in front of a station and Add to word list; a blue postmark on the corner.">
</picture>

<p align="center"><a href="https://community.obsidian.md/plugins/polyglot-helper"><b>Install from Obsidian</b></a> · <a href="https://rexxall.github.io/polyglot-helper/">See how it works</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/demo-dark.svg">
  <img src="assets/readme/demo-light.svg" width="100%" alt="Three steps in Polyglot Helper: selecting 駅前 in a Japanese note shows its reading and meaning with Add to word list; the phrasebook opens on today's due phrases, the first one large with its reading and sentence; a review card for timetable with its pronunciation and meaning shown.">
</picture>

## Start in three steps

1. Install **Polyglot Helper** from *Settings → Community plugins → Browse* and enable it.
2. Select a word in a note, right-click and choose **Quick word card**.
3. Press **Add to word list**. It comes back for review, and is underlined wherever you read it.

**Needs** Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END -->+, <!-- DOCS-SYNC:START platform -->desktop or mobile<!-- DOCS-SYNC:END -->. **Costs** nothing for the plugin and the dictionaries, no account. Full entries, the sentence meaning and Learn to say it use an AI service of your own: a key from OpenAI, Anthropic, Gemini, DeepSeek or another provider, billed by that provider (one lookup is a short request), or Claude Code, Codex or Antigravity already signed in on your computer.

## Everything else

<details>
<summary><b>Use it from your AI agent</b></summary>

[`skills/polyglot-helper/`](skills/polyglot-helper/) contains the commands and file formats your agent can use.
Copy the folder into `~/.claude/skills/` for Claude Code or `~/.codex/skills/` for Codex.
Enable **Settings → General → Command line interface** in Obsidian Desktop.

</details>

<details>
<summary><b>Something not working?</b></summary>

Something not working? [Copy a fix-it prompt](docs/troubleshooting.md) for your AI assistant.

</details>

<details>
<summary><b>First run, step by step</b></summary>

1. Install and enable Polyglot Helper, then click the book icon in the left ribbon to open the side panel.
2. Press **See an example**. It writes a short note marked as a demo (delete it whenever you like) and puts “postpone” in the lookup box.
3. In **Settings → Polyglot Helper → Translation and models**, pick a provider and a key from Obsidian's Keychain, then press **Check**.
4. Press **Look up**. Next time, select any word in a note and look it up the same way; **Add to word list** keeps it for review.

</details>

<details>
<summary><b>Every feature</b></summary>

- **Lookup card:** select a word and run **Quick word card** (or right-click). A card opens next to the word with the reading, a short meaning, what it means in this sentence and one example.
- **English:** definitions, phonetics, examples, collocations, etymology, idioms, slang and, if you turn it on, medical usage. Free Dictionary, Cambridge, Merriam-Webster, Urban Dictionary, Etymonline, TheFreeDictionary idioms and Tatoeba are queried in parallel, and the model merges them into one entry, staying with what the dictionaries say.
- **Japanese:** kana reading, meaning, examples from Jisho and Tatoeba, related words, and speech from OpenAI, Gemini or Youdao.
- **One button in the side panel:** a word or set phrase is looked up, a sentence is translated into Chinese; the button says which before you press it, and **Translate instead** / **Look up instead** next to it switches.
- **Quick translation** of a selection into Chinese or Japanese.
- **Language of full entries:** for a new install, meanings, translations and notes follow the interface language (Chinese for a Chinese Obsidian, English otherwise); if you used the plugin before, they stay in Chinese. **Settings → Translation and models → Explain full entries in** changes it.
- **Learn to say it:** run it on a note in your own language and the AI picks 5–8 phrases worth learning to say in Japanese or English (up to 12 in a long note), each with the natural way to say it, the reading and a line on why, linked back to its sentence. Tick the ones you want; they become saying cards: in review you see your own words and the sentence first, say it, then flip.
- **Phrasebook:** everything you saved, in one tab. It opens on **Today**, the first due phrase large with its sentence, and in a wide window its meaning, sentence and source beside it; **Shelf** groups phrases by the note they came from, **Tide** by how close they are to learned, **Topics** by what you want to say. Search, edit, delete or add entries there. Readings sit small over the kanji.
- **Phrases in this note:** a side panel with what you saved from the note you are in; point at one and its sentence lights up. Type in its box, or run **Find a phrase I saved**, to find a saved phrase in either language and put it into the note.
- **Where results go:** the side panel, the selection, the end of the note, a new note or a fixed file, with separate paths per language.
- **Word list:** one click adds a word with the note and sentence it came from; adding it again merges. Review on a schedule you can change (default 1, 3, 7, 14, 30, 90, 180 days); the status bar shows how many are due.
- **Several meanings:** adding a word you already saved lets you put this sentence under an existing meaning or keep it as a new one, reviewed on its own.
- **Review in the sentence:** set **Review card face** to *Sentence* and a word card asks what the word means in a sentence you saved it from, the word marked. Each review takes the next saved sentence; words with none show the word.
- **Saved words while reading:** in reading view, words from your list are underlined, Japanese verbs and adjectives in any conjugated form too (食べた for 食べる); point at one for its reading and meaning.
- **Send to Anki** in one command through the AnkiConnect add-on: new words become cards in your deck, changed ones are updated, nothing is duplicated.
- **Export** to a Spaced Repetition flashcard note or an Anki import file. Each card has a stable id and a link back to its note, so re-exporting keeps the schedule and re-importing into Anki updates the same cards. It asks before replacing a file it did not write.
- **Cache:** the same lookup costs nothing the second time; the cleanup panel only touches the plugin's own cache.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/first-open.png" alt="Side panel before any AI service is set up"><br>Before setup, the panel says what is missing and offers the AI settings or an example.</td>
<td width="50%"><img src="docs/screenshots/ai-settings.png" alt="An AI configuration: provider OpenAI, no key selected yet, Link and Check buttons, model gpt-6-luna"><br>Pick a provider, a key from Obsidian's Keychain and a model; <b>Check</b> tests the key.</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/learn.png" alt="Learn page: today's review with 10 due, Learn to say it from this note, and the words due today"><br>The Learn page: what is due today, and Learn to say it for the note you have open.</td>
<td width="50%"><img src="docs/screenshots/review.jpg" alt="A saying card after the flip: the Chinese sentence with 転入届を出す filled in, its reading, why it is said that way, and Forgot, Unsure and Knew it"><br>A saying card: your own sentence, the phrase filled in when you flip it. Grade how well you knew it.</td>
</tr>
</table>

</details>

<details>
<summary><b>What you need and what it costs</b></summary>

|                                |                                                                                                                                                                                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The plugin                     | Free, no account. Works on desktop and mobile with Obsidian <!-- DOCS-SYNC:START min -->1.11.4<!-- DOCS-SYNC:END --> or later.                                                                                                                                                                                                                         |
| An AI service                  | One key from OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter, Qwen (通义千问), Kimi, Zhipu GLM (智谱), SiliconFlow (硅基流动) or any OpenAI-compatible server, billed by that provider per use; one word lookup is a short request. Or no key: Ollama and LM Studio, or Claude Code, Codex and Antigravity signed in on this computer (desktop only). SiliconFlow refuses even its free models while the account balance is zero. |
| Dictionaries and pronunciation | Free public sources, no key. Optional keys: Merriam-Webster (thesaurus and medical sections) and OpenAI, Gemini or Youdao for Japanese speech.                                                                                                                                                       |

</details>

<details>
<summary><b>AI services</b></summary>

Each AI configuration is a provider, a key from Obsidian's Keychain (**Settings → Keychain**) and a model. Keys are kept under shared names such as `openai-api-key`, so a key saved once serves every plugin that uses that name. New configurations start on OpenAI `gpt-6-luna`; **Translation and models** also sets which configuration quick translation, English analysis, Japanese analysis and Learn to say it each use.

| Provider | Recommended models | Key |
| --- | --- | --- |
| OpenAI | `gpt-6-luna`, `gpt-6.1-terra`, `gpt-6.2-sol` | [platform.openai.com](https://platform.openai.com/api-keys) |
| Anthropic (Claude) | `claude-haiku-5-5`, `claude-sonnet-5-6`, `claude-opus-5-6` | [platform.claude.com](https://platform.claude.com/settings/keys) |
| Google Gemini | `gemini-3.5-flash-lite`, `gemini-3.8-flash` | [aistudio.google.com](https://aistudio.google.com/apikey) |
| DeepSeek | `deepseek-flash` | [platform.deepseek.com](https://platform.deepseek.com/api_keys) |
| OpenRouter | from the provider's list | [openrouter.ai](https://openrouter.ai/keys) |
| Qwen (通义千问) | `qwen-plus` | [Bailian console](https://bailian.console.aliyun.com/?apiKey=1) |
| Kimi (Moonshot) | from the provider's list | [platform.moonshot.cn](https://platform.moonshot.cn/console/api-keys) |
| Zhipu GLM (智谱) | `glm-5.3-flash`, `glm-5.3` | [open.bigmodel.cn](https://open.bigmodel.cn/usercenter/apikeys) |
| SiliconFlow (硅基流动) | `deepseek-ai/DeepSeek-V4.1-Flash` | [cloud.siliconflow.cn](https://cloud.siliconflow.cn/account/ak) |
| Ollama, LM Studio | your local models | no key |
| Claude Code, Codex, Antigravity (agy) on this computer | the program's own models | no key; desktop only, runs under your own sign-in |
| Other (OpenAI compatible) | any | your server's |

**Check** confirms the key and lists the models it can use, with the balance where the provider shows one. **Advanced** takes a server address for a proxy or a self-hosted server. When an analysis fails, the notice names the service and the cause: no key, key rejected, out of quota, model missing, timed out, offline. On phones, Learn to say it uses the analysis configuration instead of a program on this computer.

</details>

<details>
<summary><b>Privacy and data</b></summary>

| What                               | Goes to                                         | Stored                                                                                                                                                                             |
| ---------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The word or sentence you look up   | The dictionaries you enable and your AI service. The quick word card also sends your AI service the sentence the word is in, without comments | Lookup cache in the plugin folder |
| **Learn to say it:** the note text | Your AI service (the one chosen for Learn to say it, otherwise the Japanese or English analysis configuration), only when you run the command, never when a note opens. Only the selection if there is one, otherwise the body, up to 6,000 characters either way; frontmatter, code blocks, comments (`%%` and `<!-- -->`) and link targets are left out. Saved phrases that occur in that text are named so they are not picked again. The first time for each service, it says what goes where and waits for you to press Start; when the service changes, also because a phone cannot run a program on your computer, it asks again. | Nowhere; the list stays in memory until Obsidian closes. Phrases you add go into the word list |
| Your API keys                      | Only to the service they belong to              | In Obsidian's Keychain on this device (**Settings → Keychain**). `data.json` keeps only each key's name, such as `deepseek-api-key`, so other plugins using the same name can pick the same key. Keys do not sync with the vault; on another device you choose them once more. |
| A program on this computer (Claude Code, Codex, Antigravity) | The program's own service, under your sign-in | **Antigravity (agy)** saves every conversation, with the text sent, in `~/.gemini/antigravity-cli`. By default the plugin deletes each one as soon as the request ends, by the id agy printed for it, and never touches your other conversations; turn off *Delete agy conversations after use* to keep them. The plugin never reads any program's sign-in data |
| Word list and review history       | Nowhere by itself. **Topics → Group them** in the phrasebook sends your saved phrases and their meanings to the AI service it names, each time you press it | `data.json` in the plugin folder. Moving a word list from 1.12.0 or earlier first saves it as `old-word-list-backup-<date>.json` there. This device also keeps a copy in Obsidian's own storage outside the vault (IndexedDB), to put back words a sync tool dropped |
| Debug log                          | Nowhere                                         | Written only when debug mode is on; keys and looked-up text are left out                                                                                                           |

**Network use.** Depending on the sections you enable, lookups go to your AI service and to dictionaryapi.dev, Cambridge Dictionary, Etymonline, Merriam-Webster (with your key), Jisho, Tatoeba, YourDictionary, WordHippo, The Free Dictionary idioms and an unofficial Urban Dictionary API. Speech uses the OpenAI, Gemini or Youdao service you pick. **Send word list to Anki** talks only to AnkiConnect on your computer (`127.0.0.1:8765`). There is no account and no server of our own.

</details>

<details>
<summary><b>Install by hand, verify a release, upgrade from 1.5</b></summary>

Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Rexxall/obsidian-polyglot-helper/releases/latest) into `<your vault>/.obsidian/plugins/polyglot-helper/`, then enable **Polyglot Helper** in **Settings → Community plugins**. Most people install it from **Settings → Community plugins → Browse**; these steps are only for installing by hand.

From 1.9.1 on, the three release files carry a signed build provenance attestation from the release workflow. To check a download: `gh attestation verify main.js --repo Rexxall/obsidian-polyglot-helper`.

**Upgrading from 1.5 or earlier.** The plugin ID changed from `obsidian-polyglot-helper` to `polyglot-helper`. Turn the old plugin off, then the new one on; do not run both, they register the same panes. On first start the new version copies the old settings, API keys and both word lists with their review history, and leaves the old folder untouched. The lookup cache is not carried over, and hotkeys need assigning again.

</details>

<details>
<summary><b>Known limits</b></summary>

- Some sources are web pages, not APIs (Cambridge, Etymonline, idioms). If a site changes its layout, that section comes back empty.
- An entry is only as good as the model you pick; check unusual words against a dictionary.
- **Several devices:** words added, changed, reviewed or deleted on each device are merged when `data.json` syncs. Update the plugin on all of them: a device still on 1.14.2 or earlier can drop the others' words or bring deleted ones back. Other settings are not merged; the last device to save wins. If `data.json` is damaged and cannot be read, it is copied to `data-unreadable-<date>.json` in the plugin folder before anything is saved over it.
- Speech and large word lists are slower on phones.

</details>

Issues: [github.com/Rexxall/obsidian-polyglot-helper/issues](https://github.com/Rexxall/obsidian-polyglot-helper/issues). Changes in each version: [CHANGELOG.md](CHANGELOG.md). Building from source: [CONTRIBUTING.md](.github/CONTRIBUTING.md). MIT licence.

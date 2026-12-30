# Changelog

## 1.16.0

- **The phrasebook opens on today's first due phrase**, large, with its sentence. In a wide window the meaning, sentence and source are beside it.
- **One button in the side panel** looks up a word or set phrase and translates a sentence. It says which before you press it, and you can switch.
- When more than 50 are due, the practice button says that the first 50 come up.
- A data file that cannot be read is never overwritten: it is copied first. Settings come back when the file is whole again.
- The oldest word list moves over with its dates, sentences and reviews.
- A review counts before the last page is shown, and also with the word list off.
- A Japanese lookup that is added automatically is saved with the right meaning, and words such as *constructor* can be saved.
- A quick translation goes into the note it was asked from, and a cancelled multi-line analysis stops writing.
- Cards are sent to Anki once at a time. A phrasebook form and search text stay while the page updates, and a long list of picked phrases scrolls.
- Recommended models are up to date: Claude Sonnet 5.6, Claude Opus 5.6 and GPT-6.2 Sol. When a service lists a newer version of a recommended model, that one is recommended instead. A model you already chose stays as it is.

## 1.15.0

- **Learn to say it** and the quick word card never send comments (`%% %%`, `<!-- -->`), code blocks or link targets, wherever they are in a line or a selection, and never more than 6,000 characters. You are asked once for each AI service, and again when it changes, for example on a phone. After this update it asks once more.
- Reviews follow the intervals in the settings: 1, 3, 7, 14, 30, 90, 180 days by default. **Forgot** starts a word over. Due dates already set stay as they are; **Bring late reviews forward** in the settings counts the words earlier versions put off for too long and, after a backup, moves them.
- Changing a word's spelling updates its underline at once, and adding the old spelling later makes a new card.
- The save button in a full entry shows a word as saved only when it was, and saves the word you looked up.
- Exporting asks before it replaces a file it did not write.
- Undoing a Language Learner import works after an import that was cut off, and restores the notes of words you have reviewed since.
- **Several devices keep one word list.** Words added, changed, reviewed or deleted on each device are merged when `data.json` syncs, instead of the last device to save wiping the others' words. Update the plugin on every device: one still on 1.14.2 or earlier can drop words or bring deleted ones back. The first time, the list is backed up in the plugin folder.

## 1.14.2

- **A failed analysis is never written into the note.** When the AI gives an error or an empty answer, a Japanese analysis stops with a message; the selected text, the cache and the history stay as they were. When only some of several lines fail, the notice says how many were done.
- **Replacing a selection is stricter about repeated words.** If the note changed while the lookup ran and the word is there more than once, the note is left alone and the result goes to the side panel, which opens if it was closed.
- **Undo last import undoes the last import only.** It is not offered for an earlier one when the newest import's backup could not be finished. Imports made at the same time each keep their own backup, and an unfinished backup is kept instead of being deleted after a week.
- If saving an import fails, the message says where its backup is.
- **Errors from Claude Code, Codex and Antigravity (agy) no longer show keys or passwords** that the program printed. An agy run that ends without a full answer now fails with a clear message instead of being used.

## 1.14.1

- **Clearing the cache never deletes your files.** *Clear audio cache* and *Clear translation cache* used to delete whole folders (the Japanese audio folder you set, `Audio/Japanese`, a `voice-cache` folder in the vault) with everything in them; they now move only the audio files the plugin made (`…_<code>.mp3`) to the trash and leave folders and anything else alone.
- The side panel's quick translation in *Replace selection* mode replaces only the text that was looked up, in the note it came from; a selection made elsewhere while the answer came back is left alone and the result is appended instead.
- The two quick-translation commands are named for what they read: the selection (also in reading view), or the clipboard when nothing is selected.
- An import stopped because a word changed while its backup was being written leaves no backup behind, so *Undo last import* still undoes the last import that happened.
- *Undo last import* is offered only for imports made by this version, which record what they wrote. A 1.14.0 import cannot tell a card you edited or made again since from the imported one, so it is no longer undone (its backup file stays in the plugin folder).
- **Replacing the selection never writes over other text.** If the note changed while the lookup ran (a line typed above), the result goes where the selected text is now when it is there once as a whole word, and at the end of the note when it is gone or there more than once; also in a note open in the editor.
- A Japanese entry opened again from the history uses your AI configuration, and an entry made without one (only the *No AI configuration* line) is not cached as the word's entry.
- The old word list (`vocabItems`) is copied into the word lists once; a word you delete afterwards no longer comes back when Obsidian restarts.
- **Antigravity (agy) answers come back whole, and leftovers are shown.** The full answer from agy's final line is used instead of the pieces streamed before it; an answer that arrives just before the time limit is kept even if cleanup runs past it; and when agy keeps a copy of a request (no conversation id came back, or deleting it failed), a notice says so with the command to remove it, instead of only the developer console.
- **Undoing a Language Learner import keeps what you did since.** A card the import added and you then reviewed, renamed, made a favourite or gave a reading, a card you deleted and made again by hand (even with the same meaning), and a meaning you edited after the import all stay; only cards and fields still exactly as the import left them go. With a backup from 1.14.0, which has no record of what it wrote, a card with any review on it stays.
- **Importing no longer overwrites words added or reviewed meanwhile.** The backup is written first and the import applied in one step after it; if a word the import would write changed in the meantime, nothing is imported and it asks to be run again.
- If writing the backup fails the word list is left as it was; if saving it fails, only what that import wrote is taken back (words added or reviewed meanwhile stay) and its backup is removed, so *Undo last import* still undoes the last import that was saved and pressing Import again imports again.
- *Undo last import* only uses the plugin's own backups; a copy you saved under another name in the plugin folder is never read or changed. Backups made before an import are ignored by git in the source repository.
- An English card you renamed is matched by the word it now shows, so importing the old word no longer merges into it.
- A word added automatically keeps its own meaning: from an English entry, not a section title such as 核心释义 or the *查看图片* link (also with only dictionary results); when several words are looked up at once, not another word's, even when the first one's lookup failed; from a Japanese entry, its 中文翻译 line or plain Chinese that is not the word or a longer word made from it, never a part of speech, a section name or a Japanese sentence. With English explanations a Japanese word with no Chinese line is not added automatically, rather than with a wrong meaning. A Japanese entry opened again from history is titled by its dictionary form in English explanations too.
- **Full entries in English stay in English** after a new install restarts; before, the first save left the choice out and the next start read the settings as older ones (Chinese). Opening a full entry from history uses the language it was looked up in. English entries leave out Tatoeba's Chinese translations; batch Japanese entries and automatic adding read the English labels (*Dictionary form*, *Reading*).
- The lookup card offers *Full entry* for English words always (the dictionaries work without AI), and for Japanese words when the configuration chosen for Japanese analysis can run.
- If Language Learner's settings file in this vault cannot be read, or is not settings (`null`, `[]`, a database name that is not text), nothing is imported, instead of reading the default database, which may be another vault's.
- Meanings that differ only in a comparison or `+` (`x > 0`, `x < 0`, `C++`, `C`) are no longer treated as the same meaning.
- The sentence card marks the word itself (*car* in "I carried a car.") and its regular forms and hyphenated compounds rather than a longer word that starts with it.
- *Also find split phrases (experimental)* no longer shows a part twice when a phrase like 時には〜時には starts a paragraph.
- Moving the old word list counts its new cards in the statistics.
- *Check* asks the provider which models the key can use (or looks for the program on this computer); it does not try the model you picked.
- **Antigravity (agy) on this computer, safer:** only agy's own cleanup command removes the conversation a request made, so the plans and other files agy keeps are no longer deleted; pressing Cancel while that cleanup runs now cancels; and a run that stops early (an error exit, or no final answer) is reported as a failure instead of being used as a complete answer. Picking a listed model also closes the box of a model typed earlier, so typing there can no longer change it.

## 1.14.0

- **Full entries in English.** In an English Obsidian a full entry explains the word in English: meanings, example translations, related words and the practice sentence. *Settings → Translation and models → Explain full entries in* chooses the interface language, Chinese or English. If you used the plugin before, entries stay in Chinese until you change it.
- **No AI service yet?** The lookup card keeps its reading and meaning and offers *Full entries need AI*, which opens the settings where AI services are; settings also open there while no service is set up. Before, *Full entry* replaced the card with one line of error.
- The parts of speech on a word card never show raw `<ruby>` markup, and a long explanation the model put there is shown as a line instead of a row of pills. Long pills wrap, so *Add to word list* is no longer cut off at the card's right edge.
- A Japanese full entry no longer makes an empty audio folder when no audio is made.
- English shows the word list's source line as *From …*, and *Mastery* stays on one line in a narrow card.
- **AI model picker.** A model you pick from the list is saved, so *Check* and requests use the model the menu shows. With no model chosen the menu says *Choose a model*; for Claude Code, Codex and Antigravity on this computer it says *Use the CLI's default*, and the program keeps choosing its own model as before. Opening settings never changes a saved model.
- **Review a word in the sentence you read it in.** Set **Review card face** to *Sentence* and a word card leads with a sentence you saved it from, the word marked in it (the whole form, so *deliberated* for *deliberate*), and asks what it means there. With several sentences saved, each review takes the next one, preferring those that contain the word. Words with no saved sentence show the word. The default stays *Word*, the card as before.
- Moving the old word list (1.12.0 and earlier) now keeps each word's star, date added, last review and review count, and keeps a different meaning of a word already in the word list as a second meaning instead of dropping it. The old list is backed up to `old-word-list-backup-<date>.json` in the plugin folder before it is cleared, a second backup on the same day gets its own name, and the move is saved once. It no longer turns on learning progress tracking by itself; a notice says how many words moved.
- A very long word no longer runs off the review card in a narrow sidebar.
- **Import from Language Learner.** With *Track learning progress* on, *Settings → Learning and interface → Import from Language Learner* reads the word list Language Learner keeps on this device and shows what it would bring in: how many words are new, and every word whose meaning differs from yours, each with a choice to merge it or keep it as a second meaning. Nothing is written until you press Import; Language Learner's own data is never changed. A word list kept on a Language Learner server is not on the device and is not read. *Undo last import* takes back what the import added or changed and keeps reviews you did since.
- **Also find split phrases (experimental)**, off by default, under *Mark saved words while reading* and greyed out while that is off. Entries written with *sb*, *sth* or 〜 also light up when their parts are apart: *call sb out* in *They called him out*, *take sth into account* in *He took it into account*, 〜に気をつける in 車に十分気をつけて. Both parts open the same card. It matches only when a pronoun, a name or a short noun phrase sits where *sb* or *sth* is, and leaves a Japanese particle alone when another verb or adjective comes before the phrase, so it misses some uses rather than underline wrong ones. An entry without a placeholder (*pick up*) still matches only as written.

## 1.13.0

- **Learn to say it.** Run **Learn to say it from this note** (or press the row on the Learn page) and the AI reads the note and picks 5–8 phrases worth learning to say in Japanese or English, up to 12 in a long note. Each comes with the natural way to say it, the reading, one line on why (usually what a word-for-word translation gets wrong) and a link back to its sentence. It runs in the **Phrases in this note** side panel, not over the note: keep reading and writing while the AI reads, jump to a sentence without losing the list, and switch notes without losing the picks. Tick the ones you want and they become saying cards: in review you see your own words and the sentence first, say it, then flip. Phrases already in your word list are skipped; adding one again merges.
- The note is sent to your AI service only when you press Start. The first run says what is sent: the selection, or the body up to 6,000 characters without frontmatter, code blocks and `%%` comments. A long note is read from the paragraph the cursor is in.
- **Learn to say it** has its own AI setting, apart from lookups. A program on this computer (Claude Code, Codex) is replaced by the analysis configuration on phones.
- **Gemini through Antigravity (agy) on this computer** joins Claude Code and Codex as an AI service that needs no key (desktop only). agy saves each conversation in `~/.gemini/antigravity-cli`; by default the plugin deletes each one when its request ends (only that one, by its id). *Delete agy conversations after use* turns this off.
- **Phrases in this note**, a side panel next to the note you are in: the sayings and words you saved from it, with when each comes back. Point at one (or move to it with the arrow keys) and its sentence lights up in the note; Enter or a click goes there.
- **How do I say…** Type in the panel's box, or run **Find a phrase I saved**, in your own words or the other language: it searches everything you saved, 告别过去 finds 完成与过去的告别, and Enter puts the phrase into the note. If it was due, the notice asks whether you recalled it yourself before counting a review. When nothing is saved, it offers to look up the Japanese. **Practise N from this note** reviews just that note's due cards.
- **Phrasebook**, a tab with everything you saved, three ways in: **Shelf** (a book per note it came from; the thicker the spine, the more it gave you), **Tide** (lanes from due to learned) and **Topics** (the AI groups phrases by what you want to say, only when you press Group; the groups are kept). Pick one to see it in full with its sentence and source; in Tide a phrase opens in place. **Practise today's N** at the top starts review from any view. Keyboard: arrow keys switch views.
- **The phrasebook is the one word list.** Search it, edit or delete an entry (from its detail, with a confirmation), add one by hand; exports to flashcard notes and Anki sit in its ⋯ menu. The old *management panel* and *word list* views are gone: a new ribbon icon, *Open the phrasebook* and review's menu all open the phrasebook, and their tabs close on start.
- **Add to word list** (command) now puts the word in the real word list, so it comes up in review. Words saved by the old command, which review never saw, move over on first start.
- **Today** is where the phrasebook opens: the first due phrase large with its sentence, the rest below, each one click from review or its note. A very long phrase is set a size smaller.
- Saying cards show your sentence with a gap where the phrase goes; flipping fills it in.
- The word card leads with the sentence you were reading, the word marked in it. List dashes, bold and link brackets from the note are left out of that sentence, and a Japanese sentence is shown as Japanese.
- Settings, notices and the cache cleanup no longer start their text with emoji.
- Readings now sit small over the kanji instead of a second line of kana. A reading at the start of a line starts flush with it, and neighbouring readings keep apart without a wide gap.
- Plugin buttons keep their shape in themes that draw buttons as pills.
- Dialogs set their own text colour, so a theme can no longer leave dark text on a dark background.
- Saying cards export to Spaced Repetition and Anki the right way round, with your words and the sentence on the front.
- Adding words no longer fails on a word list saved without daily statistics.

## 1.12.0

- **Every AI configuration uses the shared AI service.** OpenAI, Anthropic and Gemini come first, then DeepSeek, OpenRouter, Qwen, Kimi, Zhipu, SiliconFlow, Ollama, LM Studio, Claude Code and Codex on this computer, and any OpenAI-compatible server. Keys are picked from Obsidian's Keychain under shared names, so a key saved once serves every plugin. **Check** lists the models the key can use and shows the balance where the provider offers one; the model menu puts recommended picks first. New configurations start on OpenAI `gpt-6-luna`.
- Your configurations, their names, models and on/off state, and which one each feature uses, move over on first start. The old single English and OpenAI settings become a configuration only if a key was chosen for them; speech and dictionary keys are unchanged.
- When an analysis fails, it says which service failed and what to do next: no key, key rejected, out of quota, model missing, timed out, offline.
- Quick translation and the word card no longer ask for the old English AI key when a configuration is ready.
- Claude 5 models get no temperature, like OpenAI's reasoning models, so their requests are not refused.
- **Serif numbers** (on by default): the due count on the review card is set in Didot italic, Georgia where Didot is not installed. Turn it off in settings.

## 1.11.2

- **Common English words are no longer underlined or auto-saved.** Articles, prepositions, pronouns, forms of "be" and conjunctions (the, of, it, is, and…) are left alone in reading view even if they are in your word list, and **Add to the word list automatically** skips them. Saving one by hand still works; remove old entries from the word list yourself.

## 1.11.1

- **A class for your own note style.** Word-card notes and the fixed log file the plugin creates get `ih-clip` in their `cssclasses`, so a CSS snippet in your vault can style them. The plugin ships no style for it and never changes your own notes; change or clear the class under **Settings → Note CSS class**. Classes already on the note are kept.
- **Word selection mode no longer reads the clipboard every second.** The clipboard is read once, when you copy inside Obsidian. Text copied in other apps is no longer picked up.
- Replacing a selection in a file reads and writes in one step, so an edit made while the lookup ran is not overwritten.

## 1.11.0

- **Saved words are marked while you read.** In reading view, words from your word list are underlined; point at one to see its reading, meaning and the note it came from, with no lookup. Japanese verbs and adjectives are found in their conjugated forms (発表した for 発表する, 足りなく for 足りる, 新しかった for 新しい), English words with common endings (queues, studied). Mastered words are left alone. One matcher is built per word-list change, so a long article opens as fast as before. Turn it off under **Learning and interface**.
- **Send word list to Anki.** A new command sends every card straight to Anki through the AnkiConnect add-on, into the deck set in settings (default "Polyglot"), with a "Polyglot Helper" note type. Each note keeps the card's stable id, so sending again updates changed cards and adds only new ones, even after you move them to another deck. Anki must be open with AnkiConnect installed; the import file export stays for those without it.
- Building the Japanese processor and counting due words wait until the workspace is drawn.
- `CONTRIBUTING.md`: check startup time before a release.

## 1.10.0

- **Keys in secret storage.** API keys move out of `data.json` into Obsidian's Keychain, its secret storage; every key field in settings now picks a key by name. Keys saved before are moved on first start, under names other plugins can share, such as `deepseek-api-key` or `gemini-api-key`; if another plugin already keeps a different key under that name, this plugin uses its own name instead. Afterwards `data.json` holds no key, and the device key used to encrypt them is removed. Keys no longer sync with the vault: on another device, choose them again.
- Requires Obsidian 1.11.4 or later, the first version with secret storage.
- The Merriam-Webster thesaurus and medical keys can be chosen in settings, under English sections.
- The Youdao app ID is an identifier, not a secret, so it is shown and saved as plain text; the app secret moves to secret storage.
- The speech key no longer claims to fall back to another key, which it never did.
- Lint uses Obsidian's own `eslint-plugin-obsidianmd` rules with type information, in a second pass without Node's types as the community directory scanner sees the code; warnings fail it.
## 1.9.1

- Releases are built by a GitHub workflow from the version tag, which checks that the tag matches every version file, then attests `main.js`, `manifest.json` and `styles.css` with signed build provenance. The README shows how to verify a download with `gh attestation verify`.
- Every push and pull request runs lint, Stylelint, the tests and the build.
- The first word added to a new word list now says where it went and how to review it (“Saved to your word list. Click “to review” in the status bar to review it.”), instead of “Word list turned on”.

## 1.9.0

- **One word, several meanings.** Adding a word that is already in the word list asks where this sentence goes: into one of the meanings you saved, or as a new meaning (the meaning in this sentence comes first). Each meaning has its own reviews, and its card shows the sentence on the front so you know which meaning is asked.
- **Exports keep their identity.** Every word has a stable id. The flashcard note marks each card with it, so re-exporting keeps each card's Spaced Repetition schedule even after you edit the meaning. The Anki file puts the id in Anki's GUID column, so importing it again updates the same notes instead of adding copies. The first import of this format into a deck made from an older Anki export can still add copies once.
- Each card links back to the note the word was collected from: a `[[link]]` in the flashcard note, an `obsidian://` link in Anki.
- Words already in your list get their id on first start, the same id on every synced device.
- A word added from the lookup card records the local date of collection; before, it could show the previous day early in the morning.

## 1.8.2

- Settings show fewer descriptions: rows whose name already says what they do have none. Notes about cost, side effects and which setting wins remain.
- The Advanced settings page is gone. Debug mode is at the end of the Cache page; the "Save settings automatically" switch, which did nothing, is removed.
- The side panel's empty state is one line shorter.
- The README is shorter, with Chinese and Japanese versions in their own files.
- The stylesheet no longer sets the same property twice in one rule. Nothing looks different.

## 1.8.0

- Passes the community directory's code checks with no warnings. The stylesheet no longer uses `!important`, `all: unset` or `:has()`: buttons and fields reset only the properties they need, the plugin marks the first and last row of each settings group itself, and reduced motion turns animations off through a more specific selector. Nothing looks different.
- The source date of a word added from the side panel is worked out without Moment.js; it is still the local date.
- `npm run lint` checks types the way the directory does, and checks the stylesheet; any warning fails it.

## 1.7.0

- **AI settings in four fields.** Each AI configuration is now provider, API key, endpoint and model, filled in separately. Pick a provider and the endpoint and default model are filled in: DeepSeek (the default), Qwen (通义千问), SiliconFlow (硅基流动), Kimi, Zhipu GLM (智谱), OpenRouter, OpenAI, or any OpenAI-compatible service. A base URL ending in `/v1` is accepted; the rest of the path is added. Existing configurations keep working and get their provider recognised from the endpoint.
- **Test connection.** One button per configuration sends a request of a few words (it costs a tiny fraction of a cent, which the button says beforehand) and tells apart a missing key, a rejected key (401/403), no balance or quota, an unknown model name, a timeout and an unreachable endpoint, each with what to do. SiliconFlow refuses even its free models at a zero balance; the quota message says so. Lookups that fail show the same message with Retry and, for configuration problems, Open settings.
- **A result on first open.** "Load example" writes a short note with an English and a Japanese sentence, marked as a demo and safe to delete, and puts "postpone" in the lookup box. The side panel tells apart "no AI service yet", ready, looking up (with Cancel), nothing found and failed.
- **Follows Obsidian's language.** With Obsidian set to Chinese the plugin stays in Chinese; any other language gets English, for commands, settings, errors, empty states and hints. Lookup results stay in Chinese, as before.
- **Word list keeps where a word came from.** Adding a word records the note it came from and the date (`收自 [[note]] · date`) and, when the cursor is on a line, that sentence as an example. Adding a word that is already in the list merges instead of overwriting: your meaning stays, empty fields are filled, examples, tags and sources are combined without duplicates. Flash-card exports show the sentence and source on the back of the card; the front is unchanged, so Spaced Repetition keeps its schedule.
- Debug logs no longer contain API keys or the text you looked up.
- Long unbroken words and links wrap in results instead of widening the side panel.
- Settings line up on one left and one right edge: group text, headings, notes and dividers start at the same place, and the setup card in the side panel lines up with the input above it.
- Switches keep the knob 2px from every edge. Pressed, the knob stretches into a capsule inside the track instead of growing past it, then turns round and slides when released; with reduced motion it does not stretch.

## 1.6.0

- **New glass design.** Every panel, dialog and the settings page were redone in the style of current macOS: content on solid grouped lists and cards, the lookup card and option panels on glass, one accent colour (yours from Obsidian), capsule buttons and switches. It follows light/dark mode and falls back to solid surfaces under the system's reduce-transparency and increase-contrast settings. The "Paper & ink style" option is gone.
- **Lookups are word cards.** The side panel no longer renders the raw Markdown: the word is large at the top, with phonetics, a play button and 加入生词本 on one line; parts of speech are capsules; senses are numbered and grouped by part of speech, with the dictionary named above its first group when there are several, with example translations in secondary text; the dictionary sources are one grey line at the bottom. Medical, slang, idiom and etymology sections start folded. Insert, copy, new note, fixed file and clear are in the card's ··· menu. Notes you insert still get the full Markdown.
- The language row is one segmented control (日语 · 英语 · 译日语) with an options button, plus a separate 翻译成中文 button. The row of small icons (force refresh, read aloud, voice options) and 跳到上次输出位置 and 设置 moved into the ··· menu next to the title. Where results go (side panel, replace selection, append, new note, fixed file) is a capsule picker inside the input box instead of a native dropdown.
- The 学习 page opens on one card with today's due, English and Japanese counts and 开始复习, followed by the list of words due today. 只复习英语／日语 and the vocabulary list are in the card's ··· menu.
- No more "Polyglot Helper is now active!" notice on every start.
- **Plugin ID is now `polyglot-helper`.** The Obsidian community directory does not allow "obsidian" in an ID. On first start the new version imports settings, API keys and both vocabulary lists from the old `obsidian-polyglot-helper` folder. See [Upgrading from 1.5 or earlier](README.md#install).
- **Export your vocabulary.** "导出词库为闪卡笔记" writes a `#flashcards/polyglot` note that the Spaced Repetition plugin can review (`word::reading · meaning`); exporting again keeps its review schedule. "导出词库为 Anki 导入文件" writes a tab-separated file with tags for Anki's File → Import. Folder in Settings → 学习与界面.
- **Due words in the status bar.** "待复习 N" appears when words are due; click it to start reviewing. Can be turned off.
- Settings use Obsidian's native section headings; floating panels and the review card use theme classes instead of inline styles; command names no longer start with emoji; the management panel's ribbon icon is a library, not a gear.
- Security: no HTML strings are inserted into the page any more; all panels are built with Obsidian's DOM helpers.
- Mobile: removed a Node.js `path` import that is not available on phones, and a regular expression that older iOS versions cannot run.
- Closing the plugin no longer closes its panes, so they reopen in place after an update.
- Passes the Obsidian community directory's automated review (eslint-plugin-obsidianmd recommended set) with no errors. Two bugs found on the way are fixed: the cache cleaner's "清理选中项" deleted nothing, and importing a vocabulary JSON file always failed.
- Upgrading from a manual install whose folder is not `obsidian-polyglot-helper` (for example `obsidian-polyglot-helper-release`): the old version is now found by its manifest id, so settings, both vocabulary lists and every review schedule move over.
- No lint warnings in the plugin source: delete and clear actions ask in an Obsidian dialog instead of the browser's confirm(); settings appear in Obsidian 1.13's settings search; speech settings are named 语音合成 instead of TTS.
- Phones and touch screens: the recent-lookup buttons stay visible and larger, dialogs keep their inner margins. With "increase contrast" on, cards and the input box get a solid outline.
- Requires Obsidian 1.8.7 or later.

## 1.5.0

- New look. The stylesheet was rewritten from scratch. By default it uses only Obsidian theme variables, so it follows your theme and light/dark mode. An optional "Paper & ink style" (Settings → 学习与界面) adds a paper texture, thin ink lines and serif headings, in light and dark.
- Lookup popover: select a word and run "查词小卡" (or right-click → 查词小卡). A small card opens next to the word with the reading, a short meaning, what the word means in this sentence, and one example. "收进生词本" saves it with the sentence and the note it came from; "完整词条" opens the full entry in the side panel.
- The side panel has two pages, 查词 and 学习. 学习 opens on today's due count; review shows one card at a time with three answers (忘了, 模糊, 记得), each labelled with when the word comes back. Keys: Space shows the answer, 1–3 grade.
- In the full entry, medical usage and slang start collapsed.
- Fix: reviews of English and Japanese words were saved to the old shared list and did not reschedule the word. They now update the right list.
- Fix: the management panel's due count only counted the old list.

## 1.4.0

- Fixed the default OpenRouter address, which did not resolve, and updated the default models. Saved settings with the old address are repaired on load.
- API keys are encrypted with a per-device key instead of a built-in one. Keys saved by older versions are read once and re-encrypted.
- Merriam-Webster keys are encrypted too.
- Cache file names use a longer hash, so two different lookups can no longer share a file. Old cache files are found and renamed on first use.
- Lookups are written to a log file only in debug mode.
- LLM requests time out instead of hanging; error replies reach the status handling.
- Multi-line "replace selection" output no longer drops text, and notes are written atomically.

## 1.3.0

- Management panel for the vocabulary list, learning statistics and cache.
- Jump to the output location.

## 1.2.0

- Japanese text-to-speech with audio cache.
- Learning progress tracking.

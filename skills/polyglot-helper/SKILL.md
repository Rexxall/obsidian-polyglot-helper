---
name: polyglot-helper
description: Look up and study English and Japanese in Obsidian. Use when asked to analyze selected text, collect phrases from a note, review a word list, or export vocabulary to flashcards or Anki.
---

# Polyglot Helper

The plugin turns selected text and saved expressions into word cards, translations and review material. Lookup, AI, speech and Anki operations use the services selected in the plugin settings.

## Before you start

Keep Obsidian Desktop 1.12.7+ running with the target vault open. Use the 1.12.7+ desktop installer for the CLI. Enable **Settings → General → Command line interface** and install and enable **Polyglot Helper** in that vault. From the vault directory, run:

```sh
obsidian commands filter=polyglot-helper
```

Check the output for the command ID before invoking it. The CLI can report an error with exit status 0. If the app cannot be reached or the ID is missing, resolve that first.

For editor commands, first run `obsidian open path="Study/Field notes.md"`, switch to editing view and select the intended text. Opening the file alone supplies no selection. The CLI invocation takes only the command ID.

## Commands

| Run                                                               | Note or selection                                  | What happens                                                                                                                                                        |
| ----------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `obsidian command id=polyglot-helper:lookup-popover`              | Selected word in editor                            | Opens a word-card popover beside the selection.                                                                                                                     |
| `obsidian command id=polyglot-helper:analyze-english`             | Selected English text in editor                    | Runs English analysis with the configured output destination. No input dialog.                                                                                      |
| `obsidian command id=polyglot-helper:analyze-japanese`            | Selected Japanese text in editor                   | Runs Japanese analysis with the configured output destination. No input dialog.                                                                                     |
| `obsidian command id=polyglot-helper:quick-translate-to-chinese`  | Editor selection or clipboard                      | Translates to Chinese. Falls back to reading the clipboard when no text is selected. No input dialog.                                                               |
| `obsidian command id=polyglot-helper:quick-translate-to-japanese` | Editor selection or clipboard                      | Translates to Japanese using the configured service and speech options. Same clipboard fallback, no input dialog.                                                   |
| `obsidian command id=polyglot-helper:pick-phrases-from-note`      | Open the source Markdown note                      | Opens phrase picking in the right margin. The panel can send the passage immediately after prior consent. First use asks for consent. Choose which results to save. |
| `obsidian command id=polyglot-helper:open-phrase-margin`          | Open the source Markdown note for relevant results | Shows saved phrases for that note in the right sidebar.                                                                                                             |
| `obsidian command id=polyglot-helper:open-phrasebook`             | Any                                                | Opens or reveals the phrasebook tab.                                                                                                                                |
| `obsidian command id=polyglot-helper:find-saved-phrase`           | Any                                                | Opens the saved-phrase search dialog.                                                                                                                               |
| `obsidian command id=polyglot-helper:open-polyglot-panel`         | Any                                                | Reveals the helper panel.                                                                                                                                           |
| `obsidian command id=polyglot-helper:open-polyglot-tab`           | Any                                                | Opens the helper in a tab.                                                                                                                                          |
| `obsidian command id=polyglot-helper:toggle-word-selection-mode`  | Any                                                | Flips and saves word-selection mode immediately. Its notice reports the new state.                                                                                  |
| `obsidian command id=polyglot-helper:add-to-vocabulary`           | Selected entry in editor                           | Saves a word and gloss from a colon-separated selection. A bare word triggers a translation attempt. No dialog.                                                     |
| `obsidian command id=polyglot-helper:play-voice`                  | Selected text in editor                            | Generates or plays Japanese pronunciation. No dialog.                                                                                                               |
| `obsidian command id=polyglot-helper:send-vocab-anki`             | Any                                                | Sends the word list to the configured AnkiConnect deck immediately. Anki must be running with AnkiConnect.                                                          |
| `obsidian command id=polyglot-helper:export-vocab-flashcards`     | Any                                                | Writes the flashcard note and opens it. No picker.                                                                                                                  |
| `obsidian command id=polyglot-helper:export-vocab-anki`           | Any                                                | Writes the Anki text import file and reports its path. No picker.                                                                                                   |
| `obsidian command id=polyglot-helper:clear-cache`                 | Any                                                | Immediately deletes translation and audio caches, including whole vault folders. No confirmation dialog.                                                            |
| `obsidian command id=polyglot-helper:smart-cache-cleanup`         | Any                                                | Opens the cache manager for inspecting and choosing files to remove.                                                                                                |

## Files and formats

**Input notes.** Use ordinary Markdown. For example, select the whole entry `lantern: 灯笼` in a study note and run the vocabulary command to supply the gloss directly. A plain note or flashcard file does not populate the phrasebook on its own. Use the plugin to save the selection. Phrase picking uses selected text when available, otherwise cleaned note text (up to 6,000 characters).

**Analysis output.** Check the configured destination in the helper before running analysis. It can show results in the sidebar, replace the selection, append to the current note, create a word note, or write to a fixed file. In quick translation, Replace can fall back to appending when no selection range is supplied. Plugin-created word notes and fixed logs can carry a configured frontmatter class, for example `cssclasses: [study-card]`. No special code fence is required.

**Flashcard export.** The default path is `Polyglot/词库闪卡.md` in the vault. A minimal example of the tag and card line is:

```markdown
#flashcards/polyglot

lantern::灯笼 <!--pg:demo-lantern-->
```

The plugin uses the stable card ID to carry forward trailing Spaced Repetition scheduling comments. A saved source note can appear as a wikilink on the back.

**Anki file export.** The default is `Polyglot/词库-Anki.txt`. The folder for both exports is configurable. The data row below has four **tab-separated** columns: stable GUID, front, HTML back and space-separated tags.

```text
#separator:tab
#html:true
#guid column:1
#tags column:4
demo-lantern	lantern	灯笼	english
```

A source link on the Anki back uses the built-in `obsidian://open` URI with `vault` and `file` parameters. Import the text file in Anki when requested. The direct AnkiConnect command instead adds or updates notes in the configured deck.

## Safety

Confirm the selected passage, provider and output destination before sending text or writing notes. Use a deliberate selection for quick translation so it cannot pick up unrelated clipboard contents. Let the user manage credentials in Obsidian's Keychain. Do not inspect or edit secrets or vocabulary state through plugin `data.json`.

Both exports replace their previous files. Confirm the export path or Anki deck before writing. Treat **clear-cache** as destructive: it recursively removes the configured Japanese audio folder, default and legacy audio folders, and the vault-root `voice-cache` if present. Files sharing those folders can be lost. Never run it as a lookup test or delete user notes to clear a result.

## Check it worked

After saving, find the exact word and gloss in the phrasebook or saved-phrase search. For analysis, inspect the chosen panel, selection or output note. For flashcards, read the export and check the card line and stable ID. For a file import, check the four-column Anki preview. For direct sync, check the deck name and added, updated and unchanged counts in the notice.

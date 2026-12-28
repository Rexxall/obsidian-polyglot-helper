# Notes for coding agents

Read [CONTRIBUTING.md](.github/CONTRIBUTING.md) first for setup and how a lookup works. This page lists the rules a change must keep that the code does not make obvious.

Keep the repository root to what a visitor or a tool needs there: source in `src/`, tests in `tests/`, scripts and tool configuration in `tools/`, documents in `docs/`.

## Before you call a change done

Run what CI runs (`.github/workflows/ci.yml`) and get exit code 0 from each:

```bash
npm ci
npm run lint                         # type-aware eslint (Obsidian rules + scorecard rules) and stylelint, zero warnings allowed
npm test                             # node --test tests/*.test.mjs, no network
node tools/docs-sync.mjs --check   # README version facts match manifest.json
npm run build                        # copies the kit CSS into styles.css, tsc, main.js
```

The tests sit in `tests/`; each bundles the source files it needs with esbuild and stubs the `obsidian` module. Add or update one for every behaviour change.

## Generated or shared code: do not edit by hand

- `src/vendor/rex-ai-kit/` is generated from the upstream rex-ai-kit library ("Do not edit here"). Describe a needed change in an issue instead.
- In `styles.css`, the block between `/* rex-ai-kit: start` and `/* rex-ai-kit: end */` is written by `tools/kit-styles.mjs` (part of `npm run build`). The glass kit at the top and the signature layer are shared verbatim with sibling plugins; put plugin rules in the plugin's own sections. If the build changes `styles.css`, commit that change.
- Text between `<!-- DOCS-SYNC:START … -->` and `<!-- DOCS-SYNC:END -->` in the READMEs is written by `node tools/docs-sync.mjs`.
- `main.js` is a build output and is not committed.

## Releases belong to the maintainer

Do not change `version` in `manifest.json`, `package.json`, `package-lock.json` or `versions.json`, and do not create or push tags. A pushed tag starts `.github/workflows/release.yml`.

## Speed

- `onload` stays under 50 ms (see CONTRIBUTING). The Japanese processor, the move of the old word list and closing retired views already wait for `onLayoutReady`; anything new that reads many files, calls the network or renders does the same or runs on first use.
- The reading-view underline (`src/word-highlight.ts`) runs on every rendered section. It must not call the network or read files; it reuses one matcher that is rebuilt only when the word list changes (`polyglot-settings-change`). Hover cards read only the saved word list.
- Register events, DOM listeners and intervals with `registerEvent`, `registerDomEvent` and `registerInterval`.
- No `:has()` on large containers; scope CSS to the plugin's own classes.

## User data

- The word lists live in the plugin's `data.json`. Before any change that rewrites them in bulk, write a JSON backup to the plugin folder first, as the Language Learner import (`word-list-before-ll-import-*.json`, with *Undo last import*) and the old-list move (`old-word-list-backup-*.json`) do. If no backup can be written, leave the data as it is.
- A `data.json` that is there but cannot be read (half synced, damaged) is not the same as no file: Obsidian's `loadData()` gives `undefined` for the first and `null` for the second, and never throws. Read it with `readDataFile` in `src/data-file.ts`; before it is written over it is copied to `data-unreadable-<date>.json`, and when it cannot be copied it is left alone and the save waits.
- Results go into notes only by appending, by `vault.process`, or by replacing the exact text that was looked up; if the note changed meanwhile, append instead of overwriting.
- Cache clearing moves only files the plugin made (`…_<code>.mp3`) to the trash; never delete a folder or a file the user put there.
- API keys live in Obsidian's secret storage (`app.secretStorage`, see `src/secrets.ts`); the old key fields are getters that are never saved. Never write a key to `data.json`, a note or `polyglot-helper.log`.
- Settings from older versions must still load; migrations have tests (`legacy-migration.test.mjs`, `old-vocab-migration.test.mjs`).

## Interface

- Colours, radii and spacing come from Obsidian's CSS variables. Respect `prefers-reduced-motion`.
- Do not open a modal or a welcome screen on startup or after an update. Put help in empty states, buttons, commands or settings.
- Enter-to-submit fields ignore Enter while an input method is composing (`event.isComposing`, Safari's `keyCode` 229), as `src/margin-view.ts` does.

## Languages

- The interface is Chinese when Obsidian is set to Chinese and English otherwise. Note the argument order: `tr('中文', 'English')` in `src/shared/i18n.ts`, Chinese first. The language a word entry explains in is a separate setting (`entryLanguage`). Strings of the shared AI layer live in `src/vendor/rex-ai-kit/i18n.ts`.
- The READMEs and `docs/troubleshooting*.md` exist in English, Chinese and Japanese. Change all three together.

## Never commit

`data.json`, `polyglot-helper.log`, `voice-cache`, word-list backups or API keys. Use made-up words and notes in tests and screenshots.

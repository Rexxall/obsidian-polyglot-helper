import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import esbuild from 'esbuild';

function load(entry, obsidian) {
  const code = esbuild.buildSync({ entryPoints: [path.join(import.meta.dirname, entry)], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian'] }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => obsidian, console, setTimeout, clearTimeout, window: { setTimeout, clearTimeout }, document: {}, navigator: {}, AbortController, URL });
  return module.exports;
}

// Any Obsidian class the bundle extends becomes an empty class.
const obsidianStub = (requestUrl) => new Proxy({ requestUrl }, { get: (t, k) => (k in t ? t[k] : class {}) });

// Requests go through rex-ai-kit; one bundle so the client and the callers share it.
function withAi(requestUrl, keys = {}) {
  const m = load('ai-entry.test-only.mjs', obsidianStub(requestUrl));
  m.initAi({ getSecret: (n) => keys[n] ?? null }, undefined);
  return m;
}
const logger = { error() {}, info() {} };
const config = (ai) => ({ name: 'X', enabled: true, ai });

test('translation goes to the chosen provider with the key from the Keychain; reasoning models get no temperature', async () => {
  const seen = [];
  const m = withAi(async (req) => { seen.push(req); return { status: 200, text: JSON.stringify({ choices: [{ message: { content: ' 你好 ' } }] }) }; }, { 'openai-api-key': 'fake-o', 'deepseek-api-key': 'fake-d' });
  assert.equal(await m.getChineseTranslationTS('hi', {}, logger, config({ provider: 'openai', model: 'gpt-6-luna' })), '你好');
  assert.equal(seen[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(seen[0].headers.Authorization, 'Bearer fake-o');
  assert.equal('temperature' in JSON.parse(seen[0].body), false);
  await m.getChineseTranslationTS('hi', {}, logger, config({ provider: 'deepseek', model: 'deepseek-flash' }));
  assert.equal(JSON.parse(seen[1].body).temperature, 0);
});

test('without a usable configuration nothing is sent', async () => {
  let calls = 0;
  const m = withAi(async () => { calls++; return { status: 200, text: '{}' }; });
  assert.equal(await m.getChineseTranslationTS('hi', {}, logger, config({ provider: 'openai', model: 'gpt-6-luna' })), null);
  assert.equal(await m.getChineseTranslationTS('hi', {}, logger, null), null);
  assert.equal(calls, 0);
});

test('a failed analysis says which service failed and what to do next', async () => {
  const m = withAi(async () => ({ status: 402, text: JSON.stringify({ error: { message: 'Insufficient Balance' } }) }), { 'deepseek-api-key': 'fake-d' });
  const text = await m.getJapaneseTranslationTS('猫', { japaneseSections: {} }, logger, config({ provider: 'deepseek', model: 'deepseek-flash' }));
  assert.match(text, /^DeepSeek：余额或额度不足。去服务商后台充值，或换一家服务商。/);
});

test('translation returns null when the reply has no text', async () => {
  const m = withAi(async () => ({ status: 200, text: '{}' }), { 'openai-api-key': 'k' });
  assert.equal(await m.getChineseTranslationTS('hi', {}, logger, config({ provider: 'openai', model: 'gpt-6-luna' })), null);
});

test('editing settings never changes the defaults', () => {
  const main = load('src/main.ts', obsidianStub(async () => ({})));
  const first = main.freshDefaultSettings();
  first.apiConfigs[0].model = 'changed';
  first.queryHistory.push('word');
  const second = main.freshDefaultSettings();
  assert.notEqual(second.apiConfigs[0].model, 'changed');
  assert.equal(second.queryHistory.length, 0);
});

test('replacing a multi-line selection keeps the text after it', () => {
  const utils = load('src/utils.ts', obsidianStub(async () => ({})));
  const content = 'line0\nab[start\nmiddle\nend]cd\nline4';
  const result = utils.replaceSelectionInText(content, { from: { line: 1, ch: 2 }, to: { line: 3, ch: 4 } }, 'WORD');
  assert.equal(result, 'line0\nabWORDcd\nline4');
  const single = utils.replaceSelectionInText('hello world', { from: { line: 0, ch: 6 }, to: { line: 0, ch: 11 } }, 'there');
  assert.equal(single, 'hello there');
});

test('the review card keeps the word face unless the sentence face is chosen; old settings get the word face', () => {
  const main = load('src/main.ts', obsidianStub(async () => ({})));
  assert.equal(main.freshDefaultSettings().reviewCardFace, 'word');
  // A data.json saved before the setting existed loads as Object.assign(defaults, stored).
  assert.equal(Object.assign(main.freshDefaultSettings(), { serifNumbers: false }).reviewCardFace, 'word');
});

test('the split-phrase option is not in the defaults, so an existing data.json gains no key until the toggle is used', () => {
  const main = load('src/main.ts', obsidianStub(async () => ({})));
  assert.equal('highlightSplitPhrases' in main.freshDefaultSettings(), false);
  // A data.json saved before the option existed loads as Object.assign(defaults, stored) and saves back unchanged.
  const stored = { highlightSavedWords: true, englishVocabItems: {} };
  const loaded = Object.assign(main.freshDefaultSettings(), stored);
  assert.equal('highlightSplitPhrases' in loaded, false);
  assert.equal(loaded.highlightSplitPhrases === true, false);
});

test('the split-phrase row is marked experimental and greyed out while saved words are not marked', async () => {
  const fs = await import('node:fs');
  const settings = fs.readFileSync(path.join(import.meta.dirname, 'src/settings.ts'), 'utf8');
  assert.match(settings, /tr\('也认拆开的短语（实验）', 'Also find split phrases \(experimental\)'\)/);
  // Drawn greyed out when the main switch is off, and follows the main switch without reopening settings.
  assert.match(settings, /splitRow\.setDisabled\(this\.plugin\.settings\.highlightSavedWords === false\)/);
  assert.match(settings, /this\.plugin\.settings\.highlightSavedWords = value;\s*splitRow\?\.setDisabled\(!value\);/);
  assert.match(settings, /splitRow\.settingEl\.addClass\('pg-setting-dependent'\)/);
  assert.match(fs.readFileSync(path.join(import.meta.dirname, 'styles.css'), 'utf8'), /\.pg-setting-dependent\.is-disabled \.setting-item-info \{ opacity: 0\.5; \}/);
  const search = fs.readFileSync(path.join(import.meta.dirname, 'src/settings-search.ts'), 'utf8');
  assert.match(search, /'也认拆开的短语（实验）',\s*'Also find split phrases \(experimental\)'/);
});

test('full entries: an existing data.json keeps Chinese, a new install follows the interface, a saved choice wins', () => {
  const i18n = load('src/shared/i18n.ts', obsidianStub(async () => ({})));
  assert.equal(i18n.entryLanguageFromSaved(null), undefined);
  assert.equal(i18n.entryLanguageFromSaved({ highlightSavedWords: true }), 'zh');
  assert.equal(i18n.entryLanguageFromSaved({ entryLanguage: 'en' }), 'en');
  assert.equal(i18n.entryLanguageFromSaved({ entryLanguage: 'auto' }), 'auto');
  i18n.setInterfaceLanguage('en');
  assert.equal(i18n.entryLanguage({}), 'en');
  assert.equal(i18n.entryLanguage({ entryLanguage: 'zh' }), 'zh');
  i18n.setInterfaceLanguage('zh');
  assert.equal(i18n.entryLanguage({}), 'zh');
  assert.equal(i18n.entryLanguage({ entryLanguage: 'en' }), 'en');
});

test('a Japanese full entry asks for English explanations when set to English, and the Chinese prompt is unchanged', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(path.join(import.meta.dirname, 'src/apis/japanese-translation.ts'), 'utf8');
  assert.match(src, /const english = entryLanguage\(settings\) === 'en';/);
  assert.match(src, /Write every explanation in English\./);
  assert.match(src, /请将以下中文句子翻译成自然的日语，并提供详细的解析和相关内容。/);
  const proc = fs.readFileSync(path.join(import.meta.dirname, 'src/japanese-processor.ts'), 'utf8');
  assert.match(proc, /\(\?:日文\|Japanese\)/, 'English example lines still get audio');
  assert.doesNotMatch(proc, /adapter\.mkdir\(audioSubdir\)/, 'no empty audio folder before any audio exists');
});

test('a new install keeps following the interface after its first save; history opens the entry in the language it was looked up in', async () => {
  const fs = await import('node:fs');
  const main = fs.readFileSync(path.join(import.meta.dirname, 'src/main.ts'), 'utf8');
  assert.match(main, /this\.settings\.entryLanguage = entryLang \?\? 'auto';/);
  assert.match(main, /cacheKey = entryCacheKey\(item\.query, activeSections, item\.entryLanguage\);/);
  const utils = fs.readFileSync(path.join(import.meta.dirname, 'src/utils.ts'), 'utf8');
  assert.match(utils, /item\.entryLanguage = entryLanguage\(settings\)/);
  const { entryCacheKey } = load('src/cache.ts', obsidianStub(async () => ({})));
  assert.equal(entryCacheKey('bank', 'a,b', 'en'), 'bank-a,b-en');
  assert.equal(entryCacheKey('bank', 'a,b', 'zh'), 'bank-a,b');
  assert.equal(entryCacheKey('bank', 'a,b', undefined), 'bank-a,b', 'history from before 1.14 was Chinese');
});

test('batch Japanese titles and automatic adding read the English labels too', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(path.join(import.meta.dirname, 'src/japanese-processor.ts'), 'utf8'), /\(\?:基本形\|Dictionary form\)/);
  assert.match(fs.readFileSync(path.join(import.meta.dirname, 'src/main.ts'), 'utf8'), /\(\?:读音\|Reading\)/);
});

test('the lookup card offers a full entry for English words always, and for Japanese when Japanese analysis can run', async () => {
  const fs = await import('node:fs');
  const pop = fs.readFileSync(path.join(import.meta.dirname, 'src/lookup-popover.ts'), 'utf8');
  assert.match(pop, /if \(!this\.japanese \|\| isUsable\(this\.plugin\.tryGetApiConfig\('japaneseAnalysis'\)\)\) \{/);
});

test('an English entry leaves out Tatoeba\'s Chinese translations', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(path.join(import.meta.dirname, 'src/english-processor.ts'), 'utf8'), /if \(ex\.cmn && !english\)/);
});

test('moving the old word list counts its new cards in the statistics', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(path.join(import.meta.dirname, 'src/main.ts'), 'utf8'), /this\.settings\.learningStats\.totalWords \+= Math\.max\(0, count\(\) - entriesBefore\);/);
});

// 2026-12-11 re-review round 2: a line typed above the selection while the lookup ran.
test('replace goes where the selected text is now, never over other writing', () => {
  const utils = load('src/utils.ts', obsidianStub(async () => ({})));
  const sel = { from: { line: 0, ch: 0 }, to: { line: 0, ch: 4 }, text: 'bank' };
  assert.equal(utils.replaceSelectionInText('KEEP\nbank\nriver', sel, 'BANK'), 'KEEP\nBANK\nriver', 'there once: replaced where it is now');
  assert.equal(utils.replaceSelectionInText('KEEP\nbank\nbank river', sel, 'BANK'), 'KEEP\nbank\nbank river\n\nBANK\n', 'there twice: which one cannot be told, so it goes at the end');
  assert.equal(utils.replaceSelectionInText('bank', sel, 'BANK'), 'BANK', 'unchanged note: as before');
  assert.match(utils.replaceSelectionInText('nothing here', sel, 'BANK'), /^nothing here\n\nBANK\n$/, 'gone: added at the end');
});

// 2026-12-11 Gemini re-review round 2
test('replace never cuts into another word or runs past a line that was split', async () => {
  const fs = await import('node:fs');
  const utils = load('src/utils.ts', obsidianStub(async () => ({})));
  const car = { from: { line: 0, ch: 0 }, to: { line: 0, ch: 3 }, text: 'car' };
  assert.equal(utils.replaceSelectionInText('My card is here.\ncar', car, 'CAR'), 'My card is here.\nCAR', 'not inside "card"');
  assert.equal(utils.replaceSelectionInText('I carried a box.\n\n', { ...car, from: { line: 2, ch: 0 }, to: { line: 2, ch: 3 } }, 'CAR'), 'I carried a box.\n\nCAR\n', 'deleted: at the end, "carried" untouched');
  const split = utils.replaceSelectionInText('01234\n5678bank', { from: { line: 0, ch: 10 }, to: { line: 0, ch: 14 }, text: 'bank' }, 'BANK');
  assert.equal(split, '01234\n5678bank\n\nBANK\n', 'a position past the end of its line is not used');
  const src = fs.readFileSync(path.join(import.meta.dirname, 'src/utils.ts'), 'utf8');
  assert.match(src, /const at = locateSelection\(editor\.getValue\(\), selection\);/, 'the open editor follows the same rule');
});

// 2026-12-11 final review: no deletion of your files, no replacing a selection made elsewhere, the clipboard named
test('cache clearing trashes only the plugin\'s own audio; the sidebar replaces only the looked-up text; the clipboard commands say so; a stopped import leaves no backup', async () => {
  const fs = await import('node:fs');
  const main = fs.readFileSync(path.join(import.meta.dirname, 'src/main.ts'), 'utf8');
  const clear = main.slice(main.indexOf('async clearTranslationCache'), main.indexOf('async clearAudioCache') + 1500);
  assert.doesNotMatch(clear, /rmdir\(rootVoiceCacheDir, true\)|rmdir\(audioDir, true\)|rmdir\(dir, true\)/);
  assert.match(main, /if \(!isPluginAudioFile\(file\)\) continue;/);
  const audio = load('src/audio-cache.ts', obsidianStub(async () => ({})));
  assert.equal(audio.isPluginAudioFile('Polyglot/Audio/Japanese/食べる_1a2b3c.mp3'), true);
  assert.equal(audio.isPluginAudioFile('Audio/Japanese/my-recording.mp3'), false);
  assert.equal(audio.isPluginAudioFile('Audio/Japanese/notes.md'), false);
  const view = fs.readFileSync(path.join(import.meta.dirname, 'src/view.ts'), 'utf8');
  assert.match(view, /editor\.getSelection\(\)\.trim\(\) === original\.trim\(\)\) \{\n\s*editor\.replaceSelection\(content\);/);
  assert.match(main, /Quick translation → Chinese \(selection, or the clipboard\)/);
  assert.match(main, /\.catch\(async \(error: unknown\) => \{ await dropBackup\(\); throw error; \}\);/);
});

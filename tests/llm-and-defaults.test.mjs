import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import esbuild from 'esbuild';

function load(entry, obsidian) {
  const code = esbuild.buildSync({ entryPoints: [path.join(import.meta.dirname, '..', entry)], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian'] }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => obsidian, console, setTimeout, clearTimeout, window: { setTimeout, clearTimeout }, document: {}, navigator: {}, AbortController, URL, structuredClone });
  return module.exports;
}

// Any Obsidian class the bundle extends becomes an empty class.
const obsidianStub = (requestUrl) => new Proxy({ requestUrl }, { get: (t, k) => (k in t ? t[k] : class {}) });

// Requests go through rex-ai-kit; one bundle so the client and the callers share it.
function withAi(requestUrl, keys = {}) {
  const m = load('tests/ai-entry.test-only.mjs', obsidianStub(requestUrl));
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
  await assert.rejects(m.getJapaneseTranslationTS('猫', { japaneseSections: {} }, logger, config({ provider: 'deepseek', model: 'deepseek-flash' })),
    { message: /^DeepSeek：余额或额度不足。去服务商后台充值，或换一家服务商。/ });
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
  const settings = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/settings.ts'), 'utf8');
  assert.match(settings, /tr\('也认拆开的短语（实验）', 'Also find split phrases \(experimental\)'\)/);
  // Drawn greyed out when the main switch is off, and follows the main switch without reopening settings.
  assert.match(settings, /splitRow\.setDisabled\(this\.plugin\.settings\.highlightSavedWords === false\)/);
  assert.match(settings, /this\.plugin\.settings\.highlightSavedWords = value;\s*splitRow\?\.setDisabled\(!value\);/);
  assert.match(settings, /splitRow\.settingEl\.addClass\('pg-setting-dependent'\)/);
  assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', 'styles.css'), 'utf8'), /\.pg-setting-dependent\.is-disabled \.setting-item-info \{ opacity: 0\.5; \}/);
  const search = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/settings-search.ts'), 'utf8');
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
  const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/apis/japanese-translation.ts'), 'utf8');
  assert.match(src, /const english = entryLanguage\(settings\) === 'en';/);
  assert.match(src, /Write every explanation in English\./);
  assert.match(src, /请将以下中文句子翻译成自然的日语，并提供详细的解析和相关内容。/);
  const proc = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/japanese-processor.ts'), 'utf8');
  assert.match(proc, /\(\?:日文\|Japanese\)/, 'English example lines still get audio');
  assert.doesNotMatch(proc, /adapter\.mkdir\(audioSubdir\)/, 'no empty audio folder before any audio exists');
});

test('a new install keeps following the interface after its first save; history opens the entry in the language it was looked up in', async () => {
  const fs = await import('node:fs');
  const main = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/main.ts'), 'utf8');
  assert.match(main, /settings\.entryLanguage = entryLanguageFromSaved\(stored\) \?\? 'auto';/);
  assert.match(main, /cacheKey = entryCacheKey\(item\.query, activeSections, item\.entryLanguage\);/);
  const utils = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/utils.ts'), 'utf8');
  assert.match(utils, /item\.entryLanguage = entryLanguage\(settings\)/);
  const { entryCacheKey } = load('src/cache.ts', obsidianStub(async () => ({})));
  assert.equal(entryCacheKey('bank', 'a,b', 'en'), 'bank-a,b-en');
  assert.equal(entryCacheKey('bank', 'a,b', 'zh'), 'bank-a,b');
  assert.equal(entryCacheKey('bank', 'a,b', undefined), 'bank-a,b', 'history from before 1.14 was Chinese');
});

test('batch Japanese titles and automatic adding read the English labels too', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', 'src/japanese-processor.ts'), 'utf8'), /\(\?:基本形\|Dictionary form\)/);
  assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', 'src/main.ts'), 'utf8'), /\(\?:读音\|Reading\)/);
});

test('the lookup card offers a full entry for English words always, and for Japanese when Japanese analysis can run', async () => {
  const fs = await import('node:fs');
  const pop = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/lookup-popover.ts'), 'utf8');
  assert.match(pop, /if \(!this\.japanese \|\| isUsable\(this\.plugin\.tryGetApiConfig\('japaneseAnalysis'\)\)\) \{/);
});

test('an English entry leaves out Tatoeba\'s Chinese translations', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', 'src/english-processor.ts'), 'utf8'), /if \(ex\.cmn && !english\)/);
});

test('moving the old word list counts its new cards in the statistics', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', 'src/main.ts'), 'utf8'), /this\.settings\.learningStats\.totalWords \+= Math\.max\(0, count\(\) - entriesBefore\);/);
});

test('a repeated word is replaced only at the original selection', () => {
  const utils = load('src/utils.ts', obsidianStub(async () => ({})));
  const note = 'card car\ncar car';
  const selection = utils.captureSelection({
    getValue: () => note,
    getSelection: () => 'car',
    getCursor: which => ({ line: 1, ch: which === 'from' ? 0 : 3 }),
    posToOffset: pos => note.indexOf('\n') + 1 + pos.ch,
    getLine: line => note.split('\n')[line],
  });
  assert.equal(selection.count, 3);
  assert.equal(selection.nth, 2);
  assert.equal(utils.replaceSelectionInText('KEEP\n' + note, selection, 'CAR'), 'KEEP\n' + note);
  assert.equal(utils.locateSelection('KEEP\n' + note + ' car', selection), null);
  assert.equal(utils.replaceSelectionInText('card car!\ncar car', selection, 'CAR'), 'card car!\nCAR car');
  // The word's own line changed while waiting: which copy was meant is no longer sure.
  assert.equal(utils.replaceSelectionInText(note + ' car', selection, 'CAR'), note + ' car');
});

test('deleted selection leaves the other whole word alone and shows a notice', async () => {
  const obsidian = obsidianStub(async () => ({}));
  const notices = [];
  obsidian.Notice = class { constructor(message) { notices.push(message); } };
  obsidian.TFile = class {};
  const utils = load('src/utils.ts', obsidian);
  const file = Object.assign(new obsidian.TFile(), { path: 'note.md', name: 'note.md' });
  const sel = { from: { line: 0, ch: 0 }, to: { line: 0, ch: 3 }, text: 'car', count: 2, nth: 1 };
  const content = '\nI own a car.';
  const writes = [];
  const events = [];
  const panel = {};
  const app = {
    vault: { getAbstractFileByPath: () => file, process: async (_, fn) => writes.push(fn(content)) },
    workspace: {
      getLeavesOfType: () => [panel],
      revealLeaf: async leaf => { assert.equal(leaf, panel); },
      trigger: (event, text) => events.push([event, text]),
    },
  };
  const settings = { outputDestination: 'replace' };
  const args = [logger, 'car', '[译]', file.path, sel];
  const output = await utils.handlePriorityOutput(app, settings, {}, ...args);
  assert.deepEqual(writes, []);
  assert.equal(output.destination, 'sidebar');
  assert.deepEqual(events, [['polyglot-query-success', '[译]\n\n\n']]);
  assert.equal(notices.length, 1);
  for (const message of notices) assert.match(message, /原选区.*未替换/);
  assert.equal(utils.locateSelection(content, sel), null);
  assert.equal(utils.replaceSelectionInText(content, sel, '[译]'), content);
});

test('legacy output handlers append on a missing selection in open and closed notes', async () => {
  const obsidian = obsidianStub(async () => ({}));
  obsidian.TFile = class {};
  const utils = load('src/utils.ts', obsidian);
  const file = Object.assign(new obsidian.TFile(), { path: 'note.md', name: 'note.md' });
  const writes = [];
  const editor = { getValue: () => 'gone', offsetToPos: n => n, replaceRange: (...args) => writes.push(args) };
  const app = {
    vault: {
      getAbstractFileByPath: () => file,
      process: async (_, fn) => writes.push(fn('gone')),
      append: async (_, text) => writes.push(text),
    },
    workspace: { getLeavesOfType: () => [{ view: { file, editor } }] },
  };
  const sel = { from: { line: 0, ch: 0 }, to: { line: 0, ch: 3 }, text: 'car' };
  const args = [app, { outputDestination: 'replace' }, logger, 'car', 'CAR', file.path, sel];
  await utils.handleSpecificOutput(...args);
  await utils.handleOutput(...args);
  app.workspace.getLeavesOfType = () => [];
  await utils.handleOutput(...args);
  assert.deepEqual(writes, ['gone\n\nCAR\n', ['\n\nCAR\n\n\n\n', 4], '\n\n---\nCAR\n\n\n']);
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
  const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/utils.ts'), 'utf8');
  assert.match(src, /const at = locateSelection\(editor\.getValue\(\), selection\);/, 'the open editor follows the same rule');
});

// 2026-12-11 final review: no deletion of your files, no replacing a selection made elsewhere, the clipboard named
test('cache clearing trashes only the plugin\'s own audio; the sidebar replaces only the looked-up text; the clipboard commands say so; a stopped import leaves no backup', async () => {
  const fs = await import('node:fs');
  const main = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/main.ts'), 'utf8');
  const clear = main.slice(main.indexOf('async clearTranslationCache'), main.indexOf('async clearAudioCache') + 1500);
  assert.doesNotMatch(clear, /rmdir\(rootVoiceCacheDir, true\)|rmdir\(audioDir, true\)|rmdir\(dir, true\)/);
  assert.match(main, /if \(!isPluginAudioFile\(file\)\) continue;/);
  const audio = load('src/audio-cache.ts', obsidianStub(async () => ({})));
  assert.equal(audio.isPluginAudioFile('Polyglot/Audio/Japanese/食べる_1a2b3c.mp3'), true);
  assert.equal(audio.isPluginAudioFile('Audio/Japanese/my-recording.mp3'), false);
  assert.equal(audio.isPluginAudioFile('Audio/Japanese/notes.md'), false);
  const view = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/view.ts'), 'utf8');
  assert.match(view, /editor\.getSelection\(\)\.trim\(\) === original\.trim\(\)\) \{\n\s*editor\.replaceSelection\(content\);/);
  assert.match(main, /Quick translation → Chinese \(selection, or the clipboard\)/);
  assert.match(main, /\.catch\(async \(error: unknown\) => \{ await dropBackup\(\); throw error; \}\);/);
});

function importFixture() {
  const main = load('src/main.ts', obsidianStub(async () => ({})));
  const plugin = new main.default();
  const dir = 'plugins/polyglot-helper';
  const files = new Map();
  const adapter = {
    exists: async p => p === dir || files.has(p),
    stat: async p => files.has(p) ? { type: 'file', mtime: Date.now() } : null,
    write: async (p, data) => { files.set(p, data); },
    remove: async p => { files.delete(p); },
    rename: async (from, to) => {
      assert.ok(files.has(from) && !files.has(to));
      files.set(to, files.get(from));
      files.delete(from);
    },
    list: async () => ({ files: [...files.keys()] }),
    read: async p => files.get(p),
  };
  plugin.manifest = { dir };
  plugin.settings = main.freshDefaultSettings();
  plugin.app = { vault: { adapter }, workspace: { trigger() {} } };
  plugin.loadData = async () => null;
  plugin.saveData = async () => {};
  const run = expression => plugin.importLanguageLearnerWords([
    { expression, meaning: 'meaning', status: 2, phrase: false, date: 0, notes: [], tags: [], sentences: [] },
  ]);
  return { plugin, files, run };
}

test('concurrent imports keep the successful backup after a conflict', async () => {
  const { plugin, files, run } = importFixture();
  const results = await Promise.allSettled([run('bank'), run('bank')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(results.find(r => r.status === 'rejected').reason.message, /word list changed/i);
  assert.ok(plugin.settings.englishVocabItems.bank);
  assert.equal(files.size, 1);
  const last = await plugin.lastLanguageLearnerImport();
  assert.deepEqual([...last.backup.imported.en.added], ['bank']);
  assert.equal((await plugin.undoLanguageLearnerImport(last.path, last.backup)).removed, 1);
});

test('concurrent imports of different words keep both backups', async () => {
  const { files, run } = importFixture();
  await Promise.all([run('bank'), run('river')]);
  assert.deepEqual([...files.values()].map(data => JSON.parse(data).imported.en.added), [['bank'], ['river']]);
});

test('failed import keeps its backup when the file was written anyway', async () => {
  const { plugin, files, run } = importFixture();
  await run('bank');
  const previous = await plugin.lastLanguageLearnerImport();
  let disk;
  // The file is written, and the save still fails.
  plugin.saveData = async settings => {
    disk = JSON.parse(JSON.stringify(settings));
    throw new Error('save failed');
  };
  await assert.rejects(run('river'), /save failed/);
  assert.ok(disk.englishVocabItems.river);
  assert.equal(plugin.settings.englishVocabItems.river, undefined);
  assert.equal(plugin.settings.learningStats.totalWords, 1);
  assert.equal(files.size, 2);
  const recovery = JSON.parse([...files.entries()].find(([p]) => p !== previous.path)[1]);
  assert.ok(recovery.englishVocabItems.bank);
  assert.equal(recovery.englishVocabItems.river, undefined);
  assert.deepEqual(recovery.imported.en.added, ['river']);
  assert.equal((await plugin.lastLanguageLearnerImport()).path, previous.path);
});

test('repeated save failures preserve each backup without offering undo', async () => {
  const { plugin, files, run } = importFixture();
  plugin.saveData = async () => { throw new Error('save failed'); };
  await assert.rejects(run('bank'), /save failed/);
  await assert.rejects(run('river'), /save failed/);
  assert.deepEqual([...files.values()].map(data => JSON.parse(data).imported.en.added), [['bank'], ['river']]);
  assert.equal(await plugin.lastLanguageLearnerImport(), null);
});

test('failed save on read-only storage keeps the backup out of undo after restart', async () => {
  const { plugin, files, run } = importFixture();
  plugin.saveData = async () => { throw new Error('save failed'); };
  plugin.app.vault.adapter.rename = async () => { throw new Error('read only'); };
  await assert.rejects(run('river'), /save failed/);
  assert.equal(files.size, 1);
  assert.equal(await plugin.lastLanguageLearnerImport(), null);
  const restarted = importFixture().plugin;
  restarted.app = plugin.app;
  assert.equal(await restarted.lastLanguageLearnerImport(), null);
});

test('a saved import reports the recovery path if backup promotion fails', async () => {
  const { plugin, files, run } = importFixture();
  plugin.app.vault.adapter.rename = async () => { throw new Error('read only'); };
  const result = await run('bank');
  assert.equal(result.added, 1);
  assert.ok(plugin.settings.englishVocabItems.bank);
  assert.equal(files.size, 1);
  assert.equal(result.pendingBackup, [...files.keys()][0]);
  assert.equal(await plugin.lastLanguageLearnerImport(), null);
});

test('failed import reports the retained pending backup path and save error', async () => {
  const { plugin, files, run } = importFixture();
  plugin.saveData = async () => { throw new Error('save failed'); };
  await assert.rejects(run('bank'), error => {
    const [path] = files.keys();
    assert.match(path, /-pending\.json$/);
    assert.match(error.message, /save failed/);
    assert.ok(error.message.includes(path));
    return true;
  });
});

test('old pending backups of unknown status survive later imports', async () => {
  const { plugin, files, run } = importFixture();
  const prefix = plugin.manifest.dir + '/word-list-before-ll-import-2025-01-01';
  const old = prefix + '-pending.json';
  const numbered = prefix + '-2-pending.json';
  const recent = prefix + '-3-pending.json';
  const locked = prefix + '-4-pending.json';
  const keep = [prefix + '.json', prefix + '-copy-pending.json', plugin.manifest.dir + '/other-pending.json', recent, locked];
  for (const path of [...keep, old, numbered]) files.set(path, 'original');
  const adapter = plugin.app.vault.adapter;
  const day = 86_400_000;
  adapter.stat = async path => ({ type: 'file', mtime: Date.now() - (path === recent ? 6 : 8) * day });
  adapter.remove = async path => {
    if (path === locked) throw new Error('read only');
    files.delete(path);
  };
  plugin.saveData = async () => { throw new Error('save failed'); };
  await assert.rejects(run('bank'), /save failed/);
  assert.ok(files.has(old) && files.has(numbered));
  plugin.saveData = async () => {};
  const result = await run('river');
  assert.equal(result.added, 1);
  for (const path of [...keep, old, numbered]) assert.equal(files.get(path), 'original');
  assert.deepEqual([...(await plugin.lastLanguageLearnerImport()).backup.imported.en.added], ['river']);
});

test('reordered paragraphs never redirect a moved selection to another occurrence', () => {
  const utils = load('src/utils.ts', obsidianStub());
  const selection = utils.captureSelection({
    getValue: () => 'A car\nB car',
    getSelection: () => 'car',
    getCursor: which => ({ line: 0, ch: which === 'from' ? 2 : 5 }),
    posToOffset: pos => pos.ch,
    getLine: () => 'A car',
  });
  const changed = 'Title\nB car\nA car';
  assert.equal(utils.replaceSelectionInText(changed, selection, 'CAR'), changed);
});

test('an empty Antigravity final answer fails Japanese analysis without replacing the note or cache', async () => {
  const obsidian = obsidianStub();
  const notices = [];
  obsidian.Notice = class { constructor(message) { notices.push(message); } hide() {} };
  obsidian.TFile = class {};
  const ai = load('tests/ai-entry.test-only.mjs', obsidian);
  const client = ai.initAi({ getSecret: () => null });
  let calls = 0;
  client.o.cli = {
    find: async () => 'agy',
    deleteConversation: async () => {},
    run: async (_, line) => {
      calls++;
      line(JSON.stringify({ event: 'step_update', step_update: { step_type: 'agent_response', text_delta: 'partial' } }));
      line(JSON.stringify({ event: 'result', conversation_id: '12345678-1234-1234-1234-123456789abc', result: { status: 'SUCCESS', response: '' } }));
      return { code: 0, stderr: '' };
    },
  };
  const plugin = new ai.Plugin();
  const file = Object.assign(new obsidian.TFile(), { path: 'note.md', name: 'note.md' });
  let note = '猫';
  let cache = 'previous entry';
  plugin.app = {
    vault: {
      getAbstractFileByPath: () => file,
      process: async (_, fn) => { note = fn(note); },
      adapter: { mkdir: async () => {}, write: async (_, data) => { cache = data; } },
    },
    workspace: { trigger() {} },
  };
  plugin.manifest = { dir: 'plugins/polyglot-helper' };
  plugin.settings = { ...ai.freshDefaultSettings(), outputDestination: 'replace', disableJapaneseVoiceDuringAnalysis: true, enableLearningTracker: false };
  plugin.logger = logger;
  plugin.getApiConfig = () => config({ provider: 'antigravity', model: 'gemini-4-neon-low' });
  plugin.saveSettings = async () => {};
  plugin.japaneseProcessor = new ai.JapaneseProcessor(plugin.app, plugin.settings, logger, plugin.manifest.dir);
  const outcome = await plugin.processJapanese(note, true, file, {
    from: { line: 0, ch: 0 }, to: { line: 0, ch: 1 }, text: note, count: 1, nth: 1,
  });
  assert.equal(calls, 1);
  assert.deepEqual([outcome.status, note, cache, plugin.settings.queryHistory.length], ['failed', '猫', 'previous entry', 0]);
  assert.ok(notices.some(message => /处理失败.*Antigravity/.test(message)));
});

test('a saved import with a pending backup blocks undo of the previous batch after restart', async () => {
  const { plugin, run } = importFixture();
  let disk;
  plugin.saveData = async settings => { disk = JSON.parse(JSON.stringify(settings)); };
  await run('bank');
  assert.ok(await plugin.lastLanguageLearnerImport());
  plugin.app.vault.adapter.rename = async () => { throw new Error('read only'); };
  assert.ok((await run('river')).pendingBackup);
  const restarted = importFixture().plugin;
  restarted.app = plugin.app;
  restarted.settings = disk;
  assert.deepEqual(Object.keys(disk.englishVocabItems), ['bank', 'river']);
  assert.equal((await restarted.lastLanguageLearnerImport())?.path ?? null, null);
  assert.equal(await plugin.lastLanguageLearnerImport(), null);
});

test('a gap left by a conflicting import does not redirect undo to the second batch', async () => {
  const { plugin, run } = importFixture();
  const adapter = plugin.app.vault.adapter;
  const write = adapter.write;
  const remove = adapter.remove;
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  adapter.write = async (path, data) => {
    await write(path, data);
    if (!plugin.settings.englishVocabItems.bank) plugin.settings.englishVocabItems.bank = { word: 'bank', translation: 'edited' };
  };
  adapter.remove = async path => { await wait; await remove(path); };
  const first = assert.rejects(run('bank'), /word list changed/i);
  await run('river');
  release();
  await first;
  assert.match((await plugin.lastLanguageLearnerImport()).path, /-2\.json$/);
  await run('lake');
  const last = await plugin.lastLanguageLearnerImport();
  await plugin.undoLanguageLearnerImport(last.path, last.backup);
  assert.deepEqual(Object.keys(plugin.settings.englishVocabItems), ['bank', 'river']);
  assert.match(last.path, /-3\.json$/);
});

test('a saved import keeps its recovery copy eight days after a failed backup rename', async () => {
  const { plugin, files, run } = importFixture();
  const adapter = plugin.app.vault.adapter;
  const rename = adapter.rename;
  adapter.rename = async () => { throw new Error('read only'); };
  const { pendingBackup } = await run('bank');
  const original = files.get(pendingBackup);
  assert.ok(original);
  adapter.rename = rename;
  adapter.stat = async () => ({ type: 'file', mtime: Date.now() - 8 * 86_400_000 });
  await run('river');
  assert.equal(files.get(pendingBackup), original);
  assert.deepEqual([...(await plugin.lastLanguageLearnerImport()).backup.imported.en.added], ['river']);
});

test('a lost selection opens the closed panel before delivering the result', async () => {
  const obsidian = obsidianStub();
  obsidian.TFile = class {};
  const utils = load('src/utils.ts', obsidian);
  const file = Object.assign(new obsidian.TFile(), { path: 'note.md' });
  const shown = [];
  const writes = [];
  let ready = false;
  const leaf = { setViewState: async state => { leaf.type = state.type; } };
  const app = {
    vault: { getAbstractFileByPath: () => file, process: async (_, fn) => writes.push(fn('gone')) },
    workspace: {
      getLeavesOfType: type => leaf.type === type ? [leaf] : [],
      getRightLeaf: () => leaf,
      revealLeaf: async target => {
        await Promise.resolve();
        ready = target === leaf && leaf.type === 'polyglot-helper-view';
      },
      trigger: (event, text) => { if (ready && event === 'polyglot-query-success') shown.push(text); },
    },
  };
  const selection = { from: { line: 0, ch: 0 }, to: { line: 0, ch: 3 }, text: 'car', count: 1, nth: 1 };
  const output = await utils.handlePriorityOutput(app, { outputDestination: 'replace' }, {}, logger, 'car', 'CAR', file.path, selection);
  assert.deepEqual(writes, []);
  assert.equal(output.destination, 'sidebar');
  assert.deepEqual(shown, ['CAR\n\n\n']);
});

test('a blank Japanese analysis is an error, not an entry', async () => {
  const m = load('tests/ai-entry.test-only.mjs', obsidianStub());
  const client = m.initAi({ getSecret: () => null });
  client.complete = async () => ({ text: '  ' });
  await assert.rejects(m.getJapaneseTranslationTS('猫', { japaneseSections: {} }, logger, config({ provider: 'antigravity' })),
    { message: /模型没有返回内容/ });
});

test('a pending backup above a gap reserves its number for the next import', async () => {
  const { plugin, files, run } = importFixture();
  const date = new Date().toISOString().slice(0, 10);
  const prefix = plugin.manifest.dir + '/word-list-before-ll-import-' + date;
  files.set(prefix + '-10-pending.json', 'recovery');
  files.set(prefix + '-2.json', 'earlier');
  await run('lake');
  assert.equal((await plugin.lastLanguageLearnerImport())?.path, prefix + '-11.json');
  assert.equal(files.get(prefix + '-10-pending.json'), 'recovery');
});

test('a stale undo button cannot undo an earlier import after a failed backup rename', async () => {
  const { plugin, run } = importFixture();
  await run('bank');
  const previous = await plugin.lastLanguageLearnerImport();
  plugin.app.vault.adapter.rename = async () => { throw new Error('read only'); };
  await run('river');
  await plugin.undoLanguageLearnerImport(previous.path, previous.backup);
  assert.deepEqual(Object.keys(plugin.settings.englishVocabItems), ['bank', 'river']);
});

test('swapped paragraphs that put another copy of the word in the same place are left alone', () => {
  const utils = load('src/utils.ts', obsidianStub());
  const selection = utils.captureSelection({
    getValue: () => 'A car\nB car',
    getSelection: () => 'car',
    getCursor: which => ({ line: 0, ch: which === 'from' ? 2 : 5 }),
    posToOffset: pos => pos.ch,
    getLine: () => 'A car',
  });
  assert.equal(utils.replaceSelectionInText('B car\nA car', selection, 'CAR'), 'B car\nA car');
  assert.equal(utils.replaceSelectionInText('A car\nB car!', selection, 'CAR'), 'A CAR\nB car!');
});

test('several Japanese lines that all fail are reported as a failure, not as done', async () => {
  const obsidian = obsidianStub();
  const notices = [];
  obsidian.Notice = class { constructor(message) { notices.push(message); } hide() {} setMessage() {} };
  const ai = load('tests/ai-entry.test-only.mjs', obsidian);
  const processor = new ai.JapaneseProcessor({}, ai.freshDefaultSettings(), logger, 'plugins/polyglot-helper');
  processor.runSingleLineJapaneseProcess = async () => null;
  assert.equal(await processor.runMultiLineJapaneseProcess(['猫', '犬'], true), null);
  assert.ok(notices.some(message => /None of the 2 lines|2 行都没有/.test(message)));
});

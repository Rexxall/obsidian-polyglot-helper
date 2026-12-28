// Review intervals, renamed words, the save button, undoing imports and exports over an existing file.
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import esbuild from 'esbuild';

const notices = [];
const dialog = { asked: 0, answer: false };
const buttons = [];
class Modal {
  constructor() { this.modalEl = { addClass() {} }; this.contentEl = { createEl() {}, empty() {} }; }
  setTitle() {}
  open() { dialog.asked++; buttons.length = 0; this.onOpen(); buttons[dialog.answer ? 1 : 0](); }
  close() { this.onClose(); }
}
class Setting {
  addButton(build) {
    const b = { setButtonText: () => b, setClass: () => b, onClick: (run) => { buttons.push(run); return b; } };
    build(b);
    return this;
  }
}
class TFile { constructor(p, text) { this.path = p; this.text = text; } }
const known = { Modal, Setting, TFile, Notice: class { constructor(m) { notices.push(String(m)); } }, Platform: { isDesktopApp: true }, normalizePath: (p) => p, setIcon() {} };
const obsidian = new Proxy(known, { get: (t, k) => (k in t ? t[k] : class {}) });
const code = esbuild.buildSync({
  stdin: { contents: `
export { LearningTracker } from './src/learning-tracker';
export { WordHighlight } from './src/word-highlight';
export { PolyglotHelperView } from './src/view';
export { default as Plugin, freshDefaultSettings } from './src/main';
export { toFlashcardNote, toAnkiText } from './src/vocab-export';
`, resolveDir: path.join(import.meta.dirname, '..'), loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian', 'openai'],
}).outputFiles[0].text;
const module = { exports: {} };
vm.runInNewContext(code, { module, exports: module.exports, require: () => obsidian, console, setTimeout, clearTimeout, window: { setTimeout, clearTimeout }, document: {}, navigator: {}, AbortController, URL, structuredClone, crypto });
const { LearningTracker, WordHighlight, PolyglotHelperView, Plugin, freshDefaultSettings, toFlashcardNote, toAnkiText } = module.exports;
const plain = (v) => JSON.parse(JSON.stringify(v));
const DAY = 86_400_000;

function setup() {
  const settings = freshDefaultSettings();
  settings.enableLearningTracker = true;
  const t = new LearningTracker({}, settings, async () => {});
  return { settings, t };
}

for (const lang of ['English', 'Japanese']) {
  const add = async ({ settings, t }) => {
    if (lang === 'English') await t.addEnglishVocabularyItem('bank', '银行');
    else await t.addJapaneseVocabularyItem('猫', '猫', 'ねこ', '猫');
    return Object.values(lang === 'English' ? settings.englishVocabItems : settings.japaneseVocabItems)[0];
  };
  const review = async ({ t }, item, performance) => {
    const said = t.previewNextReview(item, performance);
    await t[`record${lang}Review`](item, performance);
    const days = (item.nextReview - Date.now()) / DAY;
    if (said.days) assert.ok(Math.abs(days - said.days) <= said.days * 0.1 + 1, `button said ${said.days}, got ${days}`);
    return said.days ?? `${said.hours}h`;
  };

  test(`${lang}: reviews follow the intervals in the settings and never jump past the last`, async () => {
    const ctx = setup();
    const item = await add(ctx);
    const days = [];
    for (let i = 0; i < 9; i++) days.push(await review(ctx, item, 4));
    assert.deepEqual(days, [1, 3, 7, 14, 30, 90, 180, 180, 180]);
  });

  test(`${lang}: a forgotten word starts again; "hazy" stays where it is`, async () => {
    const ctx = setup();
    const item = await add(ctx);
    for (let i = 0; i < 5; i++) assert.equal(await review(ctx, item, 1), '1h');
    assert.deepEqual([await review(ctx, item, 4), await review(ctx, item, 4), await review(ctx, item, 4)], [1, 3, 7]);
    assert.equal(await review(ctx, item, 3), 7);
    assert.equal(await review(ctx, item, 4), 14);
    await review(ctx, item, 1);
    assert.equal(await review(ctx, item, 3), 1);
    assert.equal(await review(ctx, item, 4), 1);
  });
}

test('a card whose old reviews were only counted goes on from that count; due dates already set stay', async () => {
  const { settings, t } = setup();
  settings.reviewIntervals = [2, 5, 9];
  const item = { word: 'bank', translation: '银行', notes: ' EF:1.90', reviewCount: 2, difficulty: 2, createdAt: 1, nextReview: 12345 };
  settings.englishVocabItems.bank = item;
  assert.deepEqual(plain(t.previewNextReview(item, 4)), { days: 9 });
  assert.equal(item.nextReview, 12345);
  await t.recordEnglishReview(item, 4);
  assert.equal(item.reviewHistory.length, 1);
});

test('a new spelling is what the reading view underlines, at once', async () => {
  const { settings, t } = setup();
  await t.addEnglishVocabularyItem('recieve', '收到');
  const highlight = Object.create(WordHighlight.prototype);
  Object.assign(highlight, { plugin: { settings }, matcher: null });
  const before = highlight.currentSignature();
  await t.editEntry('en', settings.englishVocabItems.recieve, { foreign: 'receive', native: '收到' });
  assert.notEqual(highlight.currentSignature(), before);
  // Also when only the item changed and its key did not (word lists from earlier versions).
  const was = highlight.currentSignature();
  settings.englishVocabItems.receive.word = 'received';
  assert.notEqual(highlight.currentSignature(), was);
});

test('a renamed word keeps its card, and both spellings can be added afterwards', async () => {
  const { settings, t } = setup();
  await t.addEnglishVocabularyItem('apple', '苹果');
  await t.addEnglishVocabularyItem('recieve', '收到');
  await t.addEnglishVocabularyItem('zoo', '动物园');
  settings.phraseGroups = { at: 1, groups: [{ name: 'g', keys: ['en:recieve', 'en:zoo'] }] };
  const item = settings.englishVocabItems.recieve;
  await t.recordEnglishReview(item, 4);
  const kept = plain({ id: item.id, next: item.nextReview, history: item.reviewHistory });
  assert.equal(await t.editEntry('en', item, { foreign: 'receive', native: '收到' }), 'receive');
  assert.deepEqual(Object.keys(settings.englishVocabItems), ['apple', 'receive', 'zoo']);
  const now = settings.englishVocabItems.receive;
  assert.deepEqual(plain({ id: now.id, next: now.nextReview, history: now.reviewHistory }), kept);
  assert.deepEqual(plain(settings.phraseGroups.groups[0].keys), ['en:receive', 'en:zoo']);
  await t.addEnglishVocabularyItem('recieve', '错拼');
  assert.equal(settings.englishVocabItems.recieve.translation, '错拼');
  assert.equal(now.translation, '收到');
  // Renaming to a word that is already saved keeps both cards.
  assert.equal(await t.editEntry('en', settings.englishVocabItems.zoo, { foreign: 'apple', native: '另一个' }), 'apple#2');
  assert.equal(settings.englishVocabItems.apple.translation, '苹果');
});

test('a word renamed by an earlier version does not swallow its old spelling', async () => {
  const { settings, t } = setup();
  await t.addEnglishVocabularyItem('recieve', '收到');
  settings.englishVocabItems.recieve.word = 'receive';
  await t.addEnglishVocabularyItem('recieve', '新的');
  assert.equal(settings.englishVocabItems.recieve.translation, '新的');
  assert.equal(settings.englishVocabItems.receive.translation, '收到');
  await t.addJapaneseVocabularyItem('猫', '猫', '', '猫');
  assert.equal(await t.editEntry('ja', settings.japaneseVocabItems['猫_猫'], { foreign: '犬', native: '狗' }), '犬_犬');
  // Editing only the meaning moves nothing.
  assert.equal(await t.editEntry('ja', settings.japaneseVocabItems['犬_犬'], { foreign: '犬', native: '小狗' }), '犬_犬');
});

function view(settings, t) {
  const v = Object.create(PolyglotHelperView.prototype);
  Object.assign(v, { plugin: { settings, learningTracker: t }, lastQuery: null, queryInput: { getValue: () => 'something typed' }, collectionContext: () => ({ note: '', examples: [] }) });
  return v;
}

test('saving from a full entry saves the word of that entry, and says no when there is none', async () => {
  const { settings, t } = setup();
  const v = view(settings, t);
  const card = { headword: 'bank', gloss: '银行', phonetic: '', pos: [], sections: [] };
  assert.equal(await v.addToVocabulary('## bank', undefined, card), true);
  assert.deepEqual(Object.keys(settings.englishVocabItems), ['bank']);
  assert.equal(await v.addToVocabulary('no heading'), false);
  assert.deepEqual(Object.keys(settings.englishVocabItems), ['bank']);
});

test('the full entry opened from the word card is saved under the word looked up, not the last search', async () => {
  const { settings, t } = setup();
  const v = view(settings, t);
  v.lastQuery = { text: 'river', type: 'english' };
  // The rest of renderResult needs a DOM; the query is taken before it is touched.
  await v.renderResult('## 猫', false, undefined, '猫').catch(() => {});
  assert.deepEqual(plain(v.lastQuery), { text: '猫', type: 'japanese' });
  assert.equal(await v.addToVocabulary('- 动物'), true);
  assert.deepEqual(Object.keys(settings.japaneseVocabItems), ['猫_猫']);
});

function vaultWith(entries = {}) {
  const files = new Map(Object.entries(entries).map(([p, text]) => [p, new TFile(p, text)]));
  const plugin = new Plugin();
  plugin.settings = freshDefaultSettings();
  plugin.settings.englishVocabItems = { bank: { id: 'pg-1', word: 'bank', translation: '银行', createdAt: 1 } };
  plugin.settings.vocabExportFolder = 'Out';
  plugin.app = {
    vault: {
      getName: () => 'v', getAbstractFileByPath: (p) => (p === 'Out' ? {} : files.get(p) ?? null), createFolder: async () => {},
      read: async (f) => f.text, process: async (f, fn) => { f.text = fn(f.text); }, create: async (p, text) => { files.set(p, new TFile(p, text)); },
    },
    workspace: { getLeaf: () => ({ openFile: async () => {} }) },
  };
  return { plugin, text: (p) => files.get(p)?.text };
}

test('an export asks before it replaces a file it did not write', async () => {
  for (const [format, path, mine] of [
    ['flashcards', 'Out/词库闪卡.md', '# 我的笔记\n#flashcards/polyglot\n甲::乙'],
    ['flashcards', 'Out/词库闪卡.md', '说明里有一句 %% 由 Polyglot Helper 从词库导出 %%'],
    ['anki', 'Out/词库-Anki.txt', '#separator:tab\n#html:true\n#guid column:1\n#notetype column:2\n#deck column:3\n#tags column:6\nx'],
    ['anki', 'Out/词库-Anki.txt', '#separator:tab\n#html:true\n#guid column:1\n#tags column:4\nmine\triver\t河\tx'],
    // The header of the first exports is one anybody could write, so it is asked about once.
    ['anki', 'Out/词库-Anki.txt', '#separator:tab\n#html:false\n#tags column:3\nriver\t河流\tenglish\n'],
  ]) {
    const { plugin, text } = vaultWith({ [path]: mine });
    Object.assign(dialog, { asked: 0, answer: false });
    await plugin.exportVocabulary(format);
    assert.deepEqual([dialog.asked, text(path)], [1, mine]);
    dialog.answer = true;
    await plugin.exportVocabulary(format);
    assert.match(text(path), /bank/);
    // Now it is an export of ours: no question again.
    await plugin.exportVocabulary(format);
    assert.equal(dialog.asked, 2);
  }
});

test('files from earlier exports, and new ones, need no question', async () => {
  dialog.asked = 0;
  for (const [format, path, old] of [
    ['flashcards', 'Out/词库闪卡.md', '#flashcards/polyglot\n\n%% 由 Polyglot Helper 从词库导出。重新导出会覆盖本文件，但保留 Spaced Repetition 的复习排程。 %%\n\nbank::银行'],
    ['anki', 'Out/词库-Anki.txt', '#separator:tab\n#html:true\n#guid column:1\n#tags column:4\npg-1\tbank\t银行\tenglish\n'],
  ]) {
    const { plugin, text } = vaultWith({ [path]: old });
    await plugin.exportVocabulary(format);
    assert.match(text(path), format === 'anki' ? /guid column:1/ : /<!--pg:pg-1-->/);
    const fresh = vaultWith();
    await fresh.plugin.exportVocabulary(format);
    assert.match(fresh.text(path), /bank/);
  }
  assert.equal(dialog.asked, 0);
  assert.ok(toFlashcardNote([]) && toAnkiText([]));
});

function importer() {
  const plugin = new Plugin();
  const files = new Map();
  const adapter = {
    exists: async () => true, write: async (p, d) => { files.set(p, d); }, remove: async (p) => { files.delete(p); },
    rename: async (a, b) => { files.set(b, files.get(a)); files.delete(a); }, list: async () => ({ files: [...files.keys()] }), read: async (p) => files.get(p),
  };
  plugin.manifest = { dir: 'p' };
  plugin.settings = freshDefaultSettings();
  plugin.app = { vault: { adapter }, workspace: { trigger() {} } };
  plugin.loadData = async () => null;
  plugin.saveData = async () => {};
  const run = (expression, extra = {}) => plugin.importLanguageLearnerWords([{ expression, meaning: 'meaning', status: 2, phrase: false, date: 0, notes: [], tags: [], sentences: [], ...extra }]);
  const undo = async () => { const last = await plugin.lastLanguageLearnerImport(); return last && plain(await plugin.undoLanguageLearnerImport(last.path, last.backup)); };
  return { plugin, files, run, undo };
}

test('an import cut off before it was saved does not block undoing the one before', async () => {
  const { plugin, files, run } = importer();
  await run('bank');
  const saved = plain(plugin.settings);
  // Obsidian closed after the backup was written: the pending file is there, the words are not.
  plugin.saveData = async () => { throw new Error('closed'); };
  await assert.rejects(run('river'));
  assert.ok([...files.keys()].some((p) => p.endsWith('-pending.json')));
  const restarted = new Plugin();
  Object.assign(restarted, { manifest: plugin.manifest, app: plugin.app, settings: saved, loadData: async () => null, saveData: async () => {} });
  const last = await restarted.lastLanguageLearnerImport();
  assert.deepEqual(plain(last.backup.imported.en.added), ['bank']);
  // The same for an import that only changed a word already there.
  await assert.rejects(run('bank', { notes: ['new note'], sentences: [{ text: 'A new sentence.' }] }));
  assert.ok(await restarted.lastLanguageLearnerImport());
  // A pending file that cannot be read says nothing about that, so undo stays off.
  files.set('p/word-list-before-ll-import-2099-01-01-pending.json', 'cut o');
  assert.equal(await restarted.lastLanguageLearnerImport(), null);
});

test('an import that was saved still blocks, also after its word was edited', async () => {
  const { plugin, run } = importer();
  plugin.settings.englishVocabItems.bank = { id: 'pg-1', word: 'bank', translation: '银行', notes: 'mine', examples: [], tags: [], createdAt: 5, reviewCount: 0, difficulty: 2, reviewHistory: [] };
  await run('river');
  plugin.app.vault.adapter.rename = async () => { throw new Error('closed'); };
  await run('bank', { meaning: '银行', notes: ['imported'] });
  assert.equal(await plugin.lastLanguageLearnerImport(), null);
  plugin.settings.englishVocabItems.bank.notes += '\nlater';
  assert.equal(await plugin.lastLanguageLearnerImport(), null);
});

test('undo takes an imported note back after the word was reviewed or renamed', async () => {
  for (const after of [
    async (p) => { p.settings.englishVocabItems.bank.notes += ' EF:2.36'; },
    async (p) => { await new LearningTracker({}, p.settings, async () => {}).editEntry('en', p.settings.englishVocabItems.bank, { foreign: 'banks', native: '银行' }); },
  ]) {
    const { plugin, run, undo } = importer();
    plugin.settings.enableLearningTracker = true;
    plugin.settings.englishVocabItems.bank = { id: 'pg-1', word: 'bank', translation: '银行', notes: 'mine', examples: [], tags: [], createdAt: 5, reviewCount: 0, difficulty: 2, reviewHistory: [] };
    await run('bank', { meaning: '银行', notes: ['imported note'] });
    assert.match(plugin.settings.englishVocabItems.bank.notes, /imported note/);
    await after(plugin);
    const ease = Object.values(plugin.settings.englishVocabItems)[0].notes.match(/ EF.*/)?.[0] ?? '';
    assert.equal((await undo()).restored, 1);
    const [item] = Object.values(plugin.settings.englishVocabItems);
    assert.equal(item.notes, 'mine' + ease);
  }
});

test('undo gives the old notes back exactly when an imported note only looks like a review mark', async () => {
  const { plugin, run, undo } = importer();
  plugin.settings.englishVocabItems.bank = { id: 'pg-1', word: 'bank', translation: '银行', notes: 'mine', examples: [], tags: [], createdAt: 5, reviewCount: 0, difficulty: 2, reviewHistory: [] };
  await run('bank', { meaning: '银行', notes: ['lesson EF:2.50'] });
  await undo();
  assert.equal(plugin.settings.englishVocabItems.bank.notes, 'mine');
});

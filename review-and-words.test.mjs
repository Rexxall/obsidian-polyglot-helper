// Review intervals, renamed words, the save button, undoing imports and exports over an existing file.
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
`, resolveDir: import.meta.dirname, loader: 'ts' },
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

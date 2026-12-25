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

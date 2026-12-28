// Lookups whose answer comes late, words with odd names, and what the phrasebook and the review page keep on screen.
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import esbuild from 'esbuild';

const notices = [];
/** Just enough of Obsidian's element helpers to draw a view and use its controls. */
class El {
  constructor(tag = 'div', o = {}) {
    Object.assign(this, { tag, cls: new Set((o.cls ?? '').split(' ').filter(Boolean)), attr: { ...o.attr }, kids: [], on: {}, style: { setProperty() {} }, value: o.value ?? (tag === 'textarea' ? o.text : '') ?? '', text: o.text ?? '', type: o.type, parentElement: null });
  }
  createEl(tag, o) { const e = new El(tag, o); e.parentElement = this; this.kids.push(e); return e; }
  createDiv(o) { return this.createEl('div', o); }
  createSpan(o) { return this.createEl('span', o); }
  insertBefore(e) { e.parentElement = this; this.kids.push(e); }
  appendText(t) { this.text += t; }
  setText(t) { this.text = t; }
  empty() { this.kids = []; this.text = ''; }
  remove() {}
  addClass(...c) { c.forEach((x) => this.cls.add(x)); }
  removeClass(...c) { c.forEach((x) => this.cls.delete(x)); }
  toggleClass(c, on) { if (on) this.cls.add(c); else this.cls.delete(c); }
  toggle() {}
  setAttr(k, v) { this.attr[k] = v; }
  getAttr(k) { return this.attr[k]; }
  removeAttribute(k) { delete this.attr[k]; }
  addEventListener(name, run) { (this.on[name] ??= []).push(run); }
  fire(name, e = {}) { for (const run of this.on[name] ?? []) run({ preventDefault() {}, ...e }); }
  focus() {}
  setSelectionRange() {}
  scrollIntoView() {}
  isShown() { return true; }
  closest() { return null; }
  all() { return this.kids.flatMap((k) => [k, ...k.all()]); }
  querySelector(q) { return this.querySelectorAll(q)[0] ?? null; }
  querySelectorAll(q) {
    const tests = q.split(',').map((one) => one.trim().split(' ').at(-1));
    return this.all().filter((e) => tests.some((t) => { const [tag, ...cls] = t.replace(/\[.*?\]/g, '').split('.'); return !t.includes('[') && (!tag || e.tag === tag) && cls.every((c) => e.cls.has(c)); }));
  }
}
class ItemView { constructor() { this.contentEl = new El(); this.containerEl = new El(); } registerEvent() {} }
const known = { ItemView, Notice: class { constructor(m) { notices.push(String(m)); } setMessage() {} hide() {} }, TFile: class {}, Platform: { isDesktopApp: true }, normalizePath: (p) => p, setIcon() {} };
const obsidian = new Proxy(known, { get: (t, k) => (k in t ? t[k] : class {}) });
const code = esbuild.buildSync({
  stdin: { contents: `
export { LearningTracker } from './src/learning-tracker';
export { JapaneseProcessor } from './src/japanese-processor';
export { PhrasebookView, amount } from './src/phrasebook-view';
export { queryKind } from './src/query-kind';
export { PolyglotHelperView } from './src/view';
export { ReviewSession, findWordIn } from './src/review-session';
export { EntryCache } from './src/phrase-actions';
export { initAi } from './src/ai/kit';
export { default as Plugin, freshDefaultSettings } from './src/main';
`, resolveDir: path.join(import.meta.dirname, '..'), loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian', 'openai'],
}).outputFiles[0].text;
const module = { exports: {} };
const window = { setTimeout: (run) => setTimeout(run, 0), clearTimeout };
vm.runInNewContext(code, { module, exports: module.exports, require: () => obsidian, console, setTimeout: window.setTimeout, clearTimeout, window, document: {}, navigator: {}, AbortController, URL, structuredClone, crypto, CSS: { escape: (s) => s }, HTMLInputElement: class {}, HTMLTextAreaElement: class {}, createDiv: (o) => new El('div', o) });
const { amount, queryKind, PolyglotHelperView, LearningTracker, JapaneseProcessor, PhrasebookView, ReviewSession, findWordIn, EntryCache, initAi, Plugin, freshDefaultSettings } = module.exports;
const plain = (v) => JSON.parse(JSON.stringify(v));
const tick = () => new Promise((r) => setTimeout(r, 5));

function setup() {
  const settings = freshDefaultSettings();
  settings.enableLearningTracker = true;
  return { settings, t: new LearningTracker({}, settings, async () => {}) };
}

for (const lang of ['English', 'Japanese']) {
  test(`quick translation (${lang}) is added to the note that was open when it was asked for`, async () => {
    const appended = [];
    const p = new Plugin();
    let active = { path: 'A.md' };
    const file = (path) => Object.assign(new known.TFile(), { path, name: path });
    p.app = {
      workspace: { getActiveFile: () => active, getLeavesOfType: () => [], trigger() {} },
      vault: { getAbstractFileByPath: file, append: async (f) => { appended.push(f.path); } },
    };
    p.manifest = {};
    p.settings = { ...freshDefaultSettings(), outputDestination: 'appendCurrent' };
    p.saveSettings = async () => {};
    p.logger = { info() {}, warn() {}, error(...e) { throw e.at(-1); } };
    const answer = async (text) => { await tick(); active = { path: 'B.md' }; return text; };
    p.performanceOptimizer = { optimizedTranslation: () => answer('银行') };
    initAi({ getSecret: () => 'made-up', setSecret() {} });
    p.tryGetApiConfig = () => ({ name: 'x', enabled: true, ai: { provider: 'openai', model: 'm' } });
    p.translateToJapaneseRich = async () => ({ jp: await answer('銀行'), romaji: 'ginkou' });
    p.getJapaneseReading = async () => 'ぎんこう';
    await p[`processQuick${lang}`]('bank', false);
    assert.deepEqual(appended, ['A.md'], notices.join());
  });
}

test('a cancelled analysis of several lines writes no further line', async () => {
  const j = new JapaneseProcessor({}, freshDefaultSettings(), { info() {}, error() {} }, 'p', {});
  const written = [];
  let cancelled = false;
  j.runSingleLineJapaneseProcess = async (line) => { if (line === '犬') cancelled = true; return { original: line, colloquial: '', markdown: '' }; };
  j.outputSingleResultWithHistory = async (_result, line) => { written.push(line); };
  const result = await j.runJapaneseProcess('猫\n犬\n鳥', false, undefined, undefined, 'A.md', () => cancelled);
  assert.equal(result, null);
  assert.deepEqual(written, ['猫']);
});

test('a word every object has a property for can be saved like any other', async () => {
  const { settings, t } = setup();
  await t.addEnglishVocabularyItem('constructor', '构造函数');
  assert.deepEqual([settings.englishVocabItems.constructor.word, settings.englishVocabItems.constructor.translation], ['constructor', '构造函数']);
  assert.ok(settings.englishVocabItems.constructor.id);
  await t.addProduceCards('en', [{ source: '转成字符串', target: 'toString' }, { source: '取值', target: 'valueOf' }], '');
  assert.deepEqual(Object.keys(settings.englishVocabItems), ['constructor', 'tostring', 'valueof']);
});

test('sending to Anki twice at once runs once', async () => {
  const p = new Plugin();
  let runs = 0;
  p.sendCardsToAnki = async () => { runs++; await tick(); };
  await Promise.all([p.sendToAnki(), p.sendToAnki()]);
  assert.equal(runs, 1);
  await p.sendToAnki();
  assert.equal(runs, 2);
});

test('practising chosen cards keeps the answers, also when the word list was switched off', async () => {
  const { settings, t } = setup();
  await t.addEnglishVocabularyItem('bank', '银行');
  settings.enableLearningTracker = false;
  const p = new Plugin();
  Object.assign(p, { settings, learningTracker: t, activateReviewView: async () => {}, app: { workspace: { getLeavesOfType: () => [] } } });
  await p.reviewThese([settings.englishVocabItems.bank]);
  await t.recordItemReview(settings.englishVocabItems.bank, 4);
  assert.equal(settings.englishVocabItems.bank.reviewCount, 1);
});

test('the last page of a review does not count the card just answered as still due', async () => {
  const { settings, t } = setup();
  await t.addEnglishVocabularyItem('bank', '银行');
  const host = new El();
  const session = new ReviewSession({ settings, learningTracker: t }, host);
  session.startWith([settings.englishVocabItems.bank]);
  session.grade(settings.englishVocabItems.bank, 4);
  assert.ok(host.querySelector('.polyglot-review-done'));
  assert.deepEqual(host.all().filter((e) => /due/.test(e.text) || /到期/.test(e.text)).map((e) => e.text), []);
});

test('the word in its sentence is found without regex lookbehind (older iOS)', () => {
  const at = (sentence, word) => { const span = findWordIn(sentence, word, false); return span && sentence.slice(...span); };
  assert.equal(at('The exact act.', 'act'), 'act');
  assert.equal(at('He carried the cars’', 'car'), 'cars');
  assert.equal(at('“Act now”', 'act'), 'Act');
  assert.equal(at('exact', 'act'), undefined);
  assert.doesNotMatch(String(findWordIn), /\(\?<[!=]/);
});

async function book() {
  const { settings, t } = setup();
  await t.addEnglishVocabularyItem('bank', '银行', '', '', [], '', ['By the bank.']);
  const plugin = { settings, learningTracker: t };
  const view = new PhrasebookView({}, plugin, new EntryCache(plugin));
  view.cache.all = () => new EntryCache(plugin).all();
  view.app = { workspace: { trigger: () => view.schedule() }, metadataCache: { getFirstLinkpathDest: () => null } };
  view.render();
  const inputs = () => view.contentEl.querySelector('.polyglot-book-form')?.all().filter((e) => e.tag === 'input' || e.tag === 'textarea');
  return { settings, t, view, inputs, item: settings.englishVocabItems.bank };
}

test('a form being filled in survives a save elsewhere, and does not undo it', async () => {
  const { view, inputs, item } = await book();
  view.startEdit('en:bank');
  const [, , native] = inputs();
  native.value = '河岸';
  item.examples = ['From the other device.'];
  view.schedule();
  await tick();
  assert.equal(inputs()?.[2], native, 'the same form, with what was typed');
  view.contentEl.querySelector('.polyglot-book-form').fire('submit');
  await tick();
  assert.deepEqual(plain([item.word, item.translation, item.examples]), ['bank', '河岸', ['From the other device.']]);
  assert.equal(inputs(), undefined);
});

test('the search box is not replaced while an input method is composing', async () => {
  const { view } = await book();
  const box = () => view.contentEl.querySelector('.polyglot-book-search');
  const first = box();
  first.fire('compositionstart');
  first.value = 'yin';
  first.fire('input', { isComposing: true });
  view.schedule();
  await tick();
  assert.equal(box(), first);
  first.value = '银行';
  first.fire('compositionend');
  assert.notEqual(box(), first);
  assert.equal(view.query, '银行');
  assert.equal(view.contentEl.querySelectorAll('.polyglot-book-row').length, 1);
});

test('the lookup button takes words and set phrases as words, and everything longer as a sentence', () => {
  const words = ['駐輪場', '発表する', 'お疲れ様でした', 'ありがとうございます', '気がする', 'インターナショナルスクール', 'プログラミング言語', '出乎意料', 'timetable', 'etc.', 'Hello!', 'take care of', 'in spite of', '', '猫\n犬\n鳥'];
  const sentences = ['駅前に新しい図書館ができる。', '駅前に新しい図書館ができる', '私は学生です', '行くぞ！', '我今天想去图书馆借一本书', 'She left early yesterday morning', 'I agree', "it's late", 'Come here.', 'Well, no', '猫\n駅前に新しい図書館ができる。'];
  assert.deepEqual(words.filter((t) => queryKind(t) !== 'word'), []);
  assert.deepEqual(sentences.filter((t) => queryKind(t) !== 'sentence'), []);
});

test('the lookup button says what it does, and the other way only changes what it will do', () => {
  const ran = [];
  const v = Object.create(PolyglotHelperView.prototype);
  let text = '';
  Object.assign(v, {
    activeMode: 'japanese', chosenKind: null, modeButtons: {}, queryInput: { getValue: () => text, setValue: (t) => { text = t; } },
    runButton: Object.assign(new El('button'), { setAttribute() {} }), otherWay: new El('button'),
    plugin: { settings: {}, tryGetApiConfig: () => null, saveSettings: async () => {} },
    handleProcess: async (type) => ran.push(type), handleQuickProcess: async () => ran.push('to-chinese'), handleQuickToJapanese: async () => ran.push('to-japanese'),
  });
  const label = () => v.runButton.text;
  v.setQuery('駐輪場');
  assert.equal(label(), '查词典');
  v.runActiveMode();
  v.setQuery('駅前に新しい図書館ができる。');
  assert.equal(label(), '翻译成中文');
  v.runActiveMode();
  v.chosenKind = 'word';
  v.refreshAction();
  assert.deepEqual([label(), v.otherWay.text], ['查词典', '改为翻译']);
  assert.deepEqual(ran, ['japanese', 'to-chinese'], 'nothing ran by itself');
  v.setQuery('');
  v.setQuery('駅前に新しい図書館ができる。');
  assert.equal(label(), '翻译成中文', 'the choice was for the earlier text');
  v.setActiveMode('quick_to_japanese');
  assert.equal(label(), '翻译成日语');
  v.runActiveMode();
  assert.equal(ran.at(-1), 'to-japanese');
});

test('the phrasebook counts sayings and words apart, and a button counts what it starts', async () => {
  assert.equal(amount([{ produce: true }, { produce: true }, { produce: false }]), '2 句、1 个词');
  const { settings, t } = setup();
  for (let i = 0; i < 60; i++) await t.addEnglishVocabularyItem(`word${i}`, `词${i}`);
  let started = [];
  const view = new PhrasebookView({}, { settings, learningTracker: t, reviewThese: async (items) => { started = items; } }, new EntryCache({ settings }));
  view.app = { workspace: { trigger() {} }, metadataCache: { getFirstLinkpathDest: () => null } };
  view.render();
  const go = view.contentEl.querySelector('.polyglot-today-acts').kids.find((k) => k.cls.has('mod-cta'));
  go.fire('click');
  assert.deepEqual([go.text, started.length], ['先练 50 条', 50], 'more are due than one sitting takes');
  for (const word of Object.keys(settings.englishVocabItems).slice(3)) delete settings.englishVocabItems[word];
  view.cache.invalidate();
  view.render();
  const few = view.contentEl.querySelector('.polyglot-today-acts').kids.find((k) => k.cls.has('mod-cta'));
  few.fire('click');
  assert.deepEqual([few.text, started.length], ['练这 3 个词', 3]);
});

test('the phrasebook opens with the first entry in the detail', async () => {
  const { settings, t } = setup();
  const view = new PhrasebookView({}, { settings, learningTracker: t }, new EntryCache({ settings }));
  view.app = { workspace: { trigger() {} }, metadataCache: { getFirstLinkpathDest: () => null } };
  view.render();
  assert.ok(view.contentEl.querySelectorAll('.mod-cta').some((b) => b.text === '查一个词'), 'an empty book offers the next step');
  await t.addEnglishVocabularyItem('ease', '缓解', '', '', [], '收自 [[Commute]] · 2026-12-15');
  view.cache.invalidate();
  view.app.metadataCache.getFirstLinkpathDest = () => new known.TFile();
  view.app.vault = { cachedRead: async () => '# Commute\nIncrease the budget. It eased the crowding.' };
  view.render();
  await tick();
  assert.ok(view.contentEl.querySelectorAll('.polyglot-book-field-value').some((f) => f.text === 'It eased the crowding.'), 'the sentence comes from the note when none was saved');
  assert.equal(view.contentEl.querySelector('.polyglot-book-detail-foreign').text, 'ease');
  assert.ok(view.body.cls.has('is-first'), 'in one column it stays closed until picked');
});

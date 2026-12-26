// Lookups whose answer comes late, words with odd names, and what the phrasebook and the review page keep on screen.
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
export { PhrasebookView } from './src/phrasebook-view';
export { ReviewSession, findWordIn } from './src/review-session';
export { EntryCache } from './src/phrase-actions';
export { initAi } from './src/ai/kit';
export { default as Plugin, freshDefaultSettings } from './src/main';
`, resolveDir: import.meta.dirname, loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian', 'openai'],
}).outputFiles[0].text;
const module = { exports: {} };
const window = { setTimeout: (run) => setTimeout(run, 0), clearTimeout };
vm.runInNewContext(code, { module, exports: module.exports, require: () => obsidian, console, setTimeout: window.setTimeout, clearTimeout, window, document: {}, navigator: {}, AbortController, URL, structuredClone, crypto, CSS: { escape: (s) => s }, HTMLInputElement: class {}, HTMLTextAreaElement: class {}, createDiv: (o) => new El('div', o) });
const { LearningTracker, JapaneseProcessor, PhrasebookView, ReviewSession, findWordIn, EntryCache, initAi, Plugin, freshDefaultSettings } = module.exports;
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

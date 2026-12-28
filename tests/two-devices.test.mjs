// The word list on two devices that share one synced data.json, and moving words an earlier version scheduled too late.
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import esbuild from 'esbuild';

const notices = [];
const obsidian = new Proxy({ Notice: class { constructor(m) { notices.push(String(m)); } }, Platform: { isDesktopApp: true }, normalizePath: (p) => p }, { get: (t, k) => (k in t ? t[k] : class {}) });
const code = esbuild.buildSync({
  stdin: { contents: `
export { LearningTracker } from './src/learning-tracker';
export { default as Plugin, freshDefaultSettings } from './src/main';
export { EncryptedSettings } from './src/shared/EncryptedSettings';
`, resolveDir: path.join(import.meta.dirname, '..'), loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian', 'openai'],
}).outputFiles[0].text;
let ahead = 0;
class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(Clock.now()); } static now() { return Date.now() + ahead; } }
const module = { exports: {} };
vm.runInNewContext(code, { module, exports: module.exports, require: () => obsidian, console, setTimeout, clearTimeout, window: { setTimeout, clearTimeout }, document: {}, navigator: {}, AbortController, URL, TextDecoder, structuredClone, crypto, TextEncoder, btoa, atob, Date: Clock });
const { LearningTracker, Plugin, freshDefaultSettings, EncryptedSettings } = module.exports;
const plain = (v) => JSON.parse(JSON.stringify(v));
const DAY = 86_400_000;
const T0 = Date.now() - 100 * DAY;

/** One device: its own disk (data.json), its own copy of the word list, and the plugin running on it. */
async function device(data, { copy = null, load = true } = {}) {
  const d = { disk: data ? plain(data) : null, copy, files: new Map(), secrets: new Map(), local: new Map(), events: 0, writes: 0 };
  d.start = async () => {
    const p = new Plugin();
    p.manifest = { dir: 'p' };
    p.app = {
      vault: {
        configDir: '.obsidian',
        adapter: { exists: async (f) => d.files.has(f) || (f === 'p/data.json' && (d.broken !== undefined || !!d.disk)), write: async (f, text) => { if (d.noFiles) throw new Error('read only'); d.files.set(f, text); }, list: async () => ({ files: [...d.files.keys()], folders: [] }), read: async (f) => d.files.get(f),
          readBinary: async (f) => { if (d.locked || !f.endsWith('/data.json')) throw new Error('locked'); return new TextEncoder().encode(d.broken ?? JSON.stringify(d.disk)); },
          writeBinary: async (f, bytes) => { d.files.set(f, new TextDecoder().decode(bytes)); } },
      },
      workspace: { trigger() { d.events++; } }, secretStorage: { getSecret: (id) => d.secrets.get(id) ?? null, setSecret: (id, value) => { d.secrets.set(id, value); } }, loadLocalStorage: (id) => d.local.get(id) ?? null, saveLocalStorage: (id, value) => { d.local.set(id, value); },
    };
    p.loadData = async () => { d.reads?.(); if (d.broken !== undefined) return undefined; return d.disk && plain(d.disk); };
    p.saveData = async (s) => { if (d.full) throw new Error('disk full'); d.disk = plain(s); d.broken = undefined; d.writes++; };
    p.learningTracker = null;
    p.wordCopy = { read: async () => d.copy && plain(d.copy), write: async (text) => { d.copy = JSON.parse(text); } };
    await p.loadSettings();
    p.settings.enableLearningTracker = true;
    d.p = p;
    d.t = p.learningTracker = new LearningTracker({}, p.settings, () => p.saveSettings());
    await p.recoverWords?.();
  };
  d.words = () => Object.fromEntries(Object.entries(d.p.settings.englishVocabItems).map(([k, v]) => [k, v.translation]));
  d.onDisk = () => Object.keys(d.disk.englishVocabItems).sort();
  /** The sync tool brings another device's file, whole; the plugin hears about it or is started later. */
  d.receive = async (from, told = true) => { d.disk = plain(from.disk ?? from); if (told) await d.p.onExternalSettingsChange?.(); };
  if (load) await d.start();
  return d;
}
const word = (w, translation, extra = {}) => ({ id: `pg-${w}`, word: w, translation, notes: '', examples: [], tags: [], createdAt: T0, reviewCount: 0, difficulty: 2, reviewHistory: [], nextReview: T0, ...extra });
const shared = (...items) => { const s = freshDefaultSettings(); s.entryLanguage = 'en'; for (const i of items) s.englishVocabItems[i.word] = i; return plain(s); };
const wait = () => new Promise((r) => setTimeout(r, 3));

test('a word saved on the other device survives the next save here', async () => {
  const start = shared(word('bank', '银行'));
  const [a, b] = [await device(start), await device(start)];
  await a.t.addEnglishVocabularyItem('river', '河流');
  await b.receive(a, false);
  await b.t.addEnglishVocabularyItem('hill', '小山');
  assert.deepEqual(b.onDisk(), ['bank', 'hill', 'river']);
  assert.equal(b.words().river, '河流');
  await a.receive(b);
  assert.deepEqual(Object.keys(a.words()).sort(), ['bank', 'hill', 'river']);
});

test('a word deleted on one device goes on the other, and does not come back', async () => {
  const start = shared(word('bank', '银行'), word('river', '河流'));
  const [a, b] = [await device(start), await device(start)];
  await a.t.removeEnglishVocabularyItem(a.p.settings.englishVocabItems.bank);
  await b.receive(a, false);
  await b.t.addEnglishVocabularyItem('hill', '小山');
  assert.deepEqual(b.onDisk(), ['hill', 'river']);
  await a.receive(b);
  assert.deepEqual(Object.keys(a.words()).sort(), ['hill', 'river']);
  // Added again on purpose: it stays.
  await wait();
  await a.t.addEnglishVocabularyItem('bank', '河岸');
  await b.receive(a);
  assert.equal(b.words().bank, '河岸');
});

test('a word deleted here but reviewed there afterwards stays', async () => {
  const start = shared(word('bank', '银行'));
  const [a, b] = [await device(start), await device(start)];
  await a.t.removeEnglishVocabularyItem(a.p.settings.englishVocabItems.bank);
  await wait();
  await b.t.recordEnglishReview(b.p.settings.englishVocabItems.bank, 4);
  await b.receive(a);
  assert.deepEqual(b.onDisk(), ['bank']);
  await a.receive(b);
  assert.equal(a.words().bank, '银行');
});

test('both devices offline: the file the sync tool dropped is put back from this device', async () => {
  for (const running of [true, false]) {
    const start = shared(word('bank', '银行'), word('old', '旧'));
    const [a, b] = [await device(start), await device(start)];
    await a.t.addEnglishVocabularyItem('river', '河流');
    await a.t.removeEnglishVocabularyItem(a.p.settings.englishVocabItems.old);
    await b.t.addEnglishVocabularyItem('hill', '小山');
    // The tool keeps b's file. a is running, or was closed and starts now.
    await a.receive(b, running);
    if (!running) await a.start();
    assert.deepEqual(a.onDisk(), ['bank', 'hill', 'river'], running ? 'running' : 'restarted');
    await b.receive(a);
    assert.deepEqual(Object.keys(b.words()).sort(), ['bank', 'hill', 'river']);
  }
});

test('the same word on both: reviews add up, the later review sets the date, the newer meaning wins', async () => {
  const start = shared(word('bank', '银行', { reviewCount: 2, reviewHistory: [{ timestamp: T0 + 1, performance: 4 }], lastReviewed: T0 + 1 }));
  const [a, b] = [await device(start), await device(start)];
  await a.t.recordEnglishReview(a.p.settings.englishVocabItems.bank, 4);
  await wait();
  await b.t.recordEnglishReview(b.p.settings.englishVocabItems.bank, 1);
  const later = b.p.settings.englishVocabItems.bank.nextReview;
  await b.t.editEntry('en', b.p.settings.englishVocabItems.bank, { foreign: 'bank', native: '银行（旧）' });
  await wait();
  await a.t.editEntry('en', a.p.settings.englishVocabItems.bank, { foreign: 'bank', native: '河岸' });
  const held = a.p.settings.englishVocabItems.bank;
  await a.receive(b);
  assert.equal(a.p.settings.englishVocabItems.bank, held, 'a card on screen stays the same object');
  assert.deepEqual([held.translation, held.reviewCount, held.reviewHistory.length, held.nextReview], ['河岸', 4, 3, later]);
  await b.receive(a);
  assert.deepEqual(plain(b.p.settings.englishVocabItems), plain(a.p.settings.englishVocabItems));
});

test('a new spelling reaches the other device, with its group', async () => {
  const start = shared(word('recieve', '收到'));
  start.phraseGroups = { at: 1, groups: [{ name: 'g', keys: ['en:recieve'] }] };
  const [a, b] = [await device(start), await device(start)];
  await a.t.editEntry('en', a.p.settings.englishVocabItems.recieve, { foreign: 'receive', native: '收到' });
  await b.receive(a);
  assert.deepEqual(b.words(), { receive: '收到' });
  assert.deepEqual(plain(b.p.settings.phraseGroups.groups[0].keys), ['en:receive']);
});

test('the same word added on both devices: one card for one meaning, two for two', async () => {
  const [a, b] = [await device(shared()), await device(shared())];
  await a.t.addEnglishVocabularyItem('bank', '银行', '', '', [], '收自 [[A]]');
  await a.t.addEnglishVocabularyItem('run', '跑');
  await wait();
  await b.t.addEnglishVocabularyItem('bank', '银行', '', '', [], '收自 [[B]]');
  await b.t.addEnglishVocabularyItem('run', '经营');
  await a.receive(b);
  await b.receive(a);
  for (const d of [a, b]) {
    assert.deepEqual(d.words(), { bank: '银行', run: '跑', 'run#2': '经营' });
    assert.match(d.p.settings.englishVocabItems.bank.notes, /\[\[A\]\][^]*\[\[B\]\]/);
  }
});

test('a list from before is backed up before the first write; without a backup it is saved as before', async () => {
  const start = shared(word('bank', '银行'));
  const a = await device(start);
  assert.equal(a.files.size, 0, 'starting writes nothing');
  await a.t.addEnglishVocabularyItem('river', '河流');
  const [[path, text]] = a.files;
  assert.match(path, /^p\/word-list-before-sync-\d{4}-\d\d-\d\d\.json$/);
  assert.deepEqual(JSON.parse(text).englishVocabItems, start.englishVocabItems);
  await a.t.addEnglishVocabularyItem('hill', '小山');
  assert.equal(a.files.size, 1);
  assert.ok(a.disk.deletedVocab);

  const b = await device(start);
  b.noFiles = true;
  await b.t.addEnglishVocabularyItem('river', '河流');
  assert.deepEqual([b.onDisk(), b.disk.deletedVocab], [['bank', 'river'], undefined]);
});

test('settings of the other device are kept when only words are put back; nothing is written when nothing is missing', async () => {
  const start = shared(word('bank', '银行'));
  const [a, b] = [await device(start), await device(start)];
  await a.t.addEnglishVocabularyItem('river', '河流');
  b.p.settings.dailyGoal = 33;
  await b.p.saveSettings();
  await a.receive(b);
  assert.deepEqual([a.disk.dailyGoal, a.onDisk()], [33, ['bank', 'river']]);
  const writes = a.writes;
  await a.receive(a);
  assert.equal(a.writes, writes);
});

test('a file that cannot be read, or a failed save, loses no word', async () => {
  const a = await device(shared(word('bank', '银行')));
  // As Obsidian does it: loadData() gives undefined for a file that is there but not JSON, null for no file.
  a.broken = '{"englishVocabItems":{"ba';
  await a.p.onExternalSettingsChange();
  await a.t.addEnglishVocabularyItem('river', '河流');
  assert.deepEqual(a.onDisk(), ['bank', 'river']);
  assert.deepEqual([...a.files.keys()].map((f) => f.replace(/\d{4}-\d\d-\d\d/, 'DAY')), ['p/data-unreadable-DAY.json']);
  assert.equal([...a.files.values()][0], '{"englishVocabItems":{"ba');
  a.full = true;
  await assert.rejects(a.t.removeEnglishVocabularyItem(a.p.settings.englishVocabItems.bank), /disk full/);
  a.full = false;
  await a.p.saveSettings();
  assert.deepEqual(a.onDisk(), ['river'], 'the deletion is still known at the next save');
});

test('a save made while the file is half written waits for the rest of it', async () => {
  const start = shared(word('bank', '银行'));
  const [a, b] = [await device(start), await device(start)];
  await b.t.addEnglishVocabularyItem('hill', '小山');
  a.disk = plain(b.disk);
  a.broken = '{';
  let reads = 0;
  a.reads = () => { if (++reads === 3) a.broken = undefined; };
  await a.t.addEnglishVocabularyItem('river', '河流');
  assert.deepEqual(a.onDisk(), ['bank', 'hill', 'river']);
  assert.ok(![...a.files.keys()].some((f) => f.includes('unreadable')));
});

test('a file that can be neither read nor copied is left alone, and the change is saved later', async () => {
  const a = await device(shared(word('bank', '银行')));
  a.broken = '{';
  a.locked = true;
  const { writes } = a;
  const before = notices.length;
  await a.t.addEnglishVocabularyItem('river', '河流');
  await a.p.saveSettings();
  assert.equal(a.writes, writes);
  assert.equal(notices.slice(before).filter((n) => n.includes('data.json')).length, 1, 'said once');
  assert.ok('river' in a.copy.en, 'safe in the copy of this device');
  a.broken = undefined;
  a.locked = false;
  await a.p.retryData();
  assert.deepEqual(a.onDisk(), ['bank', 'river']);
});

test('starting while the file cannot be read changes nothing, and everything comes back once it can', async () => {
  const start = { ...shared(word('bank', '银行'), word('hill', '小山')), dailyGoal: 33, outputDestination: 'newFile', vocabExportFolder: 'Mine' };
  start.learningStats.totalReviews = 7;
  const a = await device(start, { load: false });
  a.copy = { en: { bank: word('bank', '银行') }, ja: {}, deleted: {} };
  a.broken = '{';
  await a.start();
  assert.equal(a.writes, 0);
  assert.equal(a.files.size, 0);
  assert.deepEqual(a.words(), { bank: '银行' }, 'the copy of this device shows its words meanwhile');
  a.p.settings.vocabExportFolder = 'Changed here';
  const { settings } = a.p;
  a.broken = undefined;
  await a.t.addEnglishVocabularyItem('river', '河流');
  assert.equal(a.p.settings, settings, 'the tracker and the views keep their object');
  assert.deepEqual(a.onDisk(), ['bank', 'hill', 'river']);
  assert.deepEqual([a.disk.dailyGoal, a.disk.outputDestination, a.disk.vocabExportFolder, a.disk.entryLanguage, a.disk.learningStats.totalReviews], [33, 'newFile', 'Changed here', 'en', 7]);
  assert.equal(a.disk.learningStats.totalWords, 3);
});

test('settings also come back when the damaged file was saved over and sync then brings a whole one', async () => {
  const start = { ...shared(word('bank', '银行')), dailyGoal: 33 };
  const a = await device(start, { load: false });
  a.broken = '{';
  await a.start();
  await a.t.addEnglishVocabularyItem('river', '河流');
  assert.equal(a.files.size, 1, 'the damaged file was copied first');
  await a.t.addEnglishVocabularyItem('lake', '湖');
  await a.receive(start);
  await a.p.saveSettings();
  assert.deepEqual([a.disk.dailyGoal, a.onDisk()], [33, ['bank', 'lake', 'river']]);
});

test('settings also come back when the next save here comes before word of the whole file', async () => {
  const start = { ...shared(word('bank', '银行')), dailyGoal: 33 };
  const a = await device(start, { load: false });
  a.broken = '{';
  await a.start();
  await a.t.addEnglishVocabularyItem('river', '河流');
  await a.t.addEnglishVocabularyItem('lake', '湖');
  assert.equal(a.disk.dailyGoal, freshDefaultSettings().dailyGoal);
  await a.receive(start, false);
  await a.t.addEnglishVocabularyItem('hill', '小山');
  assert.deepEqual([a.disk.dailyGoal, a.onDisk()], [33, ['bank', 'hill', 'lake', 'river']]);
});

test('a key moved out of a file that became readable later is not left encrypted in it', async () => {
  const deviceKey = 'made up for this test';
  const start = shared(word('bank', '银行'));
  start.openaiTtsApiKey = await new EncryptedSettings({ namespace: 'polyglot-helper', passphrase: deviceKey }).encryptValue('sk-made-up');
  const a = await device(start, { load: false });
  a.local.set('polyglot-helper-device-key', deviceKey);
  a.broken = '{';
  await a.start();
  a.broken = undefined;
  await a.p.onExternalSettingsChange();
  await wait();
  assert.equal(a.local.get('polyglot-helper-device-key'), null, 'the only key that reads it is gone');
  assert.equal(JSON.stringify(a.disk).includes('__ENC__'), false);
  await a.start();
  assert.equal(a.p.settings.openaiTtsApiKey, 'sk-made-up');
  assert.deepEqual(a.onDisk(), ['bank']);
  const { writes } = a;
  await a.p.onExternalSettingsChange();
  await wait();
  assert.equal(a.writes, writes, 'and nothing is written again');
});

test('an empty data.json (a fresh start) is not filled from the copy on this device', async () => {
  const a = await device(null, { copy: { en: { bank: word('bank', '银行') }, ja: {}, deleted: {} } });
  assert.deepEqual(a.words(), {});
});

test('devices end up with the same list whatever order files arrive in, and then stop writing', async (t) => {
  t.after(() => { ahead = 0; });
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const names = ['bank', 'run', 'set', 'go'];
  for (let round = 0; round < 150; round++) {
    const start = shared(...names.slice(0, 2).map((n) => word(n, n)));
    const ds = [await device(start), await device(start), await device(start)];
    for (let step = 0; step < 25; step++) {
      const d = ds[rnd(3)];
      ahead += 1 + rnd(3) * DAY;
      const store = d.p.settings.englishVocabItems;
      const item = Object.values(store)[rnd(Math.max(1, Object.keys(store).length))];
      const what = rnd(7);
      if (what === 0) await d.t.addEnglishVocabularyItem(names[rnd(4)], ['甲', '乙'][rnd(2)], '', '', [], '', [], [], rnd(2) ? 'new' : undefined);
      else if (what === 1 && item) await d.t.removeEnglishVocabularyItem(item);
      else if (what === 2 && item) await d.t.recordEnglishReview(item, [1, 3, 4][rnd(3)]);
      else if (what === 3 && item) await d.t.editEntry('en', item, { foreign: names[rnd(4)], native: ['丙', '丁'][rnd(2)] });
      else if (what === 4) { d.disk = plain(ds[rnd(3)].disk); await d.start(); } else await d.receive(ds[rnd(3)], rnd(2) === 0);
    }
    for (let i = 0; i < 4; i++) for (const d of ds) for (const from of ds) if (from !== d) await d.receive(from);
    const writes = ds.map((d) => d.writes);
    for (const d of ds) for (const from of ds) if (from !== d) await d.receive(from);
    assert.deepEqual(ds.map((d) => d.writes), writes, `round ${round} settles`);
    const lists = ds.map((d) => plain(d.p.settings.englishVocabItems));
    const byKey = (l) => Object.fromEntries(Object.entries(l).sort(([x], [y]) => (x < y ? -1 : 1)));
    assert.deepEqual(byKey(lists[1]), byKey(lists[0]), `round ${round}`);
    assert.deepEqual(byKey(lists[2]), byKey(lists[0]), `round ${round}`);
    assert.equal(new Set(Object.values(lists[0]).map((i) => i.id)).size, Object.keys(lists[0]).length);
  }
});

const late = (w, history, days, extra = {}) => {
  const last = history.length ? history.at(-1).timestamp : Date.now() - 10 * DAY;
  return word(w, w, { reviewHistory: history, reviewCount: history.length, lastReviewed: last, nextReview: last + days * DAY, ...extra });
};
const knew = (ago, ...performances) => performances.map((performance, i) => ({ timestamp: Date.now() - ago * DAY - (performances.length - i) * 1000, performance }));

test('words an earlier version put too far off: counted first, moved only on request, after a backup', async () => {
  const start = shared(
    late('far', knew(2, 4, 4), 400),
    late('forgot', knew(5, 4, 1), 60),
    late('fine', knew(2, 4, 4), 3),
    late('spread', knew(2, 4, 4, 4, 4), 15.4),
    late('counted', [], 300, { reviewCount: 3 }),
    word('imported', '没复习过', { nextReview: Date.now() + 200 * DAY }),
    word('fresh', '新词'),
  );
  const a = await device(start);
  const before = plain(a.p.settings.englishVocabItems);
  const found = plain(a.p.lateReviews());
  assert.deepEqual(found, { total: 3, due: 2 });
  assert.deepEqual(plain(a.p.settings.englishVocabItems), before, 'counting changes nothing');

  a.noFiles = true;
  await assert.rejects(a.p.moveLateReviews());
  assert.deepEqual(plain(a.p.settings.englishVocabItems), before, 'no backup, no change');
  a.noFiles = false;

  const done = plain(await a.p.moveLateReviews());
  assert.equal(done.moved, 3);
  assert.deepEqual(JSON.parse(a.files.get(done.backup)).englishVocabItems, before);
  const now = a.disk.englishVocabItems;
  for (const [w, days] of [['far', 3], ['forgot', 1 / 24], ['counted', 7]]) assert.equal(Math.round(now[w].nextReview - before[w].lastReviewed), Math.round(days * DAY), w);
  for (const w of ['fine', 'spread', 'imported', 'fresh']) assert.equal(now[w].nextReview, before[w].nextReview, w);
  assert.equal(now.far.reviewCount, 2);
  assert.deepEqual(plain(a.p.lateReviews()), { total: 0, due: 0 });
  // The other device still has the old dates: the moved ones win there too.
  const b = await device(start);
  await b.receive(a);
  assert.equal(b.p.settings.englishVocabItems.far.nextReview, now.far.nextReview);
});

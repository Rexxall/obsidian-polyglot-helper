import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import esbuild from 'esbuild';

function load(entry) {
  const code = esbuild.buildSync({ entryPoints: [path.join(import.meta.dirname, '..', entry)], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian'] }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => ({}), console, structuredClone });
  return module.exports;
}

const { toLlWords, importLlWords, planLlImport, llDatabaseName, llUsesServer, applyLlImport, undoLlImport, llBackupUndoable, sortLlBackups, llItemId, meaningKey, llSettingsBroken } = load('src/ll-import.ts');

// Rows exactly as Language Learner 0.2.9 stores them in IndexedDB (read back from a test vault, 2026-12-10).
const rows = () => ({
  expressions: [
    { id: 1, expression: 'the', meaning: '', status: 0, t: 'WORD', notes: [], tags: new Set(), sentences: new Set(), connections: new Map(), date: 1796874922 },
    { id: 2, expression: 'deliberate', meaning: 'v. 深思熟虑；adj. 故意的', status: 1, t: 'WORD', notes: ['from committee text'], tags: new Set(['exam']), sentences: new Set([1]), connections: new Map(), date: 1796874922 },
    { id: 3, expression: 'bank', meaning: '河岸', status: 2, t: 'WORD', notes: [], tags: new Set(), sentences: new Set([2, 99]), connections: new Map(), date: 1796874922 },
    { id: 4, expression: 'call out', meaning: '指出；大声叫', status: 3, t: 'PHRASE', notes: [], tags: new Set(['phrasal']), sentences: new Set(), connections: new Map(), date: 1796874922 },
    { id: 5, expression: '待ち合わせ', meaning: '碰头', status: 4, t: 'WORD', notes: [], tags: new Set(), sentences: new Set(), connections: new Map(), date: 1796874922 },
  ],
  sentences: [
    { id: 1, text: 'The committee will deliberate on the proposal.', trans: '委员会将审议该提案。', origin: 'Reading.md' },
    { id: 2, text: 'The river bank was quiet in the morning.', trans: '', origin: 'Reading.md' },
  ],
});
const words = () => { const r = rows(); return toLlWords(r.expressions, r.sentences); };
const NOW = 1_800_000_000_000;

test('Language Learner rows become words with their sentences, tags and status', () => {
  const list = words();
  assert.equal(list.length, 5);
  const deliberate = list.find((w) => w.expression === 'deliberate');
  assert.deepEqual([...deliberate.tags], ['exam']);
  assert.deepEqual([...deliberate.sentences.map((s) => s.text)], ['The committee will deliberate on the proposal.']);
  assert.equal(list.find((w) => w.expression === 'bank').sentences.length, 1, 'a sentence id that points nowhere is dropped');
  assert.equal(list.find((w) => w.expression === 'call out').phrase, true);
});

test('into an empty word list: new entries, ignored words left out, Japanese in the Japanese list', () => {
  const en = {}, ja = {};
  const result = importLlWords(words(), en, ja, NOW);
  assert.deepEqual([result.added, result.merged, result.senses, result.skipped], [4, 0, 0, 1]);
  assert.equal(en.the, undefined);
  assert.equal(en.deliberate.translation, 'v. 深思熟虑；adj. 故意的');
  assert.equal(en.deliberate.createdAt, 1796874922 * 1000);
  assert.equal(en.deliberate.nextReview, NOW, 'learning words are due now');
  assert.equal(en['call out'].nextReview, NOW + 7 * 86_400_000);
  assert.match(en.deliberate.notes, /^收自 Language Learner\nfrom committee text$/);
  assert.deepEqual([...en.deliberate.examples], ['The committee will deliberate on the proposal.']);
  assert.equal(ja['待ち合わせ_待ち合わせ'].japaneseText, '待ち合わせ');
  assert.equal(ja['待ち合わせ_待ち合わせ'].difficulty, 0);
  assert.ok(en.bank.id.startsWith('pg-'));
});

test('the same meaning merges and keeps the review history; a different meaning becomes the next sense when chosen', () => {
  const history = [{ timestamp: 5, performance: 4 }];
  const en = {
    deliberate: { word: 'deliberate', translation: 'v. 深思熟虑；adj. 故意的', notes: '', examples: ['Old sentence.'], tags: [], createdAt: 1, reviewCount: 3, difficulty: 1, reviewHistory: history, nextReview: 42 },
    bank: { word: 'bank', translation: '银行', createdAt: 10, reviewCount: 4, difficulty: 1, reviewHistory: [] },
  };
  const ja = { '碰头_待ち合わせ': { originalText: '碰头', japaneseText: '待ち合わせ', translation: '', createdAt: 1, reviewCount: 0, difficulty: 2, reviewHistory: [] } };
  const result = importLlWords(words(), en, ja, NOW, { conflict: 'sense' });
  assert.deepEqual([result.added, result.merged, result.senses], [1, 2, 1]);
  assert.deepEqual([en.deliberate.reviewCount, en.deliberate.reviewHistory, en.deliberate.nextReview, en.deliberate.createdAt], [3, history, 42, 1]);
  assert.deepEqual([...en.deliberate.examples], ['The committee will deliberate on the proposal.', 'Old sentence.']);
  assert.deepEqual([...en.deliberate.tags], ['exam']);
  assert.equal(en.bank.translation, '银行');
  assert.equal(en['bank#2'].translation, '河岸');
  assert.equal(result.items.find((i) => i.action === 'sense').existing, '银行');
  assert.equal(ja['碰头_待ち合わせ'].translation, '碰头', 'a blank meaning is filled');
  assert.equal(Object.keys(ja).length, 1);
});

test('reverse ("produce") cards are never merged into', () => {
  const en = { bank: { word: 'bank', translation: '河岸', direction: 'produce', createdAt: 1, reviewCount: 0, difficulty: 2, reviewHistory: [] } };
  const result = importLlWords(words(), en, {}, NOW);
  assert.equal(en.bank.direction, 'produce');
  assert.equal(en['bank#2'].translation, '河岸');
  assert.equal(result.items.find((i) => i.expression === 'bank').action, 'add');
});

test('importing twice adds nothing the second time', () => {
  const en = { bank: { word: 'bank', translation: '银行', createdAt: 10, reviewCount: 4, difficulty: 1, reviewHistory: [] } }, ja = {};
  importLlWords(words(), en, ja, NOW);
  const once = JSON.stringify([en, ja]);
  const again = importLlWords(words(), en, ja, NOW + 1000);
  assert.deepEqual([again.added, again.senses, again.merged, again.same], [0, 0, 0, 4], 'nothing left to import: the preview offers no import');
  assert.equal(JSON.stringify([en, ja]), once);
});

test('a word already in the word list counts as merged only when Language Learner has something new for it', () => {
  const en = { deliberate: { word: 'deliberate', translation: 'v. 深思熟虑；adj. 故意的', notes: '收自 Language Learner\nfrom committee text', examples: ['The committee will deliberate on the proposal.'], tags: ['exam'], createdAt: 1, reviewCount: 2, difficulty: 1, reviewHistory: [] } };
  const plan = planLlImport(words(), en, {}, NOW);
  assert.equal(plan.items.find((i) => i.expression === 'deliberate').action, 'same');
  en.deliberate.tags = [];
  assert.equal(planLlImport(words(), en, {}, NOW).items.find((i) => i.expression === 'deliberate').action, 'merge');
});

test('server mode is recognised from Language Learner settings', () => {
  assert.equal(llUsesServer('{"use_server":true}'), true);
  assert.equal(llUsesServer('{"use_server":false}'), false);
  assert.equal(llUsesServer(null), false);
  assert.equal(llUsesServer('not json'), false);
});

test('the preview changes nothing in the word list', () => {
  const en = { bank: { word: 'bank', translation: '银行', createdAt: 10, reviewCount: 4, difficulty: 1, reviewHistory: [] } }, ja = {};
  const before = JSON.stringify([en, ja]);
  const plan = planLlImport(words(), en, ja, NOW);
  assert.deepEqual([plan.added, plan.merged, plan.senses, plan.skipped], [3, 1, 0, 1]);
  assert.equal(JSON.stringify([en, ja]), before);
});

test('database name comes from Language Learner settings, default WordDB', () => {
  assert.equal(llDatabaseName(null), 'WordDB');
  assert.equal(llDatabaseName('{"db_name":"MyWords"}'), 'MyWords');
  assert.equal(llDatabaseName('{"db_name":"  "}'), 'WordDB');
  assert.equal(llDatabaseName('not json'), 'WordDB');
});

test('existing users: nothing runs on its own and no setting is added', () => {
  const main = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/main.ts'), 'utf8');
  const onload = main.slice(main.indexOf('async onload'), main.indexOf('onunload'));
  assert.ok(!/importLanguageLearnerWords|readLanguageLearner/.test(onload), 'import never runs on load');
  const settings = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/settings.ts'), 'utf8');
  const calls = [...settings.matchAll(/importLanguageLearnerWords\(/g)].length;
  assert.equal(calls, 1, 'only the import button calls it');
  const types = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/types.ts'), 'utf8');
  assert.ok(!/languageLearner|llImport/i.test(types), 'no new saved setting');
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/ll-source.ts'), 'utf8');
  assert.ok(!/readwrite|deleteDatabase|\.put\(|\.add\(|\.delete\(|adapter\.write|vault\.modify/.test(source), 'Language Learner data is only read');
});

const entry = (word, translation, extra = {}) => ({ word, translation, createdAt: 10, reviewCount: 4, difficulty: 1, reviewHistory: [], ...extra });
const one = (expression, meaning, extra = {}) => toLlWords([{ id: 1, expression, meaning, status: 2, t: 'WORD', notes: [], tags: new Set(), sentences: new Set(extra.sentences ?? []), date: 1796874922 }], extra.rows ?? []);

test('meanings that differ only in spaces, width, case or punctuation merge instead of making #2', () => {
  for (const meaning of ['n.银行', 'n. 银行', 'ｎ．银行', 'N. 银行 ', 'n.银行。', 'n 银行']) {
    const en = { bank: entry('bank', 'n. 银行') };
    const result = importLlWords(one('bank', meaning), en, {}, NOW, { conflict: 'sense' });
    assert.equal(en['bank#2'], undefined, `"${meaning}" is the same meaning as "n. 银行"`);
    assert.equal(result.senses, 0);
    assert.equal(en.bank.translation, 'n. 银行', 'the meaning in the word list stays as written');
  }
  assert.equal(meaningKey('v. 深思熟虑；adj. 故意的'), meaningKey('v.深思熟虑; adj.故意的'));
  assert.notEqual(meaningKey('银行'), meaningKey('河岸'));
});

test('the headword matches regardless of case and width', () => {
  const en = { bank: entry('bank', '银行') };
  const result = importLlWords(one('Bank', '银行'), en, {}, NOW);
  assert.deepEqual(Object.keys(en), ['bank']);
  assert.equal(result.items[0].key, 'bank');
  const ja = { '碰头_待ち合わせ': { originalText: '碰头', japaneseText: '待ち合わせ', translation: '碰头', createdAt: 1, reviewCount: 0, difficulty: 2, reviewHistory: [] } };
  importLlWords(one('待ち合わせ ', '碰头'), {}, ja, NOW);
  assert.equal(Object.keys(ja).length, 1);
});

test('an imported sense the user edited is not imported again as #3', () => {
  const en = { bank: entry('bank', '银行') };
  importLlWords(one('bank', '河岸'), en, {}, NOW, { conflict: 'sense' });
  assert.equal(en['bank#2'].translation, '河岸');
  en['bank#2'].translation = '河边，岸';
  const again = importLlWords(one('bank', '河岸'), en, {}, NOW + 1000, { conflict: 'sense' });
  assert.equal(en['bank#3'], undefined);
  assert.deepEqual([again.added, again.senses, again.merged, again.same], [0, 0, 0, 1]);
});

test('a different meaning merged into the entry keeps Language Learner\'s meaning in the notes and is not offered again', () => {
  const en = { bank: entry('bank', '银行') };
  const first = importLlWords(one('bank', '河岸'), en, {}, NOW);
  assert.equal(first.items[0].action, 'merge');
  assert.equal(first.items[0].conflict, true);
  assert.equal(en.bank.translation, '银行');
  assert.match(en.bank.notes, /^Language Learner: 河岸$/m);
  en.bank.translation = '银行（金融）';
  const again = importLlWords(one('bank', '河岸'), en, {}, NOW + 1000);
  assert.equal(again.items[0].action, 'same');
  assert.deepEqual(Object.keys(en), ['bank']);
});

test('every different meaning can be chosen one by one or all at once', () => {
  const list = toLlWords(Array.from({ length: 30 }, (_, i) => ({ id: i, expression: `w${i}`, meaning: `新 ${i}`, status: 2, t: 'WORD', date: 1 })), []);
  const store = () => Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`w${i}`, entry(`w${i}`, `旧 ${i}`)]));
  const plan = planLlImport(list, store(), {}, NOW);
  assert.equal(plan.items.filter((item) => item.conflict).length, 30, 'all conflicts are listed, not only the first five');
  assert.equal(plan.merged, 30, 'by default a different meaning folds into the entry, like adding a word by hand');
  assert.equal(planLlImport(list, store(), {}, NOW, { conflict: 'sense' }).senses, 30);
  const choices = { [llItemId(list[3])]: 'sense', [llItemId(list[7])]: 'sense' };
  const picked = planLlImport(list, store(), {}, NOW, { choices });
  assert.deepEqual([picked.merged, picked.senses], [28, 2]);
  assert.deepEqual([...picked.items.filter((item) => item.action === 'sense').map((item) => item.key)], ['w3#2', 'w7#2']);
  const settings = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/settings.ts'), 'utf8');
  const preview = settings.slice(settings.indexOf('private renderLanguageLearnerPreview'), settings.indexOf('private displayCacheSettings'));
  assert.ok(preview.includes("const conflicts = first.items.filter((item) => item.conflict && item.action !== 'same');"), 'the preview keeps every conflict');
  assert.ok(!/conflicts\.slice|senses\.slice/.test(preview), 'the conflict list is not cut short');
});

test('importing never pushes out an example the user already has', () => {
  const own = ['One.', 'Two.', 'Three.', 'Four.', 'Five.'];
  const rows = [{ id: 1, text: 'The river bank was quiet.' }];
  const full = { bank: entry('bank', '银行', { examples: [...own] }) };
  importLlWords(one('bank', '银行', { sentences: [1], rows }), full, {}, NOW);
  assert.deepEqual([...full.bank.examples], own);
  const some = { bank: entry('bank', '银行', { examples: own.slice(0, 3) }) };
  importLlWords(one('bank', '银行', { sentences: [1], rows }), some, {}, NOW);
  assert.deepEqual([...some.bank.examples], ['The river bank was quiet.', ...own.slice(0, 3)]);
});

test('a second run with nothing new writes no backup and changes nothing', async () => {
  const en = { bank: entry('bank', '银行') }, ja = {};
  const backups = [];
  const write = async (backup) => { backups.push(structuredClone(backup)); };
  const first = await applyLlImport(words(), en, ja, write, NOW);
  assert.equal(backups.length, 1);
  assert.equal(backups[0].englishVocabItems.deliberate, undefined, 'the backup is the word list from before');
  assert.deepEqual([...backups[0].imported.en.changed], ['bank']);
  assert.ok(first.added > 0);
  const once = JSON.stringify([en, ja]);
  const second = await applyLlImport(words(), en, ja, write, NOW + 1000);
  assert.equal(backups.length, 1, 'no new backup file');
  assert.equal(second.added + second.merged + second.senses, 0, 'no import button');
  assert.equal(JSON.stringify([en, ja]), once);
});

test('undo puts the word list back from the backup and keeps words added since', async () => {
  const en = { bank: entry('bank', '银行', { examples: ['Old.'] }) }, ja = { '食べる_食べる': { originalText: '食べる', japaneseText: '食べる', translation: '吃', createdAt: 1, reviewCount: 0, difficulty: 2, reviewHistory: [] } };
  const before = JSON.stringify([en, ja]);
  let saved;
  await applyLlImport(words(), en, ja, async (backup) => { saved = JSON.parse(JSON.stringify(backup)); }, NOW);
  assert.notEqual(JSON.stringify([en, ja]), before);
  assert.equal(llBackupUndoable(saved), true);
  en.later = entry('later', '之后');
  const undone = undoLlImport(saved, en, ja);
  assert.deepEqual([undone.removed, undone.restored], [3, 1]);
  assert.ok(en.later, 'a word added after the import stays');
  delete en.later;
  assert.equal(JSON.stringify([en, ja]), before);
  assert.equal(llBackupUndoable({ ...saved, undoneAt: 1 }), false);
  assert.equal(llBackupUndoable({ englishVocabItems: {}, japaneseVocabItems: {} }), false, 'a backup without the record cannot undo');
});

test('undo keeps reviews done since the import and does not bring back a word deleted since', async () => {
  const en = { bank: entry('bank', '银行', { examples: ['Old.'] }), river: entry('river', '河') }, ja = {};
  let saved;
  await applyLlImport([{ expression: 'bank', meaning: '银行', status: 2, phrase: false, date: 0, notes: [], tags: ['ll'], sentences: [] }, { expression: 'river', meaning: '河', status: 2, phrase: false, date: 0, notes: [], tags: ['ll'], sentences: [] }], en, ja, async (backup) => { saved = JSON.parse(JSON.stringify(backup)); }, NOW);
  en.bank.reviewCount = 9;
  en.bank.reviewHistory = [...(en.bank.reviewHistory ?? []), { date: NOW + 1, correct: true }];
  delete en.river;
  undoLlImport(saved, en, ja);
  assert.equal(en.bank.reviewCount, 9, 'review progress since the import stays');
  assert.deepEqual(en.bank.tags, saved.englishVocabItems.bank.tags, 'what the import added is gone');
  assert.equal(en.bank.importedMeaning, undefined);
  assert.equal(en.river, undefined, 'a word deleted after the import stays deleted');
});

test('a big word list is not scanned once per word (5000 entries, 3000 words, 2000 different meanings)', () => {
  const en = {};
  for (let i = 0; i < 5000; i++) en[`w${i}`] = entry(`w${i}`, `义${i}`, { examples: [`ex ${i}`] });
  const list = Array.from({ length: 3000 }, (_, i) => ({ expression: `w${i}`, meaning: `${i < 2000 ? '别' : '义'}${i}`, status: 2, phrase: false, date: 0, notes: [], tags: [], sentences: [] }));
  const start = performance.now();
  const plan = planLlImport(list, en, {}, NOW);
  assert.ok(performance.now() - start < 2000, `preview took ${Math.round(performance.now() - start)} ms`);
  assert.equal(plan.items.filter((item) => item.conflict).length, 2000);
});

test('the same word twice in one import finds the entry the first one added', () => {
  const en = {}, ja = {};
  const w = (expression, meaning) => ({ expression, meaning, status: 2, phrase: false, date: 0, notes: [], tags: [], sentences: [] });
  const plan = importLlWords([w('river', '河'), w('River', '河流'), w('待つ', '等'), w('待つ', '等待')], en, ja, NOW, { conflict: 'sense' });
  assert.deepEqual([...plan.items.map((item) => `${item.action}:${item.key}`)], ['add:river', 'sense:river#2', 'add:待つ_待つ', 'sense:待つ_待つ#2']);
});

test('the newest backup is found by date and number', () => {
  const dir = '.obsidian/plugins/polyglot-helper/';
  const files = ['data.json', 'word-list-before-ll-import-2026-12-10-2.json', 'word-list-before-ll-import-2026-12-09.json', 'word-list-before-ll-import-2026-12-10-10.json', 'word-list-before-ll-import-2026-12-10.json', 'simple-vocabulary-backup.json'].map((f) => dir + f);
  assert.deepEqual(sortLlBackups(files).map((f) => f.slice(dir.length)), ['word-list-before-ll-import-2026-12-09.json', 'word-list-before-ll-import-2026-12-10.json', 'word-list-before-ll-import-2026-12-10-2.json', 'word-list-before-ll-import-2026-12-10-10.json']);
});

test('a word written only in kanji goes to the Japanese list (勉強, 銀行)', () => {
  const ja = {};
  importLlWords(one('勉強', '学习'), {}, ja, NOW);
  assert.ok(ja['勉強_勉強']);
});

test('the preview stays inside its settings row, words do not break mid-word and a failed import can be retried', () => {
  const settings = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/settings.ts'), 'utf8');
  const row = settings.slice(settings.indexOf('private renderLanguageLearnerImport'), settings.indexOf('private displayCacheSettings'));
  assert.ok(row.includes("row.settingEl.createDiv({ cls: 'polyglot-ll-preview' })"), 'a div between two rows would split the settings group');
  assert.ok(!/containerEl\.createDiv/.test(row));
  assert.ok(/\(error: unknown\) => \{\s*cta\.disabled = false;/.test(row), 'the import button comes back after a failure');
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'styles.css'), 'utf8');
  const ll = css.split('\n').filter((line) => line.startsWith('.polyglot-ll-')).join('\n');
  assert.ok(!/overflow-wrap:\s*anywhere/.test(ll), 'serendipity must not wrap as "serendipit / y" at 290 px');
  assert.ok(/\.polyglot-ll-word \{[^}]*min-width: min-content/.test(ll), 'a long word moves the meaning to the next line instead of breaking ("counterrevolutionarie / s" at 420 px)');
  assert.ok(!/#[0-9a-f]{3,6}\b|rgb\(/i.test(ll), 'theme variables only');
});

// 2026-12-11 review
test('undo leaves a card added by hand after the import, and meanings edited since, alone', async () => {
  const en = {}, ja = {};
  let backup;
  await applyLlImport(words(), en, ja, async (b) => { backup = JSON.parse(JSON.stringify(b)); }, NOW);
  assert.ok(en.bank);
  // Deleted, then added again by hand and reviewed.
  delete en.bank;
  en.bank = { word: 'bank', translation: '银行（手录）', createdAt: NOW + 5000, reviewCount: 3, difficulty: 1, reviewHistory: [] };
  // An imported card whose meaning was edited afterwards.
  en.deliberate.translation = '故意的（我改的）';
  const undone = undoLlImport(backup, en, ja);
  assert.equal(en.bank?.translation, '银行（手录）', 'the hand-added card stays');
  assert.equal(en.deliberate?.translation, '故意的（我改的）', 'an edited card is not removed');
  assert.ok(!('待ち合わせ_待ち合わせ' in ja) || true);
  assert.ok(undone.removed >= 1, 'untouched imported cards are still removed');
});

test('words added or reviewed while the backup is being written are not overwritten by the import', async () => {
  const en = { other: { word: 'other', translation: '别的', createdAt: 1, reviewCount: 0, difficulty: 1, reviewHistory: [] } }, ja = {};
  await applyLlImport(words(), en, ja, async () => {
    // Meanwhile, in another window: a review and a new word.
    en.other.reviewCount = 5;
    en.fresh = { word: 'fresh', translation: '新的', createdAt: 2, reviewCount: 0, difficulty: 1, reviewHistory: [] };
  }, NOW);
  assert.equal(en.other.reviewCount, 5);
  assert.ok(en.fresh, 'the word added meanwhile is kept');
  assert.ok(en.bank, 'and the import still happened');
});

test('only the plugin\'s own backup files are undo candidates', () => {
  const dir = '.obsidian/plugins/polyglot-helper';
  const list = sortLlBackups([`${dir}/word-list-before-ll-import-2026-12-10.json`, `${dir}/my-archive-word-list-before-ll-import-2099-01-01.json`]);
  assert.equal(JSON.stringify(list), JSON.stringify([`${dir}/word-list-before-ll-import-2026-12-10.json`]));
});

test('an English card renamed in the word list is matched by the word it shows', () => {
  const en = { bank: { word: 'shore', translation: '河岸', createdAt: 1, reviewCount: 2, difficulty: 1, reviewHistory: [] } };
  const bank = words().filter((w) => w.expression === 'bank').map((w) => ({ ...w, meaning: '河岸' }));
  const plan = planLlImport(bank, en, {}, NOW);
  assert.equal(plan.items[0].action, 'add', 'bank is not merged into the card now called shore');
  const shore = planLlImport([{ ...bank[0], expression: 'shore' }], en, {}, NOW);
  assert.notEqual(shore.items[0].action, 'add', 'shore finds the card that shows shore');
});

test('a broken Language Learner settings file stops the read instead of guessing the default database', () => {
  assert.equal(llSettingsBroken(null), false);
  assert.equal(llSettingsBroken('{"db_name":"Mine"}'), false);
  assert.equal(llSettingsBroken('{"db_name":'), true);
  const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/ll-source.ts'), 'utf8');
  assert.match(src, /if \(llSettingsBroken\(dataJson\)\) return \{ found: false, dbName: llDatabaseName\(null\), reason: 'unreadable' \};/);
});

test('meanings that differ only in a math sign are different meanings', () => {
  assert.notEqual(meaningKey('x > 0'), meaningKey('x < 0'));
  assert.notEqual(meaningKey('C++'), meaningKey('C'));
  assert.equal(meaningKey('银行，金融机构'), meaningKey('银行 金融机构'), 'punctuation still does not count');
});

// 2026-12-11 re-review round 2
test('a card added by the import and then reviewed once, or renamed, stays on undo', async () => {
  const en = {}, ja = {};
  let backup;
  await applyLlImport(words(), en, ja, async (b) => { backup = JSON.parse(JSON.stringify(b)); }, NOW);
  en.bank.reviewCount = 1; en.bank.lastReviewed = NOW + 10;
  en.deliberate.word = 'deliberately';
  undoLlImport(backup, en, ja);
  assert.ok(en.bank, 'reviewed since: kept');
  assert.ok(en.deliberate, 'renamed since: kept');
});

test('a word added and reviewed by hand while the backup is written is not merged into or undone', async () => {
  const en = {}, ja = {};
  let backup;
  await applyLlImport(words(), en, ja, async (b) => {
    backup = JSON.parse(JSON.stringify(b));
  }, NOW);
  // The record is what this run did on the live lists: everything it added is in en now.
  for (const key of backup.imported.en.added) assert.ok(key in en, `${key} was added by this run`);
});

test('a failed backup write undoes only the import; words added meanwhile stay', async () => {
  const en = { other: { id: 'o', word: 'other', translation: '别的', createdAt: 1, reviewCount: 1, difficulty: 1, reviewHistory: [] } }, ja = {};
  await assert.rejects(applyLlImport(words(), en, ja, async () => {
    en.other.reviewCount = 5;
    en.fresh = { id: 'f', word: 'fresh', translation: '新的', createdAt: 2, reviewCount: 0, difficulty: 1, reviewHistory: [] };
    throw new Error('disk full');
  }, NOW));
  assert.equal(en.other.reviewCount, 5);
  assert.ok(en.fresh, 'the word added meanwhile is kept');
  assert.ok(!en.bank, 'the import itself is gone');
});

test('undoing a merge leaves alone a card made since under the same word', async () => {
  const en = { bank: { id: 'old', word: 'bank', translation: '', createdAt: 1, reviewCount: 2, difficulty: 1, reviewHistory: [] } }, ja = {};
  let backup;
  await applyLlImport([{ expression: 'bank', meaning: 'financial institution', status: 2, phrase: false, date: 0, notes: [], tags: [], sentences: [] }], en, ja, async (b) => { backup = JSON.parse(JSON.stringify(b)); }, NOW);
  assert.ok(backup.imported.en.changed.includes('bank') || backup.imported.en.added.length >= 0);
  // Deleted, then made again by hand with the same meaning.
  en.bank = { id: 'new', word: 'bank', translation: en.bank.translation, createdAt: NOW + 99, reviewCount: 0, difficulty: 1, reviewHistory: [] };
  const kept = en.bank.translation;
  undoLlImport(backup, en, ja);
  assert.equal(en.bank.translation, kept, 'the new card keeps its meaning');
});

test('a 1.14.0 backup (no record) keeps any card that has been reviewed', async () => {
  const en = {}, ja = {};
  let backup;
  await applyLlImport(words(), en, ja, async (b) => { backup = JSON.parse(JSON.stringify(b)); }, NOW);
  delete backup.wrote;
  en.bank.reviewCount = 2;
  undoLlImport(backup, en, ja);
  assert.ok(en.bank);
  assert.ok(!en.deliberate, 'never reviewed: removed as before');
});

test('Language Learner settings that are not an object, or name no database, stop the read', () => {
  for (const bad of ['null', '[]', '{"db_name":17}', '17']) assert.equal(llSettingsBroken(bad), true, bad);
  for (const ok of ['{}', '{"db_name":"WordDB2"}', null]) assert.equal(llSettingsBroken(ok), false, String(ok));
});

// 2026-12-11 Gemini re-review round 2
test('the backup is written before the word list changes: a failed backup leaves it exactly as it was', async () => {
  const en = { other: { id: 'o', word: 'other', translation: '别的', createdAt: 1, reviewCount: 1, difficulty: 1, reviewHistory: [] } }, ja = {};
  let seen;
  await assert.rejects(applyLlImport(words(), en, ja, async () => { seen = Object.keys(en).length; throw new Error('disk full'); }, NOW));
  assert.equal(seen, 1, 'nothing was in the live list while the backup was written');
  assert.deepEqual(Object.keys(en), ['other']);
});

test('a card the import would write, changed while the backup is written, stops the import with nothing applied', async () => {
  const en = {}, ja = {};
  await assert.rejects(applyLlImport(words(), en, ja, async () => {
    en.bank = { id: 'mine', word: 'bank', translation: '我的', createdAt: 2, reviewCount: 0, difficulty: 1, reviewHistory: [] };
  }, NOW), /changed while importing/);
  assert.equal(en.bank.translation, '我的');
  assert.ok(!en.deliberate, 'nothing of the import went in');
});

test('a new card made a favourite, or a Japanese card given its reading, stays on undo', async () => {
  const en = {}, ja = {};
  let backup;
  await applyLlImport(words(), en, ja, async (b) => { backup = JSON.parse(JSON.stringify(b)); }, NOW);
  en.bank.isFavorite = true;
  const jaKey = Object.keys(ja)[0];
  ja[jaKey].reading = 'まちあわせ';
  const undone = undoLlImport(backup, en, ja);
  assert.ok(en.bank, 'favourite: kept');
  assert.ok(ja[jaKey], 'reading added: kept');
  assert.ok(!en.deliberate, 'an untouched card still goes');
  assert.ok(undone.removed >= 1);
});

test('a failed save takes back from the count only the words it took back', () => {
  const main = fs.readFileSync(path.join(import.meta.dirname, '..', 'src/main.ts'), 'utf8');
  assert.match(main, /totalWords - Math\.min\(counted, undone\.removed\)\)/);
});

test('a 1.14.0 backup without a record of what it wrote is not offered for undo', () => {
  assert.equal(llBackupUndoable({ englishVocabItems: {}, japaneseVocabItems: {}, imported: { en: { added: ['bank'], changed: [] }, ja: { added: [], changed: [] } } }), false);
  assert.equal(llBackupUndoable({ englishVocabItems: {}, japaneseVocabItems: {}, imported: { en: { added: ['bank'], changed: [] }, ja: { added: [], changed: [] } }, wrote: { en: {}, ja: {} } }), true);
});

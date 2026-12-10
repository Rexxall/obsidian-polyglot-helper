import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import esbuild from 'esbuild';

function load(entry) {
  const code = esbuild.buildSync({ entryPoints: [path.join(import.meta.dirname, entry)], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian'] }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => ({}), console, structuredClone });
  return module.exports;
}

const { toLlWords, importLlWords, planLlImport, llDatabaseName, llUsesServer } = load('src/ll-import.ts');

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

test('the same meaning merges and keeps the review history; a different meaning becomes the next sense', () => {
  const history = [{ timestamp: 5, performance: 4 }];
  const en = {
    deliberate: { word: 'deliberate', translation: 'v. 深思熟虑；adj. 故意的', notes: '', examples: ['Old sentence.'], tags: [], createdAt: 1, reviewCount: 3, difficulty: 1, reviewHistory: history, nextReview: 42 },
    bank: { word: 'bank', translation: '银行', createdAt: 10, reviewCount: 4, difficulty: 1, reviewHistory: [] },
  };
  const ja = { '碰头_待ち合わせ': { originalText: '碰头', japaneseText: '待ち合わせ', translation: '', createdAt: 1, reviewCount: 0, difficulty: 2, reviewHistory: [] } };
  const result = importLlWords(words(), en, ja, NOW);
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
  assert.deepEqual([plan.added, plan.senses, plan.skipped], [3, 1, 1]);
  assert.equal(JSON.stringify([en, ja]), before);
});

test('database name comes from Language Learner settings, default WordDB', () => {
  assert.equal(llDatabaseName(null), 'WordDB');
  assert.equal(llDatabaseName('{"db_name":"MyWords"}'), 'MyWords');
  assert.equal(llDatabaseName('{"db_name":"  "}'), 'WordDB');
  assert.equal(llDatabaseName('not json'), 'WordDB');
});

test('existing users: nothing runs on its own and no setting is added', () => {
  const main = fs.readFileSync(path.join(import.meta.dirname, 'src/main.ts'), 'utf8');
  const onload = main.slice(main.indexOf('async onload'), main.indexOf('onunload'));
  assert.ok(!/importLanguageLearnerWords|readLanguageLearner/.test(onload), 'import never runs on load');
  const settings = fs.readFileSync(path.join(import.meta.dirname, 'src/settings.ts'), 'utf8');
  const calls = [...settings.matchAll(/importLanguageLearnerWords\(/g)].length;
  assert.equal(calls, 1, 'only the import button calls it');
  const types = fs.readFileSync(path.join(import.meta.dirname, 'src/types.ts'), 'utf8');
  assert.ok(!/languageLearner|llImport/i.test(types), 'no new saved setting');
  const source = fs.readFileSync(path.join(import.meta.dirname, 'src/ll-source.ts'), 'utf8');
  assert.ok(!/readwrite|deleteDatabase|\.put\(|\.add\(|\.delete\(|adapter\.write|vault\.modify/.test(source), 'Language Learner data is only read');
});

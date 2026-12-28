import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import esbuild from 'esbuild';

function load(entry) {
  const code = esbuild.buildSync({ entryPoints: [path.join(import.meta.dirname, '..', entry)], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian'] }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => ({}), console });
  return module.exports;
}

const { moveOldVocabulary } = load('src/old-vocab-migration.ts');

test('the old word list keeps its stars, dates and review counts when it moves', () => {
  const en = {}, ja = {};
  const old = {
    deliberate: { word: 'deliberate', translation: '深思熟虑', notes: 'from the essay', createdAt: 1000, lastReviewed: 5000, reviewCount: 3, isFavorite: true },
    待ち合わせ: { word: '待ち合わせ', translation: '碰头', notes: '', createdAt: 2000, lastReviewed: 0, reviewCount: 0, isFavorite: false },
  };
  const moved = moveOldVocabulary(old, en, ja, 9000);
  assert.equal(moved.moved, 2);
  assert.deepEqual(
    [en.deliberate.createdAt, en.deliberate.lastReviewed, en.deliberate.reviewCount, en.deliberate.isFavorite, en.deliberate.notes],
    [1000, 5000, 3, true, 'from the essay'],
  );
  assert.equal(en.deliberate.nextReview, 5000 + 86_400_000);
  assert.equal(ja['待ち合わせ_待ち合わせ'].nextReview, 9000);
});

test('a word whose meaning differs from the word list becomes a second meaning', () => {
  const en = { bank: { word: 'bank', translation: '银行', createdAt: 10, reviewCount: 4, difficulty: 1, reviewHistory: [] } };
  const old = { bank: { word: 'bank', translation: '河岸', notes: '', createdAt: 5, lastReviewed: 0, reviewCount: 1, isFavorite: true } };
  const moved = moveOldVocabulary(old, en, {}, 9000);
  assert.equal(moved.extraMeanings, 1);
  assert.equal(en.bank.translation, '银行');
  assert.equal(en['bank#2'].translation, '河岸');
  assert.equal(en['bank#2'].isFavorite, true);
});

test('the same meaning merges into the existing entry without losing its history', () => {
  const en = { bank: { word: 'bank', translation: '银行', createdAt: 10, reviewCount: 4, difficulty: 1, reviewHistory: [], lastReviewed: 100 } };
  const old = { bank: { word: 'bank', translation: '银行', notes: 'ATM', createdAt: 5, lastReviewed: 200, reviewCount: 2, isFavorite: true } };
  moveOldVocabulary(old, en, {}, 9000);
  assert.deepEqual([en.bank.createdAt, en.bank.lastReviewed, en.bank.reviewCount, en.bank.isFavorite, en.bank.notes], [5, 200, 4, true, 'ATM']);
  assert.equal(Object.keys(en).length, 1);
});

test('moving the same old list again (a synced device brought it back) adds nothing new', () => {
  const en = { bank: { word: 'bank', translation: '银行', createdAt: 10, reviewCount: 4, difficulty: 1, reviewHistory: [] } };
  const ja = {};
  const old = () => ({
    bank: { word: 'bank', translation: '河岸', notes: 'river', createdAt: 5, lastReviewed: 0, reviewCount: 1, isFavorite: true },
    駅: { word: '駅', translation: '车站', notes: '', createdAt: 6, lastReviewed: 0, reviewCount: 0, isFavorite: false },
  });
  moveOldVocabulary(old(), en, ja, 9000);
  const once = JSON.stringify([en, ja]);
  const again = moveOldVocabulary(old(), en, ja, 9000);
  assert.equal(again.extraMeanings, 0);
  assert.equal(JSON.stringify([en, ja]), once);
});

test('a second backup on the same day gets its own name instead of overwriting the first', async () => {
  const { freeBackupPath } = load('src/old-vocab-migration.ts');
  const dir = '.obsidian/plugins/polyglot-helper';
  assert.equal(await freeBackupPath(dir, '2026-12-08', async () => false), `${dir}/old-word-list-backup-2026-12-08.json`);
  const existing = new Set([`${dir}/old-word-list-backup-2026-12-08.json`, `${dir}/old-word-list-backup-2026-12-08-2.json`]);
  assert.equal(await freeBackupPath(dir, '2026-12-08', async (p) => existing.has(p)), `${dir}/old-word-list-backup-2026-12-08-3.json`);
});

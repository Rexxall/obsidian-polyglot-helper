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
const { WordMatcher } = load('src/word-matcher.ts');
const { isFunctionWord, autoAddEnglishWord } = load('src/function-words.ts');

const en = (word, translation) => ({ word, translation, createdAt: 1, reviewCount: 0, difficulty: 2, reviewHistory: [] });
const hits = (m, text) => [...m.match(text)].map((x) => text.slice(x.from, x.to));

test('function words in the word list are not underlined; ordinary words still are', () => {
  const m = new WordMatcher({ a: en('the', '幻影'), b: en('of', '的'), c: en('Is', '是'), d: en('queue', '队列') }, {});
  assert.equal(m.size, 1);
  assert.deepEqual(hits(m, 'The queue of the thing is long; the queues grow.'), ['queue', 'queues']);
  // "the" used to match "thing" through the -e stem.
  assert.deepEqual(hits(m, 'nothing there'), []);
});

test('auto-add skips function words and keeps ordinary words', () => {
  assert.equal(autoAddEnglishWord('the'), '');
  assert.equal(autoAddEnglishWord('  The quick fox'), '');
  assert.equal(autoAddEnglishWord('Because'), '');
  assert.equal(autoAddEnglishWord('Serendipity'), 'serendipity');
  assert.equal(autoAddEnglishWord('queue up'), 'queue');
  assert.equal(isFunctionWord('theory'), false);
  assert.equal(isFunctionWord('Their'), true);
});

test('a word added automatically keeps the entry\'s meaning, never a section title', () => {
  const { autoAddMeaning } = load('src/function-words.ts');
  const en = '## apple\n\n> [!info] 核心释义\n> - **音标**: /ˈæp.əl/\n> - **含义**: an edible fruit\n';
  assert.equal(autoAddMeaning(en, true), 'an edible fruit');
  assert.equal(autoAddMeaning('## apple\n\n> [!info] 核心释义\n> - **音标**: /x/\n', true), '', 'no meaning line: nothing rather than 核心释义');
  assert.equal(autoAddMeaning('## apple - 苹果\n\n> [!info] 核心释义\n', false), '苹果');
  assert.equal(autoAddMeaning('**中文释义：** 银行', false), '银行');
});

// 2026-12-11 re-review round 2
test('auto-add takes the first word\'s own meaning in a batch, and never a section title', () => {
  const { autoAddMeaning } = load('src/function-words.ts');
  const batch = '## apple\n\n> [!info] 核心释义\n- an edible fruit\n\n## pear - 梨\n\n**含义**: 梨子\n';
  assert.notEqual(autoAddMeaning(batch, false), '梨子');
  const dictOnly = '## apple\n\n> [!info] 核心释义\n**核心释义**\n- an edible fruit\n苹果树的果实\n';
  assert.equal(autoAddMeaning(dictOnly, false), '苹果树的果实');
});

// 2026-12-11 Gemini re-review round 2
test('auto-add never saves a link text, another word\'s meaning, a part of speech or the word itself', () => {
  const { autoAddMeaning, autoAddJapaneseMeaning } = load('src/function-words.ts');
  const dictOnly = '## apple\n\n> [!info] 核心释义\n> - **视觉助记**: [查看图片](https://dict.youdao.com/x)\n> - 苹果；苹果树\n';
  assert.equal(autoAddMeaning(dictOnly, false, 'apple'), '苹果；苹果树', 'not 查看图片');
  assert.equal(autoAddMeaning('## pear - 梨\n\n> [!info] 核心释义\n', false, 'apple', true), '', 'the first word failed: not pear\'s meaning');
  assert.equal(autoAddMeaning('## run - 跑\n', false, 'running'), '跑', 'one word looked up: its entry, whatever its heading');
  assert.equal(autoAddMeaning('## apple - 苹果\n\n## pear - 梨\n', false, 'pear'), '梨');
  assert.equal(autoAddJapaneseMeaning('## 食べる\n> [!info] Parsing\n> - Part of speech: verb / <ruby>動詞<rt>どうし</rt></ruby>\n> - Meaning: to eat\n', '食べる', true), '', 'English explanations: nothing guessed');
  assert.equal(autoAddJapaneseMeaning('## 学校\n> 学校生活\n> 明日、学校へ行く\n', '学校', false), '', 'not a longer word made from it, not a Japanese sentence');
  assert.equal(autoAddJapaneseMeaning('## 学校\n> [!success] 翻译结果\n> - **敬语型:** <ruby>学校<rt>がっこう</rt></ruby>\n', '学校', false), '', 'not a section name');
  assert.equal(autoAddJapaneseMeaning('**中文翻译:** 学校\n', '学校', false), '学校', 'the labelled line wins');
});

test('auto-add never takes a part of speech for a meaning, and learns the Japanese of a Chinese query', () => {
  const { autoAddJapaneseMeaning, japaneseForChinese } = load('src/function-words.ts');
  const entry = (form) => `> [!info] 词汇分析\n> - **词性:** 动词\n> - **基本形:** ${form}\n> - **读音:** わかれる\n`;
  assert.equal(autoAddJapaneseMeaning(`## 別れる - 別れる\n\n${entry('別れる')}`, '別れる', false), '');
  assert.equal(autoAddJapaneseMeaning(`## 別れる - 別れる\n\n${entry('別れる')}> - **解说:** 表示分手\n`, '別れる', false), '表示分手');
  assert.equal(japaneseForChinese('告别', entry('<ruby>別<rt>わか</rt></ruby>れる')), '別れる');
  assert.equal(japaneseForChinese('学校', entry('<ruby>学校<rt>がっこう</rt></ruby>')), '', 'Japanese itself');
  assert.equal(japaneseForChinese('勉強', entry('勉強する')), '', 'a form of the same word');
  assert.equal(japaneseForChinese('別れた', entry('別れる')), '');
});

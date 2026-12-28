import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import esbuild from 'esbuild';

function load(entry) {
  const code = esbuild.buildSync({ entryPoints: [path.join(import.meta.dirname, '..', entry)], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian'] }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => ({}), console, Date }, {});
  return module.exports;
}

const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const { collectEntries, entriesForNote, searchEntries, matchScore, noteOf, dueState } = load('src/phrase-index.ts');

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 1);
const ja = {
  '完成与过去的告别_過去に区切りをつける': {
    originalText: '完成与过去的告别', japaneseText: '過去に区切りをつける', reading: 'かこにくぎりをつける', translation: '完成与过去的告别',
    notes: '收自 [[电影笔记]] · 2026-12-01', examples: ['人物总在完成与过去的告别。'], direction: 'produce', alts: ['過去と決別する'],
    difficulty: 2, nextReview: NOW - 1, createdAt: 1, reviewCount: 0, reviewHistory: [],
  },
  '相互扶持_支え合う': {
    originalText: '相互扶持', japaneseText: '支え合う', reading: 'ささえあう', translation: '相互扶持',
    notes: '收自 [[电影笔记|别名]] · 2026-12-01', examples: ['家人之间相互扶持。'], direction: 'produce',
    difficulty: 0, nextReview: NOW + 30 * DAY, createdAt: 1, reviewCount: 3, reviewHistory: [],
  },
  '蔵書_蔵書': {
    originalText: '蔵書', japaneseText: '蔵書', reading: 'ぞうしょ (zousho)', translation: '藏书',
    notes: '收自 [[Kaede Books]] · 2026-11-01', examples: ['(3个不同场景)'], difficulty: 2, nextReview: NOW + 3 * DAY - 5, createdAt: 1, reviewCount: 1, reviewHistory: [],
  },
  'くつ_くつ': { originalText: 'くつ', japaneseText: 'くつ', reading: 'くつ (kutsu)', translation: '翻译结果', notes: ' EF:2.50', examples: [], difficulty: 2, createdAt: 1, reviewCount: 0, reviewHistory: [] },
};
const en = {
  linguistic: { word: 'linguistic', translation: '语言的', notes: '收自 [[电影笔记]] · 2026-12-01', examples: ['用法'], difficulty: 2, createdAt: 1, reviewCount: 0, reviewHistory: [] },
};
const entries = collectEntries(ja, en);

test('the source note comes from the 收自 line, without alias or heading', () => {
  assert.equal(noteOf('收自 [[电影笔记]] · 2026-12-01'), '电影笔记');
  assert.equal(noteOf('收自 [[a/b#H|x]] · d'), 'a/b');
  assert.equal(noteOf(' EF:2.50'), null);
  assert.equal(noteOf(undefined), null);
});

test('entries keep what you say, what you meant, and drop old placeholder text', () => {
  const zou = entries.find((e) => e.foreign === '蔵書');
  assert.equal(zou.reading, 'ぞうしょ');
  assert.equal(zou.context, '');
  assert.equal(entries.find((e) => e.foreign === 'くつ').native, '');
  assert.equal(entries.find((e) => e.foreign === 'linguistic').context, '');
  const say = entries.find((e) => e.foreign === '過去に区切りをつける');
  assert.equal(say.produce, true);
  assert.equal(say.native, '完成与过去的告别');
});

test('a note lists its sayings first, then words, in the order they appear in the note', () => {
  const text = '家人之间相互扶持。\n人物总在完成与过去的告别。\n linguistic';
  const list = entriesForNote(entries, '电影笔记', text).map((e) => e.foreign);
  same(list, ['支え合う', '過去に区切りをつける', 'linguistic']);
  same(entriesForNote(entries, '别的笔记'), []);
});

test('reverse search finds a saying from your own words, even in another order', () => {
  assert.equal(searchEntries(entries, '告别过去')[0].foreign, '過去に区切りをつける');
  assert.equal(searchEntries(entries, '扶持')[0].foreign, '支え合う');
  assert.equal(searchEntries(entries, 'くぎり')[0].foreign, '過去に区切りをつける');
  assert.equal(searchEntries(entries, '決別')[0].foreign, '過去に区切りをつける');
  assert.equal(searchEntries(entries, 'LINGU')[0].foreign, 'linguistic');
  assert.equal(searchEntries(entries, 'ぞうしょ')[0].foreign, '蔵書');
  same(searchEntries(entries, '   '), []);
  same(searchEntries(entries, '天气'), []);
  // The source sentence counts only as a whole phrase, not as scattered characters.
  same(searchEntries(entries, '人物之间').map((e) => e.foreign), []);
  assert.equal(searchEntries(entries, '人物总在')[0].foreign, '過去に区切りをつける');
});

test('match score: exact beats prefix beats substring beats scattered characters', () => {
  const s = (q, t) => matchScore(q, t);
  assert.ok(s('告别', '告别') > s('告别', '告别过去'));
  assert.ok(s('告别', '告别过去') > s('告别', '和过去告别'));
  assert.ok(s('告别过去', '完成与过去的告别') > 0);
  assert.equal(s('ab', 'ba'), 0); // Latin needs the letters together
  assert.equal(s('告别过去', '过去的事'), 0); // half the characters is not enough
});

test('due state: due, later in days, or learned', () => {
  const [a, b, c] = ['過去に区切りをつける', '支え合う', '蔵書'].map((f) => entries.find((e) => e.foreign === f));
  same(dueState(a, NOW), { kind: 'due' });
  same(dueState(b, NOW), { kind: 'mastered' });
  same(dueState(c, NOW), { kind: 'later', days: 3 });
});

test('search stays fast on a large word list', () => {
  const big = {};
  for (let i = 0; i < 5000; i++) big[`k${i}`] = { word: `word${i}`, translation: `意思${i}的说明`, notes: '收自 [[N]] · d', examples: [], difficulty: 2, createdAt: 1, reviewCount: 0, reviewHistory: [] };
  const all = collectEntries(ja, big);
  searchEntries(all, '预热'); // first search folds each entry once
  // Best of ten: the suite runs files in parallel, so a single timing can catch a busy moment.
  let best = Infinity;
  for (let i = 0; i < 10; i++) {
    const t = performance.now();
    searchEntries(all, '说明意思');
    best = Math.min(best, performance.now() - t);
  }
  assert.ok(best < 50, `one search took ${best.toFixed(1)} ms`);
});

test('readings go over the kanji only, and phrases that do not line up get none', () => {
  const { rubyParts } = load('src/phrase-index.ts');
  const show = (p) => p && p.map((x) => (x.r ? `${x.t}(${x.r})` : x.t)).join('');
  assert.equal(show(rubyParts('結論を先に話して、あとから詳しく説明する', 'けつろんをさきにはなして、あとからくわしくせつめいする')), '結論(けつろん)を先(さき)に話(はな)して、あとから詳(くわ)しく説明(せつめい)する');
  assert.equal(show(rubyParts('その後の劇映画すべてのトーンを決定づけた', 'そのごのげきえいがすべてのトーンをけっていづけた')), 'その後(ご)の劇映画(げきえいが)すべてのトーンを決定(けってい)づけた');
  assert.equal(show(rubyParts('社会の片隅に生きる人々に目を向ける', 'しゃかいのかたすみにいきるひとびとにめをむける')), '社会(しゃかい)の片隅(かたすみ)に生(い)きる人々(ひとびと)に目(め)を向(む)ける');
  assert.equal(show(rubyParts('蔵書', 'ぞうしょ')), '蔵書(ぞうしょ)');
  assert.equal(rubyParts('わりとスムーズに答えられた', ''), null);
  assert.equal(rubyParts('ちょっと', 'ちょっと'), null); // no kanji, nothing to add
  assert.equal(rubyParts('数ある会社の中から、なぜ', 'かずあるかいしゃのなかから'), null); // reading cut short
});

test('AI groups map back to entries; unknown numbers and repeats are dropped', () => {
  const { parseGroups } = load('src/phrase-index.ts');
  const keys = ['ja:a', 'ja:b', 'en:c'];
  const got = parseGroups('```json\n{"groups":[{"name":"讲家庭","items":[1,2,9]},{"name":"其他","items":[2,3]},{"name":"空","items":[]}]}\n```', keys);
  same(got, [{ name: '讲家庭', keys: ['ja:a', 'ja:b'] }, { name: '其他', keys: ['en:c'] }]);
  assert.equal(parseGroups('not json', keys), null);
  assert.equal(parseGroups('{"groups":[]}', keys), null);
});

test('a note line loses its markdown before it becomes the word card sentence', () => {
  const { cleanLine } = load('src/note-picks.ts');
  assert.equal(cleanLine('- [ ] 他们决定 **postpone** 发布，见 [[会议记录|周会]]'), '他们决定 postpone 发布，见 周会');
  assert.equal(cleanLine('> 1. ==締め切り==を[延ばす](https://x.y)'), '締め切りを延ばす');
});

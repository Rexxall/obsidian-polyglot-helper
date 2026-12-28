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

const ja = (japaneseText, reading, translation, extra = {}) => ({ originalText: '', japaneseText, reading, translation, createdAt: 1, reviewCount: 0, difficulty: 2, reviewHistory: [], ...extra });
const en = (word, translation, extra = {}) => ({ word, translation, createdAt: 1, reviewCount: 0, difficulty: 2, reviewHistory: [], ...extra });
const hits = (m, text) => [...m.match(text)].map((x) => text.slice(x.from, x.to));

test('Japanese words match inside running text and in conjugated forms', () => {
  const m = new WordMatcher({}, {
    a: ja('図書館', 'としょかん', '图书馆'),
    b: ja('食べる', 'たべる', '吃'),
    c: ja('書く', 'かく', '写'),
    d: ja('新しい', 'あたらしい', '新的'),
    e: ja('勉強する', 'べんきょうする', '学习'),
    f: ja('予想', 'よそう', '预想'),
  });
  assert.deepEqual(hits(m, '駅前に新しい図書館を建てる'), ['新しい', '図書館']);
  assert.deepEqual(hits(m, '昨日はパンを食べた。手紙を書いて、新しかった'), ['食べた', '書い', '新しか']);
  assert.deepEqual(hits(m, '毎日勉強している。増えると予想している'), ['勉強し', '予想']);
  // A kanji stem followed by another kanji is a different word: 書く does not match 書道.
  assert.deepEqual(hits(m, '書道を習う'), []);
});

test('longest match wins and the hover card gets every saved meaning', () => {
  const m = new WordMatcher({ x: en('culture', '文化'), 'x#2': en('culture', '培养物') }, { a: ja('図書', 'としょ', '图书'), b: ja('図書館', 'としょかん', '图书馆') });
  const [hit] = m.match('新しい図書館');
  assert.equal(hit.words[0].word, '図書館');
  const [c] = m.match('Japanese culture values silence.');
  assert.deepEqual([...c.words].map((w) => w.meaning), ['文化', '培养物']);
});

test('English words match whole words and common inflections only', () => {
  const m = new WordMatcher({ a: en('study', '学习'), b: en('make', '做'), c: en('cat', '猫') }, {});
  assert.deepEqual(hits(m, 'She studies hard; studied, studying. Making, made.'), ['studies', 'studied', 'studying', 'Making']);
  assert.deepEqual(hits(m, 'Cats and a category, concatenate, cat.'), ['Cats', 'cat']);
});

test('mastered words, sentences and short kana are not highlighted', () => {
  const m = new WordMatcher({ a: en('done', '完成', { difficulty: 0 }) }, {
    b: ja('これは本です。', '', '这是书'),
    c: ja('の', 'の', '的'),
    d: ja('いる', 'いる', '在'),
  });
  assert.equal(m.size, 0);
  assert.equal(m.match('done これは本です。の いる').length, 0);
});

test('a long article is matched quickly', () => {
  const japanese = {};
  for (let i = 0; i < 3000; i++) japanese['k' + i] = ja('語' + String.fromCharCode(0x4e00 + i) + '彙', '', 'x');
  const m = new WordMatcher({}, { ...japanese, z: ja('図書館', '', '图书馆') });
  const text = '駅前に新しい図書館を建てると発表した。'.repeat(5000);
  const start = performance.now();
  assert.equal(m.match(text).length, 5000);
  assert.ok(performance.now() - start < 300, 'match took too long');
});

const pairs = (m, text) => [...m.match(text)].map((x) => text.slice(x.from, x.to) + (x.pair === undefined ? '' : '#' + x.pair));
const phraseWords = {
  en: { a: en('call sb out', '指责'), b: en('pick sth up', '捡起'), c: en('take sth into account', '考虑'), d: en('call', '打电话'), e: en('someone else', '别人'), f: en('look forward to sth', '期待') },
  ja: { g: ja('〜に気をつける', 'にきをつける', '注意'), h: ja('〜を大切にする', 'をたいせつにする', '珍惜'), i: ja('図書館', 'としょかん', '图书馆') },
};
const corpus = [
  'They called him out for lying. Please pick it up. Call me when you are out.',
  'We take the cost of travel into account. Someone else will call.',
  '車に十分気をつけてください。家族を大切にしている。新しい図書館に行った。',
  'I look forward to it. call sb out',
];

test('split phrases stay off unless the option is on: matches are exactly what they were', () => {
  const plain = new WordMatcher(phraseWords.en, phraseWords.ja);
  const off = new WordMatcher(phraseWords.en, phraseWords.ja, { splitPhrases: false });
  assert.equal(plain.splitCount, 0);
  assert.equal(off.splitCount, 0);
  for (const text of corpus) {
    assert.deepEqual(off.match(text), plain.match(text));
    assert.ok(plain.match(text).every((x) => x.pair === undefined));
  }
  // Today a placeholder entry only ever matches its literal text.
  assert.deepEqual(hits(plain, 'They called him out. call sb out'), ['called', 'call sb out']);
});

test('the option changes nothing for a word list without placeholders', () => {
  const words = { a: en('study', '学习'), b: en('make', '做') };
  const jaWords = { c: ja('食べる', 'たべる', '吃'), d: ja('図書館', 'としょかん', '图书馆') };
  const plain = new WordMatcher(words, jaWords);
  const on = new WordMatcher(words, jaWords, { splitPhrases: true });
  assert.equal(on.splitCount, 0);
  for (const text of ['She studies hard; making bread.', '昨日はパンを食べた。図書館で勉強した。']) assert.deepEqual(on.match(text), plain.match(text));
});

test('English phrases with sb / sth match when their parts are apart in one sentence', () => {
  const m = new WordMatcher(phraseWords.en, phraseWords.ja, { splitPhrases: true });
  assert.deepEqual(pairs(m, 'They called him out for lying.'), ['called#1', 'out#1']);
  assert.deepEqual(pairs(m, 'Please pick it up.'), ['pick#1', 'up#1']);
  // Nothing between the parts: the object may follow, but so may a preposition (called out to me), so no match.
  assert.deepEqual(pairs(m, 'Pick up the box.'), []);
  assert.deepEqual(pairs(m, 'We take the cost of travel into account.'), ['take#1', 'into account#1']);
  assert.deepEqual(pairs(m, 'I look forward to it.'), ['look forward to#1']);
  // Both parts open the same card as the saved phrase.
  const [first, second] = m.match('She calls her boss out.');
  assert.equal(first.words, second.words);
  assert.equal(first.words[0].word, 'call sb out');
});

test('English traps: a clause or sentence break, too many words between, or a loose entry do not match', () => {
  const m = new WordMatcher(phraseWords.en, phraseWords.ja, { splitPhrases: true });
  assert.deepEqual(pairs(m, 'Call me when you are out.'), ['Call']); // "when" starts a new clause
  assert.deepEqual(pairs(m, 'I called. He was out.'), ['called']); // across sentences
  assert.deepEqual(pairs(m, 'I called, and he went out.'), ['called']);
  assert.deepEqual(pairs(m, 'They called the very old tired man out.'), ['called']); // five words between
  assert.deepEqual(pairs(m, 'Take the train. Into account later.'), []);
  assert.deepEqual(pairs(m, 'Recall them out loud.'), []); // "call" inside another word
  assert.deepEqual(pairs(m, 'Someone else said it.'), ['Someone else']); // one fixed word: literal only, never "else" alone
  assert.deepEqual(pairs(m, 'Nobody else came.'), []);
});

test('Japanese phrases with 〜 match the particle and the conjugated part within one clause', () => {
  const m = new WordMatcher(phraseWords.en, phraseWords.ja, { splitPhrases: true });
  assert.deepEqual(pairs(m, '車に気をつけて'), ['に#1', '気をつけて#1']);
  assert.deepEqual(pairs(m, '足元に十分気をつけてください'), ['に#1', '気をつけて#1']);
  assert.deepEqual(pairs(m, '家族を大切にしている'), ['を#1', '大切にし#1']);
  assert.deepEqual(pairs(m, '新しい図書館に気をつけた'), ['図書館', 'に#1', '気をつけた#1']);
  assert.deepEqual(pairs(m, '子どもにもっとよく気をつける'), ['に#1', '気をつける#1']); // six characters between
});

test('Japanese traps: a sentence break, a comma, a new topic, or no particle do not match', () => {
  const m = new WordMatcher(phraseWords.en, phraseWords.ja, { splitPhrases: true });
  assert.deepEqual(pairs(m, '家に帰った。気をつけて'), []);
  assert.deepEqual(pairs(m, '日本に行くとき、気をつけて'), []);
  assert.deepEqual(pairs(m, '日本に住む人は気をつけて'), []);
  assert.deepEqual(pairs(m, '気をつけてね'), []);
  assert.deepEqual(pairs(m, '東京にある大きな公園で気をつけて'), []); // eight characters between, more than six
});

test('split phrases do not slow a long article', () => {
  const english = {};
  for (let i = 0; i < 2000; i++) english['w' + i] = en('word' + i.toString(36), 'x');
  const base = new WordMatcher(english, {});
  const on = new WordMatcher({ ...english, ...phraseWords.en }, phraseWords.ja, { splitPhrases: true });
  const text = 'They called him out for lying, and we take the cost into account when we pick it up. '.repeat(2000);
  const time = (m) => { const t = performance.now(); m.match(text); return performance.now() - t; };
  time(base); time(on);
  assert.ok(time(on) < 300, 'split matching took too long');
});

test('a particle that belongs to another verb is not paired with the phrase', () => {
  const m = new WordMatcher({}, { g: ja('〜に気をつける', 'にきをつける', '注意'), s: ja('〜が好き', 'がすき', '喜欢') }, { splitPhrases: true });
  for (const text of ['日本に行ったら気をつけて', '雨に濡れたので気をつけて', '彼に会って気をつけた', '雨が降って好きな人に会えない']) assert.deepEqual(pairs(m, text), [], text);
  assert.deepEqual(pairs(m, '足元に十分気をつけてください'), ['に#1', '気をつけて#1']);
  assert.deepEqual(pairs(m, '子どもにもっとよく気をつける'), ['に#1', '気をつける#1']);
});

test('a phrase written out whole stays one continuous mark with the option on', () => {
  const m = new WordMatcher({ a: en('call sb out', '指责'), b: en("make up one's mind", '下决心') }, { g: ja('〜に気をつける', 'にきをつける', '注意') }, { splitPhrases: true });
  assert.deepEqual(pairs(m, 'call sb out'), ['call sb out']);
  assert.deepEqual(pairs(m, "make up one's mind"), ["make up one's mind"]);
  assert.deepEqual(pairs(m, '〜に気をつける'), ['〜に気をつける']);
  assert.deepEqual(pairs(m, 'They called him out.'), ['called#1', 'out#1']);
});

// Review of 0a33c46 / 85c48aa: every counter-example the reviewer found, plus the forms it said were missed.
const reviewWords = {
  en: {
    a: en('call sb out', '指责'), b: en('take sth into account', '考虑'), c: en("make up one's mind", '下决心'), d: en('get rid of sth', '摆脱'),
    e: en('make sth up', '编造'), f: en('show sb around', '带人参观'), g: en('put sth off', '推迟'), h: en('let sb down', '让人失望'),
    i: en('give sth up', '放弃'), j: en('bring sth up', '提起'), k: en("sb's cup of tea", '喜欢的东西'), l: en('pick sth up', '捡起'),
  },
  ja: { m: ja('〜に気をつける', 'にきをつける', '注意'), n: ja('〜的', 'てき', '…的'), o: ja('〜気味', 'ぎみ', '有点…'), p: ja('〜が好き', 'がすき', '喜欢') },
};

test('irregular first words match: took, made, got, gave, brought', () => {
  const m = new WordMatcher(reviewWords.en, reviewWords.ja, { splitPhrases: true });
  assert.deepEqual(pairs(m, 'He took it into account.'), ['took#1', 'into account#1']);
  assert.deepEqual(pairs(m, 'She made up her mind.'), ['made up#1', 'mind#1']);
  assert.deepEqual(pairs(m, 'We got rid of it.'), ['got rid of#1']);
  assert.deepEqual(pairs(m, 'He made the whole story up.'), ['made#1', 'up#1']);
  assert.deepEqual(pairs(m, 'She gave it up.'), ['gave#1', 'up#1']);
  assert.deepEqual(pairs(m, 'He brought the topic up again.'), ['brought#1', 'up#1']);
  assert.deepEqual(pairs(m, 'They were getting rid of it.'), ['getting rid of#1']);
});

test('"that" as the object matches like "this"', () => {
  const m = new WordMatcher(reviewWords.en, reviewWords.ja, { splitPhrases: true });
  assert.deepEqual(pairs(m, 'Take that into account.'), ['Take#1', 'into account#1']);
  assert.deepEqual(pairs(m, 'Take this into account.'), ['Take#1', 'into account#1']);
  assert.deepEqual(pairs(m, 'Take that cost into account.'), ['Take#1', 'into account#1']);
});

test('English: no match when the first word is a noun or nothing fits the placeholder', () => {
  const m = new WordMatcher(reviewWords.en, reviewWords.ja, { splitPhrases: true });
  for (const text of [
    'The call came out of nowhere.', // noun after "the"
    'I took a call out on the street.', // noun after "a"
    'Show them a map around noon.', // "them a map" is not one object
    'He called out to me.', // nothing between the parts
    'The teacher called out his name.',
    'Put the book off the table.', // "off the table" is a preposition with its own object
    'They called him out of the meeting.', // "out of"
    'Let it down slowly.', // "it" is never the sb of let sb down
    'A cup of tea, please.', // leading placeholder: the rest is not the phrase
    'They called the very old tired man out.', // too many words
    'Calls Came Out Again', // Title Case: "Came" is not a name
  ]) assert.deepEqual(pairs(m, text).filter((x) => x.includes('#')), [], text);
  assert.deepEqual(pairs(m, "Let's call him out."), ['call#1', 'out#1']); // let's is not a possessive
  assert.deepEqual(pairs(m, 'They called Mary out.'), ['called#1', 'out#1']); // a name fills sb
  assert.deepEqual(pairs(m, 'You let the team down.'), ['let#1', 'down#1']);
});

test('Japanese: no match when any predicate sits between the particle and the fixed part', () => {
  const m = new WordMatcher(reviewWords.en, reviewWords.ja, { splitPhrases: true });
  for (const text of [
    '日本に行ったら気をつけて', // conjugated
    '日本に住む人も気をつけて', // plain-form verb
    '東京にいる時も気をつけて', // kana verb
    '友達に優しい人も気をつけて', // い-adjective
    '雨が降って好きな人に会えない',
    '彼に元気な時も気をつけて', // な
    '学生にです気をつけて', // copula
  ]) assert.deepEqual(pairs(m, text).filter((x) => x.includes('#')), [], text);
  assert.deepEqual(pairs(m, '車に十分気をつけてください'), ['に#1', '気をつけて#1']);
  assert.deepEqual(pairs(m, '子どもにもっとよく気をつける'), ['に#1', '気をつける#1']);
});

test('Japanese entries with one fixed part left stay literal', () => {
  const m = new WordMatcher(reviewWords.en, reviewWords.ja, { splitPhrases: true });
  assert.equal(m.splitCount, 2 + Object.keys(reviewWords.en).length - 1); // 気をつける, 好き and every English entry but the leading-placeholder one
  for (const text of ['目的地に着いた', '経済的な理由', '気味が悪い']) assert.deepEqual(pairs(m, text), [], text);
});

test('the option off leaves every review sentence exactly as main matched it', () => {
  const plain = new WordMatcher(reviewWords.en, reviewWords.ja);
  const off = new WordMatcher(reviewWords.en, reviewWords.ja, { splitPhrases: false });
  for (const text of ['He took it into account.', 'The call came out of nowhere.', '日本に住む人も気をつけて', '目的地', "make up one's mind", '〜に気をつける']) {
    assert.deepEqual(off.match(text), plain.match(text));
    assert.ok(off.match(text).every((x) => x.pair === undefined));
  }
});

test('a split phrase never pairs a part with itself: 時には〜時には at the start of a paragraph', () => {
  const m = new WordMatcher({}, { a: ja('時には〜時には', 'ときには', '有时…有时') }, { splitPhrases: true });
  const text = '時には雨が降る。';
  const found = [...m.match(text)];
  const spans = found.map((x) => `${x.from}-${x.to}`);
  assert.equal(new Set(spans).size, spans.length, 'no two marks cover the same text');
  for (let i = 1; i < found.length; i++) assert.ok(found[i].from >= found[i - 1].to, 'marks do not overlap');
});

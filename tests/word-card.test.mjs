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

const { parseWordCards } = load('src/word-card.ts');

const english = `## deliberate - 故意的

<audio controls src="https://dict.youdao.com/dictvoice?audio=deliberate&type=2" style="height: 30px;"></audio>

> [!info] 核心释义
> - **视觉助记**: [查看图片](https://dict.youdao.com/search?q=deliberate)
> - **音标**: UK: /dɪˈlɪb.ər.ət/ | US: /dɪˈlɪb.ɚ.ət/
> - **词性**: adjective

> [!abstract] 详细释义
> - **Dictionary API**:
>   - _verb_: To consider carefully; to weigh well in the mind.
>   - _adjective_: Done on purpose; intentional.
>   - _adjective_: Formed with deliberation.
> 
> - **剑桥词典**:
>   - (often of something bad) intentional or planned:

> [!example] 例句用法
> - It was a deliberate attempt to mislead.
>   - 这是故意误导。

> [!note] 俚语
> - **俚语含义**: on purpose`;

test('English result becomes a card with headword, audio, phonetic and part of speech', () => {
  const [card] = parseWordCards(english);
  assert.equal(card.headword, 'deliberate');
  assert.equal(card.gloss, '故意的');
  assert.match(card.audio, /dictvoice\?audio=deliberate/);
  assert.equal(card.phonetic, 'UK: /dɪˈlɪb.ər.ət/ · US: /dɪˈlɪb.ɚ.ət/');
  assert.equal(card.pos.join(), '形容词');
  assert.match(card.image, /youdao/);
});

test('definitions are grouped by part of speech and source labels go to the footer', () => {
  const [card] = parseWordCards(english);
  const defs = card.sections.find((s) => s.title === '详细释义');
  assert.equal(JSON.stringify(defs.groups.map((g) => [g.pos, g.lines.length])), JSON.stringify([['动词', 1], ['形容词', 2], [null, 1]]));
  assert.equal(JSON.stringify(defs.groups.map((g) => g.source || null)), JSON.stringify(['Free Dictionary', null, 'Cambridge Dictionary']));
  assert.equal(defs.groups[2].lines[0].text, '(often of something bad) intentional or planned');
  assert.equal(card.sources.join(), 'Free Dictionary,Cambridge Dictionary');
  assert.ok(!JSON.stringify(card).includes('Dictionary API'));
  assert.ok(!card.sections.some((s) => s.title === '核心释义'));
});

test('examples keep the translation as secondary text and slang starts folded', () => {
  const [card] = parseWordCards(english);
  const example = card.sections.find((s) => s.title === '例句用法').groups[0].lines[0];
  assert.equal(JSON.stringify([example.text, example.sub]), JSON.stringify(['It was a deliberate attempt to mislead.', '这是故意误导。']));
  assert.equal(card.sections.find((s) => s.title === '俚语').folded, true);
});

test('Japanese result keeps ruby, labels and line audio; several words make several cards', () => {
  const japanese = `## 我喜欢猫 - 好き

> [!success] 翻译结果
> - **敬语型:** <ruby>猫<rt>ねこ</rt></ruby>が**好き**です <audio src="Polyglot/Audio/a.mp3" controls style="height: 20px;"></audio>
> - **口语型:** <ruby>猫<rt>ねこ</rt></ruby>が**好き**`;
  const cards = parseWordCards(japanese + '\n\n---\n\n' + english);
  assert.equal(cards.length, 2);
  const line = cards[0].sections[0].groups[0].lines[0];
  assert.equal(line.label, '敬语型');
  assert.equal(line.text, '<ruby>猫<rt>ねこ</rt></ruby>が**好き**です');
  assert.equal(line.audio, 'Polyglot/Audio/a.mp3');
});

test('text without a heading is left to the plain renderer', () => {
  assert.equal(parseWordCards('just some text').length, 0);
});

test('the review card asks about a saved sentence, taking turns and preferring ones with the word', () => {
  const { cueSentence } = load('src/review-session.ts');
  const examples = ['We deliberated for hours.', 'The committee will deliberate before announcing.', 'A slow day.'];
  assert.equal(cueSentence(examples, 'deliberate', 0), 'We deliberated for hours.');
  assert.equal(cueSentence(examples, 'deliberate', 1), 'The committee will deliberate before announcing.');
  assert.equal(cueSentence(['A slow day.', 'Another one.'], 'deliberate', 3), 'Another one.');
  assert.equal(cueSentence([], 'deliberate', 0), undefined);
});

test('the word face shows the word, with the first sentence only for a word with several meanings', () => {
  const { reviewCue } = load('src/review-session.ts');
  const examples = ['A slow day.', 'We deliberated for hours.'];
  let asked = 0;
  const oneMeaning = () => { asked++; return false; };
  assert.equal(reviewCue('word', examples, 'deliberate', 1, oneMeaning), undefined);
  assert.equal(reviewCue(undefined, examples, 'deliberate', 1, oneMeaning), undefined);
  assert.deepEqual({ ...reviewCue('word', examples, 'deliberate', 1, () => true) }, { text: 'A slow day.', asSentence: false });
  assert.equal(reviewCue('word', [], 'deliberate', 0, () => { asked++; return true; }), undefined);
  assert.equal(asked, 2, 'senses are only looked up when there is a sentence to show');
});

test('the sentence face leads with a saved sentence, and falls back to the word when none is saved', () => {
  const { reviewCue } = load('src/review-session.ts');
  const examples = ['A slow day.', 'We deliberated for hours.'];
  assert.deepEqual({ ...reviewCue('sentence', examples, 'deliberate', 0, () => false) }, { text: 'We deliberated for hours.', asSentence: true });
  assert.equal(reviewCue('sentence', [], 'deliberate', 0, () => true), undefined);
  assert.equal(reviewCue('sentence', ['  '], 'deliberate', 0, () => true), undefined);
});

test('the word is marked where it starts a word, to the end of that word, never inside another word', () => {
  const { findWordIn, cueSentence } = load('src/review-session.ts');
  const mark = (s, w, ja = false) => { const at = findWordIn(s, w, ja); return at && s.slice(at[0], at[1]); };
  assert.equal(mark('We deliberated for hours.', 'deliberate'), 'deliberated');
  assert.equal(mark('The exact figure. Then act.', 'act'), 'act');
  assert.equal(mark('An exact figure.', 'act'), undefined);
  assert.equal(mark('Deliberate, then decide.', 'deliberate'), 'Deliberate');
  assert.equal(mark("the 'queue'", 'queue'), 'queue');
  assert.equal(mark('a well-known fact', 'well'), 'well-known');
  assert.equal(mark('C++ (and C) are old.', 'C++'), 'C++');
  assert.equal(mark('会議で発表する予定です。', '発表', true), '発表');
  // Preferring sentences with the word uses the same rule: "exact" does not count for "act".
  assert.equal(cueSentence(['An exact figure.', 'Act now.'], 'act', 0), 'Act now.');
});

test('a part of speech never shows markup, and a long explanation put there stays a line instead of pills', () => {
  const md = `## 喫茶店 - 咖啡馆

> [!info] 词汇分析
> - **词性:** 普通名词/指场所。礼貌说法是「ここは<ruby>喫茶店<rt>きっさてん</rt></ruby>です」
> - **基本形:** <ruby>喫茶店<rt>きっさてん</rt></ruby>`;
  const [card] = parseWordCards(md);
  assert.equal(JSON.stringify(card.pos), '[]');
  for (const section of card.sections) for (const group of section.groups) for (const line of group.lines) assert.doesNotMatch(line.label ?? '', /<|>/);
  const line = card.sections[0].groups[0].lines.find((l) => l.label === '词性');
  assert.ok(line, 'the explanation is kept as a labelled line');

  const short = parseWordCards(`## 駅前 - station front\n\n> [!info] Word analysis\n> - **Part of speech:** noun / <ruby>名詞<rt>めいし</rt></ruby>`)[0];
  assert.equal(JSON.stringify(short.pos), JSON.stringify(['名词', '名詞']));
});

test('the word itself is marked before a longer word that starts with it', () => {
  const { findWordIn } = load('src/review-session.ts');
  const mark = (s, w) => { const at = findWordIn(s, w, false); return at && s.slice(at[0], at[1]); };
  assert.equal(mark('I carried a car.', 'car'), 'car');
  assert.equal(mark('Two cars passed.', 'car'), 'cars');
  assert.equal(mark('She carried it.', 'car'), undefined, 'carried is not a form of car');
  assert.equal(mark('They deliberated for hours.', 'deliberate'), 'deliberated');
});

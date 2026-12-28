import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import fs from 'node:fs';
import esbuild from 'esbuild';

function load(entry) {
  const code = esbuild.buildSync({ entryPoints: [path.join(import.meta.dirname, '..', entry)], bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian'] }).outputFiles[0].text;
  const module = { exports: {} };
  const obsidian = { Notice: class {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => obsidian, console, Date }, {});
  return module.exports;
}

const { mostlyIn, prepareNoteText, parsePicks, locateSource, produceKey, knownInText, buildPickPrompt, PICK_MAX_ITEMS } = load('src/note-picks.ts');
const { LearningTracker } = load('src/learning-tracker.ts');
const { collectCards } = load('src/vocab-export.ts');

// A made-up diary note in the shape of a real one: frontmatter, a heading, a list, a code block, a link.
const NOTE = `---
tags: [日记]
---
# 周一

今天和导师开会，他建议我先把实验结果整理成一页摘要，再决定要不要追加样本。
- 下午去区役所办了在留卡的地址变更手续。
- 晚上[[求职笔记|整理简历]]，顺便看了 https://example.com 的岗位。

\`\`\`js
const secret = 'do not send';
\`\`\`

%% 私人备注，不要发送 %%
最后，面试官问我为什么想来日本工作，我一时语塞，只好临场发挥。`;

test('prepareNoteText leaves out frontmatter, code, comments, URLs and markup but keeps line numbers', () => {
  const p = prepareNoteText(NOTE);
  assert.ok(!p.text.includes('tags'));
  assert.ok(!p.text.includes('secret'));
  assert.ok(!p.text.includes('私人备注'));
  assert.ok(!p.text.includes('https://'));
  assert.ok(p.text.includes('整理简历'));
  assert.ok(!p.text.includes('[['));
  assert.ok(p.text.startsWith('周一'));
  assert.equal(p.truncated, false);
  assert.equal(p.fromLine, 3);
});

test('prepareNoteText sends only the selection when there is one', () => {
  const p = prepareNoteText(NOTE, { selection: '下午去区役所办了在留卡的地址变更手续。' });
  assert.equal(p.text, '下午去区役所办了在留卡的地址变更手续。');
  assert.equal(p.fromLine, 6);
});

test('prepareNoteText cuts a long note at paragraphs, starting where the cursor is', () => {
  const paras = Array.from({ length: 40 }, (_, n) => `第${n}段。` + '这是一段很长的中文笔记内容'.repeat(10));
  const note = paras.join('\n\n');
  const p = prepareNoteText(note, { cursorLine: 40, maxChars: 1000 });
  assert.equal(p.truncated, true);
  assert.ok(p.text.length <= 1000);
  assert.ok(p.text.startsWith('第20段'), p.text.slice(0, 10));
  assert.equal(p.fromLine, 40);
  // Without a cursor it starts at the top.
  assert.ok(prepareNoteText(note, { maxChars: 1000 }).text.startsWith('第0段'));
});

test('prepareNoteText on an empty or code-only note sends nothing', () => {
  assert.equal(prepareNoteText('').text, '');
  assert.equal(prepareNoteText('---\na: 1\n---\n```\ncode\n```').text, '');
});

const REPLY = `Here you go:
\`\`\`json
{"items":[
 {"source":"把实验结果整理成一页摘要","target":"実験結果を一枚の要旨にまとめる","reading":"じっけんけっかをいちまいのようしにまとめる","why":"汇报前常用"},
 {"source":"办了在留卡的地址变更手续","target":"在留カードの住所変更手続きをした","reading":"ざいりゅうかーどのじゅうしょへんこうてつづきをした","why":"搬家后必用"},
 {"source":"一时语塞","target":"言葉に詰まる","reading":"ことばにつまる","why":"面试复盘常用","alts":["言葉が出てこない","言葉に詰まる","x2","x3"]},
 {"source":"一时语塞","target":"言葉に詰まる","reading":"","why":"重复"},
 {"source":"临场发挥","target":"improvise","why":"语言不对"},
 {"source":"","target":"空","why":"缺原文"},
 {"source":"导师","target":"指導教員","reading":"しどうきょういん","why":"已学"}
]}
\`\`\``;

test('parsePicks reads fenced JSON, drops wrong-language, empty, repeated and known entries, and finds each line', () => {
  const picks = parsePicks(REPLY, { target: 'ja', note: NOTE, known: ['指導教員'] });
  assert.deepEqual([...picks].map((p) => p.target), ['実験結果を一枚の要旨にまとめる', '在留カードの住所変更手続きをした', '言葉に詰まる']);
  assert.equal(picks[0].line, 5);
  assert.equal(picks[1].line, 6);
  assert.equal(picks[2].line, 14);
  assert.equal(picks[2].reading, 'ことばにつまる');
  assert.deepEqual(JSON.parse(JSON.stringify(picks[2].alts)), ['言葉が出てこない', 'x2']);
  assert.ok(picks[2].context.includes('一时语塞'));
});

test('parsePicks returns null for a reply that is not JSON, and [] when nothing is left', () => {
  assert.equal(parsePicks('Sorry, I cannot help with that.', { target: 'ja', note: NOTE }), null);
  assert.equal(parsePicks('{"items":[]}', { target: 'en', note: NOTE }).length, 0);
  // Everything already learned: nothing comes back.
  const all = parsePicks(REPLY, { target: 'ja', note: NOTE, known: ['実験結果を一枚の要旨にまとめる', '在留カードの住所変更手続きをした', '一时语塞', '指導教員'] });
  assert.deepEqual(JSON.parse(JSON.stringify(all)), []);
});

test('parsePicks keeps English targets for English, a bare array works, and at most 12 come back', () => {
  const many = Array.from({ length: 20 }, (_, n) => ({ source: `原文${n}`, target: `phrase number ${n}`, why: 'x' }));
  const picks = parsePicks(JSON.stringify(many), { target: 'en', note: NOTE });
  assert.equal(picks.length, PICK_MAX_ITEMS);
  assert.equal(picks[0].reading, undefined);
  assert.equal(picks[0].line, -1);
});

test('locateSource ignores spaces and markup when the model drops them', () => {
  const where = locateSource('前面\n他说：**先把 实验结果** 整理好。', '先把实验结果整理好');
  assert.equal(where.line, 1);
});

test('knownInText keeps only saved phrases that appear in the text', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(knownInText('今天和导师开会', ['导师', '会议', 'x']))), ['导师']);
});

test('buildPickPrompt states the level, the exact-copy rule and the words to skip', () => {
  const { user } = buildPickPrompt('笔记', 'ja', ['导师']);
  assert.match(user, /N1/);
  assert.match(user, /EXACTLY/);
  assert.match(user, /"导师"/);
  assert.match(buildPickPrompt('笔记', 'en').user, /Leave "reading" empty/);
});

test('produceKey stores a saying card beside an ordinary card and reuses an existing saying card', () => {
  const store = { 'carry out': {}, 'carry out#2': { direction: 'produce' } };
  assert.equal(produceKey(store, 'carry out'), 'carry out#2');
  assert.equal(produceKey({ 'carry out': {} }, 'carry out'), 'carry out#2');
  assert.equal(produceKey({}, 'carry out'), 'carry out');
});

function tracker() {
  const settings = {
    enableLearningTracker: false,
    japaneseVocabItems: {},
    englishVocabItems: { 'carry out': { word: 'carry out', translation: '实施', createdAt: 1, reviewCount: 2, difficulty: 1, reviewHistory: [], examples: ['We carry out tests.'] } },
    learningStats: { dailyStats: {}, totalWords: 1, totalReviews: 0, streakDays: 0, lastStudyDate: '' },
  };
  let saves = 0;
  return { settings, t: new LearningTracker({}, settings, async () => { saves++; }), saves: () => saves };
}

test('addProduceCards saves a batch once, as produce cards, and merges the same phrase on a second run', async () => {
  const { settings, t, saves } = tracker();
  const picks = parsePicks(REPLY, { target: 'ja', note: NOTE });
  const r = await t.addProduceCards('ja', picks, '收自 [[周一]] · 2026-12-01');
  assert.deepEqual(JSON.parse(JSON.stringify(r)), { added: 4, merged: 0 });
  assert.equal(saves(), 1);
  assert.equal(settings.enableLearningTracker, true);
  const item = settings.japaneseVocabItems['一时语塞_言葉に詰まる'];
  assert.equal(item.direction, 'produce');
  assert.equal(item.originalText, '一时语塞');
  assert.equal(item.japaneseText, '言葉に詰まる');
  assert.equal(item.reading, 'ことばにつまる');
  assert.equal(item.why, '面试复盘常用');
  assert.ok(item.notes.startsWith('收自 [[周一]]'));
  assert.ok(item.examples[0].includes('一时语塞'));

  item.reviewCount = 3;
  const again = await t.addProduceCards('ja', picks.slice(2, 3), '收自 [[周二]] · 2026-12-02');
  assert.deepEqual(JSON.parse(JSON.stringify(again)), { added: 0, merged: 1 });
  assert.equal(settings.japaneseVocabItems['一时语塞_言葉に詰まる'].reviewCount, 3);
  assert.match(settings.japaneseVocabItems['一时语塞_言葉に詰まる'].notes, /周二/);
  assert.ok(t.knownPhrases().includes('言葉に詰まる'));
});

test('an English saying card sits beside the ordinary card without turning it into a multi-meaning word', async () => {
  const { settings, t } = tracker();
  await t.addProduceCards('en', [{ source: '实施', target: 'Carry out', why: '正式场合' }], '');
  assert.equal(settings.englishVocabItems['carry out#2'].direction, 'produce');
  assert.equal(settings.englishVocabItems['carry out#2'].translation, '实施');
  assert.equal(t.hasOtherSenses(settings.englishVocabItems['carry out']), false);
  const due = t.getDueReviewItems('english', 10);
  assert.ok(due.some((i) => i.direction === 'produce'));
});

test('export puts the note’s own words on the front of a saying card', async () => {
  const { settings, t } = tracker();
  await t.addProduceCards('ja', [{ source: '一时语塞', target: '言葉に詰まる', reading: 'ことばにつまる', why: '面试复盘常用', context: '我一时语塞。' }], '收自 [[周一]] · 2026-12-01');
  const cards = collectCards(settings.englishVocabItems, settings.japaneseVocabItems);
  const card = cards.find((c) => c.tags.includes('produce'));
  assert.equal(card.front, '一时语塞 · “我一时语塞。”');
  assert.equal(card.back, '言葉に詰まる · ことばにつまる · 面试复盘常用');
  assert.equal(card.source, '周一');
  // The ordinary English card is unchanged.
  assert.equal(cards.find((c) => c.tags[0] === 'english').front, 'carry out');
});

test('addProduceCards works on old data without daily stats', async () => {
  const settings = { japaneseVocabItems: {}, englishVocabItems: {}, learningStats: { totalWords: 0 } };
  const t = new LearningTracker({}, settings, async () => {});
  const r = await t.addProduceCards('ja', [{ source: '甲甲', target: 'テスト一' }, { source: '乙乙', target: 'テスト二' }], '');
  assert.equal(r.added, 2);
  assert.equal(Object.keys(settings.japaneseVocabItems).length, 2);
});

test('mostlyIn tells a note already in the target language from a Chinese one', () => {
  assert.equal(mostlyIn('土曜日は駅前の古本屋で、前から探していた写真集をようやく見つけた。', 'ja'), true);
  assert.equal(mostlyIn('今天和导师开会，他建议我先整理结果。', 'ja'), false);
  assert.equal(mostlyIn('今天和导师开会，提到了 effect size。', 'en'), false);
  assert.equal(mostlyIn('We met the supervisor today and agreed to rerun the control group before Friday.', 'en'), true);
});

test('locateSource strips stacked line marks, such as a numbered item inside a quote', () => {
  const where = locateSource('前文\n> 3.  **和解**：导演让女主角最终直面痛苦，完成与过去的告别。', '完成与过去的告别');
  assert.equal(where.line, 1);
  assert.equal(where.context, '和解：导演让女主角最终直面痛苦，完成与过去的告别。');
});

test('the picks list keeps its full height, so the panel around it scrolls', () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, '..', 'styles.css'), 'utf8');
  const rules = [...css.matchAll(/^\.polyglot-picks-body \{([^}]*)\}/gm)].map((m) => m[1]).join(' ');
  assert.match(rules, /overflow-y: auto/);
  assert.match(rules, /grid-auto-rows: max-content/);
});

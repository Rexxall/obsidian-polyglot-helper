// What leaves the vault must match what the consent notice and the README say.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import esbuild from 'esbuild';

const Platform = { isDesktopApp: true };
const obsidian = new Proxy({ Platform, setIcon() {} }, { get: (t, k) => (k in t ? t[k] : class {}) });

function load(contents) {
  const code = esbuild.buildSync({ stdin: { contents, resolveDir: path.join(import.meta.dirname, '..'), loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'cjs', external: ['obsidian'] }).outputFiles[0].text;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => obsidian, console, setTimeout, clearTimeout, window: { setTimeout, clearTimeout }, document: {}, navigator: {}, AbortController, URL, structuredClone });
  return module.exports;
}

const { prepareNoteText, PICK_MAX_CHARS, sentenceInNote, locateSource, PickPanel, Plugin } = load(`
export { prepareNoteText, PICK_MAX_CHARS, sentenceInNote, locateSource } from './src/note-picks';
export { PickPanel } from './src/pick-panel';
export { default as Plugin } from './src/main';
`);

const sent = (note, opts) => prepareNoteText(note, opts).text;

test('comments are left out wherever they start and end', () => {
  assert.equal(sent('公开文字。 %%保密%% 今天。'), '公开文字。 今天。');
  assert.equal(sent('一 %%保密一\n\n保密二%% 二'), '一\n\n二');
  assert.equal(sent('%%\n保密\n%%\n公开'), '公开');
  assert.equal(sent('%% 保密 %% 公开'), '公开');
  assert.equal(sent('- 公开 %%甲%%和%%乙%%完'), '公开 和 完');
  assert.equal(sent('公开 <!-- 保密 > 一\n保密二 --> 完'), '公开\n完');
  // Obsidian hides everything after a comment that is never closed.
  assert.equal(sent('公开 %%保密\n\n还是保密'), '公开');
  // Shown as text in a note, not a comment.
  assert.equal(sent('写 `%%` 就能注释，像 `%%` 这样'), '写 %% 就能注释，像 %% 这样');
});

test('code blocks are left out in quotes, in lists, with inner fences and when indented', () => {
  assert.equal(sent('甲\n\n> ```js\n> secret\n> ```\n\n乙'), '甲\n\n乙');
  assert.equal(sent('- 甲\n- ```\n  secret\n  ```\n- 乙'), '甲\n\n乙');
  assert.equal(sent('甲\n```\nsecret\n```js\nsecret\n```\n乙'), '甲\n\n乙');
  assert.equal(sent('甲\n````\n```\nsecret\n```\nsecret\n````\n乙'), '甲\n\n乙');
  assert.equal(sent('甲\n\n    secret\n\n乙'), '甲\n\n乙');
  assert.equal(sent('甲\n\n> ```\n> secret\n乙'), '甲\n\n乙', 'a quoted block ends with its quote');
  // Not code: an indented line in a list, and a code span written with three backticks.
  assert.equal(sent('- 甲\n\n    乙'), '甲\n\n乙');
  assert.equal(sent('甲 ok\n```x``` 乙'), '甲 ok\nx 乙');
});

test('a code block ends where its own fence, list item or quote ends', () => {
  assert.equal(sent('```\n> ```\nsecret\n```\n公开'), '公开');
  assert.equal(sent('```\n- ```\nsecret\n```\n公开'), '公开');
  assert.equal(sent('> ```\n> > ```\n> secret\n> ```\n\n公开'), '公开');
  assert.equal(sent('- 公开\n\n      secret\n\n结束'), '公开\n\n结束');
  assert.equal(sent('- 甲\n  - 乙\n\n    丙\n\n        secret\n\n完'), '甲\n乙\n\n丙\n\n完');
  assert.equal(sent('- ```\n  secret\n\n公开\n```\nsecret\n```\n完'), '公开\n\n完');
  assert.equal(sent('* * *\n\n    secret\n\n完').includes('secret'), false);
  assert.equal(sent('1. 甲\n\n   ```\n   secret\n   ```\n2. 乙'), '甲\n\n乙');
});

test('frontmatter may end with three dots', () => {
  assert.equal(sent('---\nid: secret\n...\n公开'), '公开');
});

test('a selection of blank space sends nothing, not the whole note', () => {
  assert.equal(sent('私人\n\n公开', { selection: '\n\n', selectionFrom: 2 }), '');
});

test('a phrase next to a comment is found again in the note, without the comment', () => {
  const note = '%%今天很累%%\n今天 %%保密%% 很累';
  const at = locateSource(note, '今天 很累');
  assert.equal(at.line, 1);
  assert.equal(at.context, '今天 很累');
});

test('link targets are left out, also around an image', () => {
  assert.equal(sent('看[这篇](私人/日记.md)和[![图](a.png)](私人/日记.md)。'), '看这篇和。');
  assert.equal(sent('看[这篇](私人/a_(b).md)完'), '看这篇完');
  assert.equal(sent('甲\n[id]: 私人/日记.md'), '甲');
  assert.equal(sent('看 [[私人/日记#标题]] 完').replace(/ +/g, ' '), '看 日记 完');
  assert.equal(sent('看[说明](私人/日记.md)', { selection: '私人/日记.md', selectionFrom: 6 }), '');
  assert.equal(sent('看[这篇](<私人 (1) 日记.md>)完'), '看这篇完');
  for (const [note, start] of [['看[这篇](私人/日记.md) 完', '人/'], ['看[[私人/日记|这篇]] 完', '人/'], ['看 https://example.com/secret 完', 'com/']]) {
    const from = note.indexOf(start);
    const text = sent(note, { selection: note.slice(from), selectionFrom: from });
    assert.ok(text.includes('完') && !/日记|secret/.test(text), text);
  }
});

test('long and odd notes are read quickly', () => {
  const started = Date.now();
  for (const text of ['](' + '<>'.repeat(5000), '`'.repeat(9999) + ' ` '.repeat(3000), '[['.repeat(1000), '> '.repeat(5000), '- '.repeat(5000), ('一段正文 %%注释%% [链接](a/b.md) `code`。\n').repeat(10000)]) sent(text);
  assert.ok(Date.now() - started < 3000, `${Date.now() - started} ms`);
});

test('a selection follows the same rules and keeps its line numbers', () => {
  const note = '第一行\n\n公开 %%保密%% 文字\n%%\n保密段\n%%\n末行';
  const from = note.indexOf('公开');
  assert.equal(sent(note, { selection: note.slice(from), selectionFrom: from }), '公开 文字\n\n末行');
  // Only the inside of a comment is selected: the marks are outside the selection.
  const inside = note.indexOf('保密段');
  assert.equal(sent(note, { selection: '保密段', selectionFrom: inside }), '');
  // The selection starts inside a comment and ends after it.
  const across = note.indexOf('密%%');
  assert.equal(sent(note, { selection: '密%% 文字', selectionFrom: across }), '文字');
  assert.equal(prepareNoteText(note, { selection: '末行', selectionFrom: note.indexOf('末行') }).fromLine, 6);
});

test('never more than the limit, wherever the cursor is, and the lines shown are the lines sent', () => {
  const note = '私'.repeat(5900) + '\n\n' + '公'.repeat(6200) + '\n\n尾';
  for (const cursorLine of [undefined, 0, 2, 4]) {
    const p = prepareNoteText(note, { cursorLine });
    assert.ok(p.text.length <= PICK_MAX_CHARS, `cursor ${cursorLine}: ${p.text.length}`);
    assert.equal(p.truncated, true);
  }
  assert.ok(!sent(note, { cursorLine: 2 }).includes('私'));
  const lines = Array.from({ length: 100 }, () => '字'.repeat(99) + '。').join('\n');
  const p = prepareNoteText(lines);
  assert.equal(p.toLine, p.text.split('\n').filter(Boolean).length - 1);
  assert.ok(sent('字'.repeat(9000), { selection: '字'.repeat(9000), selectionFrom: 0 }).length <= PICK_MAX_CHARS);
});

test('the sentence sent with a looked-up word leaves comments out', () => {
  const note = '甲。\nI like the bank %%secret plan%% near home. Bye.';
  const at = (text, word, nth = text.indexOf(word)) => sentenceInNote(text, nth, word.length);
  assert.equal(at(note, 'bank'), 'I like the bank near home.');
  assert.equal(at(note, 'secret'), '', 'a word looked up inside a comment goes alone');
  assert.equal(at('%%\nmy bank\n%%', 'bank'), '');
  // The word that was selected, not the first one like it.
  const two = 'My bank rejected the loan. I sat on the river bank.';
  assert.equal(at(two, 'bank', two.lastIndexOf('bank')), 'I sat on the river bank.');
  const hidden = 'My bank is far. %%my bank%%';
  assert.equal(at(hidden, 'bank', hidden.lastIndexOf('bank')), '');
});

test('the lookup card gets the sentence without its comments', () => {
  const note = 'I like the bank %%secret%% here.';
  const plugin = Object.create(Plugin.prototype);
  assert.equal(plugin.lookupSentence({ getValue: () => note, getSelection: () => ' bank', getCursor: () => ({ line: 0, ch: 10 }), posToOffset: (p) => p.ch }), 'I like the bank here.');
});

const local = { name: 'Local', enabled: true, ai: { provider: 'codex', model: 'm' } };
const cloud = { name: 'Cloud', enabled: true, ai: { provider: 'openai', model: 'm' } };

function panel(settings, chosen = () => settings.apiConfigs[0]) {
  const p = Object.create(PickPanel.prototype);
  const log = { asked: 0, sent: [] };
  Object.assign(p, { plugin: { settings, saveSettings: async () => {}, tryGetApiConfig: chosen }, target: 'ja', source: { file: { path: 'a.md' }, note: '文' } });
  p.renderConsent = () => { log.asked++; };
  p.send = async (config) => { log.sent.push(config.name); };
  return { p, log };
}

test('a new recipient is asked about before anything is sent', async () => {
  const settings = { apiConfigs: [local, cloud], pickConfig: 'Local' };
  const { p, log } = panel(settings, () => cloud);
  Platform.isDesktopApp = true;
  await p.run();
  assert.deepEqual([log.asked, log.sent.length], [1, 0]);
  p.agree(local);
  await p.run();
  assert.deepEqual([log.asked, log.sent], [1, ['Local']]);
  // The same settings on a phone fall back to the cloud service.
  Platform.isDesktopApp = false;
  await p.run();
  assert.deepEqual([log.asked, log.sent], [2, ['Local']]);
  p.agree(cloud);
  await p.run();
  assert.deepEqual([log.asked, log.sent], [2, ['Local', 'Cloud']]);
  Platform.isDesktopApp = true;
  // Another server behind the same configuration name is another recipient; another model is not.
  settings.apiConfigs = [{ ...local, ai: { provider: 'custom', model: 'm', baseUrl: 'https://example.com/v1' } }];
  await p.run();
  assert.equal(log.asked, 3);
  settings.apiConfigs = [{ ...local, ai: { provider: 'codex', model: 'other' } }];
  await p.run();
  assert.deepEqual([log.asked, log.sent.length], [3, 3]);
});

test('an agreement from before recipients were recorded does not say to whom, so it is asked once more', async () => {
  const { p, log } = panel({ apiConfigs: [cloud], pickConfig: 'Cloud', pickConsent: true });
  await p.run();
  assert.deepEqual([log.asked, log.sent.length], [1, 0]);
});

/**
 * "Learn to say it": the AI reads the user's own note and picks phrases worth learning to say in the
 * target language. This file holds the pure parts (what is sent, the prompt, reading the reply,
 * where a phrase sits in the note, which key a card is stored under) so they can be tested without
 * Obsidian. Nothing here runs unless the user starts the command.
 */

export type PickTarget = 'ja' | 'en';

export interface Pick {
	/** Exact fragment of the note the phrase comes from (usually Chinese). */
	source: string;
	/** How to say it in the target language. */
	target: string;
	/** Kana reading, Japanese only. */
	reading?: string;
	/** One line on why it is worth learning, in the interface language. */
	why: string;
	/** Up to two other natural ways to say it. */
	alts?: string[];
	/** 0-based line in the note where the fragment was found; -1 if it could not be found. */
	line: number;
	/** The sentence around the fragment, kept on the card as context. */
	context: string;
}

/** Most characters sent in one request. About 4–6k tokens for Chinese; enough for a long diary entry. */
export const PICK_MAX_CHARS = 6000;
export const PICK_MAX_ITEMS = 12;

export interface PreparedText {
	text: string;
	/** 0-based first and last line of the note that were sent. */
	fromLine: number;
	toLine: number;
	/** True when the note was longer than the limit and only part of it was sent. */
	truncated: boolean;
}

/** Stands for a character that is not sent, so positions and line breaks stay those of the note. */
const HIDDEN = '\u0000';
const hide = (text: string) => HIDDEN.repeat(text.length);

const QUOTE = /^(?: {0,3}>[ \t]?)*/;
const LIST_MARK = /^(?:[-*+]|\d{1,9}[.)])(?:[ \t]{1,4}(?=\S)|[ \t]|$)/;

/** Columns of blank space before the text; a tab goes to the next multiple of four. */
function indentOf(line: string): number {
	let column = 0;
	for (const ch of line) {
		if (ch === '\t') column += 4 - (column % 4);
		else if (ch === ' ') column++;
		else break;
	}
	return column;
}

/** The line without its first `depth` quote marks; null when it has fewer. */
function unquote(line: string, depth: number): string | null {
	for (let n = 0; n < depth; n++) {
		const mark = line.match(/^ {0,3}>[ \t]?/);
		if (!mark) return null;
		line = line.slice(mark[0].length);
	}
	return line;
}

/** Where links and tags point to: also gone when a selection starts or ends in the middle of one. */
function hideTargets(line: string): string {
	return line
		.replace(/^(\s*(?:>\s*)*)(\[(?!\^)[^\]]+\]:\s.*)$/, (_, lead: string, rest: string) => lead + hide(rest))
		.replace(/(\]\()(<[^>]*>|(?:\\.|[^()\\]|\([^()]*\))*)(?=\))/g, (_, open: string, target: string) => open + hide(target))
		.replace(/(\[\[)([^\]|]+)(?=\|)/g, (_, open: string, target: string) => open + hide(target))
		.replace(/(\[\[)([^\]|#]*\/)/g, (_, open: string, folder: string) => open + hide(folder))
		.replace(/(\[\[[^\]|#]+)(#[^\]|]*)(?=\]\])/g, (_, name: string, heading: string) => name + hide(heading))
		.replace(/https?:\/\/\S+|<[^>]+>/g, hide);
}

/**
 * The note with everything that is never sent blanked out: frontmatter, code blocks (fenced, also inside quotes and
 * lists, and indented), link targets and comments (`%% %%` and `<!-- -->`, wherever they start and end). A comment that is never
 * closed hides the rest, as it does in Obsidian. Same length and line breaks as the note.
 */
function hideUnsent(note: string): string {
	const lines = note.split('\n');
	let i = 0;
	if (lines[0]?.trim() === '---') {
		const end = lines.findIndex((line, n) => n > 0 && /^(?:---|\.\.\.)\s*$/.test(line));
		for (; i <= end; i++) lines[i] = hide(lines[i]);
	}
	let fence: { mark: string; depth: number; column: number } | null = null;
	let closes = '';
	let depth = 0;
	let blank = true; // an indented line is code only after a blank line (or more code)
	const lists: number[][] = [[]]; // per quote depth: where the text of each open list item starts
	for (; i < lines.length; i++) {
		const line = lines[i];
		if (fence) {
			// The block ends at its closing fence, or where the quote or list item it is in ends.
			const inner = unquote(line, fence.depth);
			if (inner !== null && (!inner.trim() || indentOf(inner) >= fence.column)) {
				lines[i] = hide(line);
				const text = inner.trim();
				if (text.length >= fence.mark.length && text === fence.mark[0].repeat(text.length) && indentOf(inner) <= fence.column + 3) fence = null;
				blank = true;
				continue;
			}
			fence = null;
		}
		if (!closes) {
			const quote = line.match(QUOTE)![0];
			const now = quote.split('>').length - 1;
			if (now > depth) blank = true;
			depth = now;
			lists.length = depth + 1;
			let list = (lists[depth] ??= []);
			const body = line.slice(quote.length);
			if (!body.trim()) {
				blank = true;
				continue;
			}
			let column = indentOf(body);
			let rest = body.trimStart();
			if (blank || LIST_MARK.test(rest)) while (list.length && list[list.length - 1] > column) list.pop();
			const inside = list[list.length - 1] ?? 0;
			if (blank && column >= inside + 4) {
				lines[i] = hide(line);
				continue;
			}
			blank = false;
			if (/^([-*_])(?:\s*\1){2,}\s*$/.test(rest)) list = lists[depth] = [];
			else {
				for (let mark = rest.match(LIST_MARK); mark; mark = rest.match(LIST_MARK)) {
					column += mark[0].length;
					list.push(column);
					rest = rest.slice(mark[0].length);
				}
			}
			const open = rest.replace(/^(?:>\s?)+/, '').match(/^\s*(?:(`{3,})[^`]*$|(~{3,}))/);
			if (open) {
				fence = { mark: open[1] ?? open[2], depth, column: list[list.length - 1] ?? 0 };
				lines[i] = hide(line);
				continue;
			}
		}
		blank = false;
		let out = '';
		for (let at = 0; at < line.length;) {
			if (closes) {
				const end = line.indexOf(closes, at);
				const stop = end < 0 ? line.length : end + closes.length;
				out += hide(line.slice(at, stop));
				at = stop;
				if (end >= 0) closes = '';
				continue;
			}
			// A code span shows its text as it is, `%%` too.
			const next = line.slice(at).match(/%%|<!--|`+/);
			if (!next) {
				out += line.slice(at);
				break;
			}
			const from = at + next.index!;
			out += line.slice(at, from);
			at = from;
			if (next[0].startsWith('`')) {
				const run = next[0].length;
				const span = [...line.slice(from + run).matchAll(/`+/g)].find((m) => m[0].length === run);
				const stop = from + run + (span ? span.index + run : 0);
				out += line.slice(from, stop);
				at = stop;
				continue;
			}
			closes = next[0] === '%%' ? '%%' : '-->';
			out += hide(next[0]);
			at = from + next[0].length;
		}
		lines[i] = hideTargets(out);
	}
	return lines.join('\n');
}

/** One line of hideUnsent's result as it is read and sent. */
function visibleText(line: string): string {
	if (!line.includes(HIDDEN)) return cleanLine(line);
	return cleanLine(line.split(HIDDEN).map((part) => part.trim()).filter(Boolean).join(' '));
}

/** The sentence around the word at `from`, with the same things left out; '' when the word itself is in a part left out. */
export function sentenceInNote(note: string, from: number, length: number): string {
	const shown = hideUnsent(note);
	if (shown.slice(from, from + length).includes(HIDDEN)) return '';
	const start = shown.lastIndexOf('\n', from - 1) + 1;
	const end = shown.indexOf('\n', from);
	const line = shown.slice(start, end < 0 ? undefined : end);
	// No lookbehind: WebKit before iOS 16.4 does not support it.
	let at = start;
	let sentence = '';
	for (const part of line.match(/[^.!?。！？]*[.!?。！？]*/g) ?? []) {
		if (at < from + length && at + part.length > from) sentence += part;
		at += part.length;
	}
	return visibleText(sentence);
}

/**
 * What is sent: the selection if there is one, otherwise the note, in both cases without frontmatter, code blocks,
 * comments, embeds and link targets. A text over the limit is cut at paragraph boundaries, starting from the
 * paragraph the cursor is in, so a long note is read where the user is reading. `selectionFrom` is where the
 * selection starts in the note, so a selection inside a comment is known to be one.
 */
export function prepareNoteText(note: string, opts: { selection?: string; selectionFrom?: number; cursorLine?: number; maxChars?: number } = {}): PreparedText {
	const max = opts.maxChars ?? PICK_MAX_CHARS;
	let shown = hideUnsent(note);
	let firstLine = 0;
	const selected = opts.selection ?? '';
	if (selected) {
		const from = opts.selectionFrom ?? note.indexOf(selected);
		const found = from >= 0 && note.startsWith(selected, from);
		shown = found ? shown.slice(from, from + selected.length) : hideUnsent(selected);
		if (found) firstLine = note.slice(0, from).split('\n').length - 1;
	}

	// Paragraphs of lines that carry prose; a line keeps its number in the note.
	interface Para { rows: { line: number; text: string }[]; to: number }
	const paras: Para[] = [];
	let rows: Para['rows'] = [];
	const flush = (to: number) => {
		if (rows.length) paras.push({ rows, to });
		rows = [];
	};
	const lines = shown.split('\n');
	lines.forEach((line, n) => {
		if (!line.split(HIDDEN).join('').trim()) return flush(firstLine + n - 1);
		const text = visibleText(line);
		if (text) rows.push({ line: firstLine + n, text });
	});
	flush(firstLine + lines.length - 1);
	if (paras.length === 0) return { text: '', fromLine: firstLine, toLine: firstLine, truncated: false };

	const textOf = (p: Para) => p.rows.map((row) => row.text).join('\n');
	const total = paras.reduce((sum, p) => sum + textOf(p).length + 2, 0) - 2;
	let first = 0;
	if (!selected && total > max && opts.cursorLine !== undefined) {
		const at = paras.findIndex((p) => p.to >= opts.cursorLine!);
		first = at >= 0 ? at : 0;
	}
	if (textOf(paras[first]).length > max) {
		// The paragraph alone is over the limit: a piece of it is all that is sent.
		const text = cutAt(textOf(paras[first]), max);
		const { rows: cut } = paras[first];
		return { text, fromLine: cut[0].line, toLine: cut[text.trimEnd().split('\n').length - 1].line, truncated: true };
	}
	const chosen = [paras[first]];
	let used = textOf(paras[first]).length;
	const fits = (p: Para) => used + textOf(p).length + 2 <= max;
	const take = (p: Para) => { used += textOf(p).length + 2; return p; };
	for (let n = first + 1; n < paras.length && fits(paras[n]); n++) chosen.push(take(paras[n]));
	// Room left after the end of the note: take paragraphs before the cursor too.
	for (let n = first - 1; n >= 0 && fits(paras[n]); n--) chosen.unshift(take(paras[n]));
	const lastRows = chosen[chosen.length - 1].rows;
	return {
		text: chosen.map(textOf).join('\n\n'),
		fromLine: chosen[0].rows[0].line,
		toLine: lastRows[lastRows.length - 1].line,
		truncated: chosen.length < paras.length,
	};
}

/** Inline syntax that is not prose: embeds, link targets, URLs, tags, HTML, list and heading marks. */
/** A note line as you read it: list marks, links, bold and tags gone. */
export function cleanLine(line: string): string {
	return line
		.replace(/!\[\[[^\]]*\]\]/g, '')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
		.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
		.replace(/\[\[([^\]]+)\]\]/g, '$1')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/https?:\/\/\S+/g, '')
		.replace(/<[^>]+>/g, '')
		// Line marks can stack ("> 3. **x**" is a numbered item inside a quote): strip them all.
		.replace(/^(?:\s*(?:#{1,6}\s+|[-*+]\s+\[.\]\s+|[-*+]\s+|\d+\.\s+|>\s*(?:\[![^\]]*\][+-]?\s*)?))+/, '')
		.replace(/(^|\s)#[^\s#]+/g, '$1')
		.replace(/[*_~=`]{1,3}([^*_~=`]+)[*_~=`]{1,3}/g, '$1')
		.trim();
}

function cutAt(text: string, max: number): string {
	const slice = text.slice(0, max);
	const end = Math.max(slice.lastIndexOf('。'), slice.lastIndexOf('\n'), slice.lastIndexOf('. '), slice.lastIndexOf('！'), slice.lastIndexOf('？'));
	return end > max * 0.6 ? slice.slice(0, end + 1) : slice;
}

const NAMES: Record<PickTarget, string> = { ja: 'Japanese', en: 'English' };

/** System and user prompt. `known` are entries already in the word list that occur in this text. */
export function buildPickPrompt(text: string, target: PickTarget, known: string[] = [], explainIn: 'zh' | 'en' = 'zh'): { system: string; user: string } {
	const lang = NAMES[target];
	const level = target === 'ja' ? 'JLPT N1 (advanced)' : 'upper-intermediate to advanced (CEFR B2–C1)';
	const why = explainIn === 'zh' ? 'Simplified Chinese' : 'English';
	const system = [
		`You help an advanced learner learn to SAY things in ${lang}, starting from their own notes.`,
		'Reply with strict JSON only, no code fences, no text before or after.',
	].join(' ');
	const rules = [
		`Pick 5–8 expressions (at most ${PICK_MAX_ITEMS} for a long note) that this learner would want to say in ${lang} in real life: work, research, job hunting, daily life. Fewer is fine for a short note; never pad.`,
		`The learner's level is ${level}. Skip anything a beginner already knows (greetings, numbers, basic verbs like 吃/去/是, words that are the same in ${lang}).`,
		'Prefer collocations, set phrases and whole short sentences (verb + object, adjective + noun, a natural clause) over isolated rare words. A single word only if it is common in adult life and hard to guess.',
		`Favour expressions a learner would get wrong by translating word for word from the note's language (a different verb, particle or collocation in ${lang}); skip ones whose ${lang} is a transparent literal translation.`,
		'Spread the picks over the whole text; do not take two from the same clause.',
		`"source" must be copied EXACTLY, character for character, from the note (2–40 characters). Do not paraphrase it. If the note already contains ${lang}, you may pick a fragment written in another language only.`,
		`"target" is what a native speaker would naturally say or write in that situation, not a word-for-word translation. Keep the register of the note: plain form for a diary or personal notes (Japanese: no です/ます), polite only when the note itself is polite or addresses someone. Forms, procedures and institutions take their official name.`,
		target === 'ja' ? '"reading" is the full reading of "target" in hiragana (katakana words stay katakana).' : 'Leave "reading" empty.',
		`"why" is one short line in ${why} (under 30 characters for Chinese, 12 words for English): preferably the word-for-word trap (what a learner would wrongly say), otherwise when it is useful. Only call a literal version wrong if it really is wrong; do not invent rules.`,
		`"alts" lists 0–2 other equally natural ways to say it in ${lang}; leave it empty when there is one clear way.`,
		known.length ? `Do not pick these; the learner already saved them: ${known.slice(0, 80).map((k) => JSON.stringify(k)).join(', ')}.` : '',
		'Do not pick personal names, places, numbers, URLs or anything that only makes sense inside this note.',
	].filter(Boolean);
	const user = [
		...rules.map((r, n) => `${n + 1}. ${r}`),
		'',
		'Return: {"items":[{"source":"…","target":"…","reading":"…","why":"…","alts":["…"]}]}',
		'',
		'Note:',
		'"""',
		text,
		'"""',
	].join('\n');
	return { system, user };
}

/**
 * True when the text is already written in the target language (kana for Japanese, Latin letters for
 * English make up most of it), so there is nothing to translate and nothing needs to be sent.
 */
export function mostlyIn(text: string, target: PickTarget): boolean {
	const kana = (text.match(/[\u3040-\u30ff]/g) ?? []).length;
	const han = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
	const latin = (text.match(/[a-z]/gi) ?? []).length;
	if (target === 'ja') return kana > 0 && kana >= (kana + han) * 0.25;
	return latin > (kana + han) * 3 && latin > 40;
}

/** Lowercase, no spaces or punctuation: how two phrases are compared. */
export function normalizePhrase(text: string): string {
	return text.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

const HAS_JA = /[぀-ヿ一-鿿]/;
const HAS_LATIN = /[a-z]/i;

/** First JSON value in a reply: tolerates code fences and a sentence before it. */
function firstJson(raw: string): unknown {
	const text = raw.replace(/```(?:json)?\s*([\s\S]*?)\s*```/g, '$1').trim();
	try {
		return JSON.parse(text);
	} catch {
		const open = text.search(/[[{]/);
		if (open < 0) return null;
		const close = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
		try {
			return JSON.parse(text.slice(open, close + 1));
		} catch {
			return null;
		}
	}
}

/**
 * Reads the model's reply into picks: drops entries with missing fields, in the wrong language,
 * already in the word list or repeated, finds each fragment in the note, and keeps at most 12.
 * Returns null when the reply is not JSON at all (so the caller can say so instead of "nothing found").
 */
export function parsePicks(raw: string, opts: { target: PickTarget; note: string; known?: Iterable<string> }): Pick[] | null {
	const data = firstJson(raw);
	if (data === null || typeof data !== 'object') return null;
	const list: unknown[] = Array.isArray(data) ? data : Array.isArray((data as { items?: unknown }).items) ? (data as { items: unknown[] }).items : [];
	const known = new Set([...(opts.known ?? [])].map(normalizePhrase).filter(Boolean));
	const seen = new Set<string>();
	const picks: Pick[] = [];
	for (const entry of list) {
		if (!entry || typeof entry !== 'object') continue;
		const e = entry as Record<string, unknown>;
		const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
		const source = str(e.source);
		const target = str(e.target);
		if (!source || !target || source.length > 80 || target.length > 120) continue;
		if (opts.target === 'ja' ? !HAS_JA.test(target) : !HAS_LATIN.test(target)) continue;
		const nt = normalizePhrase(target);
		const ns = normalizePhrase(source);
		if (!nt || nt === ns) continue;
		if (known.has(nt) || known.has(ns) || seen.has(nt)) continue;
		seen.add(nt);
		const reading = opts.target === 'ja' ? str(e.reading).replace(/[a-z]/gi, '') : '';
		const where = locateSource(opts.note, source);
		const alts = (Array.isArray(e.alts) ? e.alts : []).map(str).filter((a) => a && normalizePhrase(a) !== nt).slice(0, 2);
		picks.push({ source, target, reading: reading && reading !== target ? reading : undefined, why: str(e.why), alts: alts.length ? alts : undefined, line: where.line, context: where.context });
		if (picks.length >= PICK_MAX_ITEMS) break;
	}
	return picks;
}

/**
 * Where a fragment is in the note: exact match first, then ignoring spaces and markup.
 * The context is the sentence around it, cut to a readable length.
 */
export function locateSource(note: string, source: string): { line: number; context: string } {
	// The model saw the text without comments and marks; look for its words in the same text.
	const lines = hideUnsent(note).split('\n').map(visibleText);
	let line = lines.findIndex((l) => l.includes(source));
	if (line < 0) {
		const want = normalizePhrase(source);
		if (want) line = lines.findIndex((l) => normalizePhrase(l).includes(want));
	}
	if (line < 0) return { line: -1, context: '' };
	return { line, context: sentenceAround(lines[line], source) };
}

function sentenceAround(text: string, source: string): string {
	const at = text.indexOf(source);
	if (text.length <= 90 || at < 0) return text.length <= 140 ? text : text.slice(0, 140) + '…';
	const before = text.slice(0, at);
	const after = text.slice(at + source.length);
	const startCut = Math.max(before.lastIndexOf('。'), before.lastIndexOf('！'), before.lastIndexOf('？'), before.lastIndexOf('. '));
	const endRel = after.search(/[。！？]|\. /);
	const start = startCut >= 0 ? startCut + 1 : Math.max(0, at - 40);
	const end = endRel >= 0 ? at + source.length + endRel + 1 : Math.min(text.length, at + source.length + 40);
	return (start > 0 && startCut < 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length && endRel < 0 ? '…' : '');
}

/** Words already in the list that also occur in the text: the only ones worth telling the model to skip. */
export function knownInText(text: string, entries: string[]): string[] {
	const out = new Set<string>();
	for (const entry of entries) {
		const e = entry.trim();
		if (e.length >= 2 && text.includes(e)) out.add(e);
	}
	return [...out];
}

/**
 * Key for a saying card. It shares the word list with ordinary cards, so it goes under the same base
 * key as a separate meaning ("key#2") when an ordinary card already holds the base; a saying card
 * that is already there is reused, so adding the same phrase again merges.
 */
export function produceKey(store: Record<string, { direction?: string }>, base: string): string {
	const keys = Object.keys(store).filter((k) => k === base || k.replace(/#\d+$/, '') === base);
	const existing = keys.find((k) => store[k].direction === 'produce');
	if (existing) return existing;
	if (!(base in store)) return base;
	let n = 2;
	while (`${base}#${n}` in store) n++;
	return `${base}#${n}`;
}

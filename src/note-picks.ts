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

/**
 * What is sent: the selection if there is one, otherwise the note without frontmatter, code blocks,
 * comments, embeds and link targets. A note over the limit is cut at paragraph boundaries, starting
 * from the paragraph the cursor is in, so a long note is read where the user is reading.
 */
export function prepareNoteText(note: string, opts: { selection?: string; cursorLine?: number; maxChars?: number } = {}): PreparedText {
	const max = opts.maxChars ?? PICK_MAX_CHARS;
	const lines = note.split('\n');
	if (opts.selection?.trim()) {
		const sel = cleanLine(opts.selection.trim().replace(/\n{3,}/g, '\n\n'));
		const at = note.indexOf(opts.selection.trim());
		const fromLine = at >= 0 ? note.slice(0, at).split('\n').length - 1 : 0;
		const text = sel.length > max ? cutAt(sel, max) : sel;
		return { text, fromLine, toLine: fromLine + text.split('\n').length - 1, truncated: sel.length > max };
	}

	// Mark the lines that carry prose; everything else is left out but keeps its line number.
	const keep: boolean[] = lines.map(() => true);
	let i = 0;
	if (lines[0]?.trim() === '---') {
		const end = lines.findIndex((line, n) => n > 0 && line.trim() === '---');
		if (end > 0) for (; i <= end; i++) keep[i] = false;
	}
	let fence = '';
	let comment = false;
	for (; i < lines.length; i++) {
		const t = lines[i].trim();
		if (fence) {
			keep[i] = false;
			if (t.startsWith(fence)) fence = '';
			continue;
		}
		const open = t.match(/^(`{3,}|~{3,})/);
		if (open) { fence = open[1]; keep[i] = false; continue; }
		if (comment || t.startsWith('%%')) {
			keep[i] = false;
			const closes = t.length > 2 && t.endsWith('%%');
			comment = comment ? !t.endsWith('%%') : !closes;
			continue;
		}
	}

	// Paragraphs of kept lines.
	const paras: Array<{ from: number; to: number; text: string }> = [];
	let start = -1;
	const flush = (end: number) => {
		if (start < 0) return;
		const text = lines.slice(start, end + 1).filter((_, n) => keep[start + n]).map(cleanLine).filter(Boolean).join('\n');
		if (text) paras.push({ from: start, to: end, text });
		start = -1;
	};
	for (let n = 0; n < lines.length; n++) {
		if (!keep[n] || !lines[n].trim()) { flush(n - 1); continue; }
		if (start < 0) start = n;
	}
	flush(lines.length - 1);
	if (paras.length === 0) return { text: '', fromLine: 0, toLine: 0, truncated: false };

	const total = paras.reduce((sum, p) => sum + p.text.length + 2, 0);
	let first = 0;
	if (total > max && opts.cursorLine !== undefined) {
		const at = paras.findIndex((p) => p.to >= opts.cursorLine!);
		first = at >= 0 ? at : 0;
	}
	const chosen: typeof paras = [];
	let used = 0;
	let cut = false;
	for (let n = first; n < paras.length; n++) {
		const len = paras[n].text.length + 2;
		if (used + len > max) {
			if (chosen.length === 0) { chosen.push({ ...paras[n], text: cutAt(paras[n].text, max) }); cut = true; }
			break;
		}
		chosen.push(paras[n]);
		used += len;
	}
	// Room left after the end of the note: take paragraphs before the cursor too.
	for (let n = first - 1; n >= 0 && chosen.length < paras.length; n--) {
		const len = paras[n].text.length + 2;
		if (used + len > max) break;
		chosen.unshift(paras[n]);
		used += len;
	}
	const truncated = cut || chosen.length < paras.length;
	return {
		text: chosen.map((p) => p.text).join('\n\n'),
		fromLine: chosen[0].from,
		toLine: chosen[chosen.length - 1].to,
		truncated,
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
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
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
	const lines = note.split('\n');
	let line = lines.findIndex((l) => l.includes(source));
	if (line < 0) {
		const want = normalizePhrase(source);
		if (want) line = lines.findIndex((l) => normalizePhrase(l).includes(want));
	}
	if (line < 0) return { line: -1, context: '' };
	return { line, context: sentenceAround(cleanLine(lines[line]), source) };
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

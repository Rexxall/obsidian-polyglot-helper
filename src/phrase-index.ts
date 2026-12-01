/**
 * Saved phrases and words, looked at two ways: the ones a note gave you (the margin), and the
 * ones that answer "how do I say …" (reverse search). Pure functions over the word list, so the
 * side panel and the search modal share them and tests need no Obsidian.
 */
import type { EnglishVocabularyItem, JapaneseVocabularyItem } from './types';

export interface SavedEntry {
	kind: 'ja' | 'en';
	key: string;
	/** What you say: the Japanese or English. */
	foreign: string;
	reading: string;
	/** What you mean: the words from your note, or the meaning of a word you looked up. */
	native: string;
	/** A saying card (from Learn to say it) rather than a looked-up word. */
	produce: boolean;
	/** Basename of the note it was saved from, if it was. */
	note: string | null;
	/** The sentence it came from. */
	context: string;
	alts: string[];
	nextReview: number | undefined;
	mastered: boolean;
	item: JapaneseVocabularyItem | EnglishVocabularyItem;
}

/** "收自 [[笔记]] · 2026-12-01" → "笔记"; aliases and headings are dropped. */
export function noteOf(notes?: string): string | null {
	const line = (notes ?? '').split('\n').find((text) => text.trim().startsWith('收自'));
	const m = line?.match(/\[\[([^\]|#]+)/);
	return m ? m[1].trim() : null;
}

/** Old placeholder text some early entries carry instead of a sentence or meaning. */
const PLACEHOLDER = /^\(?\d+个不同场景\)?$|^用法$|^翻译结果$/;

function clean(text: string | undefined): string {
	const t = (text ?? '').trim();
	return PLACEHOLDER.test(t) ? '' : t;
}

export function collectEntries(ja: Record<string, JapaneseVocabularyItem> = {}, en: Record<string, EnglishVocabularyItem> = {}): SavedEntry[] {
	const out: SavedEntry[] = [];
	for (const [key, item] of Object.entries(ja)) {
		const produce = item.direction === 'produce';
		out.push({
			kind: 'ja',
			key,
			foreign: item.japaneseText,
			reading: (item.reading ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim(),
			native: clean(produce ? item.originalText || item.translation : item.translation),
			produce,
			note: noteOf(item.notes),
			context: clean(item.examples?.[0]),
			alts: item.alts ?? [],
			nextReview: item.nextReview,
			mastered: item.difficulty === 0,
			item,
		});
	}
	for (const [key, item] of Object.entries(en)) {
		out.push({
			kind: 'en',
			key,
			foreign: item.word,
			reading: '',
			native: clean(item.translation),
			produce: item.direction === 'produce',
			note: noteOf(item.notes),
			context: clean(item.examples?.[0]),
			alts: item.alts ?? [],
			nextReview: item.nextReview,
			mastered: item.difficulty === 0,
			item,
		});
	}
	return out;
}

/** What one note gave you: saying cards first, then words, each in the order they appear in the note. */
export function entriesForNote(entries: SavedEntry[], basename: string, noteText?: string): SavedEntry[] {
	const mine = entries.filter((e) => e.note === basename);
	const at = (e: SavedEntry) => {
		if (!noteText) return 0;
		const probe = (e.produce ? e.native : e.foreign) || e.context;
		const i = probe ? noteText.indexOf(probe) : -1;
		return i < 0 ? Number.MAX_SAFE_INTEGER : i;
	};
	return mine.sort((a, b) => Number(b.produce) - Number(a.produce) || at(a) - at(b));
}

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;

interface Query {
	q: string;
	/** Distinct characters, for scattered CJK matches; empty when that kind of match is off. */
	chars: string[];
}

function prepare(query: string): Query {
	const q = fold(query);
	return { q, chars: CJK.test(q) && q.length >= 2 ? [...new Set(q)] : [] };
}

function score(query: Query, t: string): number {
	const { q, chars } = query;
	if (!q || !t) return 0;
	if (t === q) return 1;
	if (t.startsWith(q)) return 0.95;
	if (t.includes(q)) return 0.9;
	if (!chars.length) return 0;
	let hit = 0;
	for (const c of chars) if (t.includes(c)) hit++;
	const share = hit / chars.length;
	return share >= 0.75 ? 0.5 + 0.3 * share : 0;
}

/**
 * How well a query matches one text, 0 to 1. Whole-substring matches win; for Chinese and
 * Japanese, enough of the query's characters in any order also count, so 告别过去 finds
 * 完成与过去的告别.
 */
export function matchScore(query: string, text: string): number {
	return score(prepare(query), fold(text));
}

/** Folded text of an entry's fields, made once per entry. */
const folded = new WeakMap<SavedEntry, { native: string; foreign: string; reading: string; alts: string[]; context: string }>();
function foldedOf(e: SavedEntry) {
	let f = folded.get(e);
	if (!f) {
		f = { native: fold(e.native), foreign: fold(e.foreign), reading: fold(e.reading), alts: e.alts.map(fold), context: fold(e.context) };
		folded.set(e, f);
	}
	return f;
}

/** Reverse search over everything saved: your own words first, then the foreign side and its reading. */
export function searchEntries(entries: SavedEntry[], query: string, limit = 30): SavedEntry[] {
	const q = prepare(query);
	if (!q.q) return [];
	const scored: { e: SavedEntry; s: number }[] = [];
	for (const e of entries) {
		const f = foldedOf(e);
		let s = Math.max(score(q, f.native), score(q, f.foreign) * 0.98, score(q, f.reading) * 0.9);
		// The source sentence only counts as a whole phrase: scattered characters in a long sentence match too much.
		const inContext = score(q, f.context);
		if (inContext >= 0.9) s = Math.max(s, inContext * 0.6);
		for (const a of f.alts) s = Math.max(s, score(q, a) * 0.85);
		if (s > 0) scored.push({ e, s: s + (e.produce ? 0.01 : 0) });
	}
	return scored.sort((a, b) => b.s - a.s || a.e.foreign.length - b.e.foreign.length).slice(0, limit).map((x) => x.e);
}

/** When it comes back: due now, in some days, or settled. */
export function dueState(e: SavedEntry, now = Date.now()): { kind: 'due' } | { kind: 'later'; days: number } | { kind: 'mastered' } {
	if (e.mastered) return { kind: 'mastered' };
	if (!e.nextReview || e.nextReview <= now) return { kind: 'due' };
	return { kind: 'later', days: Math.max(1, Math.ceil((e.nextReview - now) / 86_400_000)) };
}

/** One piece of a phrase for display: text, with its reading when the text is kanji. */
export interface RubyPart {
	t: string;
	r?: string;
}

const KANJI = /[㐀-鿿豈-﫿々〆ヶ]/;
const toHiragana = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Put a whole-phrase reading over the kanji only: 結論を先に / けつろんをさきに → 結論(けつろん)を先(さき)に.
 * Kana in the phrase must appear in the reading as written (katakana and hiragana count as the same);
 * anything that will not line up returns null, and the caller shows the phrase without readings.
 */
export function rubyParts(text: string, reading: string): RubyPart[] | null {
	if (!text || !reading || !KANJI.test(text)) return null;
	const runs: { t: string; kanji: boolean }[] = [];
	for (const ch of text) {
		const kanji = KANJI.test(ch);
		const last = runs[runs.length - 1];
		if (last && last.kanji === kanji) last.t += ch;
		else runs.push({ t: ch, kanji });
	}
	const pattern = runs.map((run) => (run.kanji ? '(.+?)' : escapeRe(toHiragana(run.t).replace(/\s+/g, '')))).join('');
	const m = new RegExp(`^${pattern}$`, 'u').exec(toHiragana(reading).replace(/\s+/g, ''));
	if (!m) return null;
	let g = 1;
	return runs.map((run) => (run.kanji ? { t: run.t, r: m[g++] } : { t: run.t }));
}

/** The AI's groups, as entry keys; numbers that do not exist are dropped, duplicates keep the first group. */
export function parseGroups(raw: string, keys: string[]): { name: string; keys: string[] }[] | null {
	let data: unknown;
	try {
		data = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ''));
	} catch {
		return null;
	}
	const groups = (data as { groups?: unknown }).groups;
	if (!Array.isArray(groups)) return null;
	const used = new Set<string>();
	const out: { name: string; keys: string[] }[] = [];
	for (const raw of groups as unknown[]) {
		const g = (raw ?? {}) as { name?: unknown; items?: unknown };
		const name = typeof g.name === 'string' ? g.name.trim().slice(0, 16) : '';
		const nums: unknown[] = Array.isArray(g.items) ? (g.items as unknown[]) : [];
		const ks: string[] = [];
		for (const n of nums) {
			const k = typeof n === 'number' ? keys[n - 1] : undefined;
			if (k && !used.has(k)) {
				used.add(k);
				ks.push(k);
			}
		}
		if (name && ks.length) out.push({ name, keys: ks });
	}
	return out.length ? out : null;
}

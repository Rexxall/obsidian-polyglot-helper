import type { EnglishVocabularyItem, JapaneseVocabularyItem } from './types';
import { mergeVocabEntry } from './vocab-merge';
import { baseKey, nextSenseKey, senseKeys, stableId } from './vocab-senses';

/**
 * Import from the Language Learner plugin (guopenghui/obsidian-language-learner, 0.2.x).
 *
 * Language Learner keeps its word list only in IndexedDB (Dexie database "WordDB" by default, stores
 * `expressions` and `sentences`); its Markdown "word database" and "review database" files are optional
 * mirrors and drop the status and tags. This file turns those IndexedDB rows into Polyglot entries with
 * the same rules as adding a word by hand: the same meaning merges, a different meaning becomes the next
 * sense ("bank#2"), and running it twice adds nothing. Nothing here touches disk or Obsidian.
 */

/** A row of Language Learner's `expressions` store as IndexedDB returns it (Set and Map survive). */
export interface LlExpressionRow {
	expression?: string;
	meaning?: string;
	/** 0 ignored, 1 learning, 2 familiar, 3 known, 4 learned. */
	status?: number;
	t?: string;
	/** Seconds since 1970. */
	date?: number;
	notes?: string[];
	tags?: Iterable<string>;
	sentences?: Iterable<number>;
}

export interface LlSentenceRow {
	id?: number;
	text?: string;
	trans?: string;
	origin?: string;
}

export interface LlWord {
	expression: string;
	meaning: string;
	status: number;
	phrase: boolean;
	date: number;
	notes: string[];
	tags: string[];
	sentences: { text: string; trans: string; origin: string }[];
}

/** 'same': already in the word list with nothing new to add (importing it changes nothing). */
export type LlAction = 'add' | 'merge' | 'same' | 'sense' | 'skip';

export interface LlPlanItem {
	expression: string;
	meaning: string;
	lang: 'en' | 'ja';
	action: LlAction;
	/** The entry key the word lands in (empty for skipped words). */
	key: string;
	/** For 'sense': the meaning already in the word list that differs from Language Learner's. */
	existing?: string;
}

export interface LlImportResult {
	items: LlPlanItem[];
	added: number;
	merged: number;
	senses: number;
	skipped: number;
	/** Words already in the word list that importing would not change. */
	same: number;
}

export const LL_PLUGIN_ID = 'obsidian-language-learner';
export const LL_DEFAULT_DB = 'WordDB';
export const LL_SOURCE_LINE = '收自 Language Learner';

const JAPANESE = /[぀-ヿ㐀-鿿]/;
const DAY = 86_400_000;

/** Status → [difficulty, days until the first review]. Learned words are not shown again for a month. */
const STATUS_SCHEDULE: Record<number, [number, number]> = {
	1: [3, 0],
	2: [2, 1],
	3: [1, 7],
	4: [0, 30],
};

function list<T>(value: Iterable<T> | undefined | null): T[] {
	if (!value) return [];
	if (typeof value === 'string') return [value];
	try {
		return [...value];
	} catch {
		return [];
	}
}

/** Joins the two stores into one word list; sentence ids that point nowhere are dropped. */
export function toLlWords(expressions: LlExpressionRow[], sentences: LlSentenceRow[]): LlWord[] {
	const byId = new Map<number, LlSentenceRow>();
	for (const row of sentences) if (typeof row?.id === 'number') byId.set(row.id, row);
	const words: LlWord[] = [];
	for (const row of expressions) {
		const expression = (row?.expression ?? '').trim();
		if (!expression) continue;
		words.push({
			expression,
			meaning: (row.meaning ?? '').trim(),
			status: Number(row.status) || 0,
			phrase: row.t === 'PHRASE',
			date: Number(row.date) || 0,
			notes: list(row.notes).map((note) => String(note).trim()).filter(Boolean),
			tags: list(row.tags).map((tag) => String(tag).trim()).filter(Boolean),
			sentences: list(row.sentences)
				.map((id) => byId.get(id))
				.filter((sen): sen is LlSentenceRow => !!sen?.text?.trim())
				.map((sen) => ({ text: (sen.text ?? '').trim(), trans: (sen.trans ?? '').trim(), origin: (sen.origin ?? '').trim() })),
		});
	}
	return words;
}

type Entry = EnglishVocabularyItem | JapaneseVocabularyItem;

/** Existing reading (not "produce") entries for this word. */
function candidates(store: Record<string, Entry>, lang: 'en' | 'ja', expression: string): string[] {
	if (lang === 'en') return senseKeys(store, expression).filter((key) => store[key].direction !== 'produce');
	return Object.keys(store).filter((key) => {
		const item = store[key] as JapaneseVocabularyItem;
		return item.japaneseText === expression && item.direction !== 'produce';
	});
}

function sameMeaning(a: string | undefined, b: string): boolean {
	const x = (a ?? '').replace(/\s+/g, ' ').trim();
	const y = b.replace(/\s+/g, ' ').trim();
	return !x || !y || x === y;
}

/**
 * Adds the words to the stores (in place) and says what happened to each. Ignored words (status 0)
 * are skipped. Use `planLlImport` for a preview that changes nothing.
 */
export function importLlWords(
	words: LlWord[],
	english: Record<string, EnglishVocabularyItem>,
	japanese: Record<string, JapaneseVocabularyItem>,
	now = Date.now(),
): LlImportResult {
	const result: LlImportResult = { items: [], added: 0, merged: 0, senses: 0, skipped: 0, same: 0 };
	for (const word of words) {
		const lang: 'en' | 'ja' = JAPANESE.test(word.expression) ? 'ja' : 'en';
		if (word.status <= 0 || !word.expression) {
			result.items.push({ expression: word.expression, meaning: word.meaning, lang, action: 'skip', key: '' });
			result.skipped++;
			continue;
		}
		const store = (lang === 'ja' ? japanese : english) as Record<string, Entry>;
		const notes = [LL_SOURCE_LINE, ...word.notes].join('\n');
		const examples = word.sentences.map((sen) => sen.text);
		const found = candidates(store, lang, word.expression);
		const same = found.find((key) => sameMeaning(store[key].translation, word.meaning));
		if (same) {
			const merged = mergeVocabEntry(store[same], { translation: word.meaning, notes, examples, tags: word.tags });
			const createdAt = word.date * 1000;
			if (createdAt > 0 && createdAt < (merged.createdAt || Infinity)) merged.createdAt = createdAt;
			if (JSON.stringify(merged) === JSON.stringify(store[same])) {
				result.items.push({ expression: word.expression, meaning: word.meaning, lang, action: 'same', key: same });
				result.same++;
				continue;
			}
			store[same] = merged;
			result.items.push({ expression: word.expression, meaning: word.meaning, lang, action: 'merge', key: same });
			result.merged++;
			continue;
		}
		const base = found.length ? baseKey(found[0]) : lang === 'ja' ? `${word.expression}_${word.expression}` : word.expression;
		const key = nextSenseKey(store, base);
		const createdAt = word.date > 0 ? word.date * 1000 : now;
		const [difficulty, days] = STATUS_SCHEDULE[word.status] ?? STATUS_SCHEDULE[1];
		const common = {
			id: stableId(lang, key, createdAt),
			translation: word.meaning,
			notes,
			examples: examples.slice(0, 5),
			tags: [...new Set(word.tags)],
			createdAt,
			reviewCount: 0,
			difficulty,
			reviewHistory: [],
			nextReview: now + days * DAY,
		};
		store[key] = lang === 'ja'
			? ({ ...common, originalText: word.expression, japaneseText: word.expression, reading: '' })
			: ({ ...common, word: word.expression });
		if (found.length) {
			result.items.push({ expression: word.expression, meaning: word.meaning, lang, action: 'sense', key, existing: store[found[0]].translation });
			result.senses++;
		} else {
			result.items.push({ expression: word.expression, meaning: word.meaning, lang, action: 'add', key });
			result.added++;
		}
	}
	return result;
}

/** The same as importLlWords on copies: what would happen, with the word list left as it is. */
export function planLlImport(
	words: LlWord[],
	english: Record<string, EnglishVocabularyItem>,
	japanese: Record<string, JapaneseVocabularyItem>,
	now = Date.now(),
): LlImportResult {
	return importLlWords(words, structuredClone(english), structuredClone(japanese), now);
}

/** True when Language Learner keeps its words on its own server ("use_server"), not in this device's IndexedDB. */
export function llUsesServer(dataJson: string | null | undefined): boolean {
	if (!dataJson) return false;
	try {
		return (JSON.parse(dataJson) as { use_server?: unknown }).use_server === true;
	} catch {
		return false;
	}
}

/** Language Learner's database name from its data.json text; the default when unset or unreadable. */
export function llDatabaseName(dataJson: string | null | undefined): string {
	if (!dataJson) return LL_DEFAULT_DB;
	try {
		const name = (JSON.parse(dataJson) as { db_name?: unknown }).db_name;
		return typeof name === 'string' && name.trim() ? name.trim() : LL_DEFAULT_DB;
	} catch {
		return LL_DEFAULT_DB;
	}
}

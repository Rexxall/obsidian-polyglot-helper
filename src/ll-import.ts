import type { EnglishVocabularyItem, JapaneseVocabularyItem } from './types';
import { mergeVocabEntry } from './vocab-merge';
import { baseKey, nextSenseKey, senseNumber, stableId } from './vocab-senses';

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

/** A word whose meaning differs from the one in the word list: fold it into that entry, or keep it as a new sense. */
export type LlConflictChoice = 'merge' | 'sense';

export interface LlPlanItem {
	/** Identifies the word across previews, for per-word choices. */
	id: string;
	expression: string;
	meaning: string;
	lang: 'en' | 'ja';
	action: LlAction;
	/** The entry key the word lands in (empty for skipped words). */
	key: string;
	/** The meaning differs from the entry in the word list; `action` says what the choice did with it. */
	conflict?: boolean;
	/** For conflicts: the meaning already in the word list. */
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
	/** Keys of entries the import added, and of entries it changed (their old versions are in the backup). */
	touched: { en: { added: string[]; changed: string[] }; ja: { added: string[]; changed: string[] } };
}

export interface LlImportOptions {
	/** What to do with every conflict that has no choice of its own. Default 'merge', like adding a word by hand. */
	conflict?: LlConflictChoice;
	/** Per-word choices, by plan item id. */
	choices?: Record<string, LlConflictChoice>;
}

export const LL_PLUGIN_ID = 'obsidian-language-learner';
export const LL_DEFAULT_DB = 'WordDB';
export const LL_SOURCE_LINE = '收自 Language Learner';
/** Notes line that keeps Language Learner's meaning when it is folded into an entry with a different one. */
export const LL_MEANING_PREFIX = 'Language Learner: ';
export const LL_BACKUP_PREFIX = 'word-list-before-ll-import-';

const JAPANESE = /[぀-ヿ㐀-鿿]/;
const DAY = 86_400_000;
const MAX_EXAMPLES = 5;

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

/**
 * What decides "the same meaning": full and half width alike (NFKC), case, spaces and punctuation ignored,
 * so "n. 银行", "n.银行" and "ｎ．银行" are one meaning.
 */
export function meaningKey(text: string | undefined | null): string {
	// Punctuation and decorative symbols do not change a meaning; math signs do ("x > 0" is not "x < 0", "C++" is not "C").
	return (text ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{Sk}\p{So}\p{Sc}]+/gu, '');
}

/** What decides "the same word": width, case and runs of spaces ignored ("Bank" is "bank"). */
function headKey(text: string | undefined | null): string {
	return (text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function langOf(expression: string): 'en' | 'ja' {
	return JAPANESE.test(expression) ? 'ja' : 'en';
}

export function llItemId(word: Pick<LlWord, 'expression' | 'meaning'>): string {
	return `${langOf(word.expression)}|${headKey(word.expression)}|${meaningKey(word.meaning)}`;
}

/** The headword an entry is matched by. */
function entryHead(store: Record<string, Entry>, lang: 'en' | 'ja', key: string): string {
	// The word the card shows: a renamed English card is found by its new word, not its old key.
	return lang === 'en' ? headKey((store[key] as EnglishVocabularyItem).word || baseKey(key)) : headKey((store[key] as JapaneseVocabularyItem).japaneseText);
}

/** Entry keys by headword, built once per import so a big word list is not scanned for every word. */
function headIndex(store: Record<string, Entry>, lang: 'en' | 'ja'): Map<string, string[]> {
	const index = new Map<string, string[]>();
	for (const key of Object.keys(store)) {
		const head = entryHead(store, lang, key);
		const keys = index.get(head);
		if (keys) keys.push(key);
		else index.set(head, [key]);
	}
	return index;
}

/** Existing reading (not "produce") entries for this word, first sense first. */
function candidates(store: Record<string, Entry>, index: Map<string, string[]>, expression: string): string[] {
	return (index.get(headKey(expression)) ?? [])
		.filter((key) => key in store && store[key].direction !== 'produce')
		.sort((a, b) => senseNumber(a) - senseNumber(b) || Number(baseKey(b) === expression) - Number(baseKey(a) === expression));
}

/** Meanings imported into an entry (hidden field, or the notes line of a folded-in meaning), so an entry the user edited later is still found on the next import. */
function importedMeanings(item: Entry): string[] {
	const lines = (item.notes ?? '')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.startsWith(LL_MEANING_PREFIX))
		.map((line) => line.slice(LL_MEANING_PREFIX.length));
	return item.importedMeaning ? [item.importedMeaning, ...lines] : lines;
}

function provenanceLine(meaning: string): string {
	return `${LL_MEANING_PREFIX}${meaning}`;
}

/** Merge for an import: like adding by hand, except the user's own examples are never pushed out. */
function mergeImported<T extends Entry>(existing: T, incoming: { translation: string; notes: string; examples: string[]; tags: string[] }): T {
	const merged = mergeVocabEntry(existing, incoming);
	const own = [...(existing.examples ?? [])];
	const fresh = merged.examples?.filter((example) => !own.includes(example)) ?? [];
	merged.examples = [...fresh.slice(0, Math.max(0, MAX_EXAMPLES - own.length)), ...own];
	return merged;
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
	options: LlImportOptions = {},
): LlImportResult {
	const result: LlImportResult = {
		items: [], added: 0, merged: 0, senses: 0, skipped: 0, same: 0,
		touched: { en: { added: [], changed: [] }, ja: { added: [], changed: [] } },
	};
	const indexes: { en?: Map<string, string[]>; ja?: Map<string, string[]> } = {};
	for (const word of words) {
		const lang = langOf(word.expression);
		const id = llItemId(word);
		if (word.status <= 0 || !word.expression) {
			result.items.push({ id, expression: word.expression, meaning: word.meaning, lang, action: 'skip', key: '' });
			result.skipped++;
			continue;
		}
		const store = (lang === 'ja' ? japanese : english) as Record<string, Entry>;
		const touched = result.touched[lang];
		const examples = word.sentences.map((sen) => sen.text);
		const index = (indexes[lang] ??= headIndex(store, lang));
		const found = candidates(store, index, word.expression);
		const incoming = meaningKey(word.meaning);
		// An entry this meaning was imported into before (even if the user edited it since), then one with the same meaning.
		const target =
			found.find((key) => importedMeanings(store[key]).some((meaning) => meaningKey(meaning) === incoming)) ??
			found.find((key) => !incoming || !meaningKey(store[key].translation) || meaningKey(store[key].translation) === incoming);
		const conflict = !target && found.length > 0;
		const choice = conflict ? (options.choices?.[id] ?? options.conflict ?? 'merge') : undefined;
		const into = target ?? (choice === 'merge' ? found[0] : undefined);
		if (into) {
			const existing = store[into];
			const lines = [LL_SOURCE_LINE, ...word.notes];
			// Language Learner's meaning is kept on the entry when it differs, and marks where it went for the next import.
			if (incoming && meaningKey(existing.translation) !== incoming && !importedMeanings(existing).some((meaning) => meaningKey(meaning) === incoming)) {
				lines.push(provenanceLine(word.meaning));
			}
			const merged = mergeImported(existing, { translation: word.meaning, notes: lines.join('\n'), examples, tags: word.tags });
			const createdAt = word.date * 1000;
			if (createdAt > 0 && createdAt < (merged.createdAt || Infinity)) merged.createdAt = createdAt;
			const base = { id, expression: word.expression, meaning: word.meaning, lang, key: into, ...(conflict ? { conflict, existing: existing.translation } : {}) };
			if (JSON.stringify(merged) === JSON.stringify(existing)) {
				result.items.push({ ...base, action: 'same' });
				result.same++;
				continue;
			}
			if (incoming && !merged.importedMeaning) merged.importedMeaning = word.meaning;
			store[into] = merged;
			if (!touched.added.includes(into) && !touched.changed.includes(into)) touched.changed.push(into);
			result.items.push({ ...base, action: 'merge' });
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
			notes: [LL_SOURCE_LINE, ...word.notes].join('\n'),
			examples: examples.slice(0, MAX_EXAMPLES),
			tags: [...new Set(word.tags)],
			createdAt,
			reviewCount: 0,
			difficulty,
			reviewHistory: [],
			nextReview: now + days * DAY,
			...(word.meaning ? { importedMeaning: word.meaning } : {}),
		};
		store[key] = lang === 'ja'
			? ({ ...common, originalText: word.expression, japaneseText: word.expression, reading: '' })
			: ({ ...common, word: word.expression });
		touched.added.push(key);
		const head = entryHead(store, lang, key);
		index.set(head, [...(index.get(head) ?? []), key]);
		if (found.length) {
			result.items.push({ id, expression: word.expression, meaning: word.meaning, lang, action: 'sense', key, conflict: true, existing: store[found[0]].translation });
			result.senses++;
		} else {
			result.items.push({ id, expression: word.expression, meaning: word.meaning, lang, action: 'add', key });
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
	options: LlImportOptions = {},
): LlImportResult {
	return importLlWords(words, structuredClone(english), structuredClone(japanese), now, options);
}

/** Words the import would add or change; 0 means there is nothing to import. */
export function llIncoming(result: Pick<LlImportResult, 'added' | 'merged' | 'senses'>): number {
	return result.added + result.merged + result.senses;
}

export interface LlBackup {
	englishVocabItems: Record<string, EnglishVocabularyItem>;
	japaneseVocabItems: Record<string, JapaneseVocabularyItem>;
	/** What the import added and changed, so undo puts back exactly those entries. */
	imported?: LlImportResult['touched'];
	/** The fields as the import wrote them, per entry, so undo leaves alone what was edited since. */
	wrote?: { en: Record<string, Record<string, unknown>>; ja: Record<string, Record<string, unknown>> };
	/** Set once the import was undone. */
	undoneAt?: number;
}

/**
 * Runs the import against the stores. Planned on copies first, so nothing (not even a backup) is touched when there
 * is nothing to import, and the backup is written before the live lists change: a failed backup leaves them as they
 * were. Then the planned entries go into the live lists in one step; if an entry the import touches changed while
 * the backup was written, nothing is applied and the import asks to be run again.
 */
export async function applyLlImport(
	words: LlWord[],
	english: Record<string, EnglishVocabularyItem>,
	japanese: Record<string, JapaneseVocabularyItem>,
	writeBackup: (backup: LlBackup) => Promise<void>,
	now = Date.now(),
	options: LlImportOptions = {},
): Promise<LlImportResult & { backup?: LlBackup }> {
	const before = { en: structuredClone(english), ja: structuredClone(japanese) };
	const after = { en: structuredClone(english), ja: structuredClone(japanese) };
	const result = importLlWords(words, after.en, after.ja, now, options);
	if (!llIncoming(result)) return result;
	const backup: LlBackup = { englishVocabItems: before.en, japaneseVocabItems: before.ja, imported: result.touched, wrote: wroteFields(result.touched, after.en, after.ja) };
	await writeBackup(backup);
	const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
	const lists = [[english, before.en, after.en, result.touched.en], [japanese, before.ja, after.ja, result.touched.ja]] as const;
	for (const [live, was, , touched] of lists) {
		for (const key of [...touched.added, ...touched.changed]) {
			if (!same((live as Record<string, Entry>)[key], (was as Record<string, Entry>)[key])) throw new LlImportConflict();
		}
	}
	for (const [live, , planned, touched] of lists) {
		for (const key of [...touched.added, ...touched.changed]) (live as Record<string, Entry>)[key] = (planned as Record<string, Entry>)[key];
	}
	return { ...result, backup };
}

/** A word the import touches changed while its backup was written; nothing was imported. */
export class LlImportConflict extends Error {
	constructor() {
		super('The word list changed while importing. Nothing was imported; run the import again.');
	}
}

/** The fields an import writes, as it wrote them, for every entry it added or changed. */
function wroteFields(touched: LlImportResult['touched'], english: Record<string, Entry>, japanese: Record<string, Entry>): NonNullable<LlBackup['wrote']> {
	// The card's id says which card it is; for a card the import added, its word and review state too, so a card
	// renamed or reviewed since is the person's own and undo keeps it.
	const pick = (store: Record<string, Entry>, keys: string[], fields: readonly string[]) => keys.filter((key) => store[key]).map((key) => {
		const entry = store[key] as unknown as Record<string, unknown>;
		const whole = fields === WHOLE;
		const names = whole ? [...new Set([...fields, ...Object.keys(entry)])] : fields;
		// Missing fields are written as null: the backup is JSON, which drops undefined, and a field set later (a
		// favourite, a reading) must still count as a change.
		const out: Record<string, unknown> = Object.fromEntries(names.map((field) => [field, structuredClone(entry[field]) ?? null]));
		if (whole) out[WHOLE_MARK] = true;
		return [key, out] as const;
	});
	const record = (store: Record<string, Entry>, t: { added: string[]; changed: string[] }) => Object.fromEntries([
		...pick(store, t.added, WHOLE),
		...pick(store, t.changed, [...IMPORT_FIELDS, ...IDENTITY_FIELDS]),
	]);
	return { en: record(english, touched.en), ja: record(japanese, touched.ja) };
}

/**
 * Can this backup undo its import? Only one that records the fields the import wrote: without that record (backups
 * made by 1.14.0) undo cannot tell a card you edited or made again since from the imported one, so it is not offered.
 */
export function llBackupUndoable(backup: LlBackup | null | undefined): backup is LlBackup & { imported: LlImportResult['touched'] } {
	return !!backup?.imported && !!backup.wrote && !backup.undoneAt;
}

/** Fields an import can write on an entry that was already in the word list. */
const IMPORT_FIELDS = ['translation', 'notes', 'examples', 'tags', 'createdAt', 'importedMeaning'] as const;
/** Which card an entry is. */
const IDENTITY_FIELDS = ['id', 'word', 'japaneseText', 'originalText', 'reading'] as const;
/** What reviewing a card changes. */
const REVIEW_FIELDS = ['reviewCount', 'lastReviewed', 'nextReview', 'difficulty', 'reviewHistory', 'isFavorite'] as const;
/** Fields a person may set on a card after an import: with the card's own fields, the whole record of an added card. */
const EDITABLE_FIELDS = ['phonetics', 'partOfSpeech', 'definitions', 'audioUrl', 'context', 'source'] as const;
const WHOLE: readonly string[] = [...IMPORT_FIELDS, ...IDENTITY_FIELDS, ...REVIEW_FIELDS, ...EDITABLE_FIELDS];
/** Marks a record of a whole card (`changedAt` aside, which saving sets): any field it does not list, set since, is a change too. */
const WHOLE_MARK = '__whole';

/** Notes as a person sees them: earlier versions wrote the ease of a review into them (" EF:2.50"). */
const EASE = /\s*EF:[\d.]+/;
const sameField = (field: string, a: unknown, b: unknown) => {
	const plain = (value: unknown) => (field === 'notes' && typeof value === 'string' ? value.replace(EASE, '') || null : (value ?? null));
	return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
};

/** Where the card the import wrote under `key` is now: renaming a card moves it to another key, its id stays. */
function keyNow(store: Record<string, Entry>, key: string, was: Record<string, unknown> | undefined): string {
	if (!was?.id || store[key]?.id === was.id) return key;
	return Object.keys(store).find((other) => store[other].id === was.id) ?? key;
}

/**
 * Is anything this import wrote in the word list? A backup left by an import that never got saved (the app closed
 * half-way) has nothing to undo and must not stand in the way of the import before it. Without a full record: yes.
 */
export function llImportLanded(backup: LlBackup | null | undefined, english: Record<string, Entry>, japanese: Record<string, Entry>): boolean {
	if (!backup?.imported || !backup.wrote) return true;
	const lists = [
		[english, backup.englishVocabItems ?? {}, backup.imported.en, backup.wrote.en],
		[japanese, backup.japaneseVocabItems ?? {}, backup.imported.ja, backup.wrote.ja],
	] as const;
	return lists.some(([store, old, touched, wrote]) => {
		if (touched.added.some((key) => !wrote[key]?.id || store[keyNow(store, key, wrote[key])]?.id === wrote[key].id)) return true;
		return touched.changed.some((key) => {
			const was = wrote[key];
			const before = old[key] as unknown as Record<string, unknown> | undefined;
			const now = store[keyNow(store, key, was)] as unknown as Record<string, unknown> | undefined;
			if (!was || !before) return true;
			// Any difference from before may be the import's, edited since; only a card exactly as it was proves nothing landed.
			return !!now && IMPORT_FIELDS.some((field) => !sameField(field, before[field], was[field]) && !sameField(field, now[field], before[field]));
		});
	});
}

/**
 * Undoes an import from its backup: entries it added are removed, entries it changed get their old
 * version back. Everything else in the word list (words added or reviewed since) stays.
 * Returns how many entries were removed and restored.
 */
export function undoLlImport(
	backup: LlBackup,
	english: Record<string, EnglishVocabularyItem>,
	japanese: Record<string, JapaneseVocabularyItem>,
): { removed: number; restored: number } {
	let removed = 0;
	let restored = 0;
	if (!backup.imported) return { removed, restored };
	const pairs: [Record<string, Entry>, Record<string, Entry>, { added: string[]; changed: string[] }][] = [
		[english, backup.englishVocabItems ?? {}, backup.imported.en],
		[japanese, backup.japaneseVocabItems ?? {}, backup.imported.ja],
	];
	const wrote = backup.wrote;
	const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
	// Still as the import left it: every field the import wrote has the value it wrote. Without the record (older
	// backups) the entry is taken as it is, as before.
	const untouched = (lang: 'en' | 'ja', key: string, entry: Entry) => {
		const was = wrote?.[lang][key];
		const now = entry as unknown as Record<string, unknown>;
		// Older backups have no record: a card with any review on it is kept.
		if (!was) return !wrote && !now.reviewCount && !now.lastReviewed;
		const fields = was[WHOLE_MARK] ? [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((field) => field !== WHOLE_MARK && field !== 'changedAt') : Object.keys(was);
		return fields.every((field) => same(now[field], was[field]));
	};
	// The same card the import changed, not one made since under the same word (deleted and added again).
	const sameCard = (lang: 'en' | 'ja', key: string, entry: Entry) => {
		const was = wrote?.[lang][key];
		const now = entry as unknown as Record<string, unknown>;
		if (!was) return true;
		return (!('id' in was) || same(now.id, was.id)) && same(now.createdAt, was.createdAt);
	};
	for (const [lang, [store, old, touched]] of [['en', pairs[0]], ['ja', pairs[1]]] as const) {
		for (const key of touched.added) {
			// A card added by hand after the import, or edited since, is the person's own now.
			if (key in store && untouched(lang, key, store[key])) {
				delete store[key];
				removed++;
			}
		}
		for (const key of touched.changed) {
			// Only the fields an import writes go back, and only those still as the import wrote them; reviews done
			// since stay, and a word deleted since stays deleted.
			const was = wrote?.[lang][key];
			const at = keyNow(store, key, was);
			const before = old[key];
			const now = store[at];
			if (!before || !now || !sameCard(lang, key, now)) continue;
			const back: Record<string, unknown> = { ...now };
			let changed = false;
			for (const field of IMPORT_FIELDS) {
				if (was && !sameField(field, (now as unknown as Record<string, unknown>)[field], was[field])) continue;
				if (field in before) back[field] = (before as unknown as Record<string, unknown>)[field];
				else delete back[field];
				changed = true;
			}
			if (!changed) continue;
			// The ease belongs to the reviews done since, not to the import.
			const ease = was && !same(now.notes, was.notes) ? now.notes?.match(EASE)?.[0] : undefined;
			if (ease) back.notes = (typeof back.notes === 'string' ? back.notes : '').replace(EASE, '') + ease;
			store[at] = back as unknown as Entry;
			restored++;
		}
	}
	return { removed, restored };
}

/** Backup file names in the plugin folder, newest last ("…-2026-12-10.json" before "…-2026-12-10-2.json"). */
export function sortLlBackups(paths: string[], includePending = false): string[] {
	const rank = (path: string) => {
		// The whole file name, so a copy someone saved as "my-archive-word-list-before-…" is never picked.
		const match = path.match(/(?:^|\/)word-list-before-ll-import-(\d{4}-\d{2}-\d{2})(?:-(\d+))?(-pending)?\.json$/);
		return match && (includePending || !match[3]) ? `${match[1]}-${(match[2] ?? '1').padStart(6, '0')}` : '';
	};
	return paths.filter((path) => rank(path)).sort((a, b) => rank(a).localeCompare(rank(b)));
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

/** Language Learner's data.json is there but not valid JSON: its database name cannot be known, so nothing is guessed. */
export function llSettingsBroken(dataJson: string | null | undefined): boolean {
	if (dataJson == null) return false;
	try {
		// Settings are an object; a db_name, when there, is a name. Anything else (null, [], {"db_name":17}) is damaged.
		const data = JSON.parse(dataJson) as unknown;
		if (!data || typeof data !== 'object' || Array.isArray(data)) return true;
		const name = (data as { db_name?: unknown }).db_name;
		return name !== undefined && typeof name !== 'string';
	} catch {
		return true;
	}
}

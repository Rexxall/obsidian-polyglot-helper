import type { EnglishVocabularyItem, JapaneseVocabularyItem } from './types';
import { mergeVocabEntry } from './vocab-merge';
import { baseKey, nextSenseKey } from './vocab-senses';

/**
 * One word list on several devices. data.json is written whole, so the last device to save used to wipe what the others
 * had added. Before each save the file is read and merged by card id. Deletions are recorded (`deleted`: id → when),
 * so a word missing on one side is known to be deleted there or new here. No Obsidian and no disk in this file.
 */
export type WordItem = EnglishVocabularyItem | JapaneseVocabularyItem;
type Store = Record<string, WordItem>;

export interface WordLists {
	en: Record<string, EnglishVocabularyItem>;
	ja: Record<string, JapaneseVocabularyItem>;
	deleted: Record<string, number>;
}

/** Card id → its key and content as text: what this device last knew, to tell what changed here since. */
export type Seen = Map<string, string>;

const KINDS = ['en', 'ja'] as const;
/** How long a deletion is remembered: a device away for longer may bring the word back. */
const KEEP_DELETED = 180 * 86_400_000;
/** What reviewing writes; everything else on a card is its text. */
const REVIEW_FIELDS = new Set(['reviewCount', 'reviewHistory', 'lastReviewed', 'nextReview', 'difficulty', 'changedAt']);

const textTime = (item: WordItem) => Math.max(item.changedAt ?? 0, item.createdAt || 0);
/** When anything last happened to a card; a deletion after that removes it. */
const touched = (item: WordItem) => Math.max(textTime(item), item.lastReviewed ?? 0);
/** The fields in one order: a card is the same however its fields were written down, or devices would rewrite each other's file for ever. */
const inOrder = (item: WordItem) => {
	const out: Record<string, unknown> = {};
	for (const field of Object.keys(item).sort()) out[field] = (item as unknown as Record<string, unknown>)[field];
	return out;
};
const written = (key: string, item: WordItem) => JSON.stringify([key, inOrder(item)]);
const textOf = (item: WordItem) => JSON.stringify(Object.entries(inOrder(item)).filter(([field, value]) => value !== undefined && !REVIEW_FIELDS.has(field)));

export function seenIn(lists: WordLists): Seen {
	const seen: Seen = new Map();
	for (const kind of KINDS) for (const [key, item] of Object.entries(lists[kind] as Store)) seen.set(item.id ?? '', JSON.stringify([key, item]));
	return seen;
}

/**
 * Marks what changed on this device since `seen`: the time on a card whose text changed or that is new, and deletions.
 * `seen` is brought up to date. Runs on every save, so a card that did not change costs one JSON.stringify.
 */
export function noteChanges(lists: WordLists, seen: Seen, now: number): void {
	const here = new Set<string>();
	for (const kind of KINDS) {
		for (const [key, item] of Object.entries(lists[kind] as Store)) {
			const id = item.id ?? '';
			here.add(id);
			const before = seen.get(id);
			const text = JSON.stringify([key, item]);
			if (before === text) continue;
			seen.set(id, text);
			const [oldKey, old] = before ? (JSON.parse(before) as [string, WordItem]) : [undefined, undefined];
			// Marked as learned by hand: the difficulty changed without a review.
			const byHand = old && old.difficulty !== item.difficulty && old.lastReviewed === item.lastReviewed;
			if (old && oldKey === key && !byHand && textOf(old) === textOf(item)) continue;
			// Later than what it replaces, also when another device's clock runs ahead.
			item.changedAt = Math.max(now, (old ? textTime(old) : 0) + 1, (lists.deleted[id] ?? 0) + 1);
			seen.set(id, JSON.stringify([key, item]));
		}
	}
	for (const [id, before] of seen) {
		if (here.has(id)) continue;
		lists.deleted[id] = Math.max(now, touched((JSON.parse(before) as [string, WordItem])[1]) + 1);
		seen.delete(id);
	}
}

/** Both sides of one card. Reviews add up and the last one sets the date; the text is the newer one. */
function mergeItem(mine: WordItem, other: WordItem, tie: 'mine' | 'other'): WordItem {
	const pick = (a: number, b: number, even: WordItem) => (a > b ? mine : b > a ? other : even);
	const text = pick(textTime(mine), textTime(other), tie === 'mine' ? mine : other);
	// The same last review but two dates: one side moved the word forward.
	const schedule = pick(mine.lastReviewed ?? 0, other.lastReviewed ?? 0, pick(other.nextReview ?? 0, mine.nextReview ?? 0, text));
	const level = pick(touched(mine), touched(other), text);
	const out: WordItem = { ...text, difficulty: level.difficulty };
	const reviews = new Map((mine.reviewHistory ?? []).map((review) => [review.timestamp, review]));
	for (const review of other.reviewHistory ?? []) {
		// Two reviews in the same millisecond: the harder one, so every device picks the same.
		const have = reviews.get(review.timestamp);
		if (!have || review.performance < have.performance) reviews.set(review.timestamp, review);
	}
	const uncounted = (item: WordItem) => Math.max(0, (item.reviewCount || 0) - (item.reviewHistory?.length ?? 0));
	if (mine.reviewHistory || other.reviewHistory) out.reviewHistory = [...reviews.values()].sort((a, b) => a.timestamp - b.timestamp);
	out.reviewCount = reviews.size + Math.max(uncounted(mine), uncounted(other));
	for (const field of ['lastReviewed', 'nextReview'] as const) {
		if (schedule[field] === undefined) delete out[field];
		else out[field] = schedule[field];
	}
	return out;
}

const plainText = (text: string | undefined) => (text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
function sameMeaning(a: WordItem, b: WordItem): boolean {
	const [x, y] = [plainText(a.translation), plainText(b.translation)];
	return a.direction === b.direction && (!x || !y || x === y);
}

/** The same word added on two devices, with one meaning: the older card takes in the other's sentences, sources and reviews. */
function joinCards(older: WordItem, newer: WordItem): WordItem {
	const both = mergeItem(older, newer, 'mine');
	const text = mergeVocabEntry(older, newer);
	if (older.isFavorite || newer.isFavorite) text.isFavorite = true;
	const out: WordItem = { ...text };
	for (const field of REVIEW_FIELDS) if (field !== 'changedAt' && field in both) (out as unknown as Record<string, unknown>)[field] = (both as unknown as Record<string, unknown>)[field];
	if (textOf(out) !== textOf(older)) out.changedAt = Math.max(textTime(older), textTime(newer)) + 1;
	return out;
}

/** Merges two word lists into a new one; neither is changed. `tie`: whose text to take when both are equally new. */
export function mergeWordLists(mine: WordLists, other: WordLists, now: number, tie: 'mine' | 'other' = 'other'): WordLists {
	const deleted: Record<string, number> = {};
	for (const list of [mine.deleted, other.deleted]) {
		for (const [id, at] of Object.entries(list)) if (now - at < KEEP_DELETED) deleted[id] = Math.max(at, deleted[id] ?? 0);
	}
	const mergeKind = (a: Store, b: Store): Store => {
		const cards = new Map<string, { key: string; item: WordItem }>();
		for (const [key, item] of Object.entries(a)) cards.set(item.id ?? '', { key, item });
		for (const [key, item] of Object.entries(b)) {
			const id = item.id ?? '';
			const have = cards.get(id);
			if (!have) cards.set(id, { key, item });
			else if (written(have.key, have.item) !== written(key, item)) {
				const [x, y] = [textTime(have.item), textTime(item)];
				cards.set(id, { key: x > y || (x === y && tie === 'mine') ? have.key : key, item: mergeItem(have.item, item, tie) });
			}
		}
		for (const [id, { item }] of cards) if ((deleted[id] ?? 0) >= touched(item) && id in deleted) cards.delete(id);

		// Two cards under one key: the older keeps it, on every device.
		const byKey = new Map<string, string[]>();
		for (const [id, { key }] of cards) byKey.set(key, [...(byKey.get(key) ?? []), id]);
		const spare: { id: string; key: string }[] = [];
		for (const key of [...byKey.keys()].sort()) {
			const ids = byKey.get(key) ?? [];
			if (ids.length < 2) continue;
			const [first, ...rest] = ids.sort((x, y) => (cards.get(x)?.item.createdAt ?? 0) - (cards.get(y)?.item.createdAt ?? 0) || (x < y ? -1 : 1));
			for (const id of rest) {
				const [keep, extra] = [cards.get(first), cards.get(id)];
				if (!keep || !extra) continue;
				if (sameMeaning(keep.item, extra.item)) {
					keep.item = joinCards(keep.item, extra.item);
					deleted[id] = Math.max(deleted[id] ?? 0, touched(extra.item));
					cards.delete(id);
				} else spare.push({ id, key });
			}
		}
		const taken: Record<string, true> = {};
		for (const [id, { key }] of cards) if (!spare.some((s) => s.id === id)) taken[key] = true;
		for (const { id, key } of spare) {
			const card = cards.get(id);
			if (!card) continue;
			card.key = nextSenseKey(taken, baseKey(key));
			taken[card.key] = true;
		}
		return Object.fromEntries([...cards.values()].map(({ key, item }) => [key, item]));
	};
	return { en: mergeKind(mine.en, other.en) as WordLists['en'], ja: mergeKind(mine.ja, other.ja) as WordLists['ja'], deleted };
}

/** Do two lists hold the same cards and deletions? Order does not matter. */
export function sameLists(a: WordLists, b: WordLists, now: number): boolean {
	const cards = (lists: WordLists) => new Map(KINDS.flatMap((kind) => Object.entries(lists[kind] as Store).map(([key, item]) => [item.id ?? '', written(key, item)] as const)));
	const [x, y] = [cards(a), cards(b)];
	const live = (deleted: Record<string, number>) => Object.entries(deleted).filter(([, at]) => now - at < KEEP_DELETED);
	const [gone, goneToo] = [live(a.deleted), live(b.deleted)];
	return x.size === y.size && [...x].every(([id, text]) => y.get(id) === text) && gone.length === goneToo.length && gone.every(([id, at]) => b.deleted[id] === at);
}

/**
 * Puts a merged list into the live one. The stores and every card that stays keep their object, so a card on screen or in
 * a running review is still the saved one. Returns the keys that moved ("en:old" → "en:new").
 */
export function applyLists(live: WordLists, merged: WordLists): Map<string, string> {
	const moved = new Map<string, string>();
	for (const kind of KINDS) {
		const store = live[kind] as Store;
		const mine = new Map(Object.entries(store).map(([key, item]) => [item.id ?? '', { key, item }]));
		const next = Object.entries(merged[kind] as Store).map(([key, item]): [string, WordItem] => {
			const have = mine.get(item.id ?? '');
			if (!have) return [key, structuredClone(item)];
			if (have.key !== key) moved.set(`${kind}:${have.key}`, `${kind}:${key}`);
			if (have.item !== item) {
				const card = have.item as unknown as Record<string, unknown>;
				const fresh = structuredClone(item) as unknown as Record<string, unknown>;
				for (const field of Object.keys(card)) if (!(field in fresh)) delete card[field];
				Object.assign(card, fresh);
			}
			return [key, have.item];
		});
		const keys = Object.keys(store);
		if (keys.length === next.length && next.every(([key, item], i) => keys[i] === key && store[key] === item)) continue;
		for (const key of keys) delete store[key];
		for (const [key, item] of next) store[key] = item;
	}
	for (const id of Object.keys(live.deleted)) if (!(id in merged.deleted)) delete live.deleted[id];
	Object.assign(live.deleted, merged.deleted);
	return moved;
}

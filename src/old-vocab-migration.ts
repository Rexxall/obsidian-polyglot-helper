import type { EnglishVocabularyItem, JapaneseVocabularyItem, SimpleVocabularyItem } from './types';
import { nextSenseKey, senseKeys, stableId } from './vocab-senses';

export interface OldVocabMove {
	moved: number;
	/** Words that already had a different meaning in the word list: kept as a second meaning. */
	extraMeanings: number;
	skipped: number;
}

const JAPANESE = /[぀-ヿ㐀-鿿]/;

/**
 * Moves the old simple word list (1.12.0 and earlier) into the English and Japanese word lists,
 * keeping what was in it: when it was added, when it was last reviewed, how often, and the star.
 * A word whose meaning differs from the one already in the word list becomes a second meaning
 * instead of being dropped. Writes nothing to disk; the caller saves once.
 */
export function moveOldVocabulary(
	old: Record<string, SimpleVocabularyItem>,
	english: Record<string, EnglishVocabularyItem>,
	japanese: Record<string, JapaneseVocabularyItem>,
	now = Date.now(),
): OldVocabMove {
	const result: OldVocabMove = { moved: 0, extraMeanings: 0, skipped: 0 };
	for (const item of Object.values(old)) {
		const word = item?.word?.trim();
		if (!word) {
			result.skipped++;
			continue;
		}
		const isJapanese = JAPANESE.test(word);
		const store = (isJapanese ? japanese : english) as Record<string, EnglishVocabularyItem | JapaneseVocabularyItem>;
		const base = isJapanese ? `${word}_${word}` : word;
		const translation = item.translation?.trim() || '';
		const notes = item.notes?.trim() || '';
		const same = senseKeys(store, base).find((key) => {
			const existing = store[key].translation?.trim() || '';
			return !existing || !translation || existing === translation;
		});
		if (same) {
			const entry = store[same];
			if (!entry.translation && translation) entry.translation = translation;
			if (notes && !(entry.notes || '').includes(notes)) entry.notes = entry.notes ? `${entry.notes}\n${notes}` : notes;
			entry.reviewCount = Math.max(entry.reviewCount || 0, item.reviewCount || 0);
			if (item.lastReviewed && item.lastReviewed > (entry.lastReviewed || 0)) entry.lastReviewed = item.lastReviewed;
			if (item.createdAt && item.createdAt < (entry.createdAt || Infinity)) entry.createdAt = item.createdAt;
			if (item.isFavorite) entry.isFavorite = true;
			result.moved++;
			continue;
		}
		const key = nextSenseKey(store, base);
		if (key !== base) result.extraMeanings++;
		const createdAt = item.createdAt || now;
		const common = {
			id: stableId(isJapanese ? 'ja' : 'en', key, createdAt),
			translation,
			notes,
			examples: [],
			tags: [],
			createdAt,
			reviewCount: item.reviewCount || 0,
			difficulty: 2,
			reviewHistory: [],
			lastReviewed: item.lastReviewed || undefined,
			// Reviewed before: due again a day after the last review; never reviewed: due now.
			nextReview: item.lastReviewed ? item.lastReviewed + 86_400_000 : now,
			isFavorite: item.isFavorite || undefined,
		};
		store[key] = isJapanese
			? ({ ...common, originalText: word, japaneseText: word, reading: '' })
			: ({ ...common, word });
		result.moved++;
	}
	return result;
}

/**
 * Where a backup goes: `<name>-<date>.json` in the plugin folder (the old word list: `old-word-list-backup`), or
 * `-2`, `-3`… when that name is taken, so a second move on the same day (a synced device brought the old
 * list back) never overwrites an earlier backup.
 */
export async function freeBackupPath(dir: string, date: string, taken: (path: string) => Promise<boolean>, name = 'old-word-list-backup'): Promise<string> {
	const base = `${dir}/${name}-${date}`;
	let path = `${base}.json`;
	for (let n = 2; await taken(path); n++) path = `${base}-${n}.json`;
	return path;
}

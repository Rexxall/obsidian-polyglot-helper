/**
 * The most common English function words: articles, prepositions, pronouns, forms of "be",
 * and conjunctions. They appear in almost every sentence, so they are never underlined in
 * reading view and never added to the word list automatically. Saving one by hand still works.
 */
const FUNCTION_WORDS = new Set([
	// articles and determiners
	'a', 'an', 'the', 'this', 'that', 'these', 'those',
	// prepositions
	'about', 'above', 'across', 'after', 'against', 'along', 'among', 'around', 'as', 'at',
	'before', 'behind', 'below', 'beside', 'between', 'beyond', 'by', 'down', 'during', 'for',
	'from', 'in', 'inside', 'into', 'near', 'of', 'off', 'on', 'onto', 'out', 'over', 'per',
	'since', 'than', 'through', 'to', 'toward', 'towards', 'under', 'until', 'up', 'upon',
	'via', 'with', 'within', 'without',
	// pronouns
	'i', 'me', 'my', 'mine', 'myself', 'you', 'your', 'yours', 'yourself', 'yourselves',
	'he', 'him', 'his', 'himself', 'she', 'her', 'hers', 'herself', 'it', 'its', 'itself',
	'we', 'us', 'our', 'ours', 'ourselves', 'they', 'them', 'their', 'theirs', 'themselves',
	'who', 'whom', 'whose', 'which', 'what',
	// be
	'be', 'am', 'is', 'are', 'was', 'were', 'been', 'being',
	// conjunctions
	'and', 'or', 'but', 'nor', 'so', 'yet', 'if', 'because', 'although', 'though', 'while',
	'whether', 'unless', 'when', 'where',
]);

export function isFunctionWord(word: string): boolean {
	return FUNCTION_WORDS.has(word.trim().toLowerCase());
}

/** The word auto-add would save for a lookup: its first word, or none when that is a function word. */
export function autoAddEnglishWord(query: string): string {
	const word = query.trim().split(/\s+/)[0].toLowerCase();
	return isFunctionWord(word) ? '' : word;
}

/**
 * The meaning to save for a word added automatically from an English entry: the entry's own meaning line, then the
 * Chinese gloss in its heading; the first run of Chinese text only as a last resort for Chinese entries (in an
 * English entry that would be a section title such as 核心释义).
 */
export function autoAddMeaning(full: string, english: boolean): string {
	// Several words looked up at once come back as several "## word" entries: only the first word's is read, so
	// another word's meaning is never saved for it.
	const blocks = full.split(/^(?=##\s)/m).filter((part) => part.startsWith('##'));
	const entry = blocks.length > 1 ? blocks[0] : full;
	// "**含义**: …" or "**中文释义：** …": the colon sits outside or inside the bold.
	const line = (label: string) => entry.match(new RegExp(`\\*\\*${label}[：:]?\\*\\*\\s*[：:]?\\s*([^\\n]+)`))?.[1]?.trim() ?? '';
	const own = line('中文释义') || line('含义');
	if (own) return own;
	const head = entry.match(/^##\s+\S.*?\s-\s(.+)$/m)?.[1]?.trim();
	if (head) return head;
	if (english) return '';
	// Not from a heading, callout title or bold label (核心释义, 例句): those name sections, not the word.
	const body = entry.split('\n').filter((l) => !/^\s*(?:#|>\s*\[!)/.test(l)).join('\n').replace(/\*\*[^*\n]+\*\*/g, '');
	return body.match(/[一-龥]{2,}[、，；：。！？]*[一-龥]*/)?.[0] ?? '';
}

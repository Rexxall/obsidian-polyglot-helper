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
export function autoAddMeaning(full: string, english: boolean, word = '', several = false): string {
	// Several words looked up at once come back as several "## word" entries: only the looked-up word's is read, so
	// another word's meaning is never saved for it (also when the first word's lookup failed and left no entry).
	const blocks = full.split(/^(?=##\s)/m).filter((part) => part.startsWith('##'));
	const own = word ? blocks.find((part) => new RegExp(`^##\\s+${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`, 'i').test(part)) : undefined;
	// Several words were looked up and none of the entries is this one's: its lookup failed.
	if (word && (several || blocks.length > 1) && !own) return '';
	const entry = own ?? (blocks.length > 1 ? blocks[0] : full);
	// "**含义**: …" or "**中文释义：** …": the colon sits outside or inside the bold.
	const line = (label: string) => entry.match(new RegExp(`\\*\\*${label}[：:]?\\*\\*\\s*[：:]?\\s*([^\\n]+)`))?.[1]?.trim() ?? '';
	const labelled = line('中文释义') || line('含义');
	if (labelled) return labelled;
	const head = entry.match(/^##\s+\S.*?\s-\s(.+)$/m)?.[1]?.trim();
	if (head) return head;
	if (english) return '';
	return plainChinese(entry);
}

/**
 * The first run of Chinese in an entry's plain text: not from a heading, callout title or bold label (核心释义, 例句),
 * a link's text (查看图片), a line that gives something else (词性: 动词) or a line with kana or ruby (Japanese, not a gloss).
 */
const NOT_A_GLOSS = /\*\*(?:词性|基本形|读音|场景|中文句子|参考答案)/;
function plainChinese(entry: string): string {
	const body = entry.split('\n')
		.filter((l) => !/^\s*(?:#|>\s*\[!)/.test(l) && !/[\u3040-\u30ff]|<ruby>/.test(l) && !NOT_A_GLOSS.test(l))
		.join('\n')
		.replace(/!?\[[^\]]*\]\([^)]*\)/g, '')
		.replace(/\*\*[^*\n]+\*\*/g, '');
	return body.match(/[一-龥]{2,}[、，；：。！？]*[一-龥]*/)?.[0] ?? '';
}

/**
 * The Japanese word of an entry that was looked up from Chinese (告别 → 別れる), or none when the query is Japanese itself.
 * Kanji alone can be either: it is Chinese when the entry's dictionary form is another word written with kana.
 */
export function japaneseForChinese(query: string, result: string): string {
	const word = query.trim();
	if (!/^[一-龥]+$/.test(word)) return '';
	const form = result.match(/^> - \*\*(?:基本形|Dictionary form):\*\*\s*(.+)$/m)?.[1]
		.replace(/<rt>.*?<\/rt>|<[^>]*>|[*`]/g, '').replace(/[（(].*$/, '').trim() ?? '';
	return /^[一-龥々ぁ-ヿ]+$/.test(form) && /[ぁ-ヿ]/.test(form) && ![...word].some((c) => form.includes(c)) ? form : '';
}

/**
 * The meaning to save for a Japanese word added automatically: the entry's 中文翻译 line, else plain Chinese text
 * that is not the word itself or a longer word made from it (学校生活 for 学校). With English explanations there is
 * no Chinese gloss to find, so nothing is guessed.
 */
export function autoAddJapaneseMeaning(result: string, japaneseText: string, english: boolean): string {
	const labelled = result.match(/\*\*中文翻译[：:]\*\*\s*([^\n]+)/)?.[1]?.trim();
	if (labelled) return labelled;
	if (english) return '';
	const found = plainChinese(result.replace(/^##.*$/m, ''));
	return found && !found.includes(japaneseText) && !japaneseText.includes(found) ? found : '';
}

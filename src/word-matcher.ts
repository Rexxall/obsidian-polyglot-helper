import type { EnglishVocabularyItem, JapaneseVocabularyItem } from './types';
import { isFunctionWord } from './function-words';

/**
 * Finds saved words in running text, for highlighting while reading.
 *
 * One character trie over every saved word, built once per word-list change and reused for
 * every rendered section, so a long article costs one pass over its text. HiWords matches only
 * the exact saved form; here a Japanese verb or adjective also matches its conjugated forms
 * (食べる → 食べた, 書く → 書いて, 新しい → 新しかった) and an English word its common inflections
 * (study → studies, make → making), because reading text rarely uses the dictionary form.
 */

export interface SavedWord {
	/** The word as saved, shown on the hover card. */
	word: string;
	reading: string;
	meaning: string;
	/** Note the word was saved from, without extension. */
	source: string;
	japanese: boolean;
}

export interface WordMatch {
	from: number;
	to: number;
	words: SavedWord[];
	/** Parts of one separated phrase share a number, so both light up and open the same card. */
	pair?: number;
}

export interface MatcherOptions {
	/** Entries written with sb / sth / 〜 also match when their fixed parts are apart in a sentence. Off by default. */
	splitPhrases?: boolean;
}

/** A word-list entry written with placeholders: "call sb out", "take sth into account", "〜に気をつける". */
interface SplitPattern {
	key: string;
	/** Fixed parts in order; English parts are word lists, Japanese parts strings. */
	en: string[][];
	/** English: what each placeholder between two parts stands for. */
	slots: Slot[];
	/** English: the entry ends with a placeholder ("look forward to sth"). */
	trailing: boolean;
	ja: string[];
}

/** What fills an English placeholder: a person (sb), a thing or anyone (sth, ~), a possessive (one's) or a reflexive (oneself). */
type Slot = 'person' | 'object' | 'possessive' | 'reflexive';

/** Placeholders a phrase entry may contain. */
const EN_PLACEHOLDER = /^(?:sb|sth|sb's|sth's|someone|somebody|something|someone's|somebody's|one's|oneself|~|～|〜|\.\.\.|…)$/;
const EN_POSSESSIVE_PLACEHOLDER = /^(?:sb's|sth's|someone's|somebody's|one's)$/;
const EN_PERSON_PLACEHOLDER = /^(?:sb|someone|somebody)$/;
const JA_PLACEHOLDER = /[〜～~…]+/u;
/** A particle right after a Japanese placeholder is its own part: 〜に気をつける → に … 気をつける. */
const JA_PARTICLE = /^(から|まで|より|に|を|が|と|で|へ)(?=.)/u;
/** Words between the parts, at most. */
const SPLIT_GAP_WORDS = 4;
const SPLIT_GAP_CHARS = 6;
/** What may not stand between the parts: a clause or sentence break. "that" is left out: it is often the object (take that into account). */
const EN_BREAK = /[.!?;:,()"“”\n]/;
const EN_BREAK_WORDS = new Set(['and', 'but', 'or', 'so', 'because', 'when', 'while', 'if', 'which', 'who', 'whom', 'whose', 'where', 'whether', 'before', 'after', 'until', 'since', 'though', 'although', 'than', 'then']);
/** Words that open a noun phrase; right before the first word they make it a noun (the call came out). */
const EN_DETERMINERS = new Set(['the', 'a', 'an', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'this', 'that', 'these', 'those', 'some', 'any', 'every', 'each', 'no', 'another']);
/** A whole object on its own: him, it, that. */
const EN_OBJECT_PRONOUNS = new Set(['me', 'you', 'him', 'her', 'it', 'us', 'them', 'this', 'that', 'these', 'those', 'everything', 'something', 'anything', 'nothing', 'everyone', 'someone', 'anyone', 'everybody', 'somebody', 'anybody', 'nobody']);
/** Pronouns that never stand for a person: let it down is not let sb down. */
const EN_THING_PRONOUNS = new Set(['it', 'this', 'that', 'these', 'those', 'everything', 'something', 'anything', 'nothing']);
const EN_POSSESSIVES = new Set(['my', 'your', 'his', 'her', 'its', 'our', 'their']);
const EN_REFLEXIVES = new Set(['myself', 'yourself', 'himself', 'herself', 'itself', 'ourselves', 'yourselves', 'themselves', 'oneself']);
/** Contractions ending in 's that are not possessives (let's call him out). */
const EN_CONTRACTIONS = new Set(["let's", "it's", "that's", "he's", "she's", "what's", "there's", "here's", "who's", "where's", "how's", "when's", "why's"]);
/** A final particle followed by one of these is a preposition with its own object: put the book off the table, out of nowhere. */
const EN_PARTICLES = new Set(['out', 'up', 'down', 'off', 'in', 'on', 'over', 'around', 'round', 'away', 'back', 'through', 'about', 'along', 'across', 'apart', 'aside', 'together', 'by']);
const EN_PREPOSITION_OBJECT = new Set(['the', 'a', 'an', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'of']);
/** Past forms of common first words of phrasal verbs, which the regular endings miss. */
const EN_IRREGULAR: Record<string, string[]> = {
	take: ['took', 'taken'], make: ['made'], get: ['got', 'gotten'], give: ['gave', 'given'],
	bring: ['brought'], keep: ['kept'], come: ['came'], go: ['goes', 'went', 'gone'], run: ['ran'],
	hold: ['held'], break: ['broke', 'broken'], throw: ['threw', 'thrown'], tell: ['told'], think: ['thought'],
	leave: ['left'], find: ['found'], see: ['saw', 'seen'], send: ['sent'], pay: ['paid'], sell: ['sold'], buy: ['bought'],
	catch: ['caught'], hang: ['hung'], stand: ['stood'], fall: ['fell', 'fallen'], lay: ['laid'],
	do: ['does', 'did', 'done'], have: ['has', 'had'], show: ['shown'], draw: ['drew', 'drawn'], blow: ['blew', 'blown'],
	tear: ['tore', 'torn'], wear: ['wore', 'worn'], beat: ['beaten'], fight: ['fought'], win: ['won'],
	write: ['wrote', 'written'], speak: ['spoke', 'spoken'], drive: ['drove', 'driven'], ride: ['rode', 'ridden'],
	shake: ['shook', 'shaken'], stick: ['stuck'], deal: ['dealt'], lead: ['led'], mean: ['meant'], meet: ['met'],
	say: ['said'], sit: ['sat'], spend: ['spent'], build: ['built'], lend: ['lent'], bear: ['bore', 'borne'],
	wake: ['woke', 'woken'], dig: ['dug'], hide: ['hid', 'hidden'], grow: ['grew', 'grown'], know: ['knew', 'known'],
};
const JA_BREAK = /[。．！？!?、，,.\s「」『』（）()は]/u;
/**
 * A predicate between the parts means the particle belongs to it: 日本に行ったら気をつけて (conjugated),
 * 日本に住む人も (plain verb), 寒い日に (い-adjective), 好きな (な), 東京にいる時も (kana verbs), です (copula).
 */
const JA_PREDICATE = [
	/\p{Script=Han}\p{Script=Hiragana}*[たてだでばら]/u,
	/[\p{Script=Han}\p{Script=Katakana}]\p{Script=Hiragana}*[うくぐすつぬぶむるいな](?!\p{Script=Hiragana})/u,
	/いる|いた|ある|あった|する|した|なる|なった|くる|きた|ない|なかった|いい|よい|です|でした|だった|である/u,
];
const EN_TOKEN = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;

/** What may follow a trie hit for it to count. */
type Tail =
	| { kind: 'ja' } // exact Japanese form: no boundary in Japanese text
	| { kind: 'ja-stem'; next: RegExp } // conjugation stem: the next character must fit the ending
	| { kind: 'en'; suffixes: string[] }; // English: a word boundary, optionally after an inflection

interface Entry {
	tail: Tail;
	key: string;
}

class Node {
	children = new Map<string, Node>();
	entries: Entry[] = [];
}

const KANJI = /\p{Script=Han}/u;
const LETTER = /[\p{L}\p{N}]/u;
const HIRAGANA = /^\p{Script=Hiragana}/u;

/** Godan endings: the stem may be followed by the ending's own row, or the euphonic い／っ／ん. */
const GODAN: Record<string, string> = {
	'う': 'わいうえおっ',
	'く': 'かきくけこい',
	'ぐ': 'がぎぐげごい',
	'す': 'さしすせそ',
	'つ': 'たちつてとっ',
	'ぬ': 'なにぬねのん',
	'ぶ': 'ばびぶべぼん',
	'む': 'まみむめもん',
};
/** い-adjective endings after the stem: 新しい・新しく・新しかった・新しければ・新しさ・新しそう. */
const ADJECTIVE = 'いくかけさそ';

function oneLine(value: string | undefined): string {
	return (value || '').replace(/\s*\n\s*/g, ' ').trim();
}

function sourceNote(notes: string | undefined): string {
	const line = (notes || '').split('\n').find((text) => text.trim().startsWith('收自'));
	return line?.match(/\[\[([^\]|#]+)/)?.[1]?.trim() ?? '';
}

/** Japanese saved entries that are sentences, or nothing but kana of one or two characters, are not highlighted. */
function highlightableJapanese(word: string): boolean {
	if (!word || word.length > 20 || /[。．！？\s]/.test(word)) return false;
	return KANJI.test(word) || word.length >= 3;
}

/** Conjugation stems of a dictionary form, each with what may follow it. Stems must contain a kanji. */
function japaneseStems(word: string): Array<{ stem: string; next: RegExp }> {
	const stems: Array<{ stem: string; next: RegExp }> = [];
	const add = (stem: string, chars: string | null) => {
		if (!stem || !KANJI.test(stem)) return;
		stems.push({ stem, next: chars ? new RegExp(`^[${chars}]`, 'u') : HIRAGANA });
	};
	if (word.endsWith('する') && word.length > 2) {
		// 勉強する: 勉強し・勉強さ・勉強せ; 勉強 alone already matches as a noun below.
		add(word.slice(0, -2), 'さしすせ');
		add(word.slice(0, -2), null);
		return stems;
	}
	const last = word.slice(-1);
	const stem = word.slice(0, -1);
	if (last === 'る') add(stem, null); // ichidan and godan る: any hiragana (食べた, 帰って, 見ます)
	else if (GODAN[last]) add(stem, GODAN[last]);
	else if (last === 'い') add(stem, ADJECTIVE);
	return stems;
}

/** English inflections that may follow a saved word, and the stems they attach to. */
function englishForms(word: string): Array<{ stem: string; suffixes: string[] }> {
	const forms = [{ stem: word, suffixes: ['', 's', 'es', 'ed', 'd', 'ing', "'s"] }];
	if (/[^aeiou]y$/.test(word)) forms.push({ stem: word.slice(0, -1), suffixes: ['ies', 'ied'] });
	if (/[^aeiou]e$/.test(word)) forms.push({ stem: word.slice(0, -1), suffixes: ['ing', 'ed'] });
	return forms;
}

/** Separated phrases: English ones looked up by every form of their first word, Japanese ones by a trie of their last part. */
class SplitIndex {
	english = new Map<string, SplitPattern[]>();
	japanese = new Node();
	patterns: SplitPattern[] = [];
}

const splitIndexes = new WeakMap<WordMatcher, SplitIndex>();

export class WordMatcher {
	private root = new Node();
	private words = new Map<string, SavedWord[]>();
	readonly size: number;

	constructor(english: Record<string, EnglishVocabularyItem>, japanese: Record<string, JapaneseVocabularyItem>, options: MatcherOptions = {}) {
		// Kept off the instance, so with the option off a matcher is the same object as before it existed.
		const split = options.splitPhrases ? new SplitIndex() : null;
		for (const item of Object.values(japanese)) {
			if (item.difficulty === 0) continue; // mastered
			const word = oneLine(item.japaneseText);
			if (!highlightableJapanese(word)) continue;
			const saved = { word, reading: oneLine(item.reading), meaning: oneLine(item.translation), source: sourceNote(item.notes), japanese: true };
			this.remember(word, saved);
			this.insert(word, { kind: 'ja' }, word);
			for (const { stem, next } of japaneseStems(word)) this.insert(stem, { kind: 'ja-stem', next }, word);
			if (split) this.addJapaneseSplit(split, word);
		}
		for (const item of Object.values(english)) {
			if (item.difficulty === 0) continue;
			const word = oneLine(item.word).toLowerCase();
			if (word.length < 2 || word.length > 40 || isFunctionWord(word)) continue;
			const saved = {
				word: oneLine(item.word),
				reading: oneLine(item.phonetics),
				meaning: [oneLine(item.partOfSpeech), oneLine(item.translation)].filter(Boolean).join(' '),
				source: sourceNote(item.notes),
				japanese: false,
			};
			this.remember(word, saved);
			for (const { stem, suffixes } of englishForms(word)) this.insert(stem, { kind: 'en', suffixes }, word);
			if (split) this.addEnglishSplit(split, word);
		}
		this.size = this.words.size;
		// Separated phrases wrap the continuous pass; without them match() is exactly the plain pass.
		if (split && split.patterns.length > 0) {
			splitIndexes.set(this, split);
			const continuous = this.match.bind(this);
			this.match = (text: string) => (text ? this.withSplit(split, text, continuous(text)) : []);
		}
	}

	/** Number of entries that match as separated phrases. */
	get splitCount(): number {
		return splitIndexes.get(this)?.patterns.length ?? 0;
	}

	private addEnglishSplit(split: SplitIndex, word: string) {
		const tokens = word.split(/\s+/);
		// A leading placeholder ("sb's cup of tea") leaves the rest free to match in another sense.
		if (!tokens.some((t) => EN_PLACEHOLDER.test(t)) || EN_PLACEHOLDER.test(tokens[0])) return;
		const parts: string[][] = [];
		const slots: Slot[] = [];
		let current: string[] = [];
		for (const token of tokens) {
			if (EN_PLACEHOLDER.test(token)) {
				if (current.length) {
					parts.push(current);
					slots.push(EN_POSSESSIVE_PLACEHOLDER.test(token) ? 'possessive' : token === 'oneself' ? 'reflexive' : EN_PERSON_PLACEHOLDER.test(token) ? 'person' : 'object');
				}
				current = [];
			} else current.push(token);
		}
		const trailing = current.length === 0;
		if (current.length) parts.push(current);
		slots.length = parts.length - 1;
		const fixed = parts.flat();
		// "someone else" leaves one word; "sth of a" only function words: too loose to match on.
		if (fixed.length < 2 || fixed.every((t) => isFunctionWord(t)) || fixed.some((t) => !/^[\p{L}\p{N}'’-]+$/u.test(t))) return;
		const pattern: SplitPattern = { key: word, en: parts, slots, trailing, ja: [] };
		split.patterns.push(pattern);
		for (const form of firstWordForms(parts[0][0])) {
			const list = split.english.get(form) ?? [];
			list.push(pattern);
			split.english.set(form, list);
		}
	}

	private addJapaneseSplit(split: SplitIndex, word: string) {
		if (!JA_PLACEHOLDER.test(word)) return;
		const parts: string[] = [];
		for (const raw of word.split(JA_PLACEHOLDER)) {
			let piece = raw.trim();
			if (!piece) continue;
			const particle = piece.match(JA_PARTICLE);
			if (particle && KANJI.test(piece.slice(particle[1].length))) {
				parts.push(particle[1]);
				piece = piece.slice(particle[1].length);
			}
			parts.push(piece);
		}
		// One part left (〜的, 〜気味) would match that part anywhere: keep such entries literal.
		if (parts.length < 2) return;
		const last = parts[parts.length - 1];
		if (!last || !highlightableJapanese(last)) return;
		const pattern: SplitPattern = { key: word, en: [], slots: [], trailing: false, ja: parts };
		const index = split.patterns.push(pattern) - 1;
		const key = String(index);
		insertInto(split.japanese, last, { kind: 'ja' }, key);
		for (const { stem, next } of japaneseStems(last)) insertInto(split.japanese, stem, { kind: 'ja-stem', next }, key);
	}

	private remember(key: string, saved: SavedWord) {
		const list = this.words.get(key) ?? [];
		if (!list.some((w) => w.meaning === saved.meaning)) list.push(saved);
		this.words.set(key, list);
	}

	private insert(text: string, tail: Tail, key: string) {
		insertInto(this.root, text, tail, key);
	}

	/** End of the match if this entry accepts what follows `end`, else -1. */
	private accept(entry: Entry, text: string, lower: string, start: number, end: number): number {
		const { tail } = entry;
		if (tail.kind === 'ja') return end;
		// The stem and the kana that conjugates it: 食べ|た, 書い|て, 新しか|った
		if (tail.kind === 'ja-stem') return tail.next.test(text.slice(end, end + 1)) ? end + 1 : -1;
		if (start > 0 && LETTER.test(text[start - 1])) return -1;
		for (const suffix of tail.suffixes) {
			const stop = end + suffix.length;
			if (suffix && lower.slice(end, stop) !== suffix) continue;
			if (stop < text.length && LETTER.test(text[stop])) continue;
			return stop;
		}
		return -1;
	}

	/** Non-overlapping matches, left to right, longest first. With separated phrases, see the constructor. */
	match(text: string): WordMatch[] {
		if (this.size === 0 || !text) return [];
		const lower = text.toLowerCase();
		const found: WordMatch[] = [];
		let i = 0;
		while (i < lower.length) {
			let node: Node | undefined = this.root;
			let best: { to: number; key: string } | null = null;
			for (let j = i; j < lower.length; j++) {
				node = node.children.get(lower[j]);
				if (!node) break;
				for (const entry of node.entries) {
					const to = this.accept(entry, text, lower, i, j + 1);
					if (to > 0 && (!best || to > best.to)) best = { to, key: entry.key };
				}
			}
			if (best) {
				found.push({ from: i, to: best.to, words: this.words.get(best.key) ?? [] });
				i = best.to;
			} else {
				i++;
			}
		}
		return found;
	}

	/** Adds the separated phrases to the continuous matches; a separated phrase wins over a word inside it. */
	private withSplit(split: SplitIndex, text: string, found: WordMatch[]): WordMatch[] {
		const groups = [...this.matchEnglishSplit(split, text), ...this.matchJapaneseSplit(split, text)];
		if (groups.length === 0) return found;
		// Left to right by where each phrase starts; a phrase overlapping an earlier one is dropped.
		groups.sort((a, b) => a[0].from - b[0].from);
		// The phrase written out whole ("call sb out" in a word list) stays one continuous mark.
		const whole = (group: WordMatch[]) => {
			const hit = found[firstEndingAfter(found, group[0].from)];
			return hit !== undefined && hit.from <= group[0].from && hit.to >= group[group.length - 1].to;
		};
		const taken: WordMatch[] = []; // kept parts, sorted by start
		let pair = 0;
		for (const group of groups) {
			if (whole(group) || group.some((part) => overlapsAny(taken, part))) continue;
			pair++;
			for (const part of group) taken.splice(firstEndingAfter(taken, part.from), 0, { ...part, pair });
		}
		// Words outside every kept phrase stay; both lists are sorted, so one sweep merges them.
		const out: WordMatch[] = [];
		let k = 0;
		for (const match of found) {
			while (k < taken.length && taken[k].from < match.from) out.push(taken[k++]);
			if (!overlapsAny(taken, match)) out.push(match);
		}
		while (k < taken.length) out.push(taken[k++]);
		return out;
	}

	private matchEnglishSplit(split: SplitIndex, text: string): WordMatch[][] {
		if (split.english.size === 0) return [];
		const tokens: Token[] = [];
		for (const m of text.matchAll(EN_TOKEN)) tokens.push({ word: m[0].toLowerCase().replace(/’/g, "'"), from: m.index, to: m.index + m[0].length });
		const out: WordMatch[][] = [];
		for (let i = 0; i < tokens.length; i++) {
			const patterns = split.english.get(tokens[i].word);
			if (!patterns || usedAsNoun(text, tokens, i)) continue;
			for (const pattern of patterns) {
				const ranges = matchEnglishParts(text, tokens, i, pattern);
				if (!ranges) continue;
				const words = this.words.get(pattern.key) ?? [];
				out.push(ranges.map(([from, to]) => ({ from, to, words })));
				break;
			}
		}
		return out;
	}

	private matchJapaneseSplit(split: SplitIndex, text: string): WordMatch[][] {
		if (split.japanese.children.size === 0) return [];
		const out: WordMatch[][] = [];
		for (let i = 0; i < text.length; i++) {
			let node: Node | undefined = split.japanese;
			for (let j = i; j < text.length; j++) {
				node = node.children.get(text[j]);
				if (!node) break;
				for (const entry of node.entries) {
					const to = this.accept(entry, text, text, i, j + 1);
					if (to < 0) continue;
					const pattern = split.patterns[Number(entry.key)];
					const before = findJapaneseParts(text, i, pattern.ja.slice(0, -1));
					if (!before) continue;
					const words = this.words.get(pattern.key) ?? [];
					out.push([...before, [i, to] as [number, number]].map(([from, end]) => ({ from, to: end, words })));
				}
			}
		}
		return out;
	}
}

function insertInto(root: Node, text: string, tail: Tail, key: string) {
	let node = root;
	for (const ch of text.toLowerCase()) {
		let child = node.children.get(ch);
		if (!child) node.children.set(ch, (child = new Node()));
		node = child;
	}
	node.entries.push({ tail, key });
}

/** Index of the first range in sorted, non-overlapping `ranges` that ends after `at`. */
function firstEndingAfter(ranges: WordMatch[], at: number): number {
	let lo = 0;
	let hi = ranges.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (ranges[mid].to <= at) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

function overlapsAny(ranges: WordMatch[], range: WordMatch): boolean {
	const i = firstEndingAfter(ranges, range.from);
	return i < ranges.length && ranges[i].from < range.to;
}

interface Token {
	word: string;
	from: number;
	to: number;
}

/** Every form the first word of a phrase may take: called, takes, took, getting. */
function firstWordForms(word: string): string[] {
	const forms = new Set<string>();
	for (const { stem, suffixes } of englishForms(word)) for (const suffix of suffixes) forms.add(stem + suffix);
	for (const form of EN_IRREGULAR[word] ?? []) forms.add(form);
	// One-syllable words ending in a single consonant double it: get → getting, stop → stopped.
	if (/^[^aeiou]*[aeiou][bdgklmnprtz]$/.test(word)) {
		const doubled = word + word.slice(-1);
		forms.add(doubled + 'ing');
		if (!EN_IRREGULAR[word]) forms.add(doubled + 'ed');
	}
	return [...forms];
}

/** Whether the punctuation between two tokens breaks the clause. */
function breakBetween(text: string, a: Token, b: Token): boolean {
	return EN_BREAK.test(text.slice(a.to, b.from));
}

/** The first word right after a determiner or a possessive is a noun: the call came out, took a call out. */
function usedAsNoun(text: string, tokens: Token[], i: number): boolean {
	if (i === 0 || breakBetween(text, tokens[i - 1], tokens[i])) return false;
	const before = tokens[i - 1].word;
	return EN_DETERMINERS.has(before) || (/'s$/.test(before) && !EN_CONTRACTIONS.has(before));
}

function capitalized(text: string, token: Token): boolean {
	return /^\p{Lu}/u.test(text[token.from]);
}

/** Whether the words between two parts can fill the placeholder: him, it, that, the cost of travel, Mary, my, herself. */
function fillsSlot(text: string, words: Token[], slot: Slot, titleCase: boolean): boolean {
	if (words.length === 0) return false;
	const first = words[0].word;
	if (slot === 'reflexive') return words.length === 1 && EN_REFLEXIVES.has(first);
	if (slot === 'possessive') return words.length === 1 && (EN_POSSESSIVES.has(first) || (/'s$/.test(first) && !EN_CONTRACTIONS.has(first)));
	if (words.length === 1 && EN_OBJECT_PRONOUNS.has(first)) return slot !== 'person' || !EN_THING_PRONOUNS.has(first);
	// A name: Mary, Mary Smith. Not in Title Case text, where every word is capitalized (Calls Came Out).
	if (!titleCase && words.length <= 2 && words.every((w) => capitalized(text, w) && w.word !== 'i' && !isFunctionWord(w.word) && !EN_DETERMINERS.has(w.word))) return true;
	// A short noun phrase: a determiner, then content words, with "of" allowed inside (the cost of travel).
	if (words.length < 2 || !EN_DETERMINERS.has(first)) return false;
	const rest = words.slice(1);
	const last = rest[rest.length - 1].word;
	if (last === 'of' || isFunctionWord(last)) return false;
	return rest.every((w, n) => (w.word === 'of' && n > 0) || (!isFunctionWord(w.word) && !EN_DETERMINERS.has(w.word) && !EN_OBJECT_PRONOUNS.has(w.word) && !EN_BREAK_WORDS.has(w.word)));
}

/**
 * Ranges of each part when the first part starts at token `start` (its first word in any form)
 * and every later part follows within SPLIT_GAP_WORDS words that fill the placeholder between,
 * with no clause break between.
 */
function matchEnglishParts(text: string, tokens: Token[], start: number, pattern: SplitPattern): Array<[number, number]> | null {
	const parts = pattern.en;
	if (!fits(text, tokens, start, parts[0], true)) return null;
	const ranges: Array<[number, number]> = [[tokens[start].from, tokens[start + parts[0].length - 1].to]];
	let at = start + parts[0].length;
	for (let p = 1; p < parts.length; p++) {
		const part = parts[p];
		let found = -1;
		const limit = Math.min(tokens.length - part.length, at + SPLIT_GAP_WORDS);
		for (let k = at; k <= limit; k++) {
			if (breakBetween(text, tokens[k - 1], tokens[k])) break;
			if (k > at && EN_BREAK_WORDS.has(tokens[k - 1].word)) break;
			if (fits(text, tokens, k, part, false) && fillsSlot(text, tokens.slice(at, k), pattern.slots[p - 1], capitalized(text, tokens[k]))) {
				found = k;
				break;
			}
		}
		if (found < 0) return null;
		ranges.push([tokens[found].from, tokens[found + part.length - 1].to]);
		at = found + part.length;
	}
	// "off the table", "out of nowhere": the last word is a preposition here, not the phrase's particle.
	const lastWord = parts[parts.length - 1][parts[parts.length - 1].length - 1];
	if (!pattern.trailing && parts.length > 1 && EN_PARTICLES.has(lastWord) && at < tokens.length && !breakBetween(text, tokens[at - 1], tokens[at]) && EN_PREPOSITION_OBJECT.has(tokens[at].word)) return null;
	return ranges;
}

/** Whether the words of `part` sit at token k, side by side; the first word of the first part may be inflected. */
function fits(text: string, tokens: Token[], k: number, part: string[], inflected: boolean): boolean {
	if (k + part.length > tokens.length) return false;
	for (let w = 0; w < part.length; w++) {
		if (!(w === 0 && inflected) && tokens[k + w].word !== part[w]) return false;
		if (w > 0 && !/^[\s-]+$/.test(text.slice(tokens[k + w - 1].to, tokens[k + w].from))) return false;
	}
	return true;
}

/** Ranges of the parts before the last one, each found close before the next, nearest first. */
function findJapaneseParts(text: string, end: number, parts: string[]): Array<[number, number]> | null {
	const ranges: Array<[number, number]> = [];
	let cursor = end;
	for (let p = parts.length - 1; p >= 0; p--) {
		const part = parts[p];
		// No room before the next part: lastIndexOf would otherwise clamp to 0 and find the next part itself.
		if (cursor - part.length < 0) return null;
		const pos = text.lastIndexOf(part, cursor - part.length);
		const gap = text.slice(pos + part.length, cursor);
		if (pos < 0 || gap.length > SPLIT_GAP_CHARS || JA_BREAK.test(gap) || JA_PREDICATE.some((re) => re.test(gap))) return null;
		ranges.unshift([pos, pos + part.length]);
		cursor = pos;
	}
	return ranges;
}

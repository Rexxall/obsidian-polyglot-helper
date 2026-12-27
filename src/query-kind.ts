/**
 * What the one button in the lookup panel does with the text in the box. A word is looked up, a sentence is translated.
 * Pure and quick: it runs on every keystroke, so that the button can say what it will do before it is pressed.
 */
export type QueryKind = 'word' | 'sentence';

const KANA_OR_HAN = /[぀-ヿ㐀-鿿豈-﫿々〆]/;
/** Marks that only a sentence has inside or at its end. */
const CJK_STOP = /[。！？!?、，,；;…]/;
/** は が を も に right after a kanji or katakana, closed by a polite ending: 「私は学生です」, but not 「お疲れ様でした」. */
const POLITE_CLAUSE = /[㐀-鿿々ァ-ヶー][はがをもに].*(?:です|ます|でした|ました|ません|ください|でしょう|ましょう)か?$/;
/** "I agree", "it's late": a short line that starts with its subject is a sentence, not a phrase to look up. */
const SUBJECT_FIRST = /^(?:i|you|he|she|it|we|they|this|that|there|these|those)(?:['’](?:m|re|s|ve|ll|d))?\s/i;

/** The longest word or set phrase, in characters, that has hiragana or is all kanji. */
const CJK_MAX = 10;
/** Loanwords and compounds with katakana and no hiragana run longer: インターナショナルスクール. */
const KATAKANA_MAX = 20;
/** "as a matter of fact" is five words; a line that long is more often a sentence, and the other choice is one click away. */
const LATIN_MAX = 4;

function lineKind(line: string): QueryKind {
	if (KANA_OR_HAN.test(line)) {
		const text = line.replace(/\s+/g, '');
		if (CJK_STOP.test(text) || POLITE_CLAUSE.test(text)) return 'sentence';
		const max = /[ァ-ヶ]/.test(text) && !/[ぁ-ゖ]/.test(text) ? KATAKANA_MAX : CJK_MAX;
		return [...text].length > max ? 'sentence' : 'word';
	}
	const words = line.split(/\s+/);
	// One word stays a word whatever follows it: "etc.", "Hello!"
	if (words.length === 1) return 'word';
	return words.length > LATIN_MAX || /[.!?…]$|[,;:]\s/.test(line) || SUBJECT_FIRST.test(line) ? 'sentence' : 'word';
}

/** Several lines are words only when each line is one: a pasted list is looked up line by line. */
export function queryKind(text: string): QueryKind {
	const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
	return lines.some((line) => lineKind(line) === 'sentence') ? 'sentence' : 'word';
}

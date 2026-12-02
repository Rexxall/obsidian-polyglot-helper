import { rubyParts, type SavedEntry } from './phrase-index';
import { tr } from './shared/i18n';

/**
 * The phrase as a reader meets it: the Japanese or English in one line, with readings set small
 * over the kanji only (no second line of kana to match up by eye). Readings float above the kanji
 * instead of taking width, so 対照群 stays tight even when たいしょうぐん is longer; screen readers
 * hear the phrase once and then its reading, not the two interleaved. A reading that will not line
 * up with the phrase moves to the tooltip instead of being shown wrong.
 */
export function renderForeign(parent: HTMLElement, entry: SavedEntry, cls = 'polyglot-phrase-foreign'): HTMLElement {
	const el = parent.createDiv({ cls, attr: { lang: entry.kind } });
	const parts = entry.kind === 'ja' && entry.reading && entry.reading !== entry.foreign ? rubyParts(entry.foreign, entry.reading) : null;
	if (!parts) {
		if (entry.kind === 'ja') appendKept(el, entry.foreign);
		else el.setText(entry.foreign);
		if (entry.reading && entry.reading !== entry.foreign) el.setAttr('title', entry.reading);
		return el;
	}
	el.addClass('has-ruby');
	// Keep the last few kana with what comes before them, so a line never ends on a lone 「る」 or 「いる」.
	const last = parts[parts.length - 1];
	const shortTail = !last.r && [...last.t].length <= 5 && !!parts[parts.length - 2]?.r;
	let host: HTMLElement = el;
	parts.forEach((part, i) => {
		if (shortTail && i === parts.length - 2) host = el.createSpan({ cls: 'pg-keep' });
		if (!part.r) {
			if (i === parts.length - 1 && !shortTail) appendKept(host, part.t);
			else host.appendText(part.t);
			return;
		}
		const base = host.createSpan({ cls: 'pg-ruby', text: part.t });
		// Counts for the CSS, which turns them into room from the real sizes. Room is taken only on a side
		// where the reading could hit something: the start of the phrase, or another reading next to it
		// or only a kana or two away (two readings overhanging one の would meet over it).
		base.style.setProperty('--pg-r', String(part.r.length));
		base.style.setProperty('--pg-t', String(part.t.length));
		if (i === 0 || near(parts, i, -1)) base.addClass('is-room-before');
		if (near(parts, i, 1)) base.addClass('is-room-after');
		base.createSpan({ cls: 'pg-rt', text: part.r, attr: { 'aria-hidden': 'true' } });
	});
	el.createSpan({ cls: 'polyglot-sr', text: tr(`，读作${entry.reading}`, `, read ${entry.reading}`) });
	return el;
}

/** Foreign line, then what it means in your words. */
export function renderPhrase(parent: HTMLElement, entry: SavedEntry, detail?: (host: HTMLElement) => void) {
	renderForeign(parent, entry);
	if (detail) detail(parent);
	else if (entry.native) parent.createDiv({ cls: 'polyglot-phrase-detail', text: entry.native });
}

/** Another reading on that side, right next to this one or past at most two plain characters. */
function appendKept(el: HTMLElement, text: string) {
	const chars = [...text];
	if (chars.length <= 3) { el.createSpan({ cls: 'pg-keep', text }); return; }
	el.appendText(chars.slice(0, -3).join(''));
	el.createSpan({ cls: 'pg-keep', text: chars.slice(-3).join('') });
}

function near(parts: { t: string; r?: string }[], i: number, dir: 1 | -1): boolean {
	const next = parts[i + dir];
	if (!next) return false;
	if (next.r) return true;
	return [...next.t].length <= 2 && !!parts[i + 2 * dir]?.r;
}

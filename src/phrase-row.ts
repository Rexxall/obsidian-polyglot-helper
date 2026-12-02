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
		// Counts for the CSS, which turns them into room from the real sizes. Room is taken only after a reading
		// whose next reading is close enough to meet it, and only as much as the two overhangs need beyond the
		// plain kana between them, so 「対照群の設定」 keeps its の tight instead of opening a gap on each side.
		base.style.setProperty('--pg-r', String(part.r.length));
		base.style.setProperty('--pg-t', String(part.t.length));
		// At the start of the phrase the reading sits flush left over its kanji, as Japanese typesetting does
		// at a line head, so the phrase starts at the card's edge instead of one reading-overhang in.
		if (i === 0) base.addClass('is-head');
		const between = parts[i + 1] && !parts[i + 1].r ? [...parts[i + 1].t].length : 0;
		const next = between ? parts[i + 2] : parts[i + 1];
		if (next?.r && between <= 3) {
			base.addClass('is-room-after');
			base.style.setProperty('--pg-k', String(between));
			base.style.setProperty('--pg-nr', String(next.r.length));
			base.style.setProperty('--pg-nt', String(next.t.length));
		}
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

/** Glue the last three characters to what comes before, so a line never ends on one lone kana. */
function appendKept(el: HTMLElement, text: string) {
	const chars = [...text];
	if (chars.length <= 3) { el.createSpan({ cls: 'pg-keep', text }); return; }
	el.appendText(chars.slice(0, -3).join(''));
	el.createSpan({ cls: 'pg-keep', text: chars.slice(-3).join('') });
}

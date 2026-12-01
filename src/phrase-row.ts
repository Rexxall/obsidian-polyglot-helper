import { rubyParts, type SavedEntry } from './phrase-index';
import { tr } from './shared/i18n';

/** Reading size relative to the phrase (matches .pg-rt), and how far a reading may overhang before it gets room. */
const RT_EM = 0.52;
const SLACK_EM = 0.3;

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
		el.setText(entry.foreign);
		if (entry.reading && entry.reading !== entry.foreign) el.setAttr('title', entry.reading);
		return el;
	}
	el.addClass('has-ruby');
	for (const part of parts) {
		if (!part.r) {
			el.appendText(part.t);
			continue;
		}
		const base = el.createSpan({ cls: 'pg-ruby', text: part.t });
		// A reading much wider than its kanji gets a little room on each side, just enough that it
		// neither runs into the next reading nor out of the card; short ones add nothing.
		const extra = (part.r.length * RT_EM - part.t.length - SLACK_EM) / 2;
		if (extra > 0) base.style.setProperty('--pg-ruby-pad', `${extra.toFixed(2)}em`);
		base.createSpan({ cls: 'pg-rt', text: part.r, attr: { 'aria-hidden': 'true' } });
	}
	el.createSpan({ cls: 'polyglot-sr', text: tr(`，读作${entry.reading}`, `, read ${entry.reading}`) });
	return el;
}

/** Foreign line, then what it means in your words. */
export function renderPhrase(parent: HTMLElement, entry: SavedEntry, detail?: (host: HTMLElement) => void) {
	renderForeign(parent, entry);
	if (detail) detail(parent);
	else if (entry.native) parent.createDiv({ cls: 'polyglot-phrase-detail', text: entry.native });
}

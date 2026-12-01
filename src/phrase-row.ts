import { rubyParts, type SavedEntry } from './phrase-index';

/**
 * The phrase as a reader meets it: the Japanese or English in one line, with readings set small
 * over the kanji only (no second line of kana to match up by eye). A reading that will not line up
 * with the phrase moves to the tooltip instead of being shown wrong.
 */
export function renderForeign(parent: HTMLElement, entry: SavedEntry, cls = 'polyglot-phrase-foreign'): HTMLElement {
	const el = parent.createDiv({ cls, attr: { lang: entry.kind } });
	const parts = entry.kind === 'ja' && entry.reading && entry.reading !== entry.foreign ? rubyParts(entry.foreign, entry.reading) : null;
	if (!parts) {
		el.setText(entry.foreign);
		if (entry.reading && entry.reading !== entry.foreign) el.setAttr('title', entry.reading);
		return el;
	}
	for (const part of parts) {
		if (!part.r) {
			el.appendText(part.t);
			continue;
		}
		const ruby = el.createEl('ruby', { text: part.t });
		ruby.createEl('rt', { text: part.r });
	}
	return el;
}

/** Foreign line, then what it means in your words. */
export function renderPhrase(parent: HTMLElement, entry: SavedEntry, detail?: (host: HTMLElement) => void) {
	renderForeign(parent, entry);
	if (detail) detail(parent);
	else if (entry.native) parent.createDiv({ cls: 'polyglot-phrase-detail', text: entry.native });
}

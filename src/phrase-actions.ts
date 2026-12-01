import { MarkdownView, Notice, SuggestModal, TFile, type App, type Editor } from 'obsidian';
import type PolyglotHelper from './main';
import { collectEntries, dueState, entriesForNote, searchEntries, type SavedEntry } from './phrase-index';
import { tr } from './shared/i18n';

/** Every saved entry, rebuilt only after the word list changes. */
export class EntryCache {
	private entries: SavedEntry[] | null = null;
	constructor(private plugin: PolyglotHelper) {}
	invalidate() {
		this.entries = null;
	}
	all(): SavedEntry[] {
		if (!this.entries) this.entries = collectEntries(this.plugin.settings.japaneseVocabItems, this.plugin.settings.englishVocabItems);
		return this.entries;
	}
}

/** The note being written or read: the most recent Markdown leaf in the main area, even while a side panel has focus. */
export function writingView(app: App): MarkdownView | null {
	const view = app.workspace.getMostRecentLeaf()?.view;
	return view instanceof MarkdownView ? view : null;
}

export function noteEntries(cache: EntryCache, file: TFile, view?: MarkdownView | null): SavedEntry[] {
	// Order by place in the note only when its text is already in memory; never read the file for it.
	const text = view?.file === file ? view.editor?.getValue() : undefined;
	return entriesForNote(cache.all(), file.basename, text);
}

/**
 * Put the phrase where you are writing. Using a saying you were due to practise counts as
 * remembering it, so it moves on in the schedule.
 */
export async function useEntry(plugin: PolyglotHelper, entry: SavedEntry, editor?: Editor | null): Promise<void> {
	const target = editor ?? (writingView(plugin.app)?.getMode() === 'source' ? writingView(plugin.app)?.editor : null);
	if (target) {
		target.replaceSelection(entry.foreign);
		target.focus();
	} else {
		await navigator.clipboard.writeText(entry.foreign);
		new Notice(tr(`已复制「${entry.foreign}」，切到编辑模式就能直接插入`, `Copied "${entry.foreign}". In editing view it goes straight into the note.`));
	}
	if (dueState(entry).kind === 'due') await plugin.learningTracker.recordItemReview(entry.item, 4);
}

/** Jump to the sentence an entry came from, in the note that is open. */
export function revealSource(app: App, entry: SavedEntry): boolean {
	const view = writingView(app);
	if (!view?.file || view.file.basename !== entry.note) return false;
	const text = view.editor.getValue();
	for (const probe of [entry.produce ? entry.native : entry.foreign, entry.context, entry.foreign, entry.native]) {
		const at = probe ? text.indexOf(probe) : -1;
		if (at < 0) continue;
		const from = view.editor.offsetToPos(at);
		if (view.getMode() === 'source') {
			view.editor.setSelection(from, view.editor.offsetToPos(at + probe.length));
			view.editor.scrollIntoView({ from, to: from }, true);
		} else {
			view.setEphemeralState({ line: from.line });
		}
		return true;
	}
	return false;
}

const HIGHLIGHT = 'polyglot-margin-source';
type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void };
const registry = (): HighlightRegistry | undefined => (window.CSS as unknown as { highlights?: HighlightRegistry }).highlights;

/**
 * While the pointer is on a margin row, mark its sentence in the note: the line from margin to text.
 * Uses the CSS Custom Highlight API on what is already rendered, so nothing in the note re-renders.
 */
export function markSource(app: App, entry: SavedEntry | null): void {
	const reg = registry();
	if (!reg) return;
	reg.delete(HIGHLIGHT);
	const view = writingView(app);
	if (!entry || !view?.file || view.file.basename !== entry.note) return;
	const host = view.contentEl.querySelector(view.getMode() === 'source' ? '.cm-content' : '.markdown-preview-view');
	if (!host) return;
	const probes = [entry.produce ? entry.native : entry.foreign, entry.foreign].filter((p) => p.length > 0);
	const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const text = node.nodeValue ?? '';
		for (const probe of probes) {
			const at = text.indexOf(probe);
			if (at < 0) continue;
			const range = document.createRange();
			range.setStart(node, at);
			range.setEnd(node, at + probe.length);
			const Ctor = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
			if (Ctor) reg.set(HIGHLIGHT, new Ctor(range));
			return;
		}
	}
}

/** Second line of a result: your words, and where you saved it. */
export function entryDetail(entry: SavedEntry): string {
	return [entry.native, entry.note ? `《${entry.note}》` : ''].filter(Boolean).join(' · ');
}

/** "How do I say …": search what you saved, Enter puts it in the note. The keyboard way to the margin's search. */
export class PhraseSearchModal extends SuggestModal<SavedEntry> {
	private editor: Editor | null;
	private file: TFile | null;
	constructor(private plugin: PolyglotHelper, private cache: EntryCache) {
		super(plugin.app);
		const view = writingView(plugin.app);
		this.editor = view?.getMode() === 'source' ? view.editor : null;
		this.file = view?.file ?? null;
		this.modalEl.addClass('polyglot-root', 'polyglot-phrase-search');
		this.setPlaceholder(tr('想说什么？输入中文或外语', 'What do you want to say? Type it in any language'));
		this.setInstructions([
			{ command: '↵', purpose: this.editor ? tr('插进笔记', 'insert into the note') : tr('复制', 'copy') },
			{ command: 'esc', purpose: tr('关闭', 'close') },
		]);
		this.emptyStateText = tr('没存过这样的说法', 'Nothing saved like that');
	}
	getSuggestions(query: string): SavedEntry[] {
		if (query.trim()) return searchEntries(this.cache.all(), query);
		return this.file ? noteEntries(this.cache, this.file, writingView(this.app)) : [];
	}
	renderSuggestion(entry: SavedEntry, el: HTMLElement) {
		el.addClass('polyglot-phrase-hit');
		const main = el.createDiv({ cls: 'polyglot-phrase-hit-main' });
		main.createSpan({ cls: 'polyglot-phrase-foreign', text: entry.foreign, attr: { lang: entry.kind } });
		if (entry.reading && entry.reading !== entry.foreign) main.createSpan({ cls: 'polyglot-phrase-reading', text: entry.reading });
		el.createDiv({ cls: 'polyglot-phrase-detail', text: entryDetail(entry) });
	}
	onChooseSuggestion(entry: SavedEntry) {
		void useEntry(this.plugin, entry, this.editor);
	}
}

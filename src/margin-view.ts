import { ItemView, MarkdownView, setIcon, type WorkspaceLeaf } from 'obsidian';
import type PolyglotHelper from './main';
import { EntryCache, entryDetail, markSource, noteEntries, revealSource, useEntry, writingView } from './phrase-actions';
import { dueState, searchEntries, type SavedEntry } from './phrase-index';
import { tr } from './shared/i18n';

export const PHRASE_MARGIN_VIEW_TYPE = 'polyglot-phrase-margin';

/**
 * The margin: next to the note you are in, what that note gave you. Type in the box and it
 * becomes a reverse search over everything you saved, and a hit goes into the note.
 * Renders only while visible; switching notes costs one filter over the word list.
 */
export class PhraseMarginView extends ItemView {
	private input!: HTMLInputElement;
	private body!: HTMLElement;
	private hits: SavedEntry[] = [];
	private active = -1;
	private stale = true;
	private frame = 0;

	constructor(leaf: WorkspaceLeaf, private plugin: PolyglotHelper, private cache: EntryCache) {
		super(leaf);
	}

	getViewType() {
		return PHRASE_MARGIN_VIEW_TYPE;
	}
	getDisplayText() {
		return tr('这篇的说法', 'Phrases in this note');
	}
	getIcon() {
		return 'messages-square';
	}

	async onOpen() {
		const root = this.contentEl;
		root.empty();
		root.addClass('polyglot-root', 'ap', 'ap-view', 'polyglot-margin');
		const search = root.createDiv({ cls: 'polyglot-margin-search' });
		this.input = search.createEl('input', {
			type: 'search',
			attr: { placeholder: tr('想说什么？', 'How do I say…'), 'aria-label': tr('在存过的说法里找', 'Search what you saved'), spellcheck: 'false' },
		});
		this.body = root.createDiv({ cls: 'polyglot-margin-body' });
		this.registerDomEvent(this.input, 'input', () => this.render());
		this.registerDomEvent(this.input, 'keydown', (e) => this.onKey(e));
		this.registerEvent(this.app.workspace.on('file-open', () => this.schedule()));
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', (leaf) => {
				if (leaf === this.leaf ? this.stale : leaf?.view instanceof MarkdownView) this.schedule();
			}),
		);
		// @ts-ignore: the plugin's own workspace event, fired after every save
		this.registerEvent(this.app.workspace.on('polyglot-settings-change', () => this.schedule()));
		this.render();
	}

	async onClose() {
		window.cancelAnimationFrame(this.frame);
		markSource(this.app, null);
	}

	/** One render per frame at most, and none while the panel is hidden. */
	private schedule() {
		this.stale = true;
		if (!this.containerEl.isShown() || this.frame) return;
		this.frame = window.requestAnimationFrame(() => {
			this.frame = 0;
			this.render();
		});
	}

	private render() {
		this.stale = false;
		markSource(this.app, null);
		this.body.empty();
		const query = this.input.value.trim();
		this.active = -1;
		if (query) return this.renderSearch(query);
		this.hits = [];
		const view = writingView(this.app);
		const file = view?.file;
		if (!file) return this.renderEmpty('file-text', tr('打开一篇笔记', 'Open a note'), tr('这里会列出它收过的说法和生词。', 'Phrases and words saved from it show here.'));
		const entries = noteEntries(this.cache, file, view);
		const head = this.body.createDiv({ cls: 'polyglot-margin-head' });
		head.createDiv({ cls: 'polyglot-margin-note', text: file.basename });
		if (!entries.length) {
			return this.renderEmpty('messages-square', tr('这篇还没收过词句', 'Nothing saved from this note yet'), tr('让 AI 从这篇挑几句值得学的说法。', 'Let the AI pick a few phrases worth learning from it.'), {
				text: tr('从这篇学说法', 'Learn to say it'),
				run: () => void this.plugin.openPickModal(),
			});
		}
		const sayings = entries.filter((e) => e.produce);
		const words = entries.filter((e) => !e.produce);
		if (sayings.length) this.renderGroup(tr('说法', 'Sayings'), sayings, false);
		if (words.length) this.renderGroup(tr('生词', 'Words'), words, false);
		const foot = this.body.createDiv({ cls: 'polyglot-margin-foot' });
		const more = foot.createEl('button', { cls: 'polyglot-link', text: tr('再从这篇挑几句', 'Pick more from this note') });
		more.addEventListener('click', () => void this.plugin.openPickModal());
	}

	private renderSearch(query: string) {
		this.hits = searchEntries(this.cache.all(), query);
		if (!this.hits.length) {
			return this.renderEmpty('search-x', tr(`没存过「${query}」`, `Nothing saved for "${query}"`), tr('查词时加进生词本，或者从笔记学说法，存过的都能在这里找到。', 'Words you add while looking up, and sayings from your notes, can all be found here.'));
		}
		this.active = 0;
		this.renderGroup(tr(`${this.hits.length} 条`, `${this.hits.length} found`), this.hits, true);
	}

	private renderGroup(title: string, entries: SavedEntry[], searching: boolean) {
		this.body.createDiv({ cls: 'ap-section-title polyglot-margin-group-title', text: title });
		const list = this.body.createDiv({ cls: 'polyglot-margin-list', attr: { role: 'listbox' } });
		entries.forEach((entry, i) => {
			const row = list.createDiv({ cls: 'polyglot-margin-row', attr: { role: 'option', tabindex: '0', 'data-index': String(i) } });
			if (searching && i === this.active) row.addClass('is-active');
			const main = row.createDiv({ cls: 'polyglot-margin-main' });
			const line = main.createDiv({ cls: 'polyglot-margin-line' });
			line.createSpan({ cls: 'polyglot-phrase-foreign', text: entry.foreign, attr: { lang: entry.kind } });
			if (entry.reading && entry.reading !== entry.foreign) line.createSpan({ cls: 'polyglot-phrase-reading', text: entry.reading });
			const detail = searching ? entryDetail(entry) : entry.native;
			if (detail) main.createDiv({ cls: 'polyglot-phrase-detail', text: detail });
			if (searching) row.createSpan({ cls: 'polyglot-margin-enter', text: writingView(this.app)?.getMode() === 'source' ? tr('↵ 插入', '↵ Insert') : tr('↵ 复制', '↵ Copy') });
			if (!searching) {
				// Due ones get a dot; the rest say when they come back. A word on every row would be noise.
				const due = dueState(entry).kind === 'due';
				const mark = row.createSpan({ cls: due ? 'polyglot-margin-due is-due' : 'polyglot-margin-due', text: due ? '' : dueText(entry) });
				if (due) mark.setAttr('aria-label', tr('该复习了', 'Due for review'));
			}
			const act = () => {
				if (searching) void useEntry(this.plugin, entry);
				else revealSource(this.app, entry);
			};
			row.addEventListener('click', act);
			if (!searching) {
				const on = () => {
					row.addClass('is-linked');
					markSource(this.app, entry);
				};
				const off = () => {
					row.removeClass('is-linked');
					markSource(this.app, null);
				};
				row.addEventListener('mouseenter', on);
				row.addEventListener('mouseleave', off);
				row.addEventListener('focus', on);
				row.addEventListener('blur', off);
			}
			row.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' && !e.isComposing) act();
			});
			row.setAttr('aria-label', searching ? tr('插进笔记', 'Insert into the note') : tr('跳到原句', 'Go to the sentence'));
		});
	}

	private renderEmpty(icon: string, title: string, desc: string, action?: { text: string; run: () => void }) {
		const box = this.body.createDiv({ cls: 'polyglot-margin-empty' });
		setIcon(box.createDiv({ cls: 'polyglot-margin-empty-icon' }), icon);
		box.createDiv({ cls: 'polyglot-margin-empty-title', text: title });
		box.createDiv({ cls: 'polyglot-margin-empty-desc', text: desc });
		if (action) box.createEl('button', { cls: 'mod-cta', text: action.text }).addEventListener('click', action.run);
	}

	/** Arrow keys walk the hits, Enter uses the highlighted one, Escape clears the search. */
	private onKey(e: KeyboardEvent) {
		// Safari reports the IME's Enter as keyCode 229 without isComposing.
		if (e.isComposing || (e as { keyCode?: number }).keyCode === 229) return;
		if (e.key === 'Escape' && this.input.value) {
			this.input.value = '';
			this.render();
			e.preventDefault();
			return;
		}
		if (!this.hits.length) return;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			this.active = (this.active + (e.key === 'ArrowDown' ? 1 : this.hits.length - 1)) % this.hits.length;
			this.body.querySelectorAll('.polyglot-margin-row').forEach((row, i) => row.toggleClass('is-active', i === this.active));
			this.body.querySelector('.polyglot-margin-row.is-active')?.scrollIntoView({ block: 'nearest' });
			e.preventDefault();
		} else if (e.key === 'Enter' && this.active >= 0) {
			void useEntry(this.plugin, this.hits[this.active]);
			e.preventDefault();
		}
	}
}

function dueText(entry: SavedEntry): string {
	const s = dueState(entry);
	if (s.kind === 'mastered') return tr('记住了', 'Learned');
	if (s.kind === 'due') return tr('该复习', 'Due');
	return s.days === 1 ? tr('明天', 'Tomorrow') : tr(`${s.days} 天后`, `In ${s.days} d`);
}

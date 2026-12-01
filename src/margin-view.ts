import { ItemView, MarkdownView, setIcon, type WorkspaceLeaf } from 'obsidian';
import type PolyglotHelper from './main';
import { EntryCache, markSource, noteEntries, renderDetail, revealSource, useEntry, writingEditor, writingView } from './phrase-actions';
import { dueState, searchEntries, type SavedEntry } from './phrase-index';
import { renderPhrase } from './phrase-row';
import { tr } from './shared/i18n';
import { PickPanel, type PickSource } from './pick-panel';

export const PHRASE_MARGIN_VIEW_TYPE = 'polyglot-phrase-margin';
const LIST_ID = 'polyglot-margin-list';
const CJK_HAN = /[㐀-鿿]/;

/**
 * The margin: next to the note you are in, what that note gave you. Type in the box and it
 * becomes a reverse search over everything you saved, and a hit goes into the note.
 * Renders only while visible; switching notes costs one filter over the word list.
 */
export class PhraseMarginView extends ItemView {
	private input!: HTMLInputElement;
	private body!: HTMLElement;
	/** What the rows show, in order; search hits or this note's entries. */
	private shown: SavedEntry[] = [];
	private searching = false;
	/** Highlighted search hit, driven from the search box. */
	private active = -1;
	private stale = true;
	private frame = 0;
	/** While the AI picks from a note, the panel shows that, pinned to the note it started from. */
	private pick: PickPanel | null = null;
	private searchEl!: HTMLElement;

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
		const search = (this.searchEl = root.createDiv({ cls: 'polyglot-margin-search' }));
		this.input = search.createEl('input', {
			type: 'search',
			attr: {
				placeholder: tr('想说什么？', 'How do I say…'),
				'aria-label': tr('在存过的说法里找', 'Search what you saved'),
				'aria-controls': LIST_ID,
				'aria-autocomplete': 'list',
				spellcheck: 'false',
			},
		});
		this.body = root.createDiv({ cls: 'polyglot-margin-body' });
		this.registerDomEvent(this.input, 'input', () => this.render());
		this.registerDomEvent(this.input, 'keydown', (e) => this.onInputKey(e));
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
		this.pick?.close();
		this.cancelScheduled();
		markSource(this.app, null);
	}

	private cancelScheduled() {
		if (!this.frame) return;
		if (window.cancelIdleCallback) window.cancelIdleCallback(this.frame);
		else window.clearTimeout(this.frame);
		this.frame = 0;
	}

	/**
	 * Note switches and saves re-render when the browser is idle (at most half a second later), so
	 * the panel never shares a frame with the note that is opening. Typing in the box renders at once.
	 * Nothing renders while the panel is hidden.
	 */
	private schedule() {
		this.stale = true;
		if (this.pick || !this.containerEl.isShown() || this.frame) return;
		const run = () => {
			this.frame = 0;
			this.render();
		};
		this.frame = window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 500 }) : window.setTimeout(run, 150);
	}

	/**
	 * Pick phrases from a note right here. Switching notes meanwhile leaves the picks alone; closing
	 * or saving brings back the list of whatever note is open then.
	 */
	startPick(source: PickSource) {
		if (this.pick?.source.file.path === source.file.path) return;
		this.pick?.close();
		this.cancelScheduled();
		markSource(this.app, null);
		this.body.empty();
		this.searchEl.hide();
		this.contentEl.addClass('is-picking');
		const pick = new PickPanel(this.plugin, source, this.body, () => {
			if (this.pick !== pick) return;
			this.pick = null;
			this.contentEl.removeClass('is-picking');
			this.searchEl.show();
			this.render();
		});
		this.pick = pick;
		pick.open();
	}

	private render() {
		if (this.pick) return;
		this.cancelScheduled();
		this.stale = false;
		markSource(this.app, null);
		// A save re-renders the list; keep keyboard focus on the same entry.
		const focusedKey = (document.activeElement as HTMLElement | null)?.closest?.('.polyglot-margin-row')?.getAttr('data-key');
		this.body.empty();
		this.input.removeAttribute('aria-activedescendant');
		const query = this.input.value.trim();
		this.searching = !!query;
		this.active = -1;
		this.shown = [];
		if (query) this.renderSearch(query);
		else this.renderNote();
		if (focusedKey) this.rowEls().find((row) => row.getAttr('data-key') === focusedKey)?.focus();
	}

	private renderNote() {
		const view = writingView(this.app);
		const file = view?.file;
		if (!file) return this.renderEmpty(tr('打开一篇笔记', 'Open a note'), tr('这里会列出它收过的说法和生词。', 'Phrases and words saved from it show here.'));
		const entries = noteEntries(this.cache, file, view);
		this.body.createDiv({ cls: 'polyglot-margin-note', text: file.basename, attr: { title: file.path } });
		if (!entries.length) {
			return this.renderEmpty(tr('这篇还没收过词句', 'Nothing saved from this note yet'), tr('让 AI 从这篇挑几句值得学的说法。', 'Let the AI pick a few phrases worth learning from it.'), {
				text: tr('从这篇学说法', 'Learn to say it'),
				run: () => void this.plugin.openPick(),
			});
		}
		const sayings = entries.filter((e) => e.produce);
		const words = entries.filter((e) => !e.produce);
		this.shown = [...sayings, ...words];
		const list = this.body.createDiv({ cls: 'polyglot-margin-lists', attr: { id: LIST_ID, role: 'listbox', 'aria-label': tr('这篇收过的说法和生词', 'Saved from this note') } });
		if (sayings.length) this.renderGroup(list, tr('说法', 'Sayings'), sayings, 0);
		if (words.length) this.renderGroup(list, tr('生词', 'Words'), words, sayings.length);
		this.setRoving(0);

		const due = entries.filter((e) => dueState(e).kind === 'due');
		const foot = this.body.createDiv({ cls: 'polyglot-margin-foot' });
		if (due.length) this.footButton(foot, 'repeat', tr(`练这篇的 ${due.length} 句`, `Practise ${due.length} from this note`), () => void this.plugin.reviewThese(due.map((e) => e.item)));
		this.footButton(foot, 'plus', tr('再从这篇挑几句', 'Pick more from this note'), () => void this.plugin.openPick());
		this.footButton(foot, 'library-big', tr('说法本', 'Phrasebook'), () => void this.plugin.activatePhrasebook());
	}

	private renderSearch(query: string) {
		const hits = searchEntries(this.cache.all(), query);
		if (!hits.length) {
			// The moment you know exactly what you want to say: offer to find out, not just explain.
			const lookUp = CJK_HAN.test(query) && !/[぀-ヿ]/.test(query);
			return this.renderEmpty(
				tr(`没存过「${query}」`, `Nothing saved for "${query}"`),
				lookUp ? tr('查一下日语怎么说，觉得好再收进词表。', 'Look up how to say it in Japanese, then keep it if you like it.') : tr('查词时收进的词和从笔记学的说法，都能在这里找到。', 'Words you add while looking up, and sayings from your notes, can all be found here.'),
				lookUp ? { text: tr(`查「${query}」用日语怎么说`, `How to say "${query}" in Japanese`), run: () => void this.plugin.processQuickJapanese(query, false) } : undefined,
			);
		}
		this.shown = hits;
		this.active = 0;
		const file = writingView(this.app)?.file;
		const into = writingEditor(this.app) && file ? tr(`回车插进《${file.basename}》`, `Enter inserts into "${file.basename}"`) : tr('回车复制', 'Enter copies');
		const list = this.body.createDiv({ cls: 'polyglot-margin-lists', attr: { id: LIST_ID, role: 'listbox', 'aria-label': tr('找到的说法', 'Phrases found') } });
		this.renderGroup(list, tr(`${hits.length >= 30 ? '前 30' : hits.length} 条 · ${into}`, `${hits.length >= 30 ? 'Top 30' : hits.length} · ${into}`), hits, 0);
		this.setRoving(0);
		this.markActive();
	}

	private renderGroup(list: HTMLElement, title: string, entries: SavedEntry[], offset: number) {
		const due = entries.filter((e) => dueState(e).kind === 'due').length;
		// When every row is due, the title says so once; dots only tell rows apart when they differ.
		const allDue = !this.searching && due === entries.length;
		const label = !this.searching && due ? `${title} · ${allDue ? tr(`${due} 句都该练了`, `all ${due} due`) : tr(`${due} 句该练`, `${due} due`)}` : title;
		const groupId = `${LIST_ID}-g${offset}`;
		list.createDiv({ cls: 'ap-section-title polyglot-margin-group-title', text: label, attr: { id: groupId } });
		const group = list.createDiv({ cls: 'polyglot-margin-list', attr: { role: 'group', 'aria-labelledby': groupId } });
		entries.forEach((entry, j) => {
			const i = offset + j;
			const row = group.createDiv({
				cls: 'polyglot-margin-row',
				attr: { role: 'option', id: `${LIST_ID}-${i}`, tabindex: '-1', 'data-index': String(i), 'data-key': `${entry.kind}:${entry.key}`, 'aria-selected': 'false' },
			});
			const main = row.createDiv({ cls: 'polyglot-margin-main' });
			renderPhrase(main, entry, this.searching ? (host) => renderDetail(host, entry) : undefined);
			const state = dueState(entry);
			const stateText = state.kind === 'due' ? tr('该练了', 'Due') : dueText(entry);
			if (!this.searching) {
				if (state.kind !== 'due') row.createSpan({ cls: 'polyglot-margin-due', text: stateText, attr: { 'aria-hidden': 'true' } });
				else if (!allDue) row.createSpan({ cls: 'polyglot-margin-due is-due', attr: { 'aria-hidden': 'true' } });
			}
			// Read after the phrase: when it comes back, and what Enter does.
			row.createSpan({ cls: 'polyglot-sr', text: `${this.searching ? '' : `${stateText}，`}${this.searching ? tr('回车插入', 'Enter to insert') : tr('回车跳到原句', 'Enter to go to the sentence')}` });

			row.addEventListener('click', () => this.act(i));
			row.addEventListener('keydown', (e) => this.onRowKey(e, i));
			if (!this.searching) {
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
		});
	}

	private renderEmpty(title: string, desc: string, action?: { text: string; run: () => void }) {
		const box = this.body.createDiv({ cls: 'polyglot-margin-empty' });
		marginGlyph(box.createDiv({ cls: 'polyglot-margin-empty-glyph', attr: { 'aria-hidden': 'true' } }));
		box.createDiv({ cls: 'polyglot-margin-empty-title', text: title });
		box.createDiv({ cls: 'polyglot-margin-empty-desc', text: desc });
		if (action) box.createEl('button', { cls: 'mod-cta', text: action.text }).addEventListener('click', action.run);
	}

	private footButton(parent: HTMLElement, icon: string, text: string, run: () => void) {
		const btn = parent.createEl('button', { cls: 'polyglot-margin-action' });
		setIcon(btn.createSpan({ cls: 'polyglot-margin-action-icon', attr: { 'aria-hidden': 'true' } }), icon);
		btn.createSpan({ text });
		btn.addEventListener('click', run);
	}

	private rowEls(): HTMLElement[] {
		return Array.from(this.body.querySelectorAll<HTMLElement>('.polyglot-margin-row'));
	}

	/** One tab stop for the list: the row that arrows would start from. */
	private setRoving(i: number) {
		this.rowEls().forEach((row, j) => row.setAttr('tabindex', j === i ? '0' : '-1'));
	}

	private markActive() {
		const rows = this.rowEls();
		rows.forEach((row, j) => {
			row.toggleClass('is-active', j === this.active);
			row.setAttr('aria-selected', String(j === this.active));
		});
		const row = rows[this.active];
		if (row) {
			this.input.setAttr('aria-activedescendant', row.id);
			row.scrollIntoView({ block: 'nearest' });
		}
	}

	private act(i: number) {
		const entry = this.shown[i];
		if (!entry) return;
		if (this.searching) void useEntry(this.plugin, entry);
		else revealSource(this.app, entry);
	}

	/** In the box: arrows walk the hits (or step into this note's list), Enter uses the highlighted hit, Escape clears. */
	private onInputKey(e: KeyboardEvent) {
		// Safari reports the IME's Enter as keyCode 229 without isComposing.
		if (e.isComposing || (e as { keyCode?: number }).keyCode === 229) return;
		if (e.key === 'Escape' && this.input.value) {
			this.input.value = '';
			this.render();
			e.preventDefault();
			return;
		}
		if (!this.shown.length) return;
		if (!this.searching) {
			if (e.key === 'ArrowDown') {
				this.rowEls()[0]?.focus();
				e.preventDefault();
			}
			return;
		}
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			this.active = (this.active + (e.key === 'ArrowDown' ? 1 : this.shown.length - 1)) % this.shown.length;
			this.setRoving(this.active);
			this.markActive();
			e.preventDefault();
		} else if (e.key === 'Enter' && this.active >= 0) {
			this.act(this.active);
			e.preventDefault();
		}
	}

	/** On a row: arrows move between rows, Enter or Space acts, Escape goes back to the box. */
	private onRowKey(e: KeyboardEvent, i: number) {
		if (e.isComposing) return;
		const rows = this.rowEls();
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			const next = e.key === 'ArrowDown' ? Math.min(i + 1, rows.length - 1) : i - 1;
			if (next < 0) this.input.focus();
			else {
				this.setRoving(next);
				rows[next].focus();
			}
			e.preventDefault();
		} else if (e.key === 'Enter' || e.key === ' ') {
			this.act(i);
			e.preventDefault();
		} else if (e.key === 'Escape') {
			this.input.focus();
			e.preventDefault();
		}
	}
}

function dueText(entry: SavedEntry): string {
	const s = dueState(entry);
	if (s.kind === 'mastered') return tr('记住了', 'Learned');
	if (s.kind === 'due') return tr('该练了', 'Due');
	return s.days === 1 ? tr('明天', 'Tomorrow') : tr(`${s.days} 天后`, `In ${s.days} d`);
}

/**
 * The panel's own mark: a page with one line picked out and a note beside it in the margin,
 * drawn in the theme's faint ink with its accent for the picked line and the note.
 */
function marginGlyph(host: HTMLElement) {
	const svg = host.createSvg('svg', { attr: { viewBox: '0 0 40 40', width: '40', height: '40', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } });
	svg.createSvg('rect', { attr: { x: '13', y: '6', width: '21', height: '28', rx: '3', class: 'pg-glyph-page' } });
	for (const [y, x2] of [[13, 29], [19, 29], [25, 24]]) svg.createSvg('line', { attr: { x1: '17', y1: String(y), x2: String(x2), y2: String(y), class: y === 19 ? 'pg-glyph-pick' : 'pg-glyph-line' } });
	svg.createSvg('line', { attr: { x1: '7', y1: '15', x2: '7', y2: '23', class: 'pg-glyph-note' } });
}

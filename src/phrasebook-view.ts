import { ItemView, Menu, Notice, Platform, TFile, setIcon, type WorkspaceLeaf } from 'obsidian';
import type PolyglotHelper from './main';
import { chat, describeAiError, isLocalAgent, isUsable } from './ai/kit';
import { EntryCache } from './phrase-actions';
import { dueState, parseGroups, searchEntries, type SavedEntry } from './phrase-index';
import { renderForeign, renderPhrase } from './phrase-row';
import { REVIEW_BATCH, findWordIn } from './review-session';
import type { ApiConfig, EnglishVocabularyItem, JapaneseVocabularyItem } from './types';
import { tr } from './shared/i18n';
import { confirmAction } from './shared/confirm-modal';
import { errorMessage } from './shared/errors';

export const PHRASEBOOK_VIEW_TYPE = 'polyglot-phrasebook';

type Mode = 'shelf' | 'tide' | 'topics';
type Page = 'today' | 'all';
const keyOf = (e: SavedEntry) => `${e.kind}:${e.key}`;
const NO_NOTE = '';
/** A lane shows this many chips before "N more", so one huge lane does not become a wall. */
const LANE_CAP = 30;
const same = (a: string, b: string) => a.replace(/[\s\p{P}]/gu, '') === b.replace(/[\s\p{P}]/gu, '');

/** Where in time an entry sits: the lanes of the tide, left (due) to right (settled). */
const LANES: { id: string; label: () => string; test: (e: SavedEntry, now: number) => boolean }[] = [
	{ id: 'due', label: () => tr('该练了', 'Due'), test: (e, now) => dueState(e, now).kind === 'due' },
	{ id: 'd1', label: () => tr('明天', 'Tomorrow'), test: (e, now) => laterDays(e, now) === 1 },
	{ id: 'w1', label: () => tr('一周内', 'This week'), test: (e, now) => inRange(laterDays(e, now), 2, 7) },
	{ id: 'far', label: () => tr('以后', 'Later'), test: (e, now) => laterDays(e, now) > 7 },
	{ id: 'done', label: () => tr('记住了', 'Learned'), test: (e) => e.mastered },
];
function laterDays(e: SavedEntry, now: number): number {
	const s = dueState(e, now);
	return s.kind === 'later' ? s.days : -1;
}
const inRange = (n: number, a: number, b: number) => n >= a && n <= b;

/** "2 句、3 个词": a saying card counts as 句, a looked-up word as 词, and a kind there is none of is left out. */
export function amount(entries: { produce: boolean }[]): string {
	const sayings = entries.filter((e) => e.produce).length;
	const words = entries.length - sayings;
	return [
		sayings ? tr(`${sayings} 句`, `${sayings} ${sayings === 1 ? 'saying' : 'sayings'}`) : '',
		words ? tr(`${words} 个词`, `${words} ${words === 1 ? 'word' : 'words'}`) : '',
	].filter(Boolean).join(tr('、', ', '));
}

/** What a practice button says: the words and sayings it starts, or, when more are due than one sitting takes, how many come first. */
function practiseText(due: SavedEntry[], zh = '练'): string {
	return due.length > REVIEW_BATCH ? tr(`先练 ${REVIEW_BATCH} 条`, `Practise ${REVIEW_BATCH} first`) : tr(`${zh} ${amount(due)}`, `Practise ${amount(due)}`);
}

/** Due now, in the order they are practised: sayings first, then the longest overdue. */
function dueFirst(entries: SavedEntry[], now = Date.now()): SavedEntry[] {
	return entries
		.filter((e) => dueState(e, now).kind === 'due')
		.sort((a, b) => Number(b.produce) - Number(a.produce) || (a.nextReview ?? 0) - (b.nextReview ?? 0));
}

function whenText(e: SavedEntry): string {
	const s = dueState(e);
	if (s.kind === 'due') return tr('该练了', 'Due');
	if (s.kind === 'mastered') return tr('记住了', 'Learned');
	return s.days === 1 ? tr('明天', 'Tomorrow') : tr(`${s.days} 天后`, `In ${s.days} d`);
}

/** Groups the AI made, kept with the plugin data so the view never calls it on its own. */
export interface PhraseGroups {
	at: number;
	groups: { name: string; keys: string[] }[];
}

/**
 * The phrasebook opens on today (what to practise now). Everything saved, three ways in: Shelf: one book per note it came from.
 * Tide: when each comes back. Topics: grouped by what you want to say (AI, on request, cached).
 * Picking an entry updates only that entry and its detail; the page re-renders when the view or
 * the word list changes. Nothing here runs on note open.
 */
export class PhrasebookView extends ItemView {
	private mode: Mode = 'shelf';
	/** It always opens on today: what to practise comes first, the whole collection is one click away. */
	private page: Page = 'today';
	private book: string | null = null;
	private selected: string | null = null;
	/** What the detail shows until something is picked: the first entry on the page. */
	private first: SavedEntry | null = null;
	private body!: HTMLElement;
	private main!: HTMLElement;
	private detail!: HTMLElement;
	private frame = 0;
	private grouping = false;
	private groupError = '';
	private expandedLanes = new Set<string>();
	/** Text in the search box; while it is set the page lists hits instead of the chosen view. */
	private query = '';
	/** The entry being edited (its key), or 'new' while adding one; the detail shows a form. */
	private editing: string | null = null;
	/** An input method is composing in the search box. */
	private composing = false;
	/** The page was not drawn again after a change, because of an open form or a search being composed. */
	private behind = false;

	constructor(leaf: WorkspaceLeaf, private plugin: PolyglotHelper, private cache: EntryCache) {
		super(leaf);
	}

	getViewType() {
		return PHRASEBOOK_VIEW_TYPE;
	}
	getDisplayText() {
		return tr('说法本', 'Phrasebook');
	}
	getIcon() {
		return 'library-big';
	}

	async onOpen() {
		this.mode = this.plugin.settings.phrasebookMode ?? 'shelf';
		this.contentEl.addClass('polyglot-root', 'ap', 'ap-view', 'polyglot-book');
		// @ts-ignore: the plugin's own workspace event, fired after every save
		this.registerEvent(this.app.workspace.on('polyglot-settings-change', () => this.schedule()));
		this.render();
	}

	async onClose() {
		if (this.frame) window.cancelIdleCallback?.(this.frame);
	}

	private schedule() {
		if (!this.containerEl.isShown() || this.frame) return;
		const run = () => {
			this.frame = 0;
			// Drawing the page again would empty a form being filled in, or break off what is being composed. Both draw it when done.
			this.behind = this.composing || (!!this.editing && !!this.contentEl.querySelector('.polyglot-book-form'));
			if (!this.behind) this.render();
		};
		this.frame = window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 500 }) : window.setTimeout(run, 150);
	}

	private entries(): SavedEntry[] {
		return this.cache.all();
	}

	private render() {
		const root = this.contentEl;
		// Keep where the reader was: page scroll, and the sideways scroll of the shelf and the tide.
		const scroll = root.scrollTop;
		const sideways = Array.from(root.querySelectorAll<HTMLElement>('.polyglot-shelf, .polyglot-tide')).map((el) => el.scrollLeft);
		const active = document.activeElement as HTMLElement | null;
		const focusKey = active?.getAttr?.('data-key');
		const caret = active instanceof HTMLInputElement && active.type === 'search' ? active.selectionStart : null;
		root.empty();
		const all = this.entries();
		const now = Date.now();
		const head = root.createDiv({ cls: 'polyglot-book-head' });
		const titles = head.createDiv({ cls: 'polyglot-book-titles' });
		titles.createEl('h2', { cls: 'polyglot-book-title', text: tr('说法本', 'Phrasebook') });
		if (all.length) titles.createDiv({ cls: 'polyglot-book-sum', text: tr(`共 ${amount(all)}`, `${amount(all)} in all`) });
		const tools = head.createDiv({ cls: 'polyglot-book-tools' });
		const search = tools.createEl('input', {
			type: 'search',
			cls: 'polyglot-book-search',
			value: this.query,
			attr: { placeholder: tr('找一条…', 'Find…'), 'aria-label': tr('在说法本里找', 'Search the phrasebook'), 'data-key': '__search', spellcheck: 'false' },
		});
		this.composing = false;
		search.addEventListener('input', () => {
			this.query = search.value;
			if (!this.composing) this.render();
		});
		// A new search box in the middle of composing would drop the pinyin or kana typed so far.
		search.addEventListener('compositionstart', () => (this.composing = true));
		search.addEventListener('compositionend', () => {
			this.composing = false;
			this.query = search.value;
			this.render();
		});
		search.addEventListener('keydown', (e) => {
			if (e.isComposing) return;
			if (e.key === 'Escape' && search.value) {
				e.preventDefault();
				this.query = '';
				this.render();
			}
		});
		const due = dueFirst(all, now);
		const today = this.page === 'today' && !this.query.trim();
		if (due.length && !today) {
			const go = tools.createEl('button', { cls: 'mod-cta polyglot-book-go', text: practiseText(due) });
			go.addEventListener('click', () => void this.plugin.reviewThese(due.slice(0, REVIEW_BATCH).map((e) => e.item)));
		}
		this.pageSwitch(tools);
		if (this.page === 'all') this.segmented(tools);
		const more = tools.createEl('button', { cls: 'clickable-icon polyglot-book-more', attr: { 'aria-label': tr('加一条、导出', 'Add, export') } });
		setIcon(more, 'more-horizontal');
		more.addEventListener('click', (e) => this.menu(e));

		this.body = root.createDiv({ cls: `polyglot-book-body is-${this.query.trim() ? 'search' : today ? 'today' : this.mode}` });
		this.main = this.body.createDiv({ cls: 'polyglot-book-main' });
		this.detail = this.body.createDiv({ cls: 'polyglot-book-detail', attr: { 'aria-live': 'polite', 'aria-label': tr('详情', 'Details') } });
		this.first = null;
		if (!all.length) {
			this.renderDetail(null);
			this.empty(this.main, tr('还没有存过说法和生词', 'Nothing saved yet'), tr('查词时加进生词本，或者在一篇笔记里“从这篇学说法”，存下的都会放进这本。', 'Add words while looking up, or run “Learn to say it” in a note; everything you keep ends up here.'), this.lookUpAction());
			return;
		}
		if (this.query.trim()) this.renderSearch(all);
		else if (today) this.renderToday(all, now);
		else if (this.mode === 'shelf') this.renderShelf(all);
		else if (this.mode === 'tide') this.renderTide(all, now);
		else this.renderTopics(all);
		this.renderDetail(this.find(this.selected));
		root.scrollTop = scroll;
		root.querySelectorAll<HTMLElement>('.polyglot-shelf, .polyglot-tide').forEach((el, i) => (el.scrollLeft = sideways[i] ?? 0));
		const back = focusKey ? root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`) : null;
		back?.focus();
		if (back instanceof HTMLInputElement && caret !== null) back.setSelectionRange(caret, caret);
	}

	/** Hits for the search box, in one list; the detail works as in the other views. */
	private renderSearch(all: SavedEntry[]) {
		this.body.removeClass('is-tide');
		const hits = searchEntries(all, this.query.trim());
		const head = this.main.createDiv({ cls: 'polyglot-book-section-head' });
		head.createEl('h3', { cls: 'polyglot-book-section', text: hits.length ? tr(`找到 ${hits.length >= 30 ? '前 30' : hits.length} 条`, hits.length >= 30 ? 'Top 30' : `${hits.length} found`) : tr(`没有「${this.query.trim()}」`, `Nothing for "${this.query.trim()}"`) });
		if (hits.length) this.rows(this.main, hits);
	}

	/** Add one by hand, and the exports, in one menu so the header stays quiet. */
	private menu(e: MouseEvent) {
		const m = new Menu();
		m.addItem((i) => i.setTitle(tr('加一条', 'Add one')).setIcon('plus').onClick(() => this.startEdit('new')));
		m.addSeparator();
		const run = (id: string) => (this.app as typeof this.app & { commands: { executeCommandById(id: string): boolean } }).commands.executeCommandById(`${this.plugin.manifest.id}:${id}`);
		m.addItem((i) => i.setTitle(tr('导出为闪卡笔记', 'Export as flashcard notes')).setIcon('file-output').onClick(() => run('export-vocab-flashcards')));
		m.addItem((i) => i.setTitle(tr('导出为 Anki 导入文件', 'Export an Anki import file')).setIcon('download').onClick(() => run('export-vocab-anki')));
		m.addItem((i) => i.setTitle(tr('发送到 Anki', 'Send to Anki')).setIcon('send').onClick(() => run('send-vocab-anki')));
		m.showAtMouseEvent(e);
	}

	/** The next step on an empty page: open the lookup panel. It sends nothing by itself. */
	private lookUpAction() {
		return { text: tr('查一个词', 'Look up a word'), run: () => void this.plugin.activateView() };
	}

	private find(key: string | null): SavedEntry | null {
		return key ? (this.entries().find((e) => keyOf(e) === key) ?? null) : null;
	}

	/** Three views as one radio group: arrow keys move between them, as in a native segmented control. */
	private segmented(parent: HTMLElement) {
		const seg = parent.createDiv({ cls: 'polyglot-book-seg', attr: { role: 'radiogroup', 'aria-label': tr('怎么看', 'View by') } });
		const items: [Mode, string, string][] = [
			['shelf', 'library', tr('书架', 'Shelf')],
			['tide', 'waves', tr('潮汐', 'Tide')],
			['topics', 'messages-square', tr('分类', 'Topics')],
		];
		const go = (mode: Mode) => {
			if (this.mode === mode) return;
			this.mode = mode;
			this.selected = null;
			this.query = '';
			this.plugin.settings.phrasebookMode = mode;
			void this.plugin.writeSettings();
			this.render();
			this.contentEl.querySelector<HTMLElement>('.polyglot-book-seg-btn[aria-checked="true"]')?.focus();
		};
		items.forEach(([mode, icon, label], i) => {
			const on = this.mode === mode;
			const btn = seg.createEl('button', { cls: 'polyglot-book-seg-btn', attr: { role: 'radio', 'aria-checked': String(on), tabindex: on ? '0' : '-1' } });
			setIcon(btn.createSpan({ cls: 'polyglot-book-seg-icon', attr: { 'aria-hidden': 'true' } }), icon);
			btn.createSpan({ text: label });
			btn.addEventListener('click', () => go(mode));
			btn.addEventListener('keydown', (e) => {
				if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
				e.preventDefault();
				go(items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length][0]);
			});
		});
	}

	/** Today or everything. The three ways of looking at everything sit next to it only when it is open. */
	private pageSwitch(parent: HTMLElement) {
		const seg = parent.createDiv({ cls: 'polyglot-book-seg', attr: { role: 'radiogroup', 'aria-label': tr('看什么', 'Show') } });
		const items: [Page, string][] = [['today', tr('今天', 'Today')], ['all', tr('全部', 'All')]];
		const go = (page: Page) => {
			if (this.page === page) return;
			this.page = page;
			this.selected = null;
			this.query = '';
			this.render();
			this.contentEl.querySelector<HTMLElement>('.polyglot-book-page-btn[aria-checked="true"]')?.focus();
		};
		items.forEach(([page, label], i) => {
			const on = this.page === page;
			const btn = seg.createEl('button', { cls: 'polyglot-book-seg-btn polyglot-book-page-btn', text: label, attr: { role: 'radio', 'aria-checked': String(on), tabindex: on ? '0' : '-1' } });
			btn.addEventListener('click', () => go(page));
			btn.addEventListener('keydown', (e) => {
				if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
				e.preventDefault();
				go(items[1 - i][0]);
			});
		});
	}

	/* ---------- Today: one page, what to practise now ---------- */

	private renderToday(all: SavedEntry[], now: number) {
		const due = dueFirst(all, now);
		const d = new Date(now);
		const page = this.main.createDiv({ cls: 'polyglot-today' });
		page.createDiv({
			cls: 'polyglot-today-date',
			text: [tr(`${d.getMonth() + 1} 月 ${d.getDate()} 日`, d.toLocaleDateString('en', { month: 'short', day: 'numeric' })), due.length ? tr(`今天 ${amount(due)}`, `${amount(due)} today`) : tr('今天练完了', 'All done today')].join(' · '),
		});
		const hero = due[0] ?? this.nextUp(all, now);
		if (hero) {
			const card = page.createDiv({ cls: due.length ? 'polyglot-today-hero' : 'polyglot-today-hero is-rest' });
			if (!due.length) card.createDiv({ cls: 'polyglot-today-kicker', text: tr(`下一个 · ${whenText(hero)}`, `Next · ${whenText(hero)}`) });
			this.first = hero;
			const big = renderForeign(card, hero, 'polyglot-today-foreign');
			// Back to the first one after looking at another row.
			big.setAttr('data-key', keyOf(hero));
			big.addEventListener('click', () => this.select(hero, big));
			// A whole sentence at the big size runs to three lines; one step down keeps it a heading.
			if ([...hero.foreign].length > (hero.kind === 'ja' ? 24 : 56)) big.addClass('is-long');
			const meta = [hero.native, hero.note].filter(Boolean).join(' · ');
			if (meta) card.createDiv({ cls: 'polyglot-today-native', text: meta });
			if (hero.context && !same(hero.context, hero.native)) card.createDiv({ cls: 'polyglot-today-context', text: `“${hero.context}”` });
			const acts = card.createDiv({ cls: 'polyglot-today-acts' });
			if (due.length) {
				const go = acts.createEl('button', { cls: 'mod-cta', text: practiseText(due, '练这') });
				go.addEventListener('click', () => void this.plugin.reviewThese(due.slice(0, REVIEW_BATCH).map((e) => e.item)));
			}
			const file = hero.note ? this.app.metadataCache.getFirstLinkpathDest(hero.note, '') : null;
			if (file instanceof TFile) this.action(acts, 'file-text', tr('看原文', 'Open source'), () => void this.openAt(file, hero));
		}
		else this.empty(page, tr('存下的都记住了', 'You know everything you saved'), tr('查几个新词，或者在一篇笔记里“从这篇学说法”。', 'Look up some new words, or run “Learn to say it” in a note.'), this.lookUpAction());
		if (due.length > 1) this.rows(page, due.slice(1));
		const later = all.filter((e) => dueState(e, now).kind === 'later');
		const learned = all.filter((e) => e.mastered);
		if (!later.length && !learned.length) return;
		const rest = page.createEl('button', { cls: 'polyglot-today-rest' });
		rest.createSpan({ text: [later.length ? tr(`${amount(later)}没到期`, `${amount(later)} not due yet`) : '', learned.length ? tr(`${amount(learned)}记住了`, `${amount(learned)} learned`) : ''].filter(Boolean).join(' · ') });
		setIcon(rest.createSpan({ cls: 'polyglot-today-rest-icon', attr: { 'aria-hidden': 'true' } }), 'chevron-right');
		rest.addEventListener('click', () => {
			this.page = 'all';
			this.mode = 'tide';
			this.render();
		});
	}

	/** Nothing due: the one that comes back soonest, so the page still shows something to read. */
	private nextUp(all: SavedEntry[], now: number): SavedEntry | null {
		const later = all.filter((e) => dueState(e, now).kind === 'later').sort((a, b) => (a.nextReview ?? 0) - (b.nextReview ?? 0));
		return later[0] ?? null;
	}

	/* ---------- A. Shelf: a book per note ---------- */

	private renderShelf(all: SavedEntry[]) {
		const books = new Map<string, SavedEntry[]>();
		for (const e of all) {
			const k = e.note ?? NO_NOTE;
			if (!books.has(k)) books.set(k, []);
			books.get(k)!.push(e);
		}
		// Most recently added-to first; loose words (no note) at the end.
		const order = [...books.entries()].sort((a, b) => Number(a[0] === NO_NOTE) - Number(b[0] === NO_NOTE) || newest(b[1]) - newest(a[1]));
		if (this.book === null || !books.has(this.book)) this.book = order[0][0];
		const shelf = this.main.createDiv({ cls: 'polyglot-shelf', attr: { role: 'group', 'aria-label': tr('按来源笔记', 'By note') } });
		for (const [name, items] of order) {
			const label = name || tr('查词时收的', 'Looked up');
			const spine = shelf.createEl('button', {
				cls: 'polyglot-spine',
				attr: { title: name || tr('查词时收的', 'Saved while looking up'), 'aria-label': tr(`${label}，${items.length} 条`, `${label}, ${items.length}`), ...(name === this.book ? { 'aria-current': 'true' } : {}) },
			});
			// Width is the one thing a spine says: how much this note gave you (log scale, so 2 and 20 both read).
			spine.style.setProperty('--w', String(Math.round(Math.min(78, 24 + 14 * Math.log2(items.length + 1)))));
			if (!/[぀-ヿ㐀-鿿]/.test(label)) spine.addClass('is-latin');
			spine.createSpan({ cls: 'polyglot-spine-name', text: label, attr: { 'aria-hidden': 'true' } });
			spine.createSpan({ cls: 'polyglot-spine-count', text: String(items.length), attr: { 'aria-hidden': 'true' } });
			spine.addEventListener('click', () => {
				this.book = name;
				this.selected = null;
				this.render();
			});
		}
		const items = books.get(this.book) ?? [];
		const head = this.main.createDiv({ cls: 'polyglot-book-section-head' });
		head.createEl('h3', { cls: 'polyglot-book-section', text: this.book || tr('查词时收的', 'Saved while looking up') });
		head.createSpan({ cls: 'polyglot-book-section-count', text: String(items.length) });
		const file = this.book ? this.app.metadataCache.getFirstLinkpathDest(this.book, '') : null;
		if (file instanceof TFile) this.action(head, 'file-text', tr('打开笔记', 'Open note'), () => void this.app.workspace.getLeaf(false).openFile(file));
		const dueHere = dueFirst(items);
		if (dueHere.length) this.action(head, 'repeat', practiseText(dueHere, '练这本的'), () => void this.plugin.reviewThese(dueHere.slice(0, REVIEW_BATCH).map((e) => e.item)));
		this.rows(this.main, [...items].sort((a, b) => Number(b.produce) - Number(a.produce)));
	}

	/* ---------- C. Tide: when each comes back ---------- */

	private renderTide(all: SavedEntry[], now: number) {
		const tide = this.main.createDiv({ cls: 'polyglot-tide' });
		for (const lane of LANES) {
			const items = all.filter((e) => lane.test(e, now)).sort((a, b) => (a.nextReview ?? 0) - (b.nextReview ?? 0));
			const col = tide.createDiv({ cls: `polyglot-lane is-${lane.id}`, attr: { role: 'group', 'aria-label': `${lane.label()}，${items.length}` } });
			const h = col.createDiv({ cls: 'polyglot-lane-head', attr: { 'aria-hidden': 'true' } });
			h.createSpan({ cls: 'polyglot-lane-label', text: lane.label() });
			h.createSpan({ cls: 'polyglot-lane-count', text: String(items.length) });
			const list = col.createDiv({ cls: 'polyglot-lane-list' });
			const shown = this.expandedLanes.has(lane.id) ? items : items.slice(0, LANE_CAP);
			for (const e of shown) this.chip(list, e);
			if (items.length > shown.length) {
				const more = list.createEl('button', { cls: 'polyglot-lane-more', text: tr(`还有 ${items.length - shown.length} 条`, `${items.length - shown.length} more`) });
				more.addEventListener('click', () => {
					this.expandedLanes.add(lane.id);
					this.render();
				});
			}
			if (!items.length) list.createDiv({ cls: 'polyglot-lane-empty', text: '—', attr: { 'aria-hidden': 'true' } });
		}
	}

	/** A chip opens in place (the tide has no side panel), so all five lanes fit beside each other. */
	private chip(list: HTMLElement, e: SavedEntry, before?: Node | null): HTMLElement {
		const key = keyOf(e);
		const open = this.selected === key;
		const card = createDiv({ cls: open ? 'polyglot-chip is-open' : 'polyglot-chip', attr: { 'data-chip': key } });
		list.insertBefore(card, before ?? null);
		const btn = card.createEl('button', { cls: 'polyglot-chip-face', attr: { 'data-key': key, 'aria-expanded': String(open) } });
		renderForeign(btn, e, 'polyglot-chip-foreign');
		if (e.native) btn.createDiv({ cls: 'polyglot-chip-native', text: e.native });
		btn.addEventListener('click', () => {
			const prev = this.selected;
			this.selected = open ? null : key;
			this.editing = null;
			this.redrawChip(key);
			if (prev && prev !== key) this.redrawChip(prev);
			if (this.behind) this.schedule();
			this.contentEl.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus();
		});
		if (open && this.editing === key) this.form(card.createDiv({ cls: 'polyglot-chip-more' }), e);
		else if (open) this.fields(card.createDiv({ cls: 'polyglot-chip-more' }), e, false);
		return card;
	}

	/** Swap one chip for a fresh copy (open or closed); the rest of the tide stays as it is. */
	private redrawChip(key: string) {
		const old = this.contentEl.querySelector<HTMLElement>(`[data-chip="${CSS.escape(key)}"]`);
		const e = this.find(key);
		if (!old || !e) return;
		this.chip(old.parentElement!, e, old);
		old.remove();
	}

	/* ---------- E. Topics: what you want to say ---------- */

	private renderTopics(all: SavedEntry[]) {
		const saved = this.plugin.settings.phraseGroups;
		const byKey = new Map(all.map((e) => [keyOf(e), e]));
		const config = this.config();
		const usable = isUsable(config);
		if (!saved?.groups.length) {
			const box = this.empty(
				this.main,
				tr('按想表达的意思分组', 'Group by what you want to say'),
				usable
					? tr(`让 AI 把 ${all.length} 条说法和生词分成几组，比如“讲家庭”“讲情绪”。会把词表里的中文和外语发给「${config.name}」，笔记正文不发。分好后存下来，不会自己再调用。`, `The AI sorts your ${all.length} phrases and words into a few groups. Only the word list (not your notes) is sent to ${config.name}. The groups are saved; nothing runs again on its own.`)
					: tr('需要一套能用的 AI：在设置 → 从笔记学说法 里选一套，或者先配好日语分析用的 AI。', 'This needs an AI service: pick one under Settings → Learn to say it, or set up the Japanese analysis one.'),
				{ text: this.grouping ? tr('正在分组…', 'Grouping…') : tr('分组', 'Group them'), run: () => void this.group(all), disabled: this.grouping || !usable },
			);
			if (this.groupError) box.createDiv({ cls: 'polyglot-book-error', text: this.groupError, attr: { role: 'alert' } });
			return;
		}
		const placed = new Set<string>();
		const grid = this.main.createDiv({ cls: 'polyglot-topics' });
		for (const g of saved.groups) {
			const items = g.keys.map((k) => byKey.get(k)).filter((e): e is SavedEntry => !!e);
			if (!items.length) continue;
			items.forEach((e) => placed.add(keyOf(e)));
			const sec = grid.createDiv({ cls: 'polyglot-topic' });
			const h = sec.createDiv({ cls: 'polyglot-book-section-head' });
			h.createEl('h3', { cls: 'polyglot-book-section', text: g.name });
			h.createSpan({ cls: 'polyglot-book-section-count', text: String(items.length) });
			this.rows(sec, items);
		}
		const rest = all.filter((e) => !placed.has(keyOf(e)));
		if (rest.length) {
			const sec = grid.createDiv({ cls: 'polyglot-topic is-rest' });
			const h = sec.createDiv({ cls: 'polyglot-book-section-head' });
			h.createEl('h3', { cls: 'polyglot-book-section', text: tr('还没分组', 'Not grouped yet') });
			h.createSpan({ cls: 'polyglot-book-section-count', text: String(rest.length) });
			this.rows(sec, rest);
		}
		const foot = this.main.createDiv({ cls: 'polyglot-topics-foot' });
		foot.createSpan({ cls: 'polyglot-book-note', text: tr(`${new Date(saved.at).toLocaleDateString()} 分的组`, `Grouped ${new Date(saved.at).toLocaleDateString()}`) });
		const again = this.action(foot, 'refresh-cw', this.grouping ? tr('正在重新分组…', 'Regrouping…') : tr('重新分组', 'Regroup'), () => void this.group(all));
		again.disabled = this.grouping || !usable;
		if (this.groupError) foot.createDiv({ cls: 'polyglot-book-error', text: this.groupError, attr: { role: 'alert' } });
	}

	private config(): ApiConfig | null {
		const s = this.plugin.settings;
		const chosen = s.apiConfigs.find((c) => c.enabled && c.name === s.pickConfig);
		if (chosen && (Platform.isDesktopApp || !isLocalAgent(chosen))) return chosen;
		return this.plugin.tryGetApiConfig('japaneseAnalysis');
	}

	private async group(all: SavedEntry[]) {
		const config = this.config();
		if (this.grouping || !isUsable(config)) return;
		this.grouping = true;
		this.groupError = '';
		this.render();
		const list = all.map((e, i) => `${i + 1}\t${e.native || '-'}\t${e.foreign}`).join('\n');
		const system = 'You organise a language learner\'s saved phrases by what the learner wants to express. Reply with JSON only.';
		const user = `Group these saved phrases (number, the learner's own Chinese, the Japanese or English) into 4 to 9 groups by communicative purpose, the situation you would reach for them in (for example 讲家庭, 讲情绪, 面试里说自己, 评论电影). Group names: short Chinese, at most 8 characters, no numbering. Every number appears in exactly one group; put leftovers in a group named 其他.\n\n${list}\n\nReply as {"groups":[{"name":"…","items":[1,2]}]}`;
		try {
			const reply = await chat(config, { system, user, json: true, temperature: 0.2, maxTokens: 3000 });
			const groups = parseGroups(reply, all.map(keyOf));
			if (!groups) throw new Error(tr('AI 的回答不是能用的分组', 'The reply was not usable groups'));
			this.plugin.settings.phraseGroups = { at: Date.now(), groups };
			await this.plugin.saveSettings();
		} catch (e) {
			// Stays on the page until the next try; the old groups, if any, are kept.
			this.groupError = tr(`没能分组：${describeAiError(e)}。原来的分组还在，可以再试一次。`, `Could not group: ${describeAiError(e)}. Any earlier groups are kept; try again.`);
		} finally {
			this.grouping = false;
			this.render();
		}
	}

	/* ---------- shared pieces ---------- */

	private rows(parent: HTMLElement, items: SavedEntry[]) {
		const list = parent.createDiv({ cls: 'polyglot-book-rows' });
		this.first ??= items[0] ?? null;
		for (const e of items) {
			const on = keyOf(e) === (this.selected ?? (this.first && keyOf(this.first)));
			const row = list.createEl('button', { cls: 'polyglot-book-row', attr: { 'data-key': keyOf(e), ...(on ? { 'aria-current': 'true' } : {}) } });
			const main = row.createDiv({ cls: 'polyglot-margin-main' });
			renderPhrase(main, e);
			const s = dueState(e);
			if (s.kind === 'due') row.createSpan({ cls: 'polyglot-margin-due is-due', attr: { 'aria-hidden': 'true' } });
			else row.createSpan({ cls: 'polyglot-margin-due', text: whenText(e), attr: { 'aria-hidden': 'true' } });
			row.createSpan({ cls: 'polyglot-sr', text: whenText(e) });
			row.addEventListener('click', () => this.select(e, row));
		}
	}

	/**
	 * Pick an entry: mark it and fill the detail, nothing else re-renders. Focus stays on the row. Picking it again goes
	 * back to the first one, which in one column closes the detail.
	 */
	private select(e: SavedEntry, el: HTMLElement) {
		const key = keyOf(e);
		this.selected = this.selected === key ? null : key;
		this.editing = null;
		this.contentEl.querySelectorAll('.polyglot-book-row[aria-current]').forEach((r) => r.removeAttribute('aria-current'));
		const shown = this.selected ? e : this.first;
		if (shown) this.contentEl.querySelector(`.polyglot-book-row[data-key="${CSS.escape(keyOf(shown))}"]`)?.setAttribute('aria-current', 'true');
		this.renderDetail(this.selected ? e : null);
		if (this.behind) this.schedule();
		// One column (narrow window): bring the detail into view, or picking looks like nothing happened.
		if (this.selected && this.detail.offsetTop > el.offsetTop + el.offsetHeight) this.detail.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	}

	/** `picked` is what the user picked; without it the first entry shows, except in one column, where it would only repeat the page. */
	private renderDetail(picked: SavedEntry | null) {
		const d = this.detail;
		if (!d) return;
		const e = picked ?? this.first;
		this.body.toggleClass('is-first', !picked && !this.editing);
		this.body.toggleClass('is-bare', !e && !this.editing);
		d.empty();
		if (this.editing === 'new') {
			d.removeClass('is-empty');
			this.form(d, null);
			return;
		}
		if (e && this.editing === keyOf(e)) {
			d.removeClass('is-empty');
			this.form(d, e);
			return;
		}
		d.toggleClass('is-empty', !e);
		if (!e) {
			return;
		}
		renderForeign(d, e, 'polyglot-book-detail-foreign');
		if (e.native) d.createDiv({ cls: 'polyglot-book-detail-native', text: e.native });
		this.fields(d, e, true);
	}

	/** Why, alternatives, sentence, when it comes back, and what to do with it. */
	private fields(host: HTMLElement, e: SavedEntry, roomy: boolean) {
		const item = e.item;
		if (item.why) this.field(host, tr('为什么这样说', 'Why this way'), item.why);
		if (e.alts.length) this.field(host, tr('也可以说', 'Also'), e.alts.join(' / '), true);
		if (e.context && !same(e.context, e.native)) this.field(host, tr('原句', 'Sentence'), e.context);
		else if (roomy && !e.context && e.note) void this.sentenceFromNote(host.createDiv({ cls: 'polyglot-book-field-slot' }), e);
		const s = dueState(e);
		if (s.kind !== 'due') this.field(host, tr('下次复习', 'Next review'), s.kind === 'mastered' ? tr('已经记住了', 'Learned') : tr(`${s.days} 天后`, `In ${s.days} days`));
		const acts = host.createDiv({ cls: 'polyglot-book-detail-acts' });
		const file = e.note ? this.app.metadataCache.getFirstLinkpathDest(e.note, '') : null;
		if (file instanceof TFile) this.action(acts, 'file-text', roomy ? tr(`打开《${e.note}》`, `Open "${e.note}"`) : tr('打开原句', 'Open sentence'), () => void this.openAt(file, e)).setAttr('title', e.note ?? '');
		else if (e.note) acts.createSpan({ cls: 'polyglot-book-note', text: tr(`出自《${e.note}》，这篇笔记已经不在了`, `From "${e.note}", a note that is gone`) });
		if (s.kind === 'due') this.action(acts, 'repeat', tr(`现在练这${e.produce ? '一句' : '个词'}`, 'Practise it now'), () => void this.plugin.reviewThese([e.item]));
		const edit = host.createDiv({ cls: 'polyglot-book-detail-edit' });
		this.action(edit, 'pencil', tr('改', 'Edit'), () => this.startEdit(keyOf(e)));
		this.action(edit, 'trash-2', tr('删除', 'Delete'), () => void this.remove(e)).addClass('is-danger');
	}

	/** Saved without its sentence: read it from the note it came from. One file, only when the entry is shown. */
	private async sentenceFromNote(slot: HTMLElement, e: SavedEntry) {
		const file = e.note ? this.app.metadataCache.getFirstLinkpathDest(e.note, '') : null;
		const probe = e.produce ? e.native : e.foreign;
		if (!(file instanceof TFile) || !probe) return;
		const has = (text: string) => !!findWordIn(text, probe, e.produce || e.kind === 'ja');
		const line = (await this.app.vault.cachedRead(file)).split('\n').find(has);
		// No lookbehind: iOS before 16.4 throws on it.
		const sentence = (line?.match(/[^.!?。！？]+[.!?。！？]*/g)?.find(has) ?? line ?? '').replace(/^[#>\-*\s]+/, '').trim();
		if (sentence && !same(sentence, probe)) this.field(slot, tr('原句', 'Sentence'), sentence);
	}

	private startEdit(key: string) {
		this.editing = key;
		if (key === 'new') this.selected = null;
		else this.selected = key;
		// The tide has no side panel: the form opens in the chip; everywhere else in the detail.
		if (this.mode === 'tide' && key !== 'new' && !this.query.trim()) this.redrawChip(key);
		else {
			if (key === 'new' && this.mode === 'tide' && !this.query.trim()) this.body.removeClass('is-tide');
			this.renderDetail(this.find(this.selected));
			this.detail.scrollIntoView({ block: 'nearest' });
		}
		this.contentEl.querySelector<HTMLInputElement>('.polyglot-book-form input')?.focus();
	}

	/** Edit one entry, or add one by hand. Saving keeps its schedule; a new one is due now. */
	private form(host: HTMLElement, e: SavedEntry | null) {
		const formEl = host.createEl('form', { cls: 'polyglot-book-form' });
		formEl.createDiv({ cls: 'polyglot-book-form-title', text: e ? tr('改这一条', 'Edit') : tr('加一条', 'Add one') });
		let kind: 'ja' | 'en' = e?.kind ?? (this.plugin.settings.pickTarget === 'en' ? 'en' : 'ja');
		let readingRow: HTMLElement | null = null;
		if (!e) {
			const seg = formEl.createDiv({ cls: 'ap-seg polyglot-book-form-seg', attr: { role: 'group', 'aria-label': tr('语言', 'Language') } });
			for (const [value, label] of [['ja', '日本語'], ['en', 'English']] as const) {
				const b = seg.createEl('button', { text: label, attr: { type: 'button', 'aria-pressed': String(kind === value) } });
				b.addEventListener('click', () => {
					kind = value;
					seg.querySelectorAll('button').forEach((x) => x.setAttr('aria-pressed', String(x === b)));
					readingRow?.toggle(kind === 'ja');
				});
			}
		}
		const input = (label: string, value: string, opts: { foreign?: boolean; area?: boolean } = {}) => {
			const row = formEl.createEl('label', { cls: 'polyglot-book-form-row' });
			row.createSpan({ cls: 'polyglot-book-field-label', text: label });
			const el = opts.area ? row.createEl('textarea', { text: value, attr: { rows: '2' } }) : row.createEl('input', { type: 'text', value });
			if (opts.foreign) el.addClass('is-foreign');
			return { row, el };
		};
		const foreign = input(tr('外语', 'Phrase'), e?.foreign ?? '', { foreign: true });
		const reading = input(tr('读音', 'Reading'), e?.reading ?? '');
		readingRow = reading.row;
		reading.row.toggle(kind === 'ja');
		const native = input(e?.produce ? tr('你的话', 'Your words') : tr('意思', 'Meaning'), e?.native ?? '');
		const context = e ? input(tr('原句', 'Sentence'), e.context, { area: true }) : null;
		const acts = formEl.createDiv({ cls: 'polyglot-book-form-acts' });
		const cancel = acts.createEl('button', { text: tr('取消', 'Cancel'), attr: { type: 'button' } });
		acts.createEl('button', { cls: 'mod-cta', text: tr('保存', 'Save'), attr: { type: 'submit' } });
		cancel.addEventListener('click', () => this.stopEdit(e));
		formEl.addEventListener('keydown', (ev) => {
			if (ev.key === 'Escape') {
				ev.preventDefault();
				this.stopEdit(e);
			}
		});
		formEl.addEventListener('submit', (ev) => {
			ev.preventDefault();
			const f = foreign.el.value.trim();
			const n = native.el.value.trim();
			if (!f || !n) {
				new Notice(tr('外语和意思都要填。', 'Fill in both the phrase and its meaning.'));
				return;
			}
			// What was not touched here stays as it is now: another device may have changed it while the form was open.
			const now = e ? this.entries().find((x) => x.item === e.item) : undefined;
			const value = (el: { value: string }, was = '', current = was) => (el.value.trim() === was.trim() ? current : el.value.trim());
			void this.save(e, kind, {
				foreign: value(foreign.el, e?.foreign, now?.foreign),
				reading: kind === 'ja' ? value(reading.el, e?.reading, now?.reading) : '',
				native: value(native.el, e?.native, now?.native),
				context: context ? value(context.el, e?.context, now?.context) : undefined,
			});
		});
	}

	private stopEdit(e: SavedEntry | null) {
		this.editing = null;
		this.render();
	}

	private async save(e: SavedEntry | null, kind: 'ja' | 'en', patch: { foreign: string; reading: string; native: string; context?: string }) {
		const t = this.plugin.learningTracker;
		try {
			if (e) {
				const key = await t.editEntry(e.kind, e.item, patch);
				if (this.selected === keyOf(e)) this.selected = `${e.kind}:${key}`;
			}
			else {
				// Adding by hand means the word list is in use, even if it was switched off.
				this.plugin.settings.enableLearningTracker = true;
				if (kind === 'ja') await t.addJapaneseVocabularyItem(patch.native, patch.foreign, patch.reading, patch.native, '', [], [tr('手动', 'manual')]);
				else await t.addEnglishVocabularyItem(patch.foreign, patch.native, '', '', [], '', [], [tr('手动', 'manual')]);
			}
		} catch (err) {
			new Notice(tr(`没能保存：${errorMessage(err)}`, `Could not save: ${errorMessage(err)}`));
			return;
		}
		this.editing = null;
		if (!e) {
			// Show the new one: it sits in "Looked up" on the shelf and in Due in the tide.
			this.selected = null;
			new Notice(tr(`加好了：${patch.foreign}`, `Added: ${patch.foreign}`));
		}
		this.app.workspace.trigger('polyglot-settings-change');
	}

	private async remove(e: SavedEntry) {
		const ok = await confirmAction(this.app, tr(`从词表里删除「${e.foreign}」？\n它的复习记录也会一起删掉。`, `Delete "${e.foreign}" from the word list?\nIts review history goes too.`), tr('删除', 'Delete'));
		if (!ok) return;
		const t = this.plugin.learningTracker;
		if (e.kind === 'ja') await t.removeJapaneseVocabularyItem(e.item as JapaneseVocabularyItem);
		else await t.removeEnglishVocabularyItem(e.item as EnglishVocabularyItem);
		if (this.selected === keyOf(e)) this.selected = null;
		this.editing = null;
		this.app.workspace.trigger('polyglot-settings-change');
	}

	private async openAt(file: TFile, e: SavedEntry) {
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(file);
		const text = await this.app.vault.cachedRead(file);
		const probe = (e.produce ? e.native : e.foreign) || e.context;
		const at = probe ? text.indexOf(probe) : -1;
		if (at >= 0) leaf.setEphemeralState({ line: text.slice(0, at).split('\n').length - 1 });
	}

	private field(parent: HTMLElement, label: string, value: string, foreign = false) {
		const f = parent.createDiv({ cls: 'polyglot-book-field' });
		f.createDiv({ cls: 'polyglot-book-field-label', text: label });
		f.createDiv({ cls: foreign ? 'polyglot-book-field-value is-foreign' : 'polyglot-book-field-value', text: value });
	}

	private action(parent: HTMLElement, icon: string, text: string, run: () => void) {
		const btn = parent.createEl('button', { cls: 'polyglot-margin-action' });
		setIcon(btn.createSpan({ cls: 'polyglot-margin-action-icon', attr: { 'aria-hidden': 'true' } }), icon);
		btn.createSpan({ cls: 'polyglot-margin-action-text', text });
		btn.addEventListener('click', run);
		return btn;
	}

	private empty(parent: HTMLElement, title: string, desc: string, action?: { text: string; run: () => void; disabled?: boolean }): HTMLElement {
		const box = parent.createDiv({ cls: 'polyglot-margin-empty polyglot-book-empty' });
		box.createDiv({ cls: 'polyglot-margin-empty-title', text: title });
		box.createDiv({ cls: 'polyglot-margin-empty-desc', text: desc });
		if (action) {
			const btn = box.createEl('button', { cls: 'mod-cta', text: action.text });
			btn.disabled = !!action.disabled;
			btn.addEventListener('click', action.run);
		}
		return box;
	}
}

function newest(items: SavedEntry[]): number {
	return Math.max(...items.map((e) => e.item.createdAt || 0));
}

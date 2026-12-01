import { ItemView, Notice, Platform, TFile, setIcon, type WorkspaceLeaf } from 'obsidian';
import type PolyglotHelper from './main';
import { chat, describeAiError, isLocalAgent, isUsable } from './ai/kit';
import { EntryCache } from './phrase-actions';
import { dueState, parseGroups, type SavedEntry } from './phrase-index';
import { renderForeign, renderPhrase } from './phrase-row';
import type { ApiConfig } from './types';
import { tr } from './shared/i18n';

export const PHRASEBOOK_VIEW_TYPE = 'polyglot-phrasebook';

type Mode = 'shelf' | 'tide' | 'topics';
const keyOf = (e: SavedEntry) => `${e.kind}:${e.key}`;
const NO_NOTE = '';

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

/** Groups the AI made, kept with the plugin data so the view never calls it on its own. */
export interface PhraseGroups {
	at: number;
	groups: { name: string; keys: string[] }[];
}

/**
 * The phrasebook: everything saved, three ways in. Shelf: one book per note it came from.
 * Tide: when each comes back. Topics: grouped by what you want to say (AI, on request, cached).
 * Nothing here runs on note open; it renders when shown and after the word list changes.
 */
export class PhrasebookView extends ItemView {
	private mode: Mode = 'shelf';
	private book: string | null = null;
	private selected: string | null = null;
	private main!: HTMLElement;
	private detail!: HTMLElement;
	private frame = 0;
	private grouping = false;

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
			this.render();
		};
		this.frame = window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 500 }) : window.setTimeout(run, 150);
	}

	private entries(): SavedEntry[] {
		return this.cache.all();
	}

	private render() {
		const root = this.contentEl;
		const scroll = root.scrollTop;
		root.empty();
		const all = this.entries();
		const now = Date.now();
		const head = root.createDiv({ cls: 'polyglot-book-head' });
		const titles = head.createDiv({ cls: 'polyglot-book-titles' });
		titles.createEl('h2', { cls: 'polyglot-book-title', text: tr('说法本', 'Phrasebook') });
		const sayings = all.filter((e) => e.produce).length;
		const due = all.filter((e) => dueState(e, now).kind === 'due').length;
		titles.createDiv({
			cls: 'polyglot-book-sum',
			text: [tr(`${sayings} 句说法`, `${sayings} sayings`), tr(`${all.length - sayings} 个生词`, `${all.length - sayings} words`), due ? tr(`今天该练 ${due}`, `${due} due`) : ''].filter(Boolean).join(' · '),
		});
		this.segmented(head);

		const body = root.createDiv({ cls: 'polyglot-book-body' });
		this.main = body.createDiv({ cls: 'polyglot-book-main' });
		this.detail = body.createDiv({ cls: 'polyglot-book-detail', attr: { 'aria-live': 'polite' } });
		if (!all.length) {
			this.empty(this.main, tr('还没有存过说法和生词', 'Nothing saved yet'), tr('查词时加进生词本，或者在一篇笔记里“从这篇学说法”，存下的都会放进这本。', 'Add words while looking up, or run “Learn to say it” in a note; everything you keep ends up here.'));
			return;
		}
		if (this.mode === 'shelf') this.renderShelf(all);
		else if (this.mode === 'tide') this.renderTide(all, now);
		else this.renderTopics(all);
		this.renderDetail(all.find((e) => keyOf(e) === this.selected) ?? null);
		root.scrollTop = scroll;
	}

	private segmented(parent: HTMLElement) {
		const seg = parent.createDiv({ cls: 'polyglot-book-seg', attr: { role: 'tablist', 'aria-label': tr('怎么看', 'View by') } });
		const items: [Mode, string, string][] = [
			['shelf', 'library', tr('书架', 'Shelf')],
			['tide', 'waves', tr('潮汐', 'Tide')],
			['topics', 'messages-square', tr('分类', 'Topics')],
		];
		for (const [mode, icon, label] of items) {
			const btn = seg.createEl('button', { cls: 'polyglot-book-seg-btn', attr: { role: 'tab', 'aria-selected': String(this.mode === mode) } });
			setIcon(btn.createSpan({ cls: 'polyglot-book-seg-icon', attr: { 'aria-hidden': 'true' } }), icon);
			btn.createSpan({ text: label });
			btn.addEventListener('click', () => {
				if (this.mode === mode) return;
				this.mode = mode;
				this.plugin.settings.phrasebookMode = mode;
				void this.plugin.saveData(this.plugin.settings);
				this.render();
			});
		}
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
		const shelf = this.main.createDiv({ cls: 'polyglot-shelf', attr: { role: 'tablist', 'aria-label': tr('按来源笔记', 'By note') } });
		for (const [name, items] of order) {
			const spine = shelf.createEl('button', {
				cls: 'polyglot-spine',
				attr: { role: 'tab', 'aria-selected': String(name === this.book), title: name || tr('查词时收的', 'Saved while looking up') },
			});
			spine.style.setProperty('--w', String(Math.min(64, 26 + items.length * 2)));
			spine.style.setProperty('--h', String(132 + (hash(name) % 5) * 10));
			spine.createSpan({ cls: 'polyglot-spine-name', text: name || tr('查词时收的', 'Looked up') });
			spine.createSpan({ cls: 'polyglot-spine-count', text: String(items.length) });
			spine.addEventListener('click', () => {
				this.book = name;
				this.selected = null;
				this.render();
			});
		}
		const items = books.get(this.book) ?? [];
		const head = this.main.createDiv({ cls: 'polyglot-book-section-head' });
		head.createEl('h3', { cls: 'polyglot-book-section', text: this.book || tr('查词时收的', 'Saved while looking up') });
		const file = this.book ? this.app.metadataCache.getFirstLinkpathDest(this.book, '') : null;
		if (file instanceof TFile) this.action(head, 'file-text', tr('打开笔记', 'Open note'), () => void this.app.workspace.getLeaf(false).openFile(file));
		const dueHere = items.filter((e) => dueState(e).kind === 'due');
		if (dueHere.length) this.action(head, 'repeat', tr(`练这本的 ${dueHere.length} 句`, `Practise ${dueHere.length}`), () => void this.plugin.reviewThese(dueHere.map((e) => e.item)));
		this.rows(this.main, [...items].sort((a, b) => Number(b.produce) - Number(a.produce)));
	}

	/* ---------- C. Tide: when each comes back ---------- */

	private renderTide(all: SavedEntry[], now: number) {
		const tide = this.main.createDiv({ cls: 'polyglot-tide' });
		for (const lane of LANES) {
			const items = all.filter((e) => lane.test(e, now));
			const col = tide.createDiv({ cls: `polyglot-lane is-${lane.id}`, attr: { role: 'group', 'aria-label': `${lane.label()} ${items.length}` } });
			const h = col.createDiv({ cls: 'polyglot-lane-head' });
			h.createSpan({ cls: 'polyglot-lane-label', text: lane.label() });
			h.createSpan({ cls: 'polyglot-lane-count', text: String(items.length) });
			if (lane.id === 'due' && items.length) {
				const go = col.createEl('button', { cls: 'mod-cta polyglot-lane-go', text: tr(`练这 ${items.length} 句`, `Practise ${items.length}`) });
				go.addEventListener('click', () => void this.plugin.reviewThese(items.map((e) => e.item)));
			}
			const list = col.createDiv({ cls: 'polyglot-lane-list' });
			for (const e of items.sort((a, b) => (a.nextReview ?? 0) - (b.nextReview ?? 0))) {
				const chip = list.createEl('button', { cls: 'polyglot-chip', attr: { 'aria-pressed': String(this.selected === keyOf(e)) } });
				renderForeign(chip, e, 'polyglot-chip-foreign');
				if (e.native) chip.createDiv({ cls: 'polyglot-chip-native', text: e.native });
				chip.addEventListener('click', () => this.select(e));
			}
			if (!items.length) list.createDiv({ cls: 'polyglot-lane-empty', text: '—', attr: { 'aria-hidden': 'true' } });
		}
	}

	/* ---------- E. Topics: what you want to say ---------- */

	private renderTopics(all: SavedEntry[]) {
		const saved = this.plugin.settings.phraseGroups;
		const byKey = new Map(all.map((e) => [keyOf(e), e]));
		const config = this.config();
		if (!saved?.groups.length) {
			return this.empty(
				this.main,
				tr('按想表达的意思分组', 'Group by what you want to say'),
				tr(`让 AI 把 ${all.length} 条说法和生词分成几组，比如“讲家庭”“讲情绪”。会把词表里的中文和外语发给「${config?.name ?? '分析用的 AI'}」，笔记正文不发。分好后存下来，不会自己再调用。`, `The AI sorts your ${all.length} phrases and words into a few groups. Only the word list (not your notes) is sent to ${config?.name ?? 'your AI service'}. The groups are saved; nothing runs again on its own.`),
				{ text: this.grouping ? tr('正在分组…', 'Grouping…') : tr('分组', 'Group them'), run: () => void this.group(all), disabled: this.grouping || !isUsable(config) },
			);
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
		const foot = this.main.createDiv({ cls: 'polyglot-topics-foot' });
		if (rest.length) {
			const sec = grid.createDiv({ cls: 'polyglot-topic is-rest' });
			const h = sec.createDiv({ cls: 'polyglot-book-section-head' });
			h.createEl('h3', { cls: 'polyglot-book-section', text: tr('还没分组', 'Not grouped yet') });
			h.createSpan({ cls: 'polyglot-book-section-count', text: String(rest.length) });
			this.rows(sec, rest);
		}
		foot.createSpan({ cls: 'polyglot-book-note', text: tr(`${new Date(saved.at).toLocaleDateString()} 分的组`, `Grouped ${new Date(saved.at).toLocaleDateString()}`) });
		this.action(foot, 'refresh-cw', this.grouping ? tr('正在重新分组…', 'Regrouping…') : tr('重新分组', 'Regroup'), () => void this.group(all));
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
			new Notice(tr(`没能分组：${describeAiError(e)}`, `Could not group: ${describeAiError(e)}`));
		} finally {
			this.grouping = false;
			this.render();
		}
	}

	/* ---------- shared pieces ---------- */

	private rows(parent: HTMLElement, items: SavedEntry[]) {
		const list = parent.createDiv({ cls: 'polyglot-book-rows' });
		for (const e of items) {
			const row = list.createEl('button', { cls: 'polyglot-book-row', attr: { 'aria-pressed': String(this.selected === keyOf(e)) } });
			const main = row.createDiv({ cls: 'polyglot-margin-main' });
			renderPhrase(main, e);
			const s = dueState(e);
			if (s.kind === 'due') row.createSpan({ cls: 'polyglot-margin-due is-due', attr: { 'aria-label': tr('该练了', 'Due') } });
			else row.createSpan({ cls: 'polyglot-margin-due', text: s.kind === 'mastered' ? tr('记住了', 'Learned') : s.days === 1 ? tr('明天', 'Tomorrow') : tr(`${s.days} 天后`, `In ${s.days} d`) });
			row.addEventListener('click', () => this.select(e));
		}
	}

	private select(e: SavedEntry) {
		this.selected = this.selected === keyOf(e) ? null : keyOf(e);
		this.render();
		if (this.selected) this.detail.focus({ preventScroll: true });
	}

	private renderDetail(e: SavedEntry | null) {
		const d = this.detail;
		d.empty();
		d.setAttr('tabindex', '-1');
		d.toggleClass('is-empty', !e);
		if (!e) {
			d.createDiv({ cls: 'polyglot-book-detail-hint', text: tr('点一条，在这里看完整的说法、原句和出处。', 'Pick one to see it in full, with its sentence and source.') });
			return;
		}
		renderForeign(d, e, 'polyglot-book-detail-foreign');
		if (e.native) d.createDiv({ cls: 'polyglot-book-detail-native', text: e.native });
		const item = e.item;
		if (item.why) this.field(d, tr('为什么这样说', 'Why this way'), item.why);
		if (e.alts.length) this.field(d, tr('也可以说', 'Also'), e.alts.join(' / '), true);
		if (e.context && e.context !== e.native) this.field(d, tr('原句', 'Sentence'), e.context);
		const s = dueState(e);
		this.field(d, tr('下次复习', 'Next review'), s.kind === 'due' ? tr('现在', 'Now') : s.kind === 'mastered' ? tr('已经记住了', 'Learned') : tr(`${s.days} 天后`, `In ${s.days} days`));
		const acts = d.createDiv({ cls: 'polyglot-book-detail-acts' });
		const file = e.note ? this.app.metadataCache.getFirstLinkpathDest(e.note, '') : null;
		if (file instanceof TFile) this.action(acts, 'file-text', tr(`打开《${e.note}》`, `Open "${e.note}"`), () => void this.openAt(file, e));
		if (s.kind === 'due') this.action(acts, 'repeat', tr('现在练这一句', 'Practise it now'), () => void this.plugin.reviewThese([e.item]));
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
		btn.createSpan({ text });
		btn.addEventListener('click', run);
		return btn;
	}

	private empty(parent: HTMLElement, title: string, desc: string, action?: { text: string; run: () => void; disabled?: boolean }) {
		const box = parent.createDiv({ cls: 'polyglot-margin-empty polyglot-book-empty' });
		box.createDiv({ cls: 'polyglot-margin-empty-title', text: title });
		box.createDiv({ cls: 'polyglot-margin-empty-desc', text: desc });
		if (action) {
			const btn = box.createEl('button', { cls: 'mod-cta', text: action.text });
			btn.disabled = !!action.disabled;
			btn.addEventListener('click', action.run);
		}
	}
}

function newest(items: SavedEntry[]): number {
	return Math.max(...items.map((e) => e.item.createdAt || 0));
}

function hash(s: string): number {
	let h = 0;
	for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return h;
}

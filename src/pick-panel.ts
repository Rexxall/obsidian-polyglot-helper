import { MarkdownView, Notice, Platform, TFile, setIcon } from 'obsidian';
import type PolyglotHelper from './main';
import { chat, describeAiError, isLocalAgent, isSetupError, isUsable } from './ai/kit';
import { buildPickPrompt, knownInText, mostlyIn, parsePicks, prepareNoteText, PICK_MAX_CHARS, type Pick, type PickTarget, type PreparedText } from './note-picks';
import { fire } from './shared/fire';
import { getProvider } from './vendor/rex-ai-kit/index';
import type { ApiConfig } from './types';
import { errorMessage } from './shared/errors';
import { isChinese, tr } from './shared/i18n';

/** Who gets the text: the service and, if set, its server. The model and the configuration's name do not change that. */
function recipient(config: ApiConfig): string {
	return [config.ai.provider, config.ai.baseUrl?.trim()].filter(Boolean).join(' ');
}

/** One note's picks, kept for this session so reopening after a jump costs nothing. */
interface PickResult {
	picks: Pick[];
	checked: Set<number>;
	prepared: PreparedText;
	/** True when every pick the model gave was already in the word list. */
	allKnown: boolean;
}

const results = new Map<string, PickResult>();

export interface PickSource {
	file: TFile;
	note: string;
	selection?: string;
	/** Where the selection starts in the note. */
	selectionFrom?: number;
	cursorLine?: number;
}

/** The note the command works on: the active editor, or the last Markdown note when started from the side panel. */
export async function currentPickSource(plugin: PolyglotHelper): Promise<PickSource | null> {
	const view = plugin.app.workspace.getActiveViewOfType(MarkdownView);
	if (view?.file) {
		const editor = view.getMode() === 'source' ? view.editor : null;
		return {
			file: view.file,
			note: editor ? editor.getValue() : await plugin.app.vault.cachedRead(view.file),
			selection: editor?.getSelection() || undefined,
			selectionFrom: editor?.posToOffset(editor.getCursor('from')),
			cursorLine: editor?.getCursor().line,
		};
	}
	const file = plugin.app.workspace.getActiveFile();
	if (!file || file.extension !== 'md') return null;
	return { file, note: await plugin.app.vault.cachedRead(file) };
}

/**
 * "Learn to say it": the AI picks phrases from the note, the user ticks the ones to keep, and they go
 * into the word list as saying cards (see the target language only after trying to say it).
 * Runs inside the margin panel, so the note stays in front and keeps working while the AI reads.
 */
export class PickPanel {
	private target: PickTarget;
	private busy: AbortController | null = null;
	private root!: HTMLElement;
	private body!: HTMLElement;
	private foot!: HTMLElement;
	private meta!: HTMLElement;
	private closed = false;

	/** `done` hands the panel back to the margin's list; `saved` says whether cards were added. */
	constructor(private plugin: PolyglotHelper, readonly source: PickSource, private host: HTMLElement, private done: (saved: boolean) => void) {
		this.target = plugin.settings.pickTarget ?? 'ja';
	}

	private get app() {
		return this.plugin.app;
	}

	/** Stop any request and give the panel back. */
	close(saved = false) {
		if (this.closed) return;
		this.closed = true;
		this.busy?.abort();
		this.busy = null;
		this.root?.remove();
		this.done(saved);
	}

	private get key() {
		return `${this.source.file.path}|${this.target}|${this.source.selection ?? ''}`;
	}

	open() {
		const root = (this.root = this.host.createDiv({ cls: 'polyglot-picks', attr: { role: 'region', 'aria-label': tr('从笔记学说法', 'Learn to say it') } }));
		const bar = root.createDiv({ cls: 'polyglot-picks-bar' });
		bar.createDiv({ cls: 'polyglot-picks-title', text: tr('从笔记学说法', 'Learn to say it') });
		const x = bar.createEl('button', { cls: 'clickable-icon polyglot-picks-close', attr: { 'aria-label': tr('收起，回到这篇的说法', 'Close and go back to this note\'s phrases') } });
		setIcon(x, 'x');
		x.addEventListener('click', () => this.close());
		const head = root.createDiv({ cls: 'polyglot-picks-head' });
		this.meta = head.createDiv({ cls: 'polyglot-picks-meta' });
		const seg = head.createDiv({ cls: 'ap-seg polyglot-picks-seg', attr: { role: 'group', 'aria-label': tr('翻成', 'Into') } });
		for (const [value, label] of [['ja', '日本語'], ['en', 'English']] as const) {
			const btn = seg.createEl('button', { text: label, attr: { 'aria-pressed': String(this.target === value) } });
			btn.addEventListener('click', fire(async () => {
				if (this.target === value) return;
				// A request still running is for the other language: stop it and start this one
				this.busy?.abort();
				this.busy = null;
				this.target = value;
				seg.querySelectorAll('button').forEach((b) => b.setAttr('aria-pressed', String(b === btn)));
				this.plugin.settings.pickTarget = value;
				await this.plugin.saveSettings();
				this.show();
			}));
		}
		this.body = root.createDiv({ cls: 'polyglot-picks-body' });
		this.foot = root.createDiv({ cls: 'polyglot-picks-foot' });
		// Focus stays where the user is writing; the panel only appears beside it.
		this.show();
	}

	/** Cached result, the first-run notice, or a new request. */
	private show() {
		const cached = results.get(this.key);
		if (cached) return this.renderResult(cached);
		void this.run();
	}

	private setMeta(prepared?: PreparedText, count?: number) {
		this.meta.empty();
		this.meta.createSpan({ cls: 'polyglot-picks-note', text: this.source.file.basename });
		if (prepared && prepared.text) {
			const range = prepared.fromLine === prepared.toLine
				? tr(`第 ${prepared.fromLine + 1} 行`, `line ${prepared.fromLine + 1}`)
				: tr(`第 ${prepared.fromLine + 1}–${prepared.toLine + 1} 行`, `lines ${prepared.fromLine + 1}–${prepared.toLine + 1}`);
			this.meta.createSpan({ text: ` · ${this.source.selection ? tr('选中部分', 'selection') + ' · ' : ''}${range}` });
		}
		if (count !== undefined && count > 0) {
			const n = this.meta.createSpan({ cls: 'polyglot-picks-count' });
			n.createSpan({ text: ' · ' });
			n.createSpan({ cls: 'ap-sig-num', text: String(count) });
			n.createSpan({ text: tr(' 条', count === 1 ? ' phrase' : ' phrases') });
		}
		this.root.toggleClass('ap-signed', this.plugin.settings.serifNumbers !== false);
	}

	/**
	 * The configuration chosen for picking, else the analysis one for the language. A program on this
	 * computer (Claude Code, Codex) cannot run on a phone, so there the analysis configuration is used.
	 */
	private configFor() {
		const fallback = () => this.plugin.tryGetApiConfig(this.target === 'ja' ? 'japaneseAnalysis' : 'englishAnalysis');
		const chosen = this.plugin.settings.apiConfigs.find((c) => c.enabled && c.name === this.plugin.settings.pickConfig);
		if (!chosen || (!Platform.isDesktopApp && isLocalAgent(chosen))) return fallback();
		return chosen;
	}

	/** Asked once for each service the text goes to: a phone, or a changed setting, can mean another one. */
	private agreed(config: ApiConfig): boolean {
		return this.plugin.settings.pickConsentFor?.includes(recipient(config)) === true;
	}

	private agree(config: ApiConfig) {
		const { settings } = this.plugin;
		settings.pickConsent = true;
		if (keepsConversations(config)) settings.pickConsentAgy = true;
		settings.pickConsentFor = [...new Set([...(settings.pickConsentFor ?? []), recipient(config)])];
	}

	private renderConsent() {
		this.setMeta();
		this.body.empty();
		this.foot.empty();
		const config = this.configFor();
		const box = this.body.createDiv({ cls: 'polyglot-picks-consent' });
		setIcon(box.createDiv({ cls: 'ap-icon-tile' }), 'shield-check');
		const text = box.createDiv({ cls: 'polyglot-picks-consent-text' });
		text.createDiv({ cls: 'ap-row-title', text: tr('这篇笔记会发给你的 AI 服务', 'This note is sent to your AI service') });
		const where = config ? `「${config.name}」` : tr('你在设置里选的 AI 配置', 'the AI configuration chosen in settings');
		text.createEl('p', {
			cls: 'ap-section-note',
			text: tr(
				`AI 要读整篇正文才能挑词：选中了一段就只发那一段，否则发正文，都最多 ${PICK_MAX_CHARS} 字，frontmatter、代码块、注释和链接地址不发。发给${where}，以后每次运行这个命令就直接发；换了服务会再问一次。打开笔记时不会发。`,
				`To pick phrases the AI reads the text: only the selection if you selected some, otherwise the note body, up to ${PICK_MAX_CHARS} characters either way; frontmatter, code blocks, comments and link targets are left out. It goes to ${where}, from now on each time you run this command; you are asked again when the service changes. Nothing is sent when a note opens.`,
			),
		});
		if (keepsConversations(config)) {
			text.createEl('p', {
				cls: 'ap-section-note',
				text: this.plugin.settings.agyCleanup !== false
					? tr(
						'用的是本机 Antigravity（agy）：它会把每次对话连同这段笔记存进 ~/.gemini/antigravity-cli。挑完后插件只删掉这一次的那条，你自己的其他对话不动；删不掉时挑词照常，只记一条日志。',
						'This uses Antigravity (agy) on this computer, which saves every conversation, this text included, in ~/.gemini/antigravity-cli. When picking ends the plugin deletes that one conversation and none of your others; if deleting fails, the picks still show and a note goes to the console.',
					)
					: tr(
						'用的是本机 Antigravity（agy）：它会把每次对话连同这段笔记存进 ~/.gemini/antigravity-cli。设置里“用完删除 agy 对话记录”是关着的，所以这些记录会一直留着。',
						'This uses Antigravity (agy) on this computer, which saves every conversation, this text included, in ~/.gemini/antigravity-cli. "Delete agy conversations after use" is off in settings, so they stay.',
					),
			});
		}
		this.button(this.foot, tr('取消', 'Cancel'), '', () => this.close());
		this.button(this.foot, tr('开始', 'Start'), 'is-primary', fire(async () => {
			if (config) this.agree(config);
			await this.plugin.saveSettings();
			await this.run();
		}));
	}

	private async run() {
		const config = this.configFor();
		if (config && !this.agreed(config)) return this.renderConsent();
		await this.send(config);
	}

	private async send(config: ApiConfig | null) {
		const { note, selection, selectionFrom, cursorLine } = this.source;
		const prepared = prepareNoteText(note, { selection, selectionFrom, cursorLine });
		this.setMeta(prepared);
		this.foot.empty();
		if (!prepared.text.trim()) {
			if (selection) this.renderEmpty(tr('选中的部分没有可以发送的文字', 'Nothing in the selection can be sent'), tr('注释、代码块和 frontmatter 不会发给 AI。', 'Comments, code blocks and frontmatter are not sent to the AI.'));
			else this.renderEmpty(tr('这篇笔记还没有正文', 'This note has no text yet'), tr('写几句再来，或者打开另一篇笔记。', 'Write a few lines first, or open another note.'));
			this.button(this.foot, tr('关闭', 'Close'), 'is-primary', () => this.close());
			return;
		}
		if (mostlyIn(prepared.text, this.target)) {
			const lang = this.target === 'ja' ? tr('日语', 'Japanese') : tr('英语', 'English');
			this.renderEmpty(tr(`这篇本来就是${lang}`, `This note is already in ${lang}`), tr('换成另一种语言，或者打开一篇中文笔记。', 'Switch to the other language, or open a note in your own language.'));
			this.button(this.foot, tr('关闭', 'Close'), 'is-primary', () => this.close());
			return;
		}
		if (!isUsable(config)) {
			return this.renderError(tr('还没有可用的 AI 配置。', 'No AI configuration is ready.'), true);
		}
		this.renderLoading(prepared);
		const controller = new AbortController();
		this.busy = controller;
		const known = this.plugin.learningTracker.knownPhrases();
		const prompt = buildPickPrompt(prepared.text, this.target, knownInText(prepared.text, known), isChinese() ? 'zh' : 'en');
		try {
			const reply = await chat(config, { ...prompt, json: true, temperature: 0.3, maxTokens: 2500, signal: controller.signal });
			if (controller.signal.aborted || this.closed) return;
			const raw = parsePicks(reply, { target: this.target, note: this.source.note });
			if (raw === null) return this.renderError(tr('AI 的回答不是能读的格式，再试一次通常就好。', 'The AI answered in a form that could not be read; trying again usually works.'), false);
			const picks = parsePicks(reply, { target: this.target, note: this.source.note, known }) ?? [];
			const result: PickResult = { picks, checked: new Set(picks.map((_, i) => i)), prepared, allKnown: raw.length > 0 && picks.length === 0 };
			results.set(this.key, result);
			this.renderResult(result);
		} catch (e) {
			if (controller.signal.aborted) return;
			this.renderError(describeAiError(e), isSetupError(e));
		} finally {
			if (this.busy === controller) this.busy = null;
		}
	}

	private renderLoading(prepared: PreparedText) {
		this.body.empty();
		const status = this.body.createDiv({ cls: 'polyglot-picks-status', attr: { role: 'status' } });
		status.setText(prepared.truncated
			? tr('笔记较长，只读光标所在的这一段…', 'Long note: reading the part around the cursor…')
			: tr('正在读这篇笔记…', 'Reading the note…'));
		const group = this.body.createDiv({ cls: 'ap-group polyglot-picks-list is-pending', attr: { 'aria-hidden': 'true' } });
		for (let i = 0; i < 4; i++) {
			const row = group.createDiv({ cls: 'ap-row polyglot-pick' });
			const main = row.createDiv({ cls: 'ap-row-main' });
			main.createDiv({ cls: 'polyglot-skel is-short' });
			main.createDiv({ cls: 'polyglot-skel' });
		}
		this.button(this.foot, tr('取消', 'Cancel'), '', () => this.close());
	}

	private renderEmpty(title: string, text: string) {
		this.body.empty();
		const empty = this.body.createDiv({ cls: 'ap-empty polyglot-picks-empty' });
		setIcon(empty.createDiv(), 'text-search');
		empty.createDiv({ cls: 'ap-empty-title', text: title });
		empty.createDiv({ cls: 'ap-empty-text', text });
	}

	private renderError(message: string, setup: boolean) {
		this.body.empty();
		this.foot.empty();
		const box = this.body.createDiv({ cls: 'ap-notice polyglot-picks-error', attr: { role: 'alert' } });
		box.setText(message);
		if (setup) {
			this.button(this.foot, tr('打开设置', 'Open settings'), '', () => {
				this.close();
				const settings = (this.app as typeof this.app & { setting?: { open(): void; openTabById(id: string): void } }).setting;
				settings?.open();
				settings?.openTabById(this.plugin.manifest.id);
			});
		}
		this.button(this.foot, tr('再试一次', 'Try again'), 'is-primary', fire(() => this.run()));
	}

	private renderResult(result: PickResult) {
		this.setMeta(result.prepared, result.picks.length);
		this.body.empty();
		this.foot.empty();
		if (result.picks.length === 0) {
			this.renderEmpty(
				result.allKnown ? tr('挑出来的都已经在词表里了', 'Everything it picked is already in your word list') : tr('没找到值得学的新说法', 'No new phrases worth learning here'),
				result.allKnown ? tr('换一篇笔记，或者选中别的段落再试。', 'Try another note, or select a different passage.') : tr('这篇可能太短，或者都是基础词。可以换成另一种语言试试。', 'The note may be short or use only basic words. Try the other language.'),
			);
			this.button(this.foot, tr('重新挑', 'Pick again'), '', fire(() => this.refresh()));
			this.button(this.foot, tr('关闭', 'Close'), 'is-primary', () => this.close());
			return;
		}
		if (result.prepared.truncated) {
			this.body.createDiv({ cls: 'ap-section-note polyglot-picks-hint', text: tr('笔记较长，这次只读了上面这几行。想挑别处，先选中那一段再运行。', 'Long note: only the lines above were read. To pick elsewhere, select that part and run it again.') });
		}
		const list = this.body.createDiv({ cls: 'ap-group polyglot-picks-list' });
		const add = this.button(this.foot, '', 'is-primary', fire(() => this.save(result)));
		const toggleAll = this.button(this.foot, '', 'is-plain polyglot-picks-all', () => {
			const all = result.checked.size < result.picks.length;
			result.checked = new Set(all ? result.picks.map((_, i) => i) : []);
			list.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((box) => (box.checked = all));
			update();
		});
		const again = this.button(this.foot, tr('重新挑', 'Pick again'), 'is-plain', fire(() => this.refresh()));
		this.foot.prepend(toggleAll);
		this.foot.insertBefore(again, add);
		const update = () => {
			const n = result.checked.size;
			add.setText(n > 0 ? tr(`加入词表（${n}）`, `Add to word list (${n})`) : tr('加入词表', 'Add to word list'));
			add.disabled = n === 0;
			toggleAll.setText(n < result.picks.length ? tr('全选', 'Select all') : tr('全不选', 'Select none'));
		};
		result.picks.forEach((pick, i) => {
			const row = list.createEl('label', { cls: 'ap-row polyglot-pick' });
			const box = row.createEl('input', { type: 'checkbox', cls: 'polyglot-pick-check' });
			box.checked = result.checked.has(i);
			box.addEventListener('change', () => {
				if (box.checked) result.checked.add(i); else result.checked.delete(i);
				update();
			});
			const main = row.createDiv({ cls: 'ap-row-main' });
			main.createDiv({ cls: 'polyglot-pick-source', text: pick.source });
			const say = main.createDiv({ cls: 'polyglot-pick-target', attr: { lang: this.target } });
			say.createSpan({ text: pick.target });
			if (pick.reading) main.createDiv({ cls: 'polyglot-pick-reading', text: pick.reading, attr: { lang: 'ja' } });
			if (pick.why) main.createDiv({ cls: 'polyglot-pick-why', text: pick.why });
			if (pick.line >= 0) {
				const jump = row.createEl('button', { cls: 'clickable-icon polyglot-pick-jump', attr: { 'aria-label': tr(`跳到原句（第 ${pick.line + 1} 行）`, `Go to the sentence (line ${pick.line + 1})`) } });
				setIcon(jump, 'corner-down-right');
				jump.addEventListener('click', (event) => {
					event.preventDefault();
					void this.jump(pick);
				});
			}
		});
		update();
	}

	private async refresh() {
		results.delete(this.key);
		await this.run();
	}

	/** Open the note at the sentence and select the fragment; the list stays open beside it. */
	private async jump(pick: Pick) {
		const leaf = this.app.workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.path === this.source.file.path) ?? this.app.workspace.getLeaf(false);
		await leaf.openFile(this.source.file, { eState: { line: pick.line }, active: true });
		const view = leaf.view instanceof MarkdownView ? leaf.view : null;
		if (view?.getMode() === 'source') {
			const text = view.editor.getLine(pick.line);
			const ch = text.indexOf(pick.source);
			const from = { line: pick.line, ch: Math.max(0, ch) };
			const to = { line: pick.line, ch: ch >= 0 ? ch + pick.source.length : text.length };
			view.editor.setSelection(from, to);
			view.editor.scrollIntoView({ from, to }, true);
		}
	}

	private async save(result: PickResult) {
		const chosen = result.picks.filter((_, i) => result.checked.has(i));
		if (chosen.length === 0) return;
		const now = new Date();
		const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
		const firstTime = !this.plugin.settings.enableLearningTracker;
		let added = 0;
		let merged = 0;
		try {
			({ added, merged } = await this.plugin.learningTracker.addProduceCards(this.target, chosen, `收自 [[${this.source.file.basename}]] · ${today}`));
		} catch (e) {
			new Notice(tr(`没能存进词表：${errorMessage(e)}`, `Could not save to the word list: ${errorMessage(e)}`));
			return;
		}
		results.delete(this.key);
		this.close(true);
		const lang = this.target === 'ja' ? tr('日语', 'Japanese') : tr('英语', 'English');
		const parts = [added ? tr(`加入 ${added} 条`, `Added ${added}`) : '', merged ? tr(`${merged} 条已有，合并了原句`, `${merged} already there, sentence merged`) : ''].filter(Boolean);
		new Notice(tr(`${parts.join('，')}。复习时先看中文，自己说出${lang}再翻面。`, `${parts.join('; ')}. In review you see the note's words first; say it in ${lang}, then flip.`) + (firstTime ? tr('生词本已开启。', ' The word list is now on.') : ''));
		// The margin's list now shows them, next to the note.
		this.app.workspace.trigger('polyglot-settings-change');
	}

	private button(parent: HTMLElement, text: string, cls: string, onClick: () => void): HTMLButtonElement {
		// Obsidian's own buttons, so the theme's look applies (as in the plugin's other dialogs)
		const native = cls.replace('is-primary', 'mod-cta').replace('is-plain', 'polyglot-link');
		const btn = parent.createEl('button', { text, cls: native.trim() || undefined });
		btn.addEventListener('click', onClick);
		return btn;
	}
}

/** Antigravity (agy) saves every conversation; the plugin deletes each one afterwards unless that setting is off. */
function keepsConversations(config: ApiConfig | null | undefined): boolean {
	return !!config && getProvider(config.ai.provider)?.localAgent === 'agy';
}

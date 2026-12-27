import { Menu, Notice, setIcon } from "obsidian";
import type PolyglotHelper from "./main";
import { EnglishVocabularyItem, JapaneseVocabularyItem, VocabularyItem } from "./types";

import { fire } from "./shared/fire";
import { errorMessage } from "./shared/errors";
import { tr } from './shared/i18n';
type AnyItem = VocabularyItem | JapaneseVocabularyItem | EnglishVocabularyItem;
type Scope = 'all' | 'english' | 'japanese';

// 三档评分对应 0-5 的记忆质量：忘了=1、模糊=3、记得=4。
// A function, not a constant: labels follow the interface language set when the plugin loads.
const GRADES = () => [
    { key: '1', label: tr('忘了', 'Forgot'), performance: 1, cls: 'is-forgot' },
    { key: '2', label: tr('模糊', 'Unsure'), performance: 3, cls: 'is-fuzzy' },
    { key: '3', label: tr('记得', 'Knew it'), performance: 4, cls: 'is-known' },
];

const SECONDS_PER_CARD = 30;

/**
 * 复习页：首屏是今天到期的数量，点开始后一张一张过。
 * 侧栏“学习”页和单独的复习标签页共用这一份。
 */
/** One sitting; a button that starts a review counts no more than this. */
export const REVIEW_BATCH = 50;

export class ReviewSession {
    private items: AnyItem[] = [];
    private index = 0;
    private reviewed = 0;
    private showingAnswer = false;
    /** 正面已经给出原句（多义项的词），答案里不再重复。 */
    private cueShown = false;
    private startedAt = 0;
    private scope: Scope = 'all';
    private onKey = (e: KeyboardEvent) => this.handleKey(e);

    constructor(private plugin: PolyglotHelper, private host: HTMLElement) {
        this.host.addClass('polyglot-review');
        this.host.setAttr('tabindex', '-1');
        this.host.addEventListener('keydown', this.onKey);
    }

    destroy() {
        this.host.removeEventListener('keydown', this.onKey);
    }

    private get tracker() {
        return this.plugin.learningTracker;
    }

    renderHome() {
        this.host.empty();
        this.items = [];

        if (!this.plugin.settings.enableLearningTracker) {
            const empty = this.host.createDiv({ cls: 'polyglot-review-empty' });
            empty.createEl('p', { text: tr('生词本还没有开启。开启后，查词时收进的词会按间隔安排复习。', 'The word list is off. Turn it on and words you add while looking up will be scheduled for spaced review.') });
            const btn = empty.createEl('button', { text: tr('开启生词本', 'Turn on the word list'), cls: 'mod-cta polyglot-primary' });
            btn.addEventListener('click', fire(async () => {
                this.plugin.settings.enableLearningTracker = true;
                await this.plugin.saveSettings();
                this.renderHome();
            }));
            return;
        }

        const due = this.tracker.getDueCounts();
        const total = this.tracker.getEnglishVocabulary().length + this.tracker.getJapaneseVocabulary().length;
        const minutes = Math.max(1, Math.ceil(due.total * SECONDS_PER_CARD / 60));

        // 一张卡：标题行（“…”里是分语种复习与生词本），三格数字，开始按钮
        const card = this.host.createDiv({ cls: 'ap-card polyglot-today' });
        const head = card.createDiv({ cls: 'ap-card-head polyglot-due-head' });
        setIcon(head.createDiv({ cls: 'ap-icon-tile' }), 'calendar-check');
        const title = head.createDiv({ cls: 'ap-row-main' });
        title.createDiv({ cls: 'ap-row-title', text: tr('今天的复习', "Today's review") });
        title.createDiv({ cls: 'ap-row-desc', text: due.total > 0 ? tr(`约 ${minutes} 分钟`, `About ${minutes} min`) : tr('今天都复习完了', 'All done for today') });
        const more = head.createEl('button', { cls: 'clickable-icon polyglot-due-more', attr: { 'aria-label': tr('更多', 'More') } });
        setIcon(more, 'more-horizontal');
        more.addEventListener('click', (event) => {
            const menu = new Menu();
            if (due.english > 0) menu.addItem(item => item.setTitle(tr('只复习英语', 'English only')).setIcon('languages').onClick(() => this.start('english')));
            if (due.japanese > 0) menu.addItem(item => item.setTitle(tr('只复习日语', 'Japanese only')).setIcon('languages').onClick(() => this.start('japanese')));
            menu.addItem(item => item.setTitle(tr(`打开说法本（${total}）`, `Open the phrasebook (${total})`)).setIcon('library-big').onClick(() => this.plugin.activatePhrasebook()));
            menu.showAtMouseEvent(event);
        });

        const stats = card.createDiv({ cls: 'ap-stats polyglot-due-stats' });
        // Signature: the due count, the one number this card is for, in Didot italic (setting, on by default).
        this.host.closest('.ap')?.toggleClass('ap-signed', this.plugin.settings.serifNumbers !== false);
        const stat = (label: string, value: number, unit: string, signed = false) => {
            const cell = stats.createDiv({ cls: 'ap-stat' });
            cell.createDiv({ cls: 'ap-stat-label', text: label });
            const v = cell.createDiv({ cls: 'ap-stat-value' });
            v.createSpan({ cls: signed ? 'ap-sig-num' : '', text: String(value) });
            v.createSpan({ cls: 'ap-unit', text: unit });
        };
        stat(tr('到期', 'Due'), due.total, tr('个', ' '), true);
        stat(tr('英语', 'English'), due.english, tr('个', ' '));
        stat(tr('日语', 'Japanese'), due.japanese, tr('个', ' '));

        if (due.total > 0) {
            const start = card.createEl('button', { text: tr('开始复习', 'Start review'), cls: 'ap-btn is-primary polyglot-due-start' });
            start.addEventListener('click', () => this.start('all'));
        }

        this.renderPickEntry();

        if (due.total === 0) {
            this.host.createDiv({ cls: 'polyglot-review-empty', text: tr('今天没有要复习的词。查词时点“加入生词本”，新词会出现在这里。', 'Nothing to review today. Press "Add to word list" while looking up and new words will show here.') });
            return;
        }

        // 今天要复习的词，最多列 8 个
        const SHOW = 8;
        const items = this.tracker.getDueReviewItems('all', SHOW);
        this.host.createDiv({ cls: 'ap-section-title polyglot-due-list-title', text: tr('今天要复习', 'Due today') });
        const list = this.host.createDiv({ cls: 'ap-group polyglot-due-list' });
        for (const item of items) {
            const kind = this.tracker.kindOf(item);
            const row = list.createDiv({ cls: 'ap-row' });
            const main = row.createDiv({ cls: 'ap-row-main' });
            if (item.direction === 'produce') {
                main.createDiv({ cls: 'ap-row-title', text: produceCue(item) });
                row.createSpan({ cls: 'ap-pill is-accent', text: kind === 'japanese' ? tr('说日语', 'Say in JA') : tr('说英语', 'Say in EN') });
                continue;
            }
            const word = kind === 'japanese' ? (item as JapaneseVocabularyItem).japaneseText : (item as EnglishVocabularyItem).word;
            main.createDiv({ cls: 'ap-row-title', text: word });
            const reading = kind === 'japanese' ? (item as JapaneseVocabularyItem).reading : '';
            // 旧版本收词时可能把整段 Markdown 存进释义，这里只取第一行干净文字
            const first = (item.translation || '').split('\n')[0].replace(/^#+\s*/, '').replace(/[*_`]/g, '').trim();
            const meaning = [reading, first === word ? '' : first].filter(Boolean).join(' · ');
            if (meaning) main.createDiv({ cls: 'ap-row-desc', text: meaning });
            row.createSpan({ cls: 'ap-pill', text: kind === 'japanese' ? tr('日', 'JA') : tr('英', 'EN') });
        }
        if (due.total > SHOW) this.host.createDiv({ cls: 'polyglot-muted polyglot-due-rest', text: tr(`还有 ${due.total - SHOW} 个，开始复习后会一起出现`, `${due.total - SHOW} more appear once you start`) });
    }

    /** One row that starts “Learn to say it” on the note that was open before the panel. */
    private renderPickEntry() {
        const group = this.host.createDiv({ cls: 'ap-group polyglot-pick-entry' });
        const row = group.createEl('button', { cls: 'ap-row is-link polyglot-pick-entry-row' });
        setIcon(row.createDiv({ cls: 'ap-icon-tile' }), 'messages-square');
        row.createDiv({ cls: 'ap-row-main' }).createDiv({ cls: 'ap-row-title', text: tr('从当前笔记学说法', 'Learn to say it from this note') });
        setIcon(row.createSpan({ cls: 'polyglot-pick-entry-chevron' }), 'chevron-right');
        row.addEventListener('click', () => void this.plugin.openPick());
    }

    /** Review exactly these cards, e.g. the due ones of one note from the margin. */
    startWith(items: AnyItem[]) {
        this.scope = 'all';
        this.items = items.slice(0, REVIEW_BATCH);
        this.index = 0;
        this.reviewed = 0;
        if (this.items.length === 0) return this.renderHome();
        this.renderCard();
        this.host.focus();
    }

    private start(scope: Scope) {
        this.scope = scope;
        this.items = this.tracker.getDueReviewItems(scope, REVIEW_BATCH);
        this.index = 0;
        this.reviewed = 0;
        if (this.items.length === 0) {
            this.renderHome();
            return;
        }
        this.renderCard();
        this.host.focus();
    }

    private renderCard() {
        this.host.empty();
        if (this.index >= this.items.length) {
            this.renderDone();
            return;
        }
        const item = this.items[this.index];
        this.showingAnswer = false;
        this.startedAt = Date.now();

        const left = this.items.length - this.index;
        const prog = this.host.createDiv({ cls: 'polyglot-review-progress' });
        prog.createSpan({ text: tr(`已复习 ${this.index} / ${this.items.length}`, `Reviewed ${this.index} / ${this.items.length}`) });
        prog.createSpan({ text: tr(`约 ${Math.max(1, Math.ceil(left * SECONDS_PER_CARD / 60))} 分钟`, `About ${Math.max(1, Math.ceil(left * SECONDS_PER_CARD / 60))} min`) });
        const bar = this.host.createDiv({ cls: 'polyglot-bar' });
        bar.createDiv().style.width = `${(this.index / this.items.length) * 100}%`;

        const card = this.host.createDiv({ cls: 'polyglot-flash' });
        const kind = this.tracker.kindOf(item);
        if (isProduce(item) && kind !== 'legacy') {
            this.renderProduceFront(card, item, kind);
            this.renderFoot(item, kind);
            return;
        }
        const front = kind === 'japanese' ? (item as JapaneseVocabularyItem).japaneseText : (item as VocabularyItem).word;
        const reading = kind === 'japanese' ? (item as JapaneseVocabularyItem).reading : (item as EnglishVocabularyItem).phonetics;

        const wordRow = card.createDiv({ cls: 'polyglot-flash-word' });
        wordRow.createSpan({ text: front });
        if (kind !== 'legacy') {
            const play = wordRow.createEl('button', { cls: 'polyglot-play', attr: { 'aria-label': tr('朗读', 'Read aloud') } });
            setIcon(play, 'play');
            play.addEventListener('click', fire(() => this.play(item, kind)));
        }
        if (reading) card.createDiv({ cls: 'polyglot-flash-reading', text: kind === 'japanese' ? reading : `/${reading.replace(/^\/|\/$/g, '')}/` });
        // 卡面默认是单词（和以前一样，一词多义时下面给一句原句）；设置里选“原句”时，正面给出读到它的原句、标出这个词，
        // 问的是“它在这里什么意思”，存了几句就轮着用，不背住某一句
        const cue = kind !== 'legacy'
            ? reviewCue(this.plugin.settings.reviewCardFace, item.examples ?? [], front, item.reviewCount || 0, () => this.tracker.hasOtherSenses(item))
            : undefined;
        this.cueShown = !!cue;
        if (cue && !cue.asSentence) card.createDiv({ cls: 'polyglot-flash-example', text: cue.text });
        const sentence = cue?.asSentence ? cue.text : undefined;
        if (sentence) {
            card.addClass('has-sentence');
            const line = card.createDiv({ cls: 'polyglot-flash-sentence', attr: { lang: kind === 'japanese' ? 'ja' : 'en' } });
            const span = findWordIn(sentence, front, kind === 'japanese');
            if (!span) line.setText(sentence);
            else {
                line.appendText(sentence.slice(0, span[0]));
                line.createEl('mark', { text: sentence.slice(span[0], span[1]) });
                line.appendText(sentence.slice(span[1]));
            }
        }

        const answer = card.createDiv({ cls: 'polyglot-flash-answer' });
        const reveal = answer.createEl('button', { text: tr('显示答案', 'Show answer'), cls: 'polyglot-secondary' });
        reveal.addEventListener('click', () => this.reveal(answer, item, kind));

        this.renderFoot(item, kind);
    }

    private renderFoot(item: AnyItem, kind: 'japanese' | 'english' | 'legacy') {
        const foot = this.host.createDiv({ cls: 'polyglot-review-foot' });
        const left2 = foot.createDiv({ cls: 'polyglot-quiet-links' });
        if (kind !== 'legacy') {
            const fav = (item as EnglishVocabularyItem).isFavorite;
            this.quietLink(left2, fav ? tr('已收藏', 'Saved') : tr('收藏', 'Save'), fire(async () => {
                await this.toggleFavorite(item, kind);
                this.renderCard();
            }));
        }
        this.quietLink(left2, tr('跳过', 'Skip'), () => { this.index++; this.renderCard(); });
        this.quietLink(foot, tr('结束', 'End'), () => this.renderHome());
    }

    /**
     * Saying card, front: the note's own words and the sentence they came from. The learner says it in
     * the target language first (out loud or in their head), then flips.
     */
    private renderProduceFront(card: HTMLElement, item: JapaneseVocabularyItem | EnglishVocabularyItem, kind: 'japanese' | 'english') {
        this.cueShown = false;
        card.addClass('is-produce');
        const cue = produceCue(item);
        const context = item.examples?.[0];
        const at = context && context.trim() !== cue ? context.indexOf(cue) : -1;
        if (context && at >= 0) {
            // The sentence you wrote, with your words cut out. Flipping fills the gap in place, so the eye never moves.
            card.addClass('is-cloze');
            const line = card.createDiv({ cls: 'polyglot-cloze', attr: { lang: 'zh' } });
            line.appendText(context.slice(0, at));
            const gap = line.createSpan({ cls: 'polyglot-cloze-gap', attr: { 'aria-label': tr('空着的地方', 'blank') } });
            gap.style.setProperty('--pg-gap', String(Math.min(14, Math.max(4, [...cue].length))));
            line.appendText(context.slice(at + cue.length));
            card.createDiv({ cls: 'polyglot-cloze-hint', text: cue });
        } else {
            card.createDiv({ cls: 'polyglot-flash-word polyglot-flash-cue', text: cue });
        }
        if (context && at < 0 && context.trim() !== cue) {
            const line = card.createDiv({ cls: 'polyglot-flash-example polyglot-flash-context' });
            appendMarked(line, context, produceCue(item));
        }
        const answer = card.createDiv({ cls: 'polyglot-flash-answer' });
        const reveal = answer.createEl('button', { text: kind === 'japanese' ? tr('用日语说出来，再翻面', 'Say it in Japanese, then flip') : tr('用英语说出来，再翻面', 'Say it in English, then flip'), cls: 'polyglot-secondary' });
        reveal.addEventListener('click', () => this.reveal(answer, item, kind));
    }

    private reveal(answer: HTMLElement, item: AnyItem, kind: 'japanese' | 'english' | 'legacy') {
        if (this.showingAnswer) return;
        this.showingAnswer = true;
        answer.empty();
        answer.addClass('is-shown');
        const gap = this.host.querySelector<HTMLElement>('.polyglot-cloze-gap');
        if (isProduce(item) && kind !== 'legacy' && gap) {
            const text = kind === 'japanese' ? (item as JapaneseVocabularyItem).japaneseText : (item as EnglishVocabularyItem).word;
            gap.setText(text);
            gap.setAttr('lang', kind === 'japanese' ? 'ja' : 'en');
            gap.removeAttribute('aria-label');
            gap.addClass('is-filled');
            const reading = kind === 'japanese' ? (item as JapaneseVocabularyItem).reading : '';
            const say = answer.createDiv({ cls: 'polyglot-flash-reading polyglot-cloze-reading' });
            if (reading && reading !== text) say.createSpan({ text: reading });
            const play = say.createEl('button', { cls: 'polyglot-play', attr: { 'aria-label': tr('朗读', 'Read aloud') } });
            setIcon(play, 'play');
            play.addEventListener('click', fire(() => this.play(item, kind)));
            for (const alt of item.alts ?? []) answer.createDiv({ cls: 'polyglot-flash-alt', text: tr(`也可以说：${alt}`, `Also: ${alt}`) });
            if (item.why) answer.createDiv({ cls: 'polyglot-flash-why', text: item.why });
            const source = sourceNote(item.notes);
            if (source) answer.createDiv({ cls: 'polyglot-muted', text: source });
            this.renderGrades(item);
            return;
        }
        if (isProduce(item) && kind !== 'legacy') {
            const say = answer.createDiv({ cls: 'polyglot-flash-say', attr: { lang: kind === 'japanese' ? 'ja' : 'en' } });
            say.createSpan({ text: kind === 'japanese' ? (item as JapaneseVocabularyItem).japaneseText : (item as EnglishVocabularyItem).word });
            const play = say.createEl('button', { cls: 'polyglot-play', attr: { 'aria-label': tr('朗读', 'Read aloud') } });
            setIcon(play, 'play');
            play.addEventListener('click', fire(() => this.play(item, kind)));
            const reading = kind === 'japanese' ? (item as JapaneseVocabularyItem).reading : '';
            if (reading) answer.createDiv({ cls: 'polyglot-flash-reading', text: reading });
            for (const alt of item.alts ?? []) answer.createDiv({ cls: 'polyglot-flash-alt', text: tr(`也可以说：${alt}`, `Also: ${alt}`) });
            if (item.why) answer.createDiv({ cls: 'polyglot-flash-why', text: item.why });
            const source = sourceNote(item.notes);
            if (source) answer.createDiv({ cls: 'polyglot-muted', text: source });
            this.renderGrades(item);
            this.host.querySelector('.polyglot-grades')?.setAttr('title', tr('意思对、说法自然就算“记得”，不必和答案一字不差', 'Right meaning and natural wording counts as “Knew it”; it need not match word for word'));
            return;
        }
        answer.createDiv({ cls: 'polyglot-flash-meaning', text: item.translation || tr('（没有记下释义）', '(no meaning saved)') });
        if (kind === 'japanese') {
            const original = (item as JapaneseVocabularyItem).originalText;
            if (original && original !== (item as JapaneseVocabularyItem).japaneseText) {
                answer.createDiv({ cls: 'polyglot-muted', text: tr(`原文：${original}`, `Source: ${original}`) });
            }
        }
        const example = this.cueShown ? '' : item.examples?.[0];
        if (example) answer.createDiv({ cls: 'polyglot-flash-example', text: example });
        const source = sourceNote(item.notes);
        if (source) answer.createDiv({ cls: 'polyglot-muted', text: source });

        this.renderGrades(item);
    }

    private renderGrades(item: AnyItem) {
        const grades = this.host.createDiv({ cls: 'polyglot-grades' });
        // 放在卡片和底部链接之间
        this.host.insertBefore(grades, this.host.querySelector('.polyglot-review-foot'));
        for (const g of GRADES()) {
            const btn = grades.createEl('button', { cls: `polyglot-grade ${g.cls}` });
            btn.createSpan({ text: g.label });
            btn.createEl('small', { text: describeNext(this.tracker.previewNextReview(item, g.performance)) });
            btn.setAttr('title', tr(`快捷键 ${g.key}`, `Shortcut ${g.key}`));
            btn.addEventListener('click', () => this.grade(item, g.performance));
        }
    }

    private grade(item: AnyItem, performance: number) {
        const spent = Date.now() - this.startedAt;
        // 评分立刻记到词上，最后一页的“还有几个到期”才不会把它算进去；存盘在后台进行，不耽误翻页
        const saved = this.tracker.recordItemReview(item, performance, spent);
        this.reviewed++;
        this.index++;
        this.renderCard();
        this.host.focus();
        saved
            .catch(e => new Notice(tr(`没有记下这次复习：${errorMessage(e)}`, `Could not save this review: ${errorMessage(e)}`)));
    }

    private renderDone() {
        const done = this.host.createDiv({ cls: 'polyglot-review-done' });
        done.createDiv({ cls: 'polyglot-due-count', text: String(this.reviewed) });
        done.createDiv({ text: this.reviewed > 0 ? tr('个词复习完了', 'words reviewed') : tr('这一轮没有打分', 'Nothing rated this round') });
        const due = this.tracker.getDueCounts();
        if (due.total > 0) {
            const again = done.createEl('button', { text: tr(`还有 ${due.total} 个到期，继续`, `${due.total} more are due; continue`), cls: 'mod-cta polyglot-primary' });
            again.addEventListener('click', () => this.start(this.scope));
        }
        this.quietLink(this.host.createDiv({ cls: 'polyglot-review-foot' }), tr('回到开始', 'Back to start'), () => this.renderHome());
    }

    private handleKey(e: KeyboardEvent) {
        if (this.items.length === 0 || this.index >= this.items.length) return;
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        const item = this.items[this.index];
        if (!this.showingAnswer && (e.key === ' ' || e.key === 'Enter')) {
            e.preventDefault();
            const answer = this.host.querySelector<HTMLElement>('.polyglot-flash-answer');
            if (answer) this.reveal(answer, item, this.tracker.kindOf(item));
            return;
        }
        const grade = GRADES().find(g => g.key === e.key);
        if (this.showingAnswer && grade) {
            e.preventDefault();
            this.grade(item, grade.performance);
        }
    }

    private async play(item: AnyItem, kind: 'japanese' | 'english' | 'legacy') {
        try {
            if (kind === 'japanese') await this.plugin.playJapaneseVoice((item as JapaneseVocabularyItem).japaneseText, false);
            else await this.plugin.playEnglishVoice((item as EnglishVocabularyItem).word, false);
        } catch {
            new Notice(tr('朗读失败', 'Could not read aloud'));
        }
    }

    private async toggleFavorite(item: AnyItem, kind: 'japanese' | 'english' | 'legacy') {
        const next = !(item as EnglishVocabularyItem).isFavorite;
        try {
            if (kind === 'japanese') {
                await this.tracker.updateJapaneseVocabularyItem(item as JapaneseVocabularyItem, { isFavorite: next });
            } else {
                await this.tracker.updateEnglishVocabularyItem(item as EnglishVocabularyItem, { isFavorite: next });
            }
        } catch (e) {
            new Notice(errorMessage(e));
        }
    }

    private quietLink(parent: HTMLElement, text: string, onClick: () => void) {
        const a = parent.createEl('button', { text, cls: 'polyglot-link' });
        a.addEventListener('click', onClick);
        return a;
    }
}

function describeNext(next: { hours?: number; days?: number }): string {
    if (next.hours) return tr(`${next.hours} 小时后`, `in ${next.hours} h`);
    const d = next.days || 1;
    if (d === 1) return tr('明天', 'Tomorrow');
    if (d < 30) return tr(`${d} 天后`, `in ${d} days`);
    if (d < 365) return tr(`${Math.round(d / 30)} 个月后`, `in ${Math.round(d / 30)} months`);
    return tr(`${Math.round(d / 365)} 年后`, `in ${Math.round(d / 365)} years`);
}

/** notes 里“收自 …”那一行（查词小卡收词时写入），去掉内部的 EF 记录，链接显示成书名号。 */
export function sourceNote(notes?: string): string {
    if (!notes) return '';
    const line = notes.split('\n').find(l => l.trim().startsWith('收自'));
    return line ? line.replace(/\s*EF:[\d.]+/, '').replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, '《$1》').trim() : '';
}

/** Front of a saying card: the words from the note (Japanese cards keep them in originalText, English ones in translation). */
function produceCue(item: JapaneseVocabularyItem | EnglishVocabularyItem): string {
    return ('japaneseText' in item ? item.originalText : item.translation) || item.translation;
}

/** The sentence with the cue underlined, the same mark as saved words in reading view. */
function appendMarked(parent: HTMLElement, text: string, mark: string) {
    const at = mark ? text.indexOf(mark) : -1;
    if (at < 0) {
        parent.setText(text);
        return;
    }
    parent.appendText(text.slice(0, at));
    parent.createSpan({ cls: 'polyglot-flash-mark', text: mark });
    parent.appendText(text.slice(at + mark.length));
}

function isProduce(item: AnyItem): item is JapaneseVocabularyItem | EnglishVocabularyItem {
    return (item as JapaneseVocabularyItem).direction === 'produce';
}

export type ReviewCardFace = 'word' | 'sentence';

/**
 * What the front of a word card shows under the word. On the default word face, as before 1.14: the first
 * saved sentence, only when the word has more than one meaning, as a small hint. On the sentence face: a saved
 * sentence (see cueSentence) that leads the card with the word marked in it. Undefined: the word alone.
 */
export function reviewCue(
	face: ReviewCardFace | undefined,
	examples: readonly string[],
	word: string,
	turn: number,
	hasOtherSenses: () => boolean,
): { text: string; asSentence: boolean } | undefined {
	if (face === 'sentence') {
		const text = cueSentence(examples, word, turn);
		return text ? { text, asSentence: true } : undefined;
	}
	const first = examples[0];
	return first && hasOtherSenses() ? { text: first, asSentence: false } : undefined;
}

/**
 * The sentence the card asks about: one of the saved examples, taking turns by how often the word has
 * been reviewed, preferring sentences that contain the word itself.
 */
export function cueSentence(examples: readonly string[], word: string, turn: number): string | undefined {
	const usable = examples.map((example) => example.trim()).filter(Boolean);
	if (!usable.length) return undefined;
	const japanese = JAPANESE_TEXT.test(word);
	const containing = usable.filter((example) => findWordIn(example, word, japanese));
	const pool = containing.length ? containing : usable;
	return pool[((turn % pool.length) + pool.length) % pool.length];
}

const JAPANESE_TEXT = /[\u3040-\u30ff\u3400-\u9fff]/;
const LETTER = /[\p{L}\p{M}]/u;

/**
 * Where the word stands in the sentence, as [start, end). English: starting at a word boundary, so "act" is
 * not found inside "exact", and running to the end of that word ("deliberated", not "deliberate" + "d").
 * Japanese has no spaces: the plain match.
 */
export function findWordIn(sentence: string, word: string, japanese: boolean): [number, number] | undefined {
	if (!word) return undefined;
	if (japanese) {
		const at = sentence.indexOf(word);
		return at < 0 ? undefined : [at, at + word.length];
	}
	const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	// The word itself, a common ending (cars, deliberated, asking) or a hyphenated compound (well-known); never a
	// longer word that only starts with it ("carried" is not "car").
	const FORM = /^(?:|s|es|d|ed|ing|er|ers|est|['’]s|-[\p{L}\p{M}'’-]*)$/iu;
	// No lookbehind: iOS before 16.4 throws on it. The letter before is matched and left out instead.
	const re = new RegExp(`(^|[^\\p{L}\\p{M}])(${escaped}[\\p{L}\\p{M}'’-]*)`, 'giu');
	for (let m = re.exec(sentence); m; m = re.exec(sentence)) {
		const tail = m[2].slice(word.length).replace(/['’-]+$/, '');
		if (!FORM.test(tail)) continue;
		const start = m.index + m[1].length;
		let end = start + m[2].length;
		// A trailing apostrophe or dash closes a quote or a clause, not the word.
		while (end > start + word.length && !LETTER.test(sentence[end - 1])) end--;
		return [start, end];
	}
	return undefined;
}

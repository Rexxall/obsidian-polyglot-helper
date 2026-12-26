import { Notice, TFile, setIcon } from "obsidian";
import type PolyglotHelper from "./main";
import { getDictionaryInfoTS } from "./apis/dictionary";
import { getJishoInfoTS } from "./apis/jisho";
import { chat, isUsable } from "./ai/kit";
import type { DictionaryInfo } from "./types";

import { fire } from "./shared/fire";
import { spelledAs } from './learning-tracker';
import { hasKey } from './vocab-senses';
import { tr } from './shared/i18n';
import { showSenseMenu } from './ui/sense-menu';
import { FIRST_WORD_NOTICE } from './shared/notices';
interface LookupResult {
    reading: string;
    pos: string;
    meaning: string;
    inContext: string;
    example: string;
    definitions: string[];
    sources: string[];
}

const LLM_TIMEOUT_MS = 20_000;
const cache = new Map<string, LookupResult>();

export function isJapaneseText(text: string): boolean {
    return /[぀-ヿ一-龯]/.test(text) && [...text].some((ch) => ch.charCodeAt(0) > 0x7f);
}

/** 从一行里取出包含选中词的那一句。 */
export function sentenceAround(line: string, word: string): string {
    // 不用后行断言：iOS 16.4 以前的 WebKit 不支持
    const parts = line.match(/[^.!?。！？]+[.!?。！？]*/g) || [line];
    return (parts.find(p => p.includes(word)) || line).trim();
}

/**
 * 查词小卡：贴着选中的词弹出，只给读音、本句里的意思和一条例句。
 * 详细内容点“完整词条”再去侧栏看。
 */
export class LookupPopover {
    private static current: LookupPopover | null = null;
    private el: HTMLElement;
    private body: HTMLElement;
    private result: LookupResult | null = null;
    private readonly japanese: boolean;
    private cleanup: Array<() => void> = [];

    constructor(
        private plugin: PolyglotHelper,
        private word: string,
        private sentence: string,
        private anchor: DOMRect,
        private file: TFile | null,
    ) {
        this.japanese = isJapaneseText(word);
    }

    static close() {
        LookupPopover.current?.close();
    }

    open() {
        LookupPopover.close();
        LookupPopover.current = this;

        this.el = document.body.createDiv({ cls: 'polyglot-root polyglot-popover ap ap-glass' });
        this.el.setAttr('role', 'dialog');
        this.el.setAttr('aria-label', tr(`查词：${this.word}`, `Look up: ${this.word}`));

        const head = this.el.createDiv({ cls: 'polyglot-pop-head' });
        head.createSpan({ cls: 'polyglot-pop-word', text: this.word });
        head.createSpan({ cls: 'polyglot-pop-reading' });
        const play = head.createEl('button', { cls: 'polyglot-play', attr: { 'aria-label': tr('朗读', 'Read aloud') } });
        setIcon(play, 'play');
        play.addEventListener('click', fire(() => this.play()));

        this.body = this.el.createDiv({ cls: 'polyglot-pop-body' });
        this.body.createDiv({ cls: 'polyglot-muted', text: tr('正在查……', 'Looking up…') });

        const acts = this.el.createDiv({ cls: 'polyglot-pop-actions' });
        const save = acts.createEl('button', { cls: 'mod-cta polyglot-primary', text: tr('收进生词本', 'Add to word list') });
        save.addEventListener('click', fire((event: MouseEvent) => this.save(save, event)));
        // An English full entry works from the dictionaries alone; a Japanese one needs the AI configuration chosen for
        // Japanese analysis. Without it the card keeps what it found and leads to the AI settings.
        if (!this.japanese || isUsable(this.plugin.tryGetApiConfig('japaneseAnalysis'))) {
            const full = acts.createEl('button', { cls: 'polyglot-link', text: tr('完整词条 →', 'Full entry →') });
            full.addEventListener('click', () => {
                this.close();
                void this.plugin.openFullEntry(this.word, this.japanese, this.file, this.sentence);
            });
        } else {
            const connect = acts.createEl('button', { cls: 'polyglot-link', text: tr('完整词条需要 AI →', 'Full entries need AI →') });
            connect.addEventListener('click', () => {
                this.close();
                this.plugin.openAiSettings();
            });
        }
        acts.createSpan({ cls: 'polyglot-pop-src' });

        this.position();
        this.bindDismiss();
        void this.load();
    }

    close() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.el?.remove();
        if (LookupPopover.current === this) LookupPopover.current = null;
    }

    private position() {
        const margin = 8;
        const width = Math.min(380, window.innerWidth - margin * 2);
        this.el.style.width = `${width}px`;
        const left = Math.min(Math.max(margin, this.anchor.left - 24), window.innerWidth - width - margin);
        this.el.style.left = `${left}px`;
        this.el.style.setProperty('--arrow-x', `${Math.max(16, this.anchor.left - left + this.anchor.width / 2 - 6)}px`);

        const below = this.anchor.bottom + 10;
        const height = this.el.offsetHeight || 200;
        if (below + height > window.innerHeight - margin && this.anchor.top - height - 10 > margin) {
            this.el.style.top = `${this.anchor.top - height - 10}px`;
            this.el.addClass('is-above');
        } else {
            this.el.style.top = `${below}px`;
        }
    }

    private bindDismiss() {
        const onDown = (e: MouseEvent) => {
            if (!this.el.contains(e.target as Node)) this.close();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') this.close();
        };
        const onScroll = (e: Event) => {
            if (!this.el.contains(e.target as Node)) this.close();
        };
        // 下一轮再挂，避免触发打开的那次点击立刻把它关掉
        window.setTimeout(() => document.addEventListener('mousedown', onDown, true), 0);
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('scroll', onScroll, true);
        this.cleanup.push(
            () => document.removeEventListener('mousedown', onDown, true),
            () => document.removeEventListener('keydown', onKey, true),
            () => document.removeEventListener('scroll', onScroll, true),
        );
    }

    private async load() {
        const key = `${this.word}\u0000${this.sentence}`;
        try {
            this.result = cache.get(key) || (this.japanese ? await this.lookupJapanese() : await this.lookupEnglish());
            cache.set(key, this.result);
        } catch (e) {
            this.plugin.logger.error('查词小卡失败', e);
            this.result = null;
        }
        if (!this.el.isConnected) return;
        this.render();
    }

    private render() {
        this.body.empty();
        const r = this.result;
        if (!r || (!r.meaning && !r.inContext && r.definitions.length === 0)) {
            this.body.createDiv({ cls: 'polyglot-muted', text: !this.japanese || isUsable(this.plugin.tryGetApiConfig('japaneseAnalysis')) ? tr('没有查到。可以点“完整词条”用模型分析。', 'Nothing found. Press "Full entry" to ask the model.') : tr('没有查到。接上 AI 后可以看完整词条。', 'Nothing found. Connect an AI service to get a full entry.') });
            this.position();
            return;
        }
        if (r.reading) (this.el.querySelector('.polyglot-pop-reading') as HTMLElement).setText(r.reading);

        const mean = this.body.createDiv({ cls: 'polyglot-pop-meaning' });
        if (r.pos) mean.createSpan({ cls: 'polyglot-pos', text: r.pos });
        mean.appendText(r.meaning || r.definitions[0] || '');
        if (r.inContext) this.body.createDiv({ cls: 'polyglot-pop-context', text: tr(`本句里：${r.inContext}`, `In this sentence: ${r.inContext}`) });
        if (r.example) this.body.createDiv({ cls: 'polyglot-pop-example', text: r.example });

        (this.el.querySelector('.polyglot-pop-src') as HTMLElement).setText(r.sources.join(' · '));
        this.position();
    }

    private async lookupEnglish(): Promise<LookupResult> {
        const lower = this.word.toLowerCase();
        const [dict, llm] = await Promise.all([
            getDictionaryInfoTS(lower, this.plugin.logger).catch((): Partial<DictionaryInfo> => ({})),
            this.askModel(
                `Word: "${this.word}"\nSentence: "${this.sentence || this.word}"\n` +
                'Return strict JSON: {"pos":"part of speech abbreviation like adj.","meaning":"简短中文释义，不超过20字","in_context":"这个词在这句话里具体指什么，中文，不超过30字"}'
            ),
        ]);
        const sources: string[] = [];
        if (dict.meanings?.length) sources.push('Free Dictionary');
        if (llm) sources.push(tr('模型', 'Model'));
        const firstDef = (dict.meanings?.[0] || '').replace(/^_([^_]+)_:\s*/, '');
        const dictPos = (dict.meanings?.[0] || '').match(/^_([^_]+)_/)?.[1] || '';
        return {
            reading: dict.phonetics || '',
            pos: llm?.pos || abbreviatePos(dictPos),
            meaning: llm?.meaning || firstDef,
            inContext: llm?.in_context || '',
            example: dict.examples?.[0] || '',
            definitions: (dict.meanings || []).map((m) => m.replace(/^_([^_]+)_:\s*/, '')),
            sources,
        };
    }

    private async lookupJapanese(): Promise<LookupResult> {
        const [jisho, llm] = await Promise.all([
            getJishoInfoTS(this.word, this.plugin.logger).catch(() => null),
            this.askModel(
                `語: 「${this.word}」\n文: 「${this.sentence || this.word}」\n` +
                'Return strict JSON: {"reading":"かな読み","pos":"品詞（中文，如 名词、动词）","meaning":"简短中文释义，不超过20字","in_context":"这个词在这句话里具体指什么，中文，不超过30字"}'
            ),
        ]);
        const sources: string[] = [];
        if (jisho) sources.push('Jisho');
        if (llm) sources.push(tr('模型', 'Model'));
        return {
            reading: llm?.reading || jisho?.reading || '',
            pos: llm?.pos || '',
            meaning: llm?.meaning || jisho?.meanings?.[0]?.definition || '',
            inContext: llm?.in_context || '',
            example: '',
            definitions: (jisho?.meanings || []).map(m => m.definition),
            sources,
        };
    }

    private async askModel(prompt: string): Promise<Record<string, string> | null> {
        const config = this.plugin.tryGetApiConfig('quickTranslation');
        if (!isUsable(config)) return null;
        try {
            const reply = await chat(config, {
                system: 'You are a concise bilingual dictionary. Output strict JSON only.',
                user: prompt,
                temperature: 0,
                json: true,
                timeoutMs: LLM_TIMEOUT_MS,
            });
            const raw = reply.replace(/```(?:json)?\s*([\s\S]*?)\s*```/g, '$1').trim();
            const parsed = JSON.parse(raw) as unknown;
            if (!parsed || typeof parsed !== 'object') return null;
            // 只留字符串字段
            return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
        } catch (e) {
            this.plugin.logger.warn?.('查词小卡：模型没有给出结果', e);
            return null;
        }
    }

    private async play() {
        try {
            if (this.japanese) await this.plugin.playJapaneseVoice(this.word, false);
            else await this.plugin.playEnglishVoice(this.word, false);
        } catch {
            new Notice(tr('朗读失败', 'Could not read aloud'));
        }
    }

    private async save(button: HTMLButtonElement, event: MouseEvent) {
        const r = this.result;
        if (!r) {
            new Notice(tr('还没查到释义，稍等一下再收', 'No meaning yet; wait a moment before adding it'));
            return;
        }
        const settings = this.plugin.settings;
        // 第一次收词时生词本才打开；那时告诉用户词存到哪、怎么复习
        const firstWord = !settings.enableLearningTracker;
        if (firstWord) settings.enableLearningTracker = true;
        // 本地日期：toISOString 是 UTC，在日本早上 9 点前会记成前一天
        const now = new Date();
        const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
        const note = `收自 ${this.file ? `[[${this.file.basename}]]` : '查词'} · ${today}`;
        const tracker = this.plugin.learningTracker;
        const add = async (meaning: string, target?: string) => {
            if (this.japanese) {
                await tracker.addJapaneseVocabularyItem(this.word, this.word, r.reading, meaning, note, this.sentence ? [this.sentence] : [], ['查词小卡'], target);
            } else {
                await tracker.addEnglishVocabularyItem(this.word.toLowerCase(), meaning, r.reading, r.pos, r.definitions, note, this.sentence ? [this.sentence] : [], ['查词小卡'], target);
            }
            button.setText(tr('已收进生词本', 'Added to your word list'));
            button.disabled = true;
            if (firstWord) new Notice(FIRST_WORD_NOTICE());
        };
        const store = this.japanese ? settings.japaneseVocabItems : settings.englishVocabItems;
        const base = this.japanese ? `${this.word}_${this.word}` : this.word.toLowerCase();
        // 已经收过：选并入哪个义项，或另存一个义项；不覆盖原来的释义和复习记录
        if (hasKey(store, base) && spelledAs(store[base], base)) {
            showSenseMenu(event, store, base, [r.inContext, r.meaning, ...r.definitions], (target, meaning) => void add(meaning, target));
            return;
        }
        await add(r.inContext || r.meaning || r.definitions[0] || '');
    }
}

function abbreviatePos(pos: string): string {
    const map: Record<string, string> = { noun: 'n.', verb: 'v.', adjective: 'adj.', adverb: 'adv.', preposition: 'prep.', conjunction: 'conj.', pronoun: 'pron.', interjection: 'interj.' };
    return map[pos.toLowerCase()] || pos;
}

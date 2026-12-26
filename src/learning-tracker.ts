import { mergeVocabEntry } from './vocab-merge';
import { baseKey, hasKey, keyOf, nextSenseKey, senseKeys, stableId } from './vocab-senses';
import { produceKey } from './note-picks';
import { App, Notice } from "obsidian";
import { tr } from './shared/i18n';
import { PolyglotHelperSettings, VocabularyItem, JapaneseVocabularyItem, EnglishVocabularyItem, ReviewRecord } from "./types";

/** Is this card's spelling the one its key was made from? Saying cards keep their own words in the key too. */
export function spelledAs(item: JapaneseVocabularyItem | EnglishVocabularyItem, base: string): boolean {
    if ('japaneseText' in item) return base === item.japaneseText || base.endsWith(`_${item.japaneseText}`);
    return base.trim().toLowerCase() === item.word.trim().toLowerCase();
}

/** 评分到这个分数算“记得”（忘了 1、模糊 3、记得 4）。 */
const KNEW = 4;

/** 上次忘了以后连着记得几次。旧条目有些复习只留了次数、没留评分，从没忘过时这些次数也算上。 */
function knownInARow(item: { reviewCount: number; reviewHistory?: ReviewRecord[] }): number {
    const history = item.reviewHistory ?? [];
    let known = 0;
    for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].performance <= 1) return known;
        if (history[i].performance >= KNEW) known++;
    }
    return known + Math.max(0, item.reviewCount - history.length);
}

/**
 * 学习进度追踪器
 * 实现间隔重复系统(SRS)和学习统计功能
 */
export class LearningTracker {
    private app: App;
    private settings: PolyglotHelperSettings;
    private saveSettings: () => Promise<void>;

    constructor(app: App, settings: PolyglotHelperSettings, saveSettings: () => Promise<void>) {
        this.app = app;
        this.settings = settings;
        this.saveSettings = saveSettings;
    }

    /**
     * 导出词汇库为JSON
     */
    exportVocabulary(): string {
        const exportData = {
            exportDate: new Date().toISOString(),
            totalWords: this.settings.learningStats.totalWords,
            vocabulary: Object.values(this.settings.vocabItems)
        };
        return JSON.stringify(exportData, null, 2);
    }

    /**
     * 记录单词复习结果
     * @param word 单词
     * @param performance 表现评分 (0-5)
     * @param timeSpent 花费时间(毫秒)
     */
    async recordReview(word: string, performance: number, timeSpent?: number): Promise<void> {
        if (!this.settings.enableLearningTracker || !this.settings.vocabItems[word]) return;
        
        const item = this.settings.vocabItems[word];
        
        // 记录本次复习
        const review: ReviewRecord = {
            timestamp: Date.now(),
            performance,
            timeSpent
        };
        
        (item.reviewHistory ??= []).push(review);
        item.lastReviewed = review.timestamp;
        item.reviewCount++;
        
        // 根据表现调整难度
        if (performance <= 1) {
            item.difficulty = Math.min(4, item.difficulty + 1);
        } else if (performance >= 4) {
            item.difficulty = Math.max(0, item.difficulty - 1);
        }
        
        // 计算下次复习时间
        item.nextReview = this.calculateNextReview(item, performance);
        
        // 更新统计数据
        this.updateDailyStats(false, true, performance >= 3, performance < 3);
        this.settings.learningStats.totalReviews++;
        
        await this.saveSettings();
    }

    /**
     * 下次复习时间：忘了 1 小时后再来，其余按设置里的间隔走。一周以上的间隔前后浮动一成，免得一批词总在同一天到期。
     * 调用时这次评分已经记进 reviewHistory。
     */
    private calculateNextReview(item: VocabularyItem | JapaneseVocabularyItem | EnglishVocabularyItem, performance: number): number {
        if (performance <= 1) return Date.now() + 1000 * 60 * 60;
        const days = this.intervalDays(knownInARow(item), performance);
        const spread = days > 7 ? 0.9 + Math.random() * 0.2 : 1;
        return Date.now() + Math.max(1, Math.round(days * spread)) * 24 * 60 * 60 * 1000;
    }

    /** `known`：算上这次，上次忘了以后连着记得几次。第 1 次用设置里的第一个间隔；“模糊”不往前走，留在当前这一档。 */
    private intervalDays(known: number, performance: number): number {
        const { reviewIntervals } = this.settings;
        const intervals = reviewIntervals?.length ? reviewIntervals : [1];
        const step = performance >= KNEW ? known : Math.max(1, known);
        return intervals[Math.min(step, intervals.length) - 1];
    }

    /**
     * 旧版本排得太晚的词：从上次复习算起，按现在的规则早该到了（留出一成浮动和取整的一天）。没复习过的词不算。
     * 只找，不改；`at` 是按现在的规则该到的时间。
     */
    findLateReviews(): Array<{ item: JapaneseVocabularyItem | EnglishVocabularyItem; at: number }> {
        const out: Array<{ item: JapaneseVocabularyItem | EnglishVocabularyItem; at: number }> = [];
        for (const item of [...Object.values(this.settings.englishVocabItems), ...Object.values(this.settings.japaneseVocabItems)]) {
            if (!item.lastReviewed || !item.nextReview) continue;
            const performance = item.reviewHistory?.at(-1)?.performance ?? KNEW;
            const wait = performance <= 1 ? 1000 * 60 * 60 : this.intervalDays(knownInARow(item), performance) * 24 * 60 * 60 * 1000;
            const slack = performance <= 1 ? 0 : wait * 0.1 + 24 * 60 * 60 * 1000;
            if (item.nextReview > item.lastReviewed + wait + slack) out.push({ item, at: item.lastReviewed + wait });
        }
        return out;
    }

    /**
     * 更新每日统计数据
     */
    private updateDailyStats(newWord: boolean, review: boolean, correct: boolean, incorrect: boolean): void {
        const today = new Date().toISOString().split('T')[0];
        // 旧数据或手改过的 data.json 可能缺这两层，缺了就补上，不让收词半途失败
        this.settings.learningStats ??= { dailyStats: {}, totalWords: 0, totalReviews: 0, streakDays: 0, lastStudyDate: '' };
        this.settings.learningStats.dailyStats ??= {};
        
        // 确保今天的记录存在
        if (!this.settings.learningStats.dailyStats[today]) {
            this.settings.learningStats.dailyStats[today] = {
                date: today,
                newWords: 0,
                reviewedWords: 0,
                correctCount: 0,
                incorrectCount: 0
            };
        }
        
        const todayStats = this.settings.learningStats.dailyStats[today];
        
        // 更新统计
        if (newWord) todayStats.newWords++;
        if (review) todayStats.reviewedWords++;
        if (correct) todayStats.correctCount++;
        if (incorrect) todayStats.incorrectCount++;
        
        // 更新学习连续天数
        const lastStudyDate = this.settings.learningStats.lastStudyDate;
        if (lastStudyDate !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const yesterdayStr = yesterday.toISOString().split('T')[0];
            
            if (lastStudyDate === yesterdayStr) {
                // 连续学习
                this.settings.learningStats.streakDays++;
            } else if (lastStudyDate !== '') {
                // 中断了连续学习
                this.settings.learningStats.streakDays = 1;
            } else {
                // 第一次学习
                this.settings.learningStats.streakDays = 1;
            }
            
            this.settings.learningStats.lastStudyDate = today;
        }
    }

    

    /**
     * 获取最近7天的学习统计
     */
    private getLast7DaysStats(): Array<{date: string, newWords: number, reviewedWords: number, correctCount: number, incorrectCount: number}> {
        const stats = [];
        const today = new Date();

        for (let i = 6; i >= 0; i--) {
            const date = new Date(today);
            date.setDate(date.getDate() - i);
            const dateStr = date.toISOString().split('T')[0];

            const dayStats = this.settings.learningStats.dailyStats[dateStr] || {
                date: dateStr,
                newWords: 0,
                reviewedWords: 0,
                correctCount: 0,
                incorrectCount: 0
            };

            stats.push(dayStats);
        }

        return stats;
    }

    /**
     * 添加日语词汇项
     */
    async addJapaneseVocabularyItem(
        originalText: string,
        japaneseText: string,
        reading: string = '',
        translation: string,
        notes: string = '',
        examples: string[] = [],
        tags: string[] = [],
        /** 并入哪个义项（已有条目的 key），或 'new' 另存一个义项；不传时并入这个词的第一个义项。 */
        target?: string
    ): Promise<void> {
        if (!this.settings.enableLearningTracker) return;

        const base = `${originalText}_${japaneseText}`;
        const store = this.settings.japaneseVocabItems;
        // A card renamed in an earlier version still sits under its old spelling; it must not take this word in.
        this.fileUnderSpelling('ja', base);
        const key = target === 'new' ? nextSenseKey(store, base) : target && hasKey(store, target) ? target : base;

        // 如果词汇已存在，只更新部分字段
        if (hasKey(store, key)) {
            const existingItem = mergeVocabEntry(store[key], { translation, notes, examples, tags });
            if (reading && !existingItem.reading) existingItem.reading = reading;
            store[key] = existingItem;
            new Notice(tr(`已更新日语词汇 "${originalText}"`, `Updated Japanese entry "${originalText}"`));
        } else {
            // 创建新词汇条目
            const createdAt = Date.now();
            const newItem: JapaneseVocabularyItem = {
                id: stableId('ja', key, createdAt),
                originalText,
                japaneseText,
                reading,
                translation,
                notes,
                examples,
                tags,
                createdAt,
                reviewCount: 0,
                difficulty: 2, // 默认中等难度
                reviewHistory: [],
                nextReview: createdAt // 设置为立即可复习
            };

            store[key] = newItem;
            this.settings.learningStats.totalWords++;

            // 更新每日统计
            this.updateDailyStats(true, false, false, false);
        }

        await this.saveSettings();
    }

    /**
     * 添加英语词汇项
     */
    async addEnglishVocabularyItem(
        word: string,
        translation: string,
        phonetics: string = '',
        partOfSpeech: string = '',
        definitions: string[] = [],
        notes: string = '',
        examples: string[] = [],
        tags: string[] = [],
        /** 并入哪个义项（已有条目的 key），或 'new' 另存一个义项；不传时并入这个词的第一个义项。 */
        target?: string
    ): Promise<void> {
        if (!this.settings.enableLearningTracker) return;

        const store = this.settings.englishVocabItems;
        // A card renamed in an earlier version still sits under its old spelling; it must not take this word in.
        this.fileUnderSpelling('en', word);
        const key = target === 'new' ? nextSenseKey(store, word) : target && hasKey(store, target) ? target : word;

        // 如果词汇已存在，只更新部分字段
        if (hasKey(store, key)) {
            const existingItem = mergeVocabEntry(store[key], { translation, notes, examples, tags });
            if (phonetics && !existingItem.phonetics) existingItem.phonetics = phonetics;
            if (partOfSpeech && !existingItem.partOfSpeech) existingItem.partOfSpeech = partOfSpeech;
            if (definitions.length > 0 && !existingItem.definitions?.length) existingItem.definitions = definitions;
            store[key] = existingItem;
            new Notice(tr(`已更新英语单词 "${word}"`, `Updated English word "${word}"`));
        } else {
            // 创建新词汇条目
            const createdAt = Date.now();
            const newItem: EnglishVocabularyItem = {
                id: stableId('en', key, createdAt),
                word,
                translation,
                phonetics,
                partOfSpeech,
                definitions,
                notes,
                examples,
                tags,
                createdAt,
                reviewCount: 0,
                difficulty: 2, // 默认中等难度
                reviewHistory: [],
                nextReview: createdAt // 设置为立即可复习
            };

            store[key] = newItem;
            this.settings.learningStats.totalWords++;

            // 更新每日统计
            this.updateDailyStats(true, false, false, false);
        }

        await this.saveSettings();
    }

    /**
     * 存“说法卡”（反向卡：正面是笔记里的中文，背面是外语）。一次存一批，只保存一次。
     * 和普通卡同在一个词库：同一个说法再加一次就合并（原句、来源累加），不重置复习进度。
     */
    async addProduceCards(
        target: 'ja' | 'en',
        cards: Array<{ source: string; target: string; reading?: string; why?: string; alts?: string[]; context?: string }>,
        note: string,
        tags: string[] = ['说法'],
    ): Promise<{ added: number; merged: number }> {
        this.settings.enableLearningTracker = true;
        let added = 0;
        let merged = 0;
        for (const card of cards) {
            const examples = card.context ? [card.context] : [];
            if (target === 'ja') {
                const store = this.settings.japaneseVocabItems;
                const base = `${card.source}_${card.target}`;
                this.fileUnderSpelling('ja', produceKey(store, base));
                const key = produceKey(store, base);
                if (hasKey(store, key)) {
                    const item = mergeVocabEntry(store[key], { translation: card.source, notes: note, examples, tags });
                    if (card.reading && !item.reading) item.reading = card.reading;
                    if (card.why && !item.why) item.why = card.why;
                    store[key] = item;
                    merged++;
                    continue;
                }
                const createdAt = Date.now();
                store[key] = {
                    id: stableId('ja', key, createdAt), originalText: card.source, japaneseText: card.target, reading: card.reading ?? '',
                    translation: card.source, notes: note, examples, tags, createdAt, reviewCount: 0, difficulty: 2,
                    reviewHistory: [], nextReview: createdAt, direction: 'produce', why: card.why, alts: card.alts,
                };
            } else {
                const store = this.settings.englishVocabItems;
                const base = card.target.toLowerCase();
                this.fileUnderSpelling('en', produceKey(store, base));
                const key = produceKey(store, base);
                if (hasKey(store, key)) {
                    const item = mergeVocabEntry(store[key], { translation: card.source, notes: note, examples, tags });
                    if (card.why && !item.why) item.why = card.why;
                    store[key] = item;
                    merged++;
                    continue;
                }
                const createdAt = Date.now();
                store[key] = {
                    id: stableId('en', key, createdAt), word: card.target, translation: card.source, notes: note, examples, tags,
                    createdAt, reviewCount: 0, difficulty: 2, reviewHistory: [], nextReview: createdAt, direction: 'produce', why: card.why, alts: card.alts,
                };
            }
            added++;
            this.settings.learningStats.totalWords++;
            this.updateDailyStats(true, false, false, false);
        }
        await this.saveSettings();
        return { added, merged };
    }

    /** 词库里已有的文字（外语和中文两面），用来让 AI 别再挑这些。 */
    knownPhrases(): string[] {
        const out: string[] = [];
        for (const item of Object.values(this.settings.japaneseVocabItems || {})) out.push(item.japaneseText, item.originalText);
        for (const item of Object.values(this.settings.englishVocabItems || {})) {
            out.push(item.word);
            if (item.direction === 'produce') out.push(item.translation);
        }
        return out.filter(Boolean);
    }

    /**
     * 获取日语词汇库
     */
    getJapaneseVocabulary(): JapaneseVocabularyItem[] {
        if (!this.settings.enableLearningTracker) return [];
        return Object.values(this.settings.japaneseVocabItems);
    }

    /**
     * 获取英语词汇库
     */
    getEnglishVocabulary(): EnglishVocabularyItem[] {
        if (!this.settings.enableLearningTracker) return [];
        return Object.values(this.settings.englishVocabItems);
    }

    /**
     * 条目属于哪个词库。英语和旧版条目都有 word 字段，只能按所在词库判断。
     */
    kindOf(item: VocabularyItem | JapaneseVocabularyItem | EnglishVocabularyItem): 'japanese' | 'english' | 'legacy' {
        if ('japaneseText' in item) return 'japanese';
        if (keyOf(this.settings.englishVocabItems, item as EnglishVocabularyItem)) return 'english';
        return 'legacy';
    }

    /** 这个词还存了别的义项吗？有的话复习时把原句放在正面，提示问的是哪个意思。 */
    hasOtherSenses(item: JapaneseVocabularyItem | EnglishVocabularyItem): boolean {
        const store: Record<string, JapaneseVocabularyItem | EnglishVocabularyItem> =
            'japaneseText' in item ? this.settings.japaneseVocabItems : this.settings.englishVocabItems;
        const key = keyOf(store, item);
        // 说法卡和认读卡问的不是同一件事，不算“别的义项”
        return !!key && senseKeys(store, baseKey(key)).filter(k => store[k].direction === item.direction).length > 1;
    }

    /**
     * 复习页用：已到期的条目，新词在前，其余按到期时间。没有 nextReview 的条目视为到期。
     * 旧版 vocabItems 在加载时已整体迁入英语／日语词库，这里不再重复计入。
     */
    getDueReviewItems(scope: 'all' | 'english' | 'japanese' = 'all', limit = 50): Array<JapaneseVocabularyItem | EnglishVocabularyItem> {
        if (!this.settings.enableLearningTracker) return [];
        const now = Date.now();
        const pool: Array<JapaneseVocabularyItem | EnglishVocabularyItem> = [];
        if (scope !== 'japanese') pool.push(...Object.values(this.settings.englishVocabItems));
        if (scope !== 'english') pool.push(...Object.values(this.settings.japaneseVocabItems));
        return pool
            .filter(item => !item.nextReview || item.nextReview <= now)
            .sort((a, b) => {
                if (a.reviewCount === 0 && b.reviewCount > 0) return -1;
                if (b.reviewCount === 0 && a.reviewCount > 0) return 1;
                return (a.nextReview || 0) - (b.nextReview || 0);
            })
            .slice(0, limit);
    }

    getDueCounts(): { english: number; japanese: number; total: number } {
        return {
            english: this.getDueReviewItems('english', Infinity).length,
            japanese: this.getDueReviewItems('japanese', Infinity).length,
            total: this.getDueReviewItems('all', Infinity).length,
        };
    }

    /**
     * 按条目所在词库记录复习结果。
     */
    async recordItemReview(item: VocabularyItem | JapaneseVocabularyItem | EnglishVocabularyItem, performance: number, timeSpent?: number): Promise<void> {
        const kind = this.kindOf(item);
        if (kind === 'japanese') {
            await this.recordJapaneseReview(item as JapaneseVocabularyItem, performance, timeSpent);
        } else if (kind === 'english') {
            await this.recordEnglishReview(item as EnglishVocabularyItem, performance, timeSpent);
        } else {
            await this.recordReview((item as VocabularyItem).word, performance, timeSpent);
        }
    }

    /**
     * 预估按某个评分记录后多久再见到这个词：与 calculateNextReview 同一套规则，不含随机浮动，不改条目。
     */
    previewNextReview(item: VocabularyItem | JapaneseVocabularyItem | EnglishVocabularyItem, performance: number): { hours?: number; days?: number } {
        if (performance <= 1) return { hours: 1 };
        return { days: this.intervalDays(knownInARow(item) + (performance >= KNEW ? 1 : 0), performance) };
    }

    /**
     * 记录日语词汇复习结果
     */
    async recordJapaneseReview(entry: JapaneseVocabularyItem, performance: number, timeSpent?: number): Promise<void> {
        if (!this.settings.enableLearningTracker) return;

        const key = keyOf(this.settings.japaneseVocabItems, entry);
        const item = key ? this.settings.japaneseVocabItems[key] : undefined;
        if (!item) return;

        // 记录本次复习
        const review: ReviewRecord = {
            timestamp: Date.now(),
            performance,
            timeSpent
        };

        (item.reviewHistory ??= []).push(review);
        item.lastReviewed = review.timestamp;
        item.reviewCount++;

        // 根据表现调整难度
        if (performance <= 1) {
            item.difficulty = Math.min(4, item.difficulty + 1);
        } else if (performance >= 4) {
            item.difficulty = Math.max(0, item.difficulty - 1);
        }

        // 计算下次复习时间
        item.nextReview = this.calculateNextReview(item, performance);

        // 更新每日统计
        this.updateDailyStats(false, true, performance >= 3, performance < 3);

        await this.saveSettings();
    }

    /**
     * 记录英语词汇复习结果
     */
    async recordEnglishReview(entry: EnglishVocabularyItem, performance: number, timeSpent?: number): Promise<void> {
        if (!this.settings.enableLearningTracker) return;

        const key = keyOf(this.settings.englishVocabItems, entry);
        const item = key ? this.settings.englishVocabItems[key] : undefined;
        if (!item) return;

        // 记录本次复习
        const review: ReviewRecord = {
            timestamp: Date.now(),
            performance,
            timeSpent
        };

        (item.reviewHistory ??= []).push(review);
        item.lastReviewed = review.timestamp;
        item.reviewCount++;

        // 根据表现调整难度
        if (performance <= 1) {
            item.difficulty = Math.min(4, item.difficulty + 1);
        } else if (performance >= 4) {
            item.difficulty = Math.max(0, item.difficulty - 1);
        }

        // 计算下次复习时间
        item.nextReview = this.calculateNextReview(item, performance);

        // 更新每日统计
        this.updateDailyStats(false, true, performance >= 3, performance < 3);

        await this.saveSettings();
    }

    async updateJapaneseVocabularyItem(entry: JapaneseVocabularyItem,
        patch: Partial<Pick<JapaneseVocabularyItem, 'isFavorite' | 'difficulty'>>): Promise<void> {
        const key = keyOf(this.settings.japaneseVocabItems, entry);
        const item = key ? this.settings.japaneseVocabItems[key] : undefined;
        if (!item) throw new Error('词汇已不存在，请刷新词库。');
        Object.assign(item, patch);
        await this.saveSettings();
    }

    async updateEnglishVocabularyItem(entry: EnglishVocabularyItem,
        patch: Partial<Pick<EnglishVocabularyItem, 'isFavorite' | 'difficulty'>>): Promise<void> {
        const key = keyOf(this.settings.englishVocabItems, entry);
        const item = key ? this.settings.englishVocabItems[key] : undefined;
        if (!item) throw new Error('词汇已不存在，请刷新词库。');
        Object.assign(item, patch);
        await this.saveSettings();
    }

    /**
     * Change what a card says, from the phrasebook. Its schedule, history and id stay; with a new spelling it moves to
     * that spelling's key, so adding either spelling later finds the right card. Returns the key it is under now.
     * `native` is your own words: the front of a saying card, the meaning of a looked-up word.
     */
    async editEntry(kind: 'ja' | 'en', item: JapaneseVocabularyItem | EnglishVocabularyItem, patch: { foreign: string; reading?: string; native: string; context?: string }): Promise<string> {
        const store: Record<string, JapaneseVocabularyItem | EnglishVocabularyItem> = kind === 'ja' ? this.settings.japaneseVocabItems : this.settings.englishVocabItems;
        const key = Object.keys(store).find((k) => store[k] === item);
        if (!key) throw new Error(tr('这一条已经不在词表里了。', 'This entry is no longer in the word list.'));
        const respelled = patch.foreign !== ('japaneseText' in item ? item.japaneseText : item.word);
        if (kind === 'ja') {
            const ja = item as JapaneseVocabularyItem;
            if (ja.originalText === ja.japaneseText) ja.originalText = patch.foreign;
            ja.japaneseText = patch.foreign;
            ja.reading = patch.reading ?? '';
            ja.translation = patch.native;
            if (ja.direction === 'produce') ja.originalText = patch.native;
        } else {
            const en = item as EnglishVocabularyItem;
            en.word = patch.foreign;
            en.translation = patch.native;
        }
        const now = respelled ? this.fileUnderSpelling(kind, key) : key;
        if (patch.context !== undefined) {
            const rest = (item.examples ?? []).slice(1);
            item.examples = patch.context ? [patch.context, ...rest] : rest;
        }
        await this.saveSettings();
        return now;
    }

    /**
     * Moves a card whose spelling no longer matches its key to the key of its spelling (a further meaning when that word
     * is already saved). Everything on the card stays, and so does its place in the list and in the Topics groups.
     */
    private fileUnderSpelling(kind: 'ja' | 'en', key: string): string {
        const store: Record<string, JapaneseVocabularyItem | EnglishVocabularyItem> = kind === 'ja' ? this.settings.japaneseVocabItems : this.settings.englishVocabItems;
        const item = hasKey(store, key) ? store[key] : undefined;
        if (!item || spelledAs(item, baseKey(key))) return key;
        const base = 'japaneseText' in item ? `${item.originalText}_${item.japaneseText}` : item.word.trim().toLowerCase();
        const to = nextSenseKey(store, base);
        item.id ??= stableId(kind, key, item.createdAt || 0);
        const entries = Object.entries(store);
        for (const [name] of entries) delete store[name];
        for (const [name, value] of entries) store[name === key ? to : name] = value;
        for (const group of this.settings.phraseGroups?.groups ?? []) {
            group.keys = group.keys.map((name) => (name === `${kind}:${key}` ? `${kind}:${to}` : name));
        }
        return to;
    }

    async removeJapaneseVocabularyItem(entry: JapaneseVocabularyItem): Promise<void> {
        const key = keyOf(this.settings.japaneseVocabItems, entry);
        if (!key) return;
        delete this.settings.japaneseVocabItems[key];
        this.settings.learningStats.totalWords = Math.max(0, this.settings.learningStats.totalWords - 1);
        await this.saveSettings();
    }
    async removeEnglishVocabularyItem(entry: EnglishVocabularyItem): Promise<void> {
        const key = keyOf(this.settings.englishVocabItems, entry);
        if (!key) return;
        delete this.settings.englishVocabItems[key];
        this.settings.learningStats.totalWords = Math.max(0, this.settings.learningStats.totalWords - 1);
        await this.saveSettings();
    }
}
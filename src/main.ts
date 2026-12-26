
/** How a lookup ended; the side panel turns this into its status card. */
export type ProcessOutcome =
	| { status: 'done' }
	| { status: 'empty' }
	| { status: 'cancelled' }
	| { status: 'failed'; error: unknown };

export interface ProcessOptions {
	forceSidebar?: boolean;
	/** The panel shows its own failure card instead of a notice. */
	quiet?: boolean;
	/** Checked before anything is written; a cancelled lookup leaves notes untouched. */
	isCancelled?: () => boolean;
}
import { currentPickSource } from './pick-panel';
import { Editor, MarkdownView, Notice, Plugin, TFile, getLanguage, normalizePath, requestUrl } from 'obsidian';
import { chat, initAi, isUsable, setAgyCleanup } from './ai/kit';
import { defaultConfigs, migrateAiSettings } from './ai/migrate';
import type { AiClient } from './vendor/rex-ai-kit/index';
import { entryLanguage, entryLanguageFromSaved, setInterfaceLanguage } from './shared/i18n';
import { PolyglotHelperSettings, HistoryItem, type EnglishVocabularyItem, type JapaneseVocabularyItem } from './types';
import { runEnglishProcess } from './english-processor';
import { getChineseTranslationTS } from './apis/llm';

import { Logger } from './shared/Logger';
import { EncryptedSettings } from './shared/EncryptedSettings';
import { KEY_FIELDS, LEGACY_KEY_FIELDS, bindKeys, moveKeysToStorage } from './secrets';
import { JapaneseProcessor } from './japanese-processor';
import { captureSelection, handlePriorityOutput, addQueryToHistory, setNoteCssClass, type QuerySelection } from './utils';
import { PolyglotHelperView, POLYGLOT_HELPER_VIEW_TYPE } from './view';
import { PolyglotSettingTab } from './settings';
import { entryCacheKey, getFromCache, saveToCache } from './cache';
import { LearningTracker } from './learning-tracker';
import { PerformanceOptimizer } from './performance-optimizer';

import { AudioCacheManager } from './audio-cache';
import { CacheManager } from './cache-manager';
import { PolyglotReviewView, POLYGLOT_REVIEW_VIEW_TYPE } from './review-view';
import { PhraseMarginView, PHRASE_MARGIN_VIEW_TYPE } from './margin-view';
import { PhrasebookView, PHRASEBOOK_VIEW_TYPE } from './phrasebook-view';
import { EntryCache, PhraseSearchModal } from './phrase-actions';
import { CacheCleanupModal } from './cache-cleanup-modal';
import { LookupPopover } from './lookup-popover';
import { sentenceInNote } from './note-picks';
import { readLegacyPluginData } from './legacy-migration';
import { collectCards, isOwnExport, toAnkiText, toFlashcardNote } from './vocab-export';
import { confirmAction } from './shared/confirm-modal';
import { applyLists, mergeWordLists, noteChanges, sameLists, seenIn, type Seen, type WordLists } from './word-sync';
import { wordCopy, type WordCopy } from './word-copy';
import { readDataFile, setAside, type DiskRead } from './data-file';
import { ankiConnectInvoke, syncToAnki } from './anki-connect';
import { WordHighlight } from './word-highlight';
import { ensureIds } from './vocab-senses';
import { freeBackupPath, moveOldVocabulary, moveVocabItems } from './old-vocab-migration';
import { applyLlImport, llBackupUndoable, llImportLanded, llIncoming, LL_BACKUP_PREFIX, sortLlBackups, undoLlImport, type LlBackup, type LlImportOptions, type LlImportResult, type LlWord } from './ll-import';

import { fire } from './shared/fire';
import { errorMessage } from './shared/errors';
import { tr } from './shared/i18n';
import { autoAddEnglishWord, autoAddJapaneseMeaning, autoAddMeaning, japaneseForChinese } from './function-words';
import { isPluginAudioFile } from './audio-cache';
// --- Interfaces and Defaults ---
const DEFAULT_SETTINGS: PolyglotHelperSettings = {
	// General Settings
	outputDestination: 'sidebar',
	newFileLocation: '',
	fixedOutputFile: '',

	// 语言特定路径设置（仅用于固定文件和新文件模式）
	japaneseOutputSettings: {
		newFileLocation: 'Japanese/',
		fixedOutputFile: 'Japanese/日语学习记录.md'
	},
	englishOutputSettings: {
		newFileLocation: 'English/',
		fixedOutputFile: 'English/英语学习记录.md'
	},
	quickTranslationOutputSettings: {
		newFileLocation: 'Translations/',
		fixedOutputFile: 'Translations/快捷翻译记录.md'
	},

	// 快速翻译选项默认值
	quickTranslationOptions: {
		showRomaji: false,
		playAudio: true,
		outputDestination: 'sidebar'
	},

	queryHistory: [],
	forceRefresh: false,

	// UI Settings
	lastSelectedMode: 'quick_to_japanese', // 默认选择快速翻译到日语
	wordSelectionMode: false, // 选词模式：默认关闭
	showDueInStatusBar: true,
	vocabExportFolder: 'Polyglot',
	highlightSavedWords: true,
	noteCssClass: '', // 公开版不带任何库的类名，用户自己填
	serifNumbers: true,
	reviewCardFace: 'word',
	ankiDeck: 'Polyglot',
	pickTarget: 'ja',

	// Audio Settings
	enableTTS: true,
	audioQuality: 'standard',
	speechRate: 1.0,
	audioStoragePath: 'Audio/Japanese',
	enableAudioCache: true,
	autoPlayAudio: false,

	// API配置管理
	apiConfigs: defaultConfigs(),

	// 功能API选择器
	apiSelectors: {
		quickTranslation: 'OpenAI',
		englishAnalysis: 'OpenAI',
		japaneseAnalysis: 'OpenAI',
	},

	englishSections: {
		definitions: true,
		example: true,
		usage: true,
		etymology: true,
		medical: true,
		slang: true,
		tatoeba: false,
		idioms: true,
	},
	japaneseSections: {
		vocabAnalysis: true,
		relatedVocab: true,
		sentences: true,
		exercise: true,
		jisho: true,
	},

	ttsEngine: 'openai',
	
	openaiTtsBaseUrl: '',
	openaiTtsModel: 'tts-1',
	openaiTtsVoice: 'nova',
	openaiTtsSpeed: 1.0,

	youdaoAppKey: '',

	// Gemini TTS Settings
	geminiTtsBaseUrl: 'https://api.openai.com/v1',
	geminiTtsModel: 'tts-1',
	geminiTtsVoice: 'Zephyr',
	geminiTtsSpeed: 1.0,

	// Japanese Processor Settings
	japaneseAudioPath: 'Polyglot/Audio/Japanese',
	autoSaveAudio: false,
	forceRefreshAudio: false,
	disableJapaneseVoiceDuringAnalysis: false,

	// 学习进度追踪设置
	enableLearningTracker: false,
	learningStats: {
		dailyStats: {},
		totalWords: 0,
		totalReviews: 0,
		streakDays: 0,
		lastStudyDate: '',
	},

	// 分离的词库
	japaneseVocabItems: {},
	englishVocabItems: {},
	vocabItems: {},
	
	// 简化的词汇库
	simpleVocabulary: {}, // 保留兼容性

	dailyGoal: 10,
	reviewIntervals: [1, 3, 7, 14, 30, 90, 180], // 间隔重复的天数

	// 云同步设置
	cloudSync: {
		enabled: false,
		endpoint: '',
		autoSync: false,
		syncInterval: 60, // 60分钟
		lastSync: 0,
	},

	// 语音识别功能已移除

	// 语音合成功能已移除
}

// Deep copy, so editing settings (e.g. a model inside apiConfigs) never changes DEFAULT_SETTINGS itself.
export function freshDefaultSettings(): PolyglotHelperSettings {
	return JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as PolyglotHelperSettings;
}

/** Merged card by card (word-sync.ts), never taken over whole. */
const WORD_FIELDS = new Set(['englishVocabItems', 'japaneseVocabItems', 'deletedVocab']);
/** Each setting but the word lists as text, to tell later which were changed. */
const settingsAsText = (settings: PolyglotHelperSettings) =>
	new Map(Object.entries(settings).filter(([key]) => !WORD_FIELDS.has(key)).map(([key, value]) => [key, JSON.stringify(value) as string | undefined]));

// --- Main Plugin Class ---
/** 已并进说法本的旧视图。 */
const RETIRED_VIEW_TYPES = ['polyglot-management-panel', 'simple-vocab-view'];

export default class PolyglotHelper extends Plugin {
	settings: PolyglotHelperSettings;
	logger: Logger;
	japaneseProcessor: JapaneseProcessor;
	learningTracker: LearningTracker;
	/** Saved phrases and words for the margin and reverse search; rebuilt after the word list changes. */
	phraseCache = new EntryCache(this);
	performanceOptimizer: PerformanceOptimizer;
	audioCacheManager: AudioCacheManager;
	cacheManager: CacheManager;

	async onload() {
		setInterfaceLanguage(getLanguage());
		await this.loadSettings();
		setNoteCssClass(this.settings.noteCssClass);

		// 移动端兼容性：安全获取插件目录
		const pluginDir = this.manifest.dir || '';
		if (!pluginDir) {
			console.warn("Polyglot Helper: this.manifest.dir is undefined, using fallback.");
		}

		// 移动端兼容性：分步初始化，避免复杂的依赖链
		try {
			this.logger = new Logger(this.app.vault.adapter, {
				namespace: 'polyglot-helper',
				file: !!this.settings.debugMode,
				filePath: `${pluginDir}/polyglot-helper.log`,
			});
			console.debug("Polyglot Helper: Logger initialized successfully");
		} catch (error) {
			console.error("Failed to initialize logger:", error);
			new Notice(tr("插件初始化失败：日志系统", "Plugin failed to start: logging"));
			return;
		}

		// 基础初始化
		try {
			this.logger.info("Polyglot Helper plugin starting to load...");
			
			this.audioCacheManager = new AudioCacheManager(this.app, this.settings, this.logger);
			this.cacheManager = new CacheManager(this.app, this.logger, pluginDir);
			this.learningTracker = new LearningTracker(this.app, this.settings, this.saveSettings.bind(this));
			// 旧“词汇库”里的词搬进正式词表（只在有旧词时写一次）
			this.app.workspace.onLayoutReady(() => void this.moveOldSimpleVocabulary().catch((e) => this.logger.error('搬旧词汇库失败', e)));
			// Words the sync tool dropped with this device's file; read once the workspace is drawn.
			this.app.workspace.onLayoutReady(() => void this.recoverWords());
			if (this.unread) this.app.workspace.onLayoutReady(() => new Notice(tr(
				'Polyglot Helper：读不出 data.json，所以设置暂时是默认的，词表可能不全。文件没有被改动；等它能读了（比如同步完成后），内容会自动回来。',
				'Polyglot Helper: data.json could not be read, so settings are at their defaults for now and words may be missing. The file has not been changed. Everything comes back as soon as it can be read, for example when your sync tool has finished.',
			), 0));
			this.registerInterval(window.setInterval(() => void this.retryData(), 60_000));
			this.performanceOptimizer = new PerformanceOptimizer(this.app, this);
			// Not needed to draw the workspace: build it once the layout is ready.
			this.app.workspace.onLayoutReady(() => {
				try {
					this.japaneseProcessor = new JapaneseProcessor(this.app, this.settings, this.logger, pluginDir, this.audioCacheManager);
					this.logger.info("Polyglot Helper plugin loaded.");
				} catch (error) {
					this.logger.error("Failed to initialize the Japanese processor:", error);
				}
			});
		} catch (error) {
			console.error("Failed to initialize core components:", error);
			new Notice(tr("插件初始化失败：核心组件", "Plugin failed to start: core components"));
			return;
		}


		// 注册主视图
        this.registerView(POLYGLOT_REVIEW_VIEW_TYPE, leaf => new PolyglotReviewView(leaf, this, this.learningTracker));
        this.registerView(PHRASE_MARGIN_VIEW_TYPE, leaf => new PhraseMarginView(leaf, this, this.phraseCache));
        this.registerView(PHRASEBOOK_VIEW_TYPE, leaf => new PhrasebookView(leaf, this, this.phraseCache));
        // @ts-ignore: the plugin's own workspace event, fired after every save
        this.registerEvent(this.app.workspace.on('polyglot-settings-change', () => this.phraseCache.invalidate()));

		this.registerView(
			POLYGLOT_HELPER_VIEW_TYPE,
			(leaf) => new PolyglotHelperView(leaf, this)
		);

		// 旧的“管理面板”和“词汇库”并进了说法本；布局里还留着它们的标签时关掉。
		this.app.workspace.onLayoutReady(() => {
			for (const type of RETIRED_VIEW_TYPES) this.app.workspace.detachLeavesOfType(type);
		});

		// 添加主视图按钮
		this.addRibbonIcon('book-a', tr('Polyglot 助手', 'Polyglot Helper'), () => {
			void this.activateView();
		});

		// 词表只有一个家：说法本
		this.addRibbonIcon('library-big', tr('打开说法本', 'Open the phrasebook'), () => {
			void this.activatePhrasebook();
		});

		this.setupDueStatus();
		new WordHighlight(this).register();

		// === 查词小卡 ===
		this.addCommand({
			id: 'lookup-popover',
			name: tr('查词小卡（选中的词）', 'Quick word card (selected word)'),
			editorCallback: (editor: Editor, view: MarkdownView) => this.openLookupPopover(editor, view.file),
		});
		this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, info) => {
			const selection = editor.getSelection().trim();
			if (!selection || selection.length > 60 || selection.includes('\n')) return;
			menu.addItem(item => item
				.setTitle(tr('查词小卡', 'Quick word card'))
				.setIcon('book-a')
				.onClick(() => this.openLookupPopover(editor, info.file)));
		}));

		// === 核心翻译功能 ===
		this.addCommand({
			id: 'analyze-english',
			name: tr('英语分析', 'English analysis'),
			editorCallback: (editor: Editor, view: MarkdownView) => {
				const query = editor.getSelection()?.trim();
				if (query) {
					void this.processEnglish(query, this.settings.forceRefresh, view.file, captureSelection(editor));
				} else {
					new Notice(tr("请先选中文本。", "Select some text first."));
				}
			}
		});

		this.addCommand({
			id: 'analyze-japanese',
			name: tr('日语分析', 'Japanese analysis'),
			editorCallback: (editor: Editor, view: MarkdownView) => {
				const query = editor.getSelection()?.trim();
				if (query) {
					void this.processJapanese(query, this.settings.forceRefresh, view.file, captureSelection(editor));
				} else {
					new Notice(tr("请先选中文本。", "Select some text first."));
				}
			}
		});

		// 拆分为两个独立的快速翻译命令
		this.addCommand({
			id: 'quick-translate-to-chinese',
			name: tr('快速翻译 → 汉语（选中文本，没选则用剪贴板）', 'Quick translation → Chinese (selection, or the clipboard)'),
			callback: async () => {
				// The selection in the editor, or in reading view; the clipboard only when nothing is selected, as the
				// command's name says.
				let text = this.app.workspace.activeEditor?.editor?.getSelection()?.trim() || activeWindow.getSelection()?.toString().trim();
				if (!text) {
					try {
						text = await navigator.clipboard.readText();
					} catch {
						new Notice(tr("无法读取剪贴板，请先选中文本。", "Cannot read the clipboard; select some text first."));
						return;
					}
				}
				if (!text) {
					new Notice(tr("没有选中文本，剪贴板也为空。", "No text selected and the clipboard is empty."));
					return;
				}
				void this.processQuickEnglish(text, false);
			}
		});

		this.addCommand({
			id: 'quick-translate-to-japanese',
			name: tr('快速翻译 → 日语（选中文本，没选则用剪贴板）', 'Quick translation → Japanese (selection, or the clipboard)'),
			callback: async () => {
				// The selection in the editor, or in reading view; the clipboard only when nothing is selected, as the
				// command's name says.
				let text = this.app.workspace.activeEditor?.editor?.getSelection()?.trim() || activeWindow.getSelection()?.toString().trim();
				if (!text) {
					try {
						text = await navigator.clipboard.readText();
					} catch {
						new Notice(tr("无法读取剪贴板，请先选中文本。", "Cannot read the clipboard; select some text first."));
						return;
					}
				}
				if (!text) {
					new Notice(tr("没有选中文本，剪贴板也为空。", "No text selected and the clipboard is empty."));
					return;
				}
				void this.processQuickJapanese(text, false);
			}
		});

		// === 从笔记学说法：AI 挑词句，存成反向卡 ===
		this.addCommand({
			id: 'pick-phrases-from-note',
			name: tr('从这篇笔记学说法（AI 挑词句）', 'Learn to say it from this note (AI picks phrases)'),
			callback: () => void this.openPick(),
		});

		// === 这篇的说法（侧栏）和反查自己存过的说法 ===
		this.addCommand({
			id: 'open-phrase-margin',
			name: tr('打开“这篇的说法”侧栏', 'Open "Phrases in this note"'),
			callback: () => void this.activatePhraseMargin(),
		});
		this.addCommand({
			id: 'open-phrasebook',
			name: tr('打开说法本（书架、潮汐、分类）', 'Open the phrasebook (shelf, tide, topics)'),
			callback: () => void this.activatePhrasebook(),
		});
		this.addCommand({
			id: 'find-saved-phrase',
			name: tr('反查我存过的说法', 'Find a phrase I saved'),
			callback: () => new PhraseSearchModal(this, this.phraseCache).open(),
		});

		// === 界面工具 ===
		this.addCommand({
			id: 'open-polyglot-panel',
			name: tr('打开助手面板', 'Open the helper panel'),
			callback: () => {
				void this.activateView();
			}
		});

		this.addCommand({
			id: 'open-polyglot-tab',
			name: tr('在新标签页打开助手', 'Open the helper in a new tab'),
			callback: () => {
				void this.activateViewInNewTab();
			}
		});

		this.addCommand({
			id: 'toggle-word-selection-mode',
			name: tr('切换选词模式', 'Toggle word-selection mode'),
			callback: async () => {
				this.settings.wordSelectionMode = !this.settings.wordSelectionMode;
				await this.saveSettings();
				new Notice(this.settings.wordSelectionMode ? tr('选词模式已开启', 'Word-selection mode on') : tr('选词模式已关闭', 'Word-selection mode off'));
				
				// 触发设置变化事件，更新UI
				this.app.workspace.trigger('polyglot-settings-change');
			}
		});

		// === 词汇管理 ===
		this.addCommand({
			id: 'add-to-vocabulary',
			name: tr('添加到词汇库', 'Add to word list'),
			editorCallback: async (editor: Editor) => {
				const selection = editor.getSelection()?.trim();
				if (!selection) {
					new Notice(tr("请先选中单词。", "Select a word first."));
					return;
				}

				// 提取单词和翻译（如果有）
				const parts = selection.split(/[：:]/);
				const word = parts[0].trim();
				const translation = parts.length > 1 ? parts[1].trim() : '';

				if (word) {
					if (translation) {
						await this.addLookedUpWord(word, translation);
						new Notice(tr(`已添加单词 "${word}" 到词汇库。`, `Added "${word}" to the word list.`));
					} else {
						// 如果没有提供翻译，尝试自动翻译
						try {
							const apiConfig = this.getApiConfig('englishAnalysis');
							const result = await getChineseTranslationTS(word, this.settings, this.logger, apiConfig);
							if (result) {
								await this.addLookedUpWord(word, result);
								new Notice(tr(`已添加单词 "${word}" 到词汇库。`, `Added "${word}" to the word list.`));
							} else {
								new Notice(tr("无法获取翻译，请手动添加。", "Could not get a translation; add it by hand."));
							}
						} catch (e) {
							new Notice(tr("添加单词失败：", "Could not add the word: ") + errorMessage(e));
							this.logger.error("添加单词失败", e);
						}
					}
				}
			}
		});

		// === 语音功能 ===
		this.addCommand({
			id: 'play-voice',
			name: tr('播放语音', 'Play pronunciation'),
			editorCallback: async (editor: Editor) => {
				const selectedText = editor.getSelection()?.trim();
				if (!selectedText) {
					new Notice(tr("请先选中要播放的文本", "Select the text to play first"));
					return;
				}

				try {
					new Notice(tr("正在生成语音...", "Generating speech..."));
					await this.playJapaneseVoice(selectedText);
				} catch (error) {
					new Notice(tr(`语音播放失败: ${errorMessage(error)}`, `Could not play the audio: ${errorMessage(error)}`));
					this.logger.error("语音播放失败", error);
				}
			}
		});

		// === 系统工具 ===
		this.addCommand({
			id: 'send-vocab-anki',
			name: tr('发送词库到 Anki', 'Send word list to Anki'),
			callback: () => void this.sendToAnki(),
		});

		this.addCommand({
			id: 'export-vocab-flashcards',
			name: tr('导出词库为闪卡笔记（间隔重复插件格式）', 'Export word list as flashcard notes (Spaced Repetition format)'),
			callback: () => void this.exportVocabulary('flashcards'),
		});

		this.addCommand({
			id: 'export-vocab-anki',
			name: tr('导出词库为 Anki 导入文件', 'Export word list as an Anki import file'),
			callback: () => void this.exportVocabulary('anki'),
		});

		this.addCommand({
			id: 'clear-cache',
			name: tr('清理缓存', 'Clear cache'),
			callback: async () => {
				try {
					await this.clearAllCache();
				} catch (error) {
					new Notice(tr(`清理缓存失败: ${errorMessage(error)}`, `Could not clear the cache: ${errorMessage(error)}`));
				}
			}
		});

		this.addCommand({
			id: 'smart-cache-cleanup',
			name: tr('智能缓存管理', 'Smart cache management'),
			callback: () => {
				const modal = new CacheCleanupModal(this.app, this.logger, this.manifest.dir || '');
				modal.open();
			}
		});

		this.settingTab = new PolyglotSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);
	}

	/** The sentence the lookup card sends to the AI with the selected word, comments and code left out. */
	lookupSentence(editor: Editor): string {
		const selection = editor.getSelection();
		const from = editor.posToOffset(editor.getCursor('from')) + selection.length - selection.trimStart().length;
		return sentenceInNote(editor.getValue(), from, selection.trim().length);
	}

	/**
	 * 在选中的词旁边弹出查词小卡。位置取浏览器选区，取不到时用编辑器光标坐标。
	 */
	openLookupPopover(editor: Editor, file: TFile | null) {
		const word = editor.getSelection().trim();
		if (!word) {
			new Notice(tr('先选中一个词', 'Select a word first'));
			return;
		}
		const from = editor.getCursor('from');
		const sentence = this.lookupSentence(editor);
		let rect: DOMRect | null = null;
		const sel = window.getSelection();
		if (sel && sel.rangeCount > 0) {
			const r = sel.getRangeAt(0).getBoundingClientRect();
			if (r.width > 0 || r.height > 0) rect = r;
		}
		if (!rect) {
			// CodeMirror 6：按文档偏移取坐标
			const cm = (editor as unknown as { cm?: { coordsAtPos(pos: number): { left: number; right: number; top: number; bottom: number } | null } }).cm;
			const c = cm?.coordsAtPos(editor.posToOffset(from));
			if (c) rect = new DOMRect(c.left, c.top, Math.max(1, c.right - c.left), c.bottom - c.top);
		}
		if (!rect) rect = new DOMRect(window.innerWidth / 2 - 190, window.innerHeight / 3, 1, 1);
		new LookupPopover(this, word, sentence, rect, file).open();
	}

	/** Whether any AI configuration can be used: full entries and phrase picking need one. */
	hasUsableAi(): boolean {
		return this.settings.apiConfigs.some(config => isUsable(config));
	}

	/** Settings opened where the AI services are. */
	openAiSettings() {
		const settings = (this.app as typeof this.app & { setting?: { open(): void; openTabById(id: string): void } }).setting;
		this.settingTab?.showTab('translation');
		settings?.open();
		settings?.openTabById(this.manifest.id);
	}

	/** 查词小卡的“完整词条”：结果固定送到侧栏，不按输出位置去改笔记。 */
	async openFullEntry(word: string, japanese: boolean, file: TFile | null, sentence = '') {
		this.lookupContext = sentence ? { word, sentence } : null;
		await this.activateView();
		if (japanese) await this.processJapanese(word, false, file, undefined, { forceSidebar: true });
		else await this.processEnglish(word, false, file, undefined, { forceSidebar: true });
	}

	/** “从笔记学说法”：在“这篇的说法”侧栏里挑，不盖住笔记，焦点留在正文。 */
	async openPick() {
		const source = await currentPickSource(this);
		if (!source) {
			new Notice(tr('先打开一篇笔记。', 'Open a note first.'));
			return;
		}
		await this.activatePhraseMargin(false);
		const view = this.app.workspace.getLeavesOfType(PHRASE_MARGIN_VIEW_TYPE)[0]?.view;
		if (view instanceof PhraseMarginView) view.startPick(source);
	}

	/** 取某项功能的接口配置；没有可用配置时返回 null。 */
	tryGetApiConfig(functionName: keyof PolyglotHelperSettings['apiSelectors']) {
		try {
			return this.getApiConfig(functionName);
		} catch {
			return null;
		}
	}

	onunload() {
		LookupPopover.close();

		// 清理性能优化器资源
		if (this.performanceOptimizer) {
			this.performanceOptimizer.cleanup();
		}
	}

    /** The phrasebook opens as a tab; opening it again reveals the one already open. */
    async activatePhrasebook() {
        const leaf = this.app.workspace.getLeavesOfType(PHRASEBOOK_VIEW_TYPE)[0] ?? this.app.workspace.getLeaf('tab');
        await leaf.setViewState({ type: PHRASEBOOK_VIEW_TYPE, active: true });
        await this.app.workspace.revealLeaf(leaf);
    }

    /** The margin sits in the right sidebar; opening it again only reveals it. */
    async activatePhraseMargin(focus = true) {
        let leaf = this.app.workspace.getLeavesOfType(PHRASE_MARGIN_VIEW_TYPE)[0];
        if (!leaf) {
            const right = this.app.workspace.getRightLeaf(false);
            if (!right) return;
            await right.setViewState({ type: PHRASE_MARGIN_VIEW_TYPE, active: focus });
            leaf = right;
        }
        await this.app.workspace.revealLeaf(leaf);
    }

    /** Open review on just these cards (the margin's "practise this note"). */
    async reviewThese(items: Array<JapaneseVocabularyItem | EnglishVocabularyItem>) {
        // Practising means the word list is in use, even if it was switched off; otherwise no answer would be kept.
        this.settings.enableLearningTracker = true;
        await this.activateReviewView();
        const view = this.app.workspace.getLeavesOfType(POLYGLOT_REVIEW_VIEW_TYPE)[0]?.view;
        if (view instanceof PolyglotReviewView) view.session?.startWith(items);
    }

    async activateReviewView() {
        const leaf = this.app.workspace.getLeavesOfType(POLYGLOT_REVIEW_VIEW_TYPE)[0] || this.app.workspace.getLeaf('tab');
        await leaf.setViewState({ type: POLYGLOT_REVIEW_VIEW_TYPE, active: true });
        await this.app.workspace.revealLeaf(leaf);
    }

	async activateView() {
		this.app.workspace.detachLeavesOfType(POLYGLOT_HELPER_VIEW_TYPE);

		const rightLeaf = this.app.workspace.getRightLeaf(false);
        if (rightLeaf) {
		    await rightLeaf.setViewState({
			    type: POLYGLOT_HELPER_VIEW_TYPE,
			    active: true,
		    });
        }

		const leaf = this.app.workspace.getLeavesOfType(POLYGLOT_HELPER_VIEW_TYPE)?.[0];
		if (leaf) {
			void this.app.workspace.revealLeaf(leaf);
		}
	}

	async activateViewInNewTab() {
		// 创建新的标签页而不是使用侧边栏
		const leaf = this.app.workspace.getLeaf('tab');
		if (leaf) {
			await leaf.setViewState({
				type: POLYGLOT_HELPER_VIEW_TYPE,
				active: true,
			});
			void this.app.workspace.revealLeaf(leaf);
		}
	}



	// 统一面板功能已移除

	async processEnglish(query: string, force: boolean, file: TFile | null, selection?: QuerySelection, opts: ProcessOptions = {}): Promise<ProcessOutcome> {
		try {
			if (!this.manifest.dir) {
				new Notice(tr("致命错误：找不到插件目录。", "Fatal error: plugin folder not found."));
				return { status: 'failed', error: new Error('plugin folder missing') };
			}

			// 获取英语分析的API配置
			const apiConfig = this.getApiConfig('englishAnalysis');
			const result = await runEnglishProcess(query, force, this.settings, this.logger, this.app, this.manifest.dir, this.saveSettings.bind(this), apiConfig);
			if (opts.isCancelled?.()) return { status: 'cancelled' };
			if (!result) return { status: 'empty' };
			{
				// 使用优先级输出处理：侧边栏选择优先，固定文件和新文件时使用语言特定路径
				const outputInfo = await handlePriorityOutput(
					this.app,
					{
						outputDestination: opts.forceSidebar ? 'sidebar' : this.settings.outputDestination,
						newFileLocation: this.settings.newFileLocation,
						fixedOutputFile: this.settings.fixedOutputFile
					},
					this.settings.englishOutputSettings,
					this.logger,
					query,
					result,
					file?.path || '',
					selection
				);
				
				// 添加查询记录，包含输出位置信息
				await addQueryToHistory(
					this.settings, 
					this.saveSettings.bind(this), 
					{ query, type: 'english', sections: { ...this.settings.englishSections }, timestamp: Date.now() },
					outputInfo
				);
				
				// 智能提取英语词汇并添加到英语词汇库
				if (this.settings.enableLearningTracker && this.settings.autoAddToVocab) {
					await this.extractAndAddEnglishVocab(query, result);
				}
				return { status: 'done' };
			}
		} catch (e) {
			if (!opts.quiet) new Notice(tr(`处理失败: ${errorMessage(e)}`, `Failed: ${errorMessage(e)}`));
			this.logger.error("Error in processEnglish", e);
			return { status: 'failed', error: e };
		}
	}

	async processJapanese(query: string, force: boolean, file: TFile | null, selection?: QuerySelection, opts: ProcessOptions = {}): Promise<ProcessOutcome> {
		if (!this.manifest.dir) {
			this.logger.error("插件目录未定义，无法处理日语。");
			new Notice(tr("致命错误：插件目录未找到。", "Fatal error: plugin folder not found."));
			return { status: 'failed', error: new Error('plugin folder missing') };
		}
		
		try {
			// 获取日语分析的API配置
			const apiConfig = this.getApiConfig('japaneseAnalysis');
			const resultObj = await this.japaneseProcessor.runJapaneseProcess(query, force, apiConfig, this.saveSettings.bind(this), file?.path, opts.isCancelled);
			if (opts.isCancelled?.()) return { status: 'cancelled' };
			if (!resultObj) return { status: 'empty' };

			{
				const { original, colloquial, markdown } = resultObj;
				
				// 检查是否是批量处理的结果（批量处理时每个单词/短语都已经单独处理了）
				if (resultObj.batch) {
					// 批量处理完成，不需要再输出或添加查询历史
					return { status: 'done' };
				}
				
				// 单行处理的情况
				// --- NEW LOGIC TO GET TITLE ---
				// 1. Try to get "基本形" (basic form) from the markdown.
				const kihonkeiMatch = markdown.match(/> - \*\*(?:基本形|Dictionary form):\*\* (.*)/);
				let titlePart = kihonkeiMatch ? kihonkeiMatch[1].trim() : null;

				// 2. If no basic form, try to get the **bolded** part from the colloquial sentence.
				if (!titlePart) {
					const colloquialBoldMatch = colloquial.match(/\*\*(.*?)\*\*/);
					// 3. Fallback to the full colloquial sentence if no bolded part is found.
					titlePart = colloquialBoldMatch ? colloquialBoldMatch[1] : colloquial;
				}

				// New header format
				const header = `## ${original} - ${titlePart}`;

				const finalResult = `${header}\n\n${markdown}`;

				// 缓存逻辑已在 JapaneseProcessor 内部处理

				// 使用优先级输出处理：侧边栏选择优先，固定文件和新文件时使用语言特定路径
				const outputInfo = await handlePriorityOutput(
					this.app,
					{
						outputDestination: opts.forceSidebar ? 'sidebar' : this.settings.outputDestination,
						newFileLocation: this.settings.newFileLocation,
						fixedOutputFile: this.settings.fixedOutputFile
					},
					this.settings.japaneseOutputSettings,
					this.logger,
					query,
					finalResult,
					file?.path ?? '',
					selection
				);

				// 添加查询记录，包含输出位置信息
				await addQueryToHistory(
					this.settings, 
					this.saveSettings.bind(this), 
					{ query: query, type: 'japanese', sections: { ...this.settings.japaneseSections }, timestamp: Date.now() },
					outputInfo
				);

				// 智能提取日语词汇并添加到日语词汇库
				if (this.settings.enableLearningTracker && this.settings.autoAddToVocab) {
					await this.extractAndAddJapaneseVocab(query, finalResult);
				}

				// 播放日语语音（尊重“生成语音”开关）
				if (!this.settings.disableJapaneseVoiceDuringAnalysis) {
					try {
						await this.playJapaneseVoice(original, this.settings.forceRefreshAudio);
					} catch (error) {
						this.logger.warn('播放日语语音失败', error);
					}
				}
				return { status: 'done' };
			}
		} catch (e) {
			this.logger.error("处理日语时出错", e);
			if (!opts.quiet) new Notice(tr(`处理失败: ${errorMessage(e)}`, `Failed: ${errorMessage(e)}`));
			return { status: 'failed', error: e };
		}
	}

	async processQuickEnglish(query: string, force: boolean) {
		// The note open now, not the one open when the answer comes.
		const filePath = this.app.workspace.getActiveFile()?.path;
		try {
			// 使用性能优化器进行翻译
			const result = await this.performanceOptimizer.optimizedTranslation(query, {
				type: 'english',
				force
			});

			if (result) {
				const markdownResult = `## ${query}\n\n${result}`;

				if (this.manifest.dir) {
					await saveToCache(this.app, this.manifest.dir, 'english', `quick_${query}`, markdownResult);
				}

				this.logger.info(`快捷翻译成功: ${query} -> ${result}`);

				// 使用优先级输出处理：侧边栏选择优先，固定文件和新文件时使用语言特定路径
				const outputInfo = await handlePriorityOutput(
					this.app,
					{
						outputDestination: this.settings.outputDestination,
						newFileLocation: this.settings.newFileLocation,
						fixedOutputFile: this.settings.fixedOutputFile
					},
					this.settings.quickTranslationOutputSettings,
					this.logger,
					query,
					markdownResult,
					filePath || ''
				);

				// 添加查询记录，包含输出位置信息
				await addQueryToHistory(
					this.settings, 
					this.saveSettings.bind(this), 
					{ query, type: 'quick_english', sections: {}, timestamp: Date.now(), translation: result },
					outputInfo
				);

				// 直接在侧边栏显示结果（使用专门的快速翻译显示方法）
				const view = this.app.workspace.getLeavesOfType(POLYGLOT_HELPER_VIEW_TYPE)[0]?.view;
				if (view instanceof PolyglotHelperView) {
					view.displayQuickTranslationResult(query, result, false, "→汉");
				}
			}
		} catch (e) {
			new Notice(tr(`翻译失败: ${errorMessage(e)}`, `Translation failed: ${errorMessage(e)}`));
			this.logger.error("Error in processQuickEnglish", e);
		}
	}

	async processQuickEnglishWithTargetFile(query: string, force: boolean, targetFile: TFile | null) {
		try {
			// 使用性能优化器进行翻译
			const result = await this.performanceOptimizer.optimizedTranslation(query, {
				type: 'english',
				force
			});

			if (result) {
				const markdownResult = `## ${query}\n\n${result}`;

				if (this.manifest.dir) {
					await saveToCache(this.app, this.manifest.dir, 'english', `quick_${query}`, markdownResult);
				}

				this.logger.info(`快捷翻译成功: ${query} -> ${result}`);

				// 使用锁定的目标文件路径
				const filePath = targetFile?.path;

				// 使用优先级输出处理：侧边栏选择优先，固定文件和新文件时使用语言特定路径
				const outputInfo = await handlePriorityOutput(
					this.app,
					{
						outputDestination: this.settings.outputDestination,
						newFileLocation: this.settings.newFileLocation,
						fixedOutputFile: this.settings.fixedOutputFile
					},
					this.settings.quickTranslationOutputSettings,
					this.logger,
					query,
					markdownResult,
					filePath || ''
				);

				// 添加查询记录，包含输出位置信息
				await addQueryToHistory(
					this.settings, 
					this.saveSettings.bind(this), 
					{ query, type: 'quick_english', sections: {}, timestamp: Date.now(), translation: result },
					outputInfo
				);
			}
		} catch (e) {
			new Notice(tr(`翻译失败: ${errorMessage(e)}`, `Translation failed: ${errorMessage(e)}`));
			this.logger.error("Error in processQuickEnglishWithTargetFile", e);
		}
	}

	async processQuickJapanese(query: string, force: boolean) {
		// The note open now, not the one open when the answer comes.
		const filePath = this.app.workspace.getActiveFile()?.path;
		// 创建一个持续的处理状态提示
		const processingNotice = new Notice(tr("正在翻译并生成语音...", "Translating and generating speech..."), 0);

		try {
			// 检查API配置
			const { ttsEngine } = this.settings;
			if (!isUsable(this.tryGetApiConfig('quickTranslation'))) {
				processingNotice.hide();
				new Notice(tr("请先在设置 → 翻译与模型里加一套 AI 配置并选好密钥", "Add an AI configuration and pick its key in settings → Translation and models first"));
				return;
			}

			// 与分析一致：先取缓存，未命中再处理
			let quick: { translation: string; reading?: string; romaji?: string; audioFilePath?: string | null } | null = null;
			if (!force && this.manifest.dir) {
				quick = await getFromCache<{ translation: string; reading?: string; romaji?: string; audioFilePath?: string | null }>(
					this.app,
					this.manifest.dir,
					'japanese',
					`quick_${query}`
				);
			}

			let japaneseTranslation: string | null = quick?.translation || null;
			if (!japaneseTranslation) {
				// 使用之前稳定流程获取翻译与读音
				const rich = await this.translateToJapaneseRich(query);
				japaneseTranslation = rich?.jp || await this.translateToJapanese(query);
				// 获取纯假名读音，并优先使用 LLM 提供的 romaji
				let reading: string | null = await this.getJapaneseReading(japaneseTranslation || '');
				const romajiFromLLM: string | undefined = rich?.romaji || undefined;
				// 写入缓存（与日语分析使用的同一子目录/键）
				if (japaneseTranslation && this.manifest.dir) {
					await saveToCache(
						this.app,
						this.manifest.dir,
						'japanese',
						`quick_${query}`,
						{ translation: japaneseTranslation, reading: (reading || ''), romaji: romajiFromLLM || '', audioFilePath: null }
					);
				}
				quick = { translation: japaneseTranslation!, reading: (reading || ''), romaji: romajiFromLLM || '', audioFilePath: null };
			}

			if (japaneseTranslation) {
				// 预先计算罗马音（若开启）：优先用 LLM 输出的 romaji
				let precomputedRomaji: string | undefined;
				if (this.settings.quickTranslationOptions?.showRomaji) {
					if (quick?.romaji && quick.romaji.trim().length > 0) {
						precomputedRomaji = quick.romaji.trim();
					} else {
						let kana = (quick?.reading && quick.reading.trim().length > 0) ? quick.reading : '';
						if (!/^[\u3040-\u30FF\s]+$/.test(kana)) {
							try {
								const readingNow = await this.getJapaneseReading(japaneseTranslation);
								if (readingNow && readingNow.trim().length > 0) {
									kana = readingNow;
									// 回写缓存以便下次直接使用纯假名
									if (this.manifest.dir) {
										await saveToCache(this.app, this.manifest.dir, 'japanese', `quick_${query}`, { translation: japaneseTranslation, reading: readingNow, romaji: '', audioFilePath: null });
									}
								}
							} catch {
								// 取读音失败时退回用译文本身转罗马音
							}
						}
						const { kanaToRomaji } = await import('./utils');
						precomputedRomaji = kanaToRomaji(kana && kana.trim().length > 0 ? kana : japaneseTranslation);
					}
				}

				// 构建Markdown结果（与侧边栏一致）
				const useRomaji = (this.settings.quickTranslationOptions?.showRomaji ?? false) && !!precomputedRomaji && precomputedRomaji.trim().length > 0;
				const header = `### ${query} - ${japaneseTranslation}${useRomaji ? ` （${precomputedRomaji}）` : ''}`;
				const markdownResult = `${header}\n---\n`;

				// 使用优先级输出处理
				const outputInfo = await handlePriorityOutput(
					this.app,
					{
						outputDestination: this.settings.outputDestination,
						newFileLocation: this.settings.newFileLocation,
						fixedOutputFile: this.settings.fixedOutputFile
					},
					this.settings.quickTranslationOutputSettings,
					this.logger,
					query,
					markdownResult,
					filePath || ''
				);

				// 添加查询记录，包含输出位置信息和罗马音
				await addQueryToHistory(
					this.settings, 
					this.saveSettings.bind(this), 
					{ 
						query, 
						type: 'quick_to_japanese', 
						sections: {}, 
						timestamp: Date.now(), 
						translation: japaneseTranslation,
						romaji: precomputedRomaji
					},
					outputInfo
				);

				// 不论是否需要音频，先显示文本结果
				processingNotice.hide();
				new Notice(tr(`翻译完成: ${query} → ${japaneseTranslation}`, `Translated: ${query} → ${japaneseTranslation}`));

				// 直接在侧边栏显示结果（使用专门的快速翻译显示方法）
				const view = this.app.workspace.getLeavesOfType(POLYGLOT_HELPER_VIEW_TYPE)[0]?.view;
				if (view instanceof PolyglotHelperView) {
					view.displayQuickTranslationResult(query, japaneseTranslation, false, "→日", precomputedRomaji);
				}

				// 如果开启了"快速翻译播放音频"开关，则后台生成并播放语音
				if (this.settings.quickTranslationOptions?.playAudio) {
					// 异步后台生成并播放
					window.setTimeout(fire(async () => {
						try {
							// 检查TTS配置
							if (ttsEngine === 'openai' && (!this.settings.openaiTtsApiKey || !this.settings.openaiTtsBaseUrl)) return;
							if (ttsEngine === 'youdao' && (!this.settings.youdaoAppKey || !this.settings.youdaoAppSecret)) return;
							
							await this.playJapaneseVoice(japaneseTranslation ?? '', this.settings.forceRefreshAudio);
						} catch (error) {
							console.error('Quick JP voice generation failed:', error);
						}
					}), 100);
				}
			} else {
				processingNotice.hide();
				new Notice(tr("翻译失败", "Translation failed"));
			}
		} catch (error) {
			processingNotice.hide();
			this.logger.error("快捷日语翻译失败", error);
			new Notice(tr(`翻译失败: ${errorMessage(error)}`, `Translation failed: ${errorMessage(error)}`));
		}
	}

	async processQuickJapaneseWithTargetFile(query: string, force: boolean, targetFile: TFile | null) {
		// 获取快速翻译的API配置
		const apiConfig = this.getApiConfig('quickTranslation');
		const result = await this.japaneseProcessor.runQuickJapaneseTranslation(query, force, apiConfig);
		if (result) {
			let markdownResult = `### ${result.translation}\n**读音:** ${result.reading}`;
			if (result.audioFilePath) {
				const encodedPath = result.audioFilePath.split('/').map(part => encodeURIComponent(part)).join('/');
				markdownResult += `\n\n<audio src="${encodedPath}" controls style="height: 30px; width: 100%;"></audio>`;
			}

			if (this.manifest.dir) {
				await saveToCache(this.app, this.manifest.dir, 'japanese', `quick_${query}`, markdownResult);
			}

			this.logger.info(`快捷翻译成功: ${query} -> ${result.translation}`);

			// 使用锁定的目标文件路径
			const filePath = targetFile?.path;

			// 使用优先级输出处理：侧边栏选择优先，固定文件和新文件时使用语言特定路径
			const outputInfo = await handlePriorityOutput(
				this.app,
				{
					outputDestination: this.settings.outputDestination,
					newFileLocation: this.settings.newFileLocation,
					fixedOutputFile: this.settings.fixedOutputFile
				},
				this.settings.quickTranslationOutputSettings,
				this.logger,
				query,
				markdownResult,
				filePath || ''
			);

			// 添加查询记录，包含输出位置信息
			await addQueryToHistory(
				this.settings, 
				this.saveSettings.bind(this), 
				{ query, type: 'quick_to_japanese', sections: {}, timestamp: Date.now(), translation: result.translation },
				outputInfo
			);
		}
		// Errors are handled inside runQuickJapaneseTranslation
	}

	/**
	 * 智能提取英语词汇并添加到词汇库
	 */
	private async extractAndAddEnglishVocab(query: string, result: string): Promise<void> {
		try {
			// 提取主要单词（去除短语中的介词等）
			// Function words (the, of, is…) are in every sentence; saving them by hand still works.
			const word = autoAddEnglishWord(query);
			if (!word) return;

			// 从结果中提取音标
			const phoneticMatch = result.match(/\[([^\]]+)\]|\/([^/]+)\//);
			const phonetics = phoneticMatch ? (phoneticMatch[1] || phoneticMatch[2]) : '';

			// 提取词性
			const posMatch = result.match(/\*\*词性[：:]\*\*\s*([^\n]+)/);
			const partOfSpeech = posMatch ? posMatch[1].trim() : '';

			// The entry's own meaning line; never a section title of an English entry.
			const translation = autoAddMeaning(result, entryLanguage(this.settings) === 'en', word, query.trim().split(/\s+/).length > 1);

			// 提取定义
			const definitions: string[] = [];
			const defMatches = result.match(/\d+\.\s*([^\n]+)/g);
			if (defMatches) {
				defMatches.forEach(match => {
					const def = match.replace(/^\d+\.\s*/, '').trim();
					if (def) definitions.push(def);
				});
			}

			// 提取例句
			const examples: string[] = [];
			const exampleMatches = result.match(/例句[：:]?\s*([^\n]+)/g);
			if (exampleMatches) {
				exampleMatches.forEach(match => {
					const example = match.replace(/例句[：:]?\s*/, '').trim();
					if (example) examples.push(example);
				});
			}

			if (word && translation) {
				await this.learningTracker.addEnglishVocabularyItem(
					word,
					translation,
					phonetics,
					partOfSpeech,
					definitions,
					'', // notes
					examples,
					['auto-added'] // tags
				);
				new Notice(tr(`已添加英语单词 "${word}" 到词汇库`, `Added the English word "${word}" to the word list`));
			}
		} catch (error) {
			this.logger.error('提取英语词汇失败', error);
		}
	}

	/**
	 * 智能提取日语词汇并添加到词汇库
	 */
	private async extractAndAddJapaneseVocab(originalText: string, result: string): Promise<void> {
		try {
			// 从结果中提取日语文本
			const japaneseMatch = result.match(/## (.+?) -/);
			// Looked up from Chinese: the entry's Japanese word is what to learn, and the query is what it means.
			const fromChinese = japaneseForChinese(originalText, result);
			const japaneseText = fromChinese || (japaneseMatch ? japaneseMatch[1].trim() : originalText);

			// 提取读音
			const readingMatch = result.match(/\*\*(?:读音|Reading)[：:]\*\*\s*([^\n]+)/);
			const reading = readingMatch ? readingMatch[1].trim() : '';

			// 提取翻译
			// The 中文翻译 line, else plain Chinese that is not the word itself; never a part of speech or a section name.
			const translation = fromChinese ? originalText : autoAddJapaneseMeaning(result, japaneseText, entryLanguage(this.settings) === 'en');

			// 提取例句
			const examples: string[] = [];
			const exampleMatches = result.match(/例句[：:]?\s*([^\n]+)/g);
			if (exampleMatches) {
				exampleMatches.forEach(match => {
					const example = match.replace(/例句[：:]?\s*/, '').trim();
					if (example) examples.push(example);
				});
			}

			if (japaneseText && translation) {
				await this.learningTracker.addJapaneseVocabularyItem(
					originalText, // 原文作为标题
					japaneseText, // 日文作为复习单词
					reading,
					translation,
					'', // notes
					examples,
					['auto-added'] // tags
				);
				new Notice(tr(`已添加日语词汇 "${originalText}" 到词汇库`, `Added the Japanese entry "${originalText}" to the word list`));
			}
		} catch (error) {
			this.logger.error('提取日语词汇失败', error);
		}
	}

	/**
	 * 通用翻译方法（供性能优化器调用）
	 */
	async translateText(text: string, options: { type?: string; force?: boolean } = {}): Promise<string | null> {
		const { type = 'auto' } = options;

		try {
			const apiConfig = this.getApiConfig('quickTranslation');
			const source = type === 'japanese' || this.isJapanese(text) ? 'Japanese' : 'English';
			const reply = await chat(apiConfig, {
				system: "You are a highly efficient translation engine. You only output the translated Chinese text, with no additional content.",
				user: `Translate the following ${source} text to Chinese. Provide only the translation, without any explanations, introductory phrases, or extra text. The output should be the Chinese text and nothing else.

${source} text: "${text}"`,
				temperature: 0,
			});
			return reply.trim();
		} catch (error) {
			this.logger.error('翻译失败', errorMessage(error));
			return null;
		}
	}

	/**
	 * 检测是否为日语文本
	 */
	private isJapanese(text: string): boolean {
		const japaneseRegex = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/;
		return japaneseRegex.test(text);
	}

	/**
	 * 测试TTS音频生成（供设置页面调用）
	 */
	async testTtsAudio(text: string): Promise<ArrayBuffer | null> {
		try {
			const { getTtsAudioTS } = await import('./apis/tts');
			return await getTtsAudioTS(text, this.settings, this.logger);
		} catch (error) {
			this.logger.error('TTS测试失败', error);
			throw error;
		}
	}

	/**
	 * 获取指定功能的API配置
	 */
	private getApiConfig(functionName: keyof typeof this.settings.apiSelectors) {
		const selectedConfigName = this.settings.apiSelectors[functionName];
		const config = this.settings.apiConfigs.find(c => c.name === selectedConfigName && c.enabled);
		// 回退到第一个启用的配置；没有就让请求自己说清楚缺什么（比如“还没选密钥”）
		const chosen = config ?? this.settings.apiConfigs.find(c => c.enabled);
		if (!chosen) throw new Error(tr('没有启用的 AI 配置，请在设置 → 翻译与模型里启用一套。', 'No AI configuration is on. Turn one on in settings → Translation and models.'));
		return chosen;
	}

	/**
	 * 将任意语言翻译成日语
	 */
	async translateToJapanese(inputText: string): Promise<string | null> {
		try {
			// 使用新的API配置系统
			const apiConfig = this.getApiConfig('quickTranslation');
			let translation = (await chat(apiConfig, {
				system: "You are a highly efficient translation engine. You automatically detect the source language and only output the translated Japanese text, with no additional content.",
				user: `Translate the following text to Japanese. Automatically detect the source language and provide only the Japanese translation, without any explanations, introductory phrases, or extra text. The output should be the Japanese text and nothing else.

Input text: "${inputText}"`,
				temperature: 0,
			})).trim();
			// 语言校验：必须包含日文字符（平假名/片假名/汉字），否则重试一次
			if (!/[\u3040-\u30FF\u4E00-\u9FFF]/.test(translation)) {
				translation = (await chat(apiConfig, {
					system: "あなたは高精度の翻訳エンジンです。出力は日本語のみです。",
					user: `次のテキストを日本語に翻訳してください。出力は日本語のみ（アルファベットを含めない）で、説明や前置きは一切不要です。\n\n入力: "${inputText}"`,
					temperature: 0,
				})).trim() || translation;
			}
			this.logger.info('翻译成功', { original: inputText, translation });
			return translation;
		} catch (error) {
			this.logger.error('翻译失败', { error: errorMessage(error), text: inputText });
			throw error;
		}
	}

	/**
	 * 快速翻译（带罗马音）：强约束模型按 JSON 输出 { jp: "...", romaji: "..." }
	 */
	async translateToJapaneseRich(inputText: string): Promise<{ jp: string; romaji?: string } | null> {
		try {
			const apiConfig = this.getApiConfig('quickTranslation');
			if (!isUsable(apiConfig)) return null;
			let raw = (await chat(apiConfig, {
				system: 'You are a precise translation engine. Output STRICT JSON ONLY.',
				user: `Translate the following text to Japanese. Detect the source language automatically. Return a strict JSON object with two fields only: {"jp":"<Japanese>", "romaji":"<romaji>"}. Do not add any extra text, code fences, or explanations.\n\nInput: "${inputText}"`,
				temperature: 0,
				json: true,
			})).trim();
			try {
				raw = raw.replace(/```(?:json)?\s*([\s\S]*?)\s*```/g, '$1');
				const data = JSON.parse(raw) as { jp?: unknown; romaji?: unknown } | null;
				if (typeof data?.jp === 'string') return { jp: data.jp.trim(), romaji: typeof data.romaji === 'string' ? data.romaji.trim() : undefined };
			} catch {
				// 模型没按 JSON 回答，交给调用方走普通翻译
			}
			return null;
		} catch (e) {
			this.logger.error('translateToJapaneseRich failed', e);
			return null;
		}
	}

	/**
	 * 获取日语假名读音（かな）。输入为日文句子或词语，输出仅包含平假名/片假名。
	 */
	async getJapaneseReading(japaneseText: string): Promise<string | null> {
		try {
			const apiConfig = this.getApiConfig('quickTranslation');
			if (!isUsable(apiConfig)) return null;
			const kana = (await chat(apiConfig, {
				system: 'あなたは日本語の読み仮名変換器です。出力はかな（ひらがな/カタカナ）のみです。',
				user: `以下の日本語の語句/文について、読み（かな）だけを返してください。記号や説明は不要。かな以外は含めないでください。\n\n入力: "${japaneseText}"`,
				temperature: 0,
			})).trim();
			// 仅保留假名
			if (/^[\u3040-\u30FF\s]+$/.test(kana)) return kana;
			return kana.replace(/[^\u3040-\u30FF\s]/g, '').trim() || null;
		} catch (e) {
			this.logger.error('获取日语读音失败', e);
			return null;
		}
	}

	/**
	 * 播放日语语音
	 */
	async playJapaneseVoice(japaneseText: string, forceRefresh: boolean = false): Promise<void> {
		try {
			this.logger.info(`播放日语语音: "${japaneseText}"`);

			// 使用统一的音频缓存管理器
			const audioDir = this.settings.japaneseAudioPath || "Audio/Japanese";
			const audioFilePath = await this.audioCacheManager.getOrCreateAudio(japaneseText, audioDir, forceRefresh);

			if (audioFilePath) {
				// 读取音频文件并播放
				const audioFile = this.app.vault.getAbstractFileByPath(audioFilePath);
				if (audioFile && audioFile instanceof TFile) {
					const audioBuffer = await this.app.vault.readBinary(audioFile);
					const audioBlob = new Blob([audioBuffer], { type: 'audio/mpeg' });
					const audioUrl = URL.createObjectURL(audioBlob);
					const audio = new Audio(audioUrl);

					// 移动端兼容性：设置音频属性
					audio.preload = 'auto';
					audio.controls = false;
					
					// 移动端兼容性：处理播放错误
					audio.addEventListener('error', (e) => {
						console.error('Audio playback error:', e);
						URL.revokeObjectURL(audioUrl);
					});

					audio.addEventListener('ended', () => {
						URL.revokeObjectURL(audioUrl);
					});

					// 移动端兼容性：尝试播放，如果失败则提示用户
					try {
						await audio.play();
						this.logger.info(`语音播放成功: "${japaneseText}"`);
					} catch (playError) {
						console.warn('Audio play failed, might need user interaction:', playError);
						// 移动端可能需要用户交互才能播放音频
						if ('ontouchstart' in window) {
							new Notice(tr('请在移动端点击播放按钮来播放语音', 'On mobile, tap the play button to hear it'));
							// 创建一个播放按钮
							this.createMobileAudioPlayer(audio, japaneseText, audioUrl);
						} else {
							throw playError;
						}
					}
				} else {
					throw new Error('音频文件不存在');
				}
			} else {
				throw new Error('无法生成语音');
			}
		} catch (error) {
			this.logger.error('日语语音播放失败', error);
			throw error;
		}
	}

	/**
	 * 创建移动端音频播放器
	 */
	private createMobileAudioPlayer(audio: HTMLAudioElement, text: string, audioUrl: string): void {
		// 创建一个临时的播放按钮
		const playButton = createEl('button');
		playButton.textContent = tr(`播放: ${text}`, `Playing: ${text}`);
		playButton.className = 'polyglot-mobile-play';

		playButton.addEventListener('click', fire(async () => {
			try {
				await audio.play();
				playButton.remove();
				new Notice(tr(`正在播放: ${text}`, `Playing: ${text}`));
			} catch (error) {
				console.error('Mobile audio play failed:', error);
				new Notice(tr('音频播放失败', 'Could not play the audio'));
			}
		}));

		// 5秒后自动移除按钮
		window.setTimeout(() => {
			if (playButton.parentNode) {
				playButton.remove();
				URL.revokeObjectURL(audioUrl);
			}
		}, 5000);

		document.body.appendChild(playButton);
	}

	/**
	 * 播放英语语音
	 */
	async playEnglishVoice(englishText: string, forceRefresh: boolean = false): Promise<void> {
		try {
			this.logger.info(`播放英语语音: "${englishText}"`);

			// 使用TTS API直接生成音频
			const { getTtsAudioTS } = await import('./apis/tts');
			const audioBuffer = await getTtsAudioTS(englishText, this.settings, this.logger);

			if (audioBuffer) {
				const audioBlob = new Blob([audioBuffer], { type: 'audio/mpeg' });
				const audioUrl = URL.createObjectURL(audioBlob);
				const audio = new Audio(audioUrl);

				// 移动端兼容性：设置音频属性
				audio.preload = 'auto';
				audio.controls = false;
				
				// 移动端兼容性：处理播放错误
				audio.addEventListener('error', (e) => {
					console.error('Audio playback error:', e);
					URL.revokeObjectURL(audioUrl);
				});

				audio.addEventListener('ended', () => {
					URL.revokeObjectURL(audioUrl);
				});

				// 移动端兼容性：尝试播放，如果失败则提示用户
				try {
					await audio.play();
					this.logger.info(`英语语音播放成功: "${englishText}"`);
				} catch (playError) {
					console.warn('Audio play failed, might need user interaction:', playError);
					// 移动端可能需要用户交互才能播放音频
					if ('ontouchstart' in window) {
						new Notice(tr('请在移动端点击播放按钮来播放语音', 'On mobile, tap the play button to hear it'));
						// 创建一个播放按钮
						this.createMobileAudioPlayer(audio, englishText, audioUrl);
					} else {
						throw playError;
					}
				}
			} else {
				throw new Error('无法生成英语语音');
			}
		} catch (error) {
			this.logger.error('英语语音播放失败', error);
			throw error;
		}
	}



	async getCachedResult(item: HistoryItem): Promise<string | null> {
        if (!this.manifest.dir) return null;

		let cacheKey: string;
        let subfolder: 'english' | 'japanese' = 'english';
		let sectionsToUse: HistoryItem['sections'];

		// Fallback for old history items that don't have `sections` property.
		if (item.sections === undefined) {
			sectionsToUse = item.type === 'japanese' 
				? this.settings.japaneseSections 
				: this.settings.englishSections;
		} else {
			sectionsToUse = item.sections;
		}

        switch (item.type) {
            case 'english':
			case 'japanese': {
				const activeSections = Object.entries(sectionsToUse || {})
                    .filter(([, isActive]) => isActive)
                    .map(([key]) => key)
                    .join(',');
                // The language the entry was explained in when it was looked up (history from before 1.14: Chinese).
                cacheKey = entryCacheKey(item.query, activeSections, item.entryLanguage);
				if (item.type === 'japanese') subfolder = 'japanese';
                break;
			}
            case 'quick_english':
                cacheKey = `quick_${item.query}`;
                break;

            default:
				this.logger.info(`Unknown history item type: ${String((item as { type?: unknown }).type)}`);
                return null;
        }

		this.logger.info(`[Caching] Getting with key: ${cacheKey}`);

		if (item.type === 'japanese') {
			// 日语分析缓存的是对象格式，需要特殊处理
			const cachedResult = await getFromCache<{ original?: string; markdown?: string; colloquial?: string }>(this.app, this.manifest.dir, subfolder, cacheKey);
			if (cachedResult && cachedResult.original && cachedResult.markdown) {
				// 重新构建完整的结果格式
				const kihonkeiMatch = cachedResult.markdown.match(/> - \*\*(?:基本形|Dictionary form):\*\* (.*)/);
				let titlePart = kihonkeiMatch ? kihonkeiMatch[1].trim() : null;
				if (!titlePart) {
					const colloquialBoldMatch = cachedResult.colloquial?.match(/\*\*(.*?)\*\*/);
					titlePart = colloquialBoldMatch ? colloquialBoldMatch[1] : (cachedResult.colloquial ?? null);
				}

				const header = `## ${cachedResult.original} - ${titlePart}`;
				return `${header}\n\n${cachedResult.markdown}`;
			}
			return null;
		} else {
			// 英语分析缓存的是字符串格式
			return getFromCache<string>(this.app, this.manifest.dir, subfolder, cacheKey);
		}
	}

	/** Shared AI layer: providers, Keychain keys, model lists. */
	ai: AiClient;

	settingTab?: PolyglotSettingTab;

	async loadSettings() {
		const disk = await readDataFile(() => this.loadData(), false);
		this.onDisk = disk.state !== 'missing';
		let stored = disk.state === 'ok' ? disk.data : null;
		if (disk.state === 'missing') {
			const legacy = await readLegacyPluginData(this.app.vault.adapter, this.app.vault.configDir, this.manifest.dir);
			if (legacy) {
				stored = legacy.data;
				await this.saveData(legacy.data);
				this.onDisk = true;
				new Notice(tr(`Polyglot Helper：已从旧版插件目录（${legacy.dir}）导入设置和词库。确认无误后可在第三方插件里停用并删除旧版。`, `Polyglot Helper: settings and word list imported from the old plugin folder (${legacy.dir}). Once everything looks right, disable and delete the old version under Community plugins.`), 12000);
			}
		}
		this.freshStart = !stored && disk.state === 'missing';
		const { settings, changed } = await this.upgradeSettings(stored);
		this.settings = settings;
		// 1.9.0：每个条目一个稳定 ID，导出靠它对应同一张卡
		const idsAdded = this.identifyWords();
		this.seenWords = seenIn(this.wordLists());
		this.ai = initAi(this.app.secretStorage, this.settings.modelCache);
		setAgyCleanup(this.settings.agyCleanup !== false);
		// Nothing is written over a file that could not be read just because the plugin started.
		if (disk.state === 'unreadable') this.unread = settingsAsText(this.settings);
		else if (changed || idsAdded > 0) await this.saveSettings();
	}

	/** Settings as saved by any earlier version (null: none), brought to what this version uses. `changed`: worth saving. */
	private async upgradeSettings(stored: object | null): Promise<{ settings: PolyglotHelperSettings; changed: boolean }> {
		const settings = Object.assign(freshDefaultSettings(), stored);
		// Entries explained in Chinese before the choice existed; a new install follows the interface language, and
		// says so in its first save, or the next start would read it as settings from before 1.14.
		settings.entryLanguage = entryLanguageFromSaved(stored) ?? 'auto';

		// 1.10: keys move from the settings into Obsidian's secret storage
		let changed = await this.decryptLegacyKeys(settings);
		if (moveKeysToStorage(settings, this.app.secretStorage)) changed = true;
		bindKeys(settings, this.app.secretStorage);

		// 1.12: AI configurations become rex-ai-kit slots (the OpenRouter host repair of 1.4 is part of it).
		if (migrateAiSettings(settings, this.app.secretStorage)) changed = true;

		// 迁移现有词汇数据到分离的词库
		if (moveVocabItems(settings)) changed = true;
		return { settings, changed };
	}

	async saveSettings() {
		setNoteCssClass(this.settings.noteCssClass);
		await this.writeSettings();
		this.wordsChanged();
	}

	private wordsChanged() {
		this.updateDueStatus();
		this.app.workspace.trigger('polyglot-settings-change');
	}

	/** This device's own copy of the word list (see word-copy.ts). */
	wordCopy: WordCopy | null = null;
	/** The word list as this device last read or wrote it. */
	private seenWords: Seen | null = null;
	/** There was no data.json at the start: a new install, or one the user cleared. */
	private freshStart = false;
	/** data.json was there when last read or written, so finding none is likely a sync tool replacing it. */
	private onDisk = false;
	/** Set while data.json has not been readable since the start: the settings then in use, to tell which were changed since. */
	private unread: Map<string, string | undefined> | null = null;
	/** What was last written over the unreadable file, as text. A file that says anything else came from outside and can still hold more. */
	private wroteOver = '';
	/** A file read late was brought up to this version (its keys moved, for one), which is not in the file yet. */
	private upgradeUnsaved = false;
	/** A save is waiting, because data.json could neither be read nor copied. */
	private held = false;
	/** Until the copy was read it must not be written over. */
	private copyRead = false;
	private copied = '';
	/** The word lists as text after the last merge: what data.json holds unless another device wrote it. */
	private wordsText = '';

	/** Reading, merging and writing data.json happen one at a time. */
	private dataQueue: Promise<unknown> = Promise.resolve();
	private nextWrite: Promise<void> | null = null;
	private inTurn<T>(job: () => Promise<T>): Promise<T> {
		const run = this.dataQueue.then(job);
		this.dataQueue = run.catch(() => undefined);
		return run;
	}

	/** Saves without telling the views. Calls made while another save runs share the next one. */
	writeSettings(): Promise<void> {
		this.nextWrite ??= this.inTurn(async () => {
			this.nextWrite = null;
			const read = await this.readToReplace();
			if (!read) {
				// The words at least are kept in this device's copy, also when Obsidian closes before the file can be read.
				await this.mergeWords(null);
				this.copyWords();
				return;
			}
			const merged = await this.mergeWords(read.state === 'ok' ? await this.catchUp(read.data) : null);
			// A configuration added since the last save gets its key getter too; keys are never written.
			bindKeys(this.settings, this.app.secretStorage);
			if (this.ai) this.settings.modelCache = this.ai.cache.toJSON();
			await this.writeData(this.settings);
			this.held = false;
			this.upgradeUnsaved = false;
			if (merged?.changedHere) this.wordsChanged();
			this.copyWords();
		});
		return this.nextWrite;
	}

	/** Obsidian calls this when a sync tool replaced data.json: take in the other device's words, put back what it lacks. */
	async onExternalSettingsChange() {
		await this.inTurn(async () => {
			const disk = await this.readData();
			if (disk) await this.takeIn(disk);
		});
	}

	/** Once per start: puts back words that are in this device's copy but were dropped from data.json. */
	async recoverWords() {
		await this.inTurn(async () => {
			try {
				this.wordCopy ??= wordCopy(this.app);
				const copy = await this.wordCopy.read();
				this.copyRead = true;
				if (copy && !this.freshStart) {
					const disk = await this.readData();
					if (disk) return await this.takeIn(disk, copy);
					// The file cannot be read: the copy shows the words meanwhile, and nothing is written for it.
					if ((await this.mergeWords(null, copy))?.changedHere) this.wordsChanged();
				}
				this.copyWords();
			} catch (error) {
				this.logger?.error('Reading the copy of the word list failed', error);
			}
		});
	}

	private async takeIn(disk: Partial<PolyglotHelperSettings>, copy?: WordLists) {
		const merged = await this.mergeWords(disk, copy);
		if (!merged) return;
		// Only the words: the other settings in the file are the other device's, and newer.
		if (merged.missingOnDisk) {
			const { en, ja, deleted } = this.wordLists();
			await this.writeData({ ...disk, englishVocabItems: en, japaneseVocabItems: ja, deletedVocab: deleted });
		}
		if (merged.changedHere) this.wordsChanged();
		this.copyWords();
	}

	private async writeData(data: Partial<PolyglotHelperSettings>) {
		if (this.unread) this.wroteOver = JSON.stringify(data);
		await this.saveData(data);
		this.onDisk = true;
	}

	/** data.json as it is now; null when there is none or it cannot be read. */
	private async readData(): Promise<Partial<PolyglotHelperSettings> | null> {
		const read = await readDataFile(() => this.loadData(), this.onDisk);
		if (read.state !== 'ok') return null;
		this.onDisk = true;
		const disk = await this.catchUp(read.data);
		if (this.upgradeUnsaved) void this.writeSettings().catch((error: unknown) => this.logger?.error('Saving the upgraded settings failed', error));
		return disk;
	}

	/** Once a minute: a save that had to wait, or a file that could not be read at the start, gets another try. */
	private async retryData() {
		if (this.held) await this.writeSettings();
		else if (this.unread && !this.wroteOver) await this.onExternalSettingsChange();
	}

	/**
	 * data.json as it is just before it is written over. A file that stays unreadable is copied beside it first, so
	 * nothing in it is lost. Null when even that fails: the file is left alone and the save waits.
	 */
	private async readToReplace(): Promise<Exclude<DiskRead, { state: 'unreadable' }> | null> {
		const read = await readDataFile(() => this.loadData(), this.onDisk);
		if (read.state !== 'unreadable') return read;
		const dir = this.manifest.dir;
		const kept = dir ? await setAside(this.app.vault.adapter, dir, new Date().toISOString().slice(0, 10)) : read;
		if (kept.state === 'unreadable') {
			if (!this.held) new Notice(tr(
				'Polyglot Helper：现在读不出 data.json，刚才的改动还没存进去。只要 Obsidian 开着，改动就还在，每分钟会再试一次。',
				'Polyglot Helper: data.json cannot be read right now, so your change is not saved yet. It is kept while Obsidian stays open, and saving is tried again every minute.',
			), 0);
			this.held = true;
			return null;
		}
		if (kept.state !== 'aside') return kept;
		if (kept.backup) new Notice(tr(
			`Polyglot Helper：data.json 已损坏。原文件另存为 ${kept.backup}，并保存了这台设备上的设置和词表。`,
			`Polyglot Helper: data.json was damaged. A copy is in ${kept.backup}, and the settings and words on this device were saved.`,
		), 0);
		return { state: 'missing' };
	}

	/**
	 * The file could not be read at the start and now it can: its settings are taken over, except those changed here since.
	 * Returns the file as this version uses it; its words are merged by the caller.
	 */
	private async catchUp(disk: object): Promise<Partial<PolyglotHelperSettings>> {
		if (!this.unread || JSON.stringify(disk) === this.wroteOver) return disk;
		const { settings: theirs, changed } = await this.upgradeSettings(disk);
		if (changed) this.upgradeUnsaved = true;
		const start = this.unread;
		this.unread = null;
		const now = settingsAsText(this.settings);
		const history = this.settings.queryHistory;
		const mine = this.settings as unknown as Record<string, unknown>;
		for (const [key, value] of Object.entries(theirs)) if (!WORD_FIELDS.has(key) && now.get(key) === start.get(key)) mine[key] = value;
		// A lookup or a new word made meanwhile adds to what the file holds, it does not replace it.
		if (this.settings.queryHistory === history) {
			const here = new Set(history.map((item) => JSON.stringify(item)));
			this.settings.queryHistory = [...history, ...theirs.queryHistory.filter((item) => !here.has(JSON.stringify(item)))].slice(0, 50);
		}
		this.settings.learningStats = theirs.learningStats;
		// Merging the words adds the file's to this number.
		const { en, ja } = this.wordLists();
		if (theirs.learningStats) theirs.learningStats.totalWords = Object.keys(en).length + Object.keys(ja).length;
		setNoteCssClass(this.settings.noteCssClass);
		setAgyCleanup(this.settings.agyCleanup !== false);
		this.wordsChanged();
		return theirs;
	}

	/** The live word lists. */
	private wordLists(): WordLists {
		return { en: this.settings.englishVocabItems, ja: this.settings.japaneseVocabItems, deleted: this.settings.deletedVocab ?? {} };
	}

	private identifyWords(): number {
		this.settings.englishVocabItems ??= {};
		this.settings.japaneseVocabItems ??= {};
		return ensureIds(this.settings.englishVocabItems, 'en') + ensureIds(this.settings.japaneseVocabItems, 'ja');
	}

	/** Merges the words in data.json (and in this device's copy) into the live list. Null: left alone, for want of a backup. */
	private async mergeWords(disk: Partial<PolyglotHelperSettings> | null, copy?: WordLists): Promise<{ changedHere: boolean; missingOnDisk: boolean } | null> {
		const theirs: WordLists = { en: { ...disk?.englishVocabItems }, ja: { ...disk?.japaneseVocabItems }, deleted: { ...disk?.deletedVocab } };
		// The first time deletions are recorded, the list as it was is kept beside data.json.
		if (disk && !disk.deletedVocab && !this.settings.deletedVocab && Object.keys(theirs.en).length + Object.keys(theirs.ja).length) {
			try {
				await this.backUpWords('word-list-before-sync', theirs);
			} catch (error) {
				this.logger?.error('No backup of the word list, so it is saved without merging', error);
				return null;
			}
		}
		this.settings.deletedVocab ??= {};
		ensureIds(theirs.en, 'en');
		ensureIds(theirs.ja, 'ja');

		// From here to the end nothing waits, so no change made meanwhile is missed.
		const now = Date.now();
		this.identifyWords();
		const live = this.wordLists();
		if (this.seenWords) noteChanges(live, this.seenWords, now);
		// Usually nobody else wrote the file since: then there is nothing to merge, only to save.
		const known = this.wordsText;
		if (!copy && known && known === JSON.stringify(theirs)) {
			this.wordsText = JSON.stringify(live);
			return { changedHere: false, missingOnDisk: this.wordsText !== known };
		}
		const before = Object.keys(live.en).length + Object.keys(live.ja).length;
		let merged = mergeWordLists(live, theirs, now);
		if (copy) merged = mergeWordLists(merged, copy, now, 'mine');
		const changedHere = !sameLists(live, merged, now);
		if (changedHere) {
			const moved = applyLists(live, merged);
			for (const group of this.settings.phraseGroups?.groups ?? []) group.keys = group.keys.map((key) => moved.get(key) ?? key);
			const stats = this.settings.learningStats;
			if (stats) stats.totalWords = Math.max(0, (stats.totalWords || 0) + Object.keys(live.en).length + Object.keys(live.ja).length - before);
		}
		if (changedHere || !this.seenWords) this.seenWords = seenIn(live);
		this.wordsText = JSON.stringify(live);
		return { changedHere, missingOnDisk: !sameLists(live, theirs, now) };
	}

	private copyWords() {
		if (!this.wordCopy || !this.copyRead) return;
		const text = this.wordsText || JSON.stringify(this.wordLists());
		if (text === this.copied) return;
		this.copied = text;
		void this.wordCopy.write(text).catch((error: unknown) => {
			this.copied = '';
			this.logger?.error('Writing the copy of the word list failed', error);
		});
	}

	/** Writes the word lists to a new file in the plugin folder and returns its path; throws when it cannot. */
	private async backUpWords(name: string, lists: WordLists): Promise<string> {
		const dir = this.manifest.dir;
		if (!dir) throw new Error(tr('找不到插件文件夹，没法备份。', 'No plugin folder to write a backup to.'));
		const { adapter } = this.app.vault;
		const path = await freeBackupPath(dir, new Date().toISOString().slice(0, 10), (file) => adapter.exists(file), name);
		await adapter.write(path, JSON.stringify({ englishVocabItems: lists.en, japaneseVocabItems: lists.ja }, null, 2));
		return path;
	}

	/** Words an earlier version put off for longer than the intervals say, and how many would be due at once. */
	lateReviews(): { total: number; due: number } {
		const late = this.learningTracker.findLateReviews();
		return { total: late.length, due: late.filter(({ at }) => at <= Date.now()).length };
	}

	/** Brings those words forward (settings page, button only). The word list is backed up first; without a backup nothing changes. */
	async moveLateReviews(): Promise<{ moved: number; backup: string }> {
		const backup = await this.backUpWords('word-list-before-reschedule', this.wordLists());
		const late = this.learningTracker.findLateReviews();
		for (const { item, at } of late) item.nextReview = at;
		await this.saveSettings();
		return { moved: late.length, backup };
	}

	private dueStatusEl: HTMLElement | null = null;
	/** The sentence the last looked-up word sat in, so the word card can lead with it. Never saved. */
	lookupContext: { word: string; sentence: string } | null = null;

	/** 状态栏的“待复习 N”：复习、加词都会经过 saveSettings，所以在那里刷新；另每 10 分钟刷新一次以跟上到期时间。 */
	private setupDueStatus() {
		this.dueStatusEl = this.addStatusBarItem();
		this.dueStatusEl.addClass('polyglot-due-status', 'mod-clickable');
		this.dueStatusEl.setAttr('aria-label', tr('打开 Polyglot 复习', 'Open Polyglot review'));
		this.dueStatusEl.setAttr('data-tooltip-position', 'top');
		this.registerDomEvent(this.dueStatusEl, 'click', () => void this.activateReviewView());
		this.registerInterval(window.setInterval(() => this.updateDueStatus(), 10 * 60 * 1000));
		// Counting due words walks the whole list; do it after the workspace is drawn.
		this.app.workspace.onLayoutReady(() => this.updateDueStatus());
	}

	private updateDueStatus() {
		const el = this.dueStatusEl;
		if (!el || !this.learningTracker) return;
		const due = this.learningTracker.getDueCounts().total;
		const visible = this.settings.showDueInStatusBar !== false && this.settings.enableLearningTracker && due > 0;
		el.toggle(visible);
		if (visible) el.setText(tr(`待复习 ${due}`, `${due} to review`));
	}

	/** 把英语、日语词库导出成 Spaced Repetition 闪卡笔记或 Anki 导入文本。 */
	async exportVocabulary(format: 'flashcards' | 'anki') {
		const cards = collectCards(this.settings.englishVocabItems || {}, this.settings.japaneseVocabItems || {});
		if (cards.length === 0) {
			new Notice(tr('词库是空的，先查几个词再导出', 'The word list is empty; look up a few words first'));
			return;
		}
		const folder = normalizePath(this.settings.vocabExportFolder?.trim() || 'Polyglot');
		const path = normalizePath(`${folder}/${format === 'flashcards' ? '词库闪卡.md' : '词库-Anki.txt'}`);
		const { vault } = this.app;
		if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
		const existing = vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) {
			// Only a file this export wrote is written over without asking.
			if (!isOwnExport(format, await vault.read(existing))) {
				const replace = await confirmAction(
					this.app,
					tr(
						`${path} 已经存在，而且不是从词库导出的。替换后，里面现在的内容就没有了。\n想留着它，请先取消，改掉它的名字，或者在设置里换一个导出文件夹。`,
						`${path} already exists and was not exported from the word list. Replacing it removes what is in it now.\nTo keep it, cancel, then rename it or choose another export folder in settings.`,
					),
					tr('替换', 'Replace'),
				);
				if (!replace) return;
			}
			await vault.process(existing, previous => format === 'flashcards' ? toFlashcardNote(cards, previous) : toAnkiText(cards, vault.getName()));
		} else {
			await vault.create(path, format === 'flashcards' ? toFlashcardNote(cards) : toAnkiText(cards, vault.getName()));
		}
		new Notice(tr(`已导出 ${cards.length} 张卡片到 ${path}`, `Exported ${cards.length} cards to ${path}`));
		if (format === 'flashcards') {
			const file = vault.getAbstractFileByPath(path);
			if (file instanceof TFile) await this.app.workspace.getLeaf(false).openFile(file);
		}
	}

	/** 通过 AnkiConnect 把词库直接送进 Anki：已有的卡按稳定 ID 更新，只新增没有的。 */
	sendToAnki(): Promise<void> {
		// Two runs at once would each find the same cards missing and add them twice.
		this.sending ??= this.sendCardsToAnki().finally(() => { this.sending = null; });
		return this.sending;
	}
	private sending: Promise<void> | null = null;

	private async sendCardsToAnki() {
		const cards = collectCards(this.settings.englishVocabItems || {}, this.settings.japaneseVocabItems || {});
		if (cards.length === 0) {
			new Notice(tr('词库是空的，先查几个词再发送', 'The word list is empty; look up a few words first'));
			return;
		}
		const url = this.settings.ankiConnectUrl?.trim() || 'http://127.0.0.1:8765';
		const deck = this.settings.ankiDeck?.trim() || 'Polyglot';
		const invoke = ankiConnectInvoke(async (body) => (await requestUrl({ url, method: 'POST', contentType: 'application/json', body, throw: true })).json as unknown);
		const working = new Notice(tr('正在发送到 Anki…', 'Sending to Anki…'), 0);
		try {
			const { added, updated, unchanged } = await syncToAnki(invoke, cards, deck, this.app.vault.getName());
			working.hide();
			new Notice(tr(
				`已发送到 Anki 牌组“${deck}”：新增 ${added}，更新 ${updated}，没变 ${unchanged}`,
				`Sent to the Anki deck "${deck}": ${added} added, ${updated} updated, ${unchanged} unchanged`,
			));
		} catch (error) {
			working.hide();
			const message = errorMessage(error);
			const unreachable = /ECONNREFUSED|ERR_CONNECTION|net::|Failed to fetch|Not an AnkiConnect reply|status 40[0-9]|status 50[0-9]/i.test(message);
			new Notice(unreachable
				? tr('连不上 Anki。先打开 Anki，并装好 AnkiConnect 插件（代码 2055492159），再发一次。用不了的话，可以用“导出词库为 Anki 导入文件”。',
					'Could not reach Anki. Open Anki with the AnkiConnect add-on installed (code 2055492159) and send again, or use "Export word list as an Anki import file".')
				: tr(`Anki 没有收下：${message}`, `Anki did not accept the cards: ${message}`), 12000);
			this.logger.error('Send to Anki failed', error);
		}
	}

	/**
	 * Up to 1.9.x keys were encrypted with a device key kept in this device's local storage (before
	 * that, with a fixed one). Decrypt them once so they can move to secret storage; one that cannot
	 * be read is dropped with a notice, as before.
	 */
	private async decryptLegacyKeys(settings: PolyglotHelperSettings): Promise<boolean> {
		type Holder = { target: Record<string, unknown>; field: string };
		const holders: Holder[] = [
			...[...KEY_FIELDS, ...LEGACY_KEY_FIELDS, 'youdaoAppKey'].map((field) => ({ target: settings as unknown as Record<string, unknown>, field })),
			...settings.apiConfigs.map((config) => ({ target: config as unknown as Record<string, unknown>, field: 'apiKey' })),
		];
		const encrypted = holders.flatMap(({ target, field }) => {
			const value = target[field];
			return typeof value === 'string' && value.startsWith('__ENC__:') ? [{ target, field, value }] : [];
		});
		if (!encrypted.length) return false;
		const deviceKeyId = 'polyglot-helper-device-key';
		const deviceKey: unknown = this.app.loadLocalStorage(deviceKeyId);
		const readers = [
			...(typeof deviceKey === 'string' ? [new EncryptedSettings({ namespace: 'polyglot-helper', passphrase: deviceKey })] : []),
			new EncryptedSettings({ namespace: 'polyglot-helper' }),
		];
		let unreadable = false;
		for (const { target, field, value } of encrypted) {
			let plain = '';
			for (const reader of readers) {
				try {
					plain = await reader.decryptValue(value);
					break;
				} catch {
					// try the next key
				}
			}
			if (!plain) unreadable = true;
			target[field] = plain;
		}
		if (unreadable) new Notice(tr('语言助手：本设备读不出已保存的 API 密钥，请在设置中重新选择。', 'Polyglot Helper: this device cannot read the saved API keys. Choose them again in settings.'));
		this.app.saveLocalStorage(deviceKeyId, null);
		return true;
	}

	async resetSettings() {
		this.settings = freshDefaultSettings();
		await this.saveSettings();
	}

	/**
	 * 清理翻译缓存（文本缓存）
	 */
	async clearTranslationCache() {
		if (this.manifest.dir) {
			try {
				// 清理主缓存目录
				const cacheDir = `${this.manifest.dir}/.cache`;
				const cacheExists = await this.app.vault.adapter.exists(cacheDir);
				if (cacheExists) {
					await this.app.vault.adapter.rmdir(cacheDir, true);
					this.logger.info(`翻译缓存目录已清理: ${cacheDir}`);
				}

				// 清理旧的voice-cache目录（如果存在）
				const voiceCacheDir = `${this.manifest.dir}/voice-cache`;
				const voiceCacheExists = await this.app.vault.adapter.exists(voiceCacheDir);
				if (voiceCacheExists) {
					await this.app.vault.adapter.rmdir(voiceCacheDir, true);
					this.logger.info(`旧语音缓存目录已清理: ${voiceCacheDir}`);
				}

				// 清理根目录下的voice-cache（如果存在）
				// A voice-cache folder in the vault may hold your own files: only the plugin's audio goes, to the trash.
				const rootVoiceCacheDir = "voice-cache";
				if (await this.app.vault.adapter.exists(rootVoiceCacheDir)) {
					const moved = await this.trashPluginAudio(rootVoiceCacheDir);
					this.logger.info(`根目录语音缓存已清理: ${rootVoiceCacheDir} (${moved})`);
				}

				// 清理性能优化器的内存缓存
				this.performanceOptimizer.clearCache();
				this.logger.info('翻译缓存已清理');
				new Notice(tr("翻译缓存已清理", "Translation cache cleared"));
			} catch (error) {
				this.logger.error('清理翻译缓存失败', error);
				new Notice(tr("清理翻译缓存失败", "Could not clear the translation cache"));
			}
		}
	}

	/** Moves the plugin's own audio files (name_hash.mp3) under a folder to the trash; returns how many. */
	async trashPluginAudio(dir: string): Promise<number> {
		const adapter = this.app.vault.adapter;
		let moved = 0;
		const walk = async (folder: string) => {
			const listing = await adapter.list(folder);
			for (const file of listing.files) {
				if (!isPluginAudioFile(file)) continue;
				if (!(await adapter.trashSystem(file))) await adapter.trashLocal(file);
				moved++;
			}
			for (const sub of listing.folders) await walk(sub);
		};
		await walk(dir);
		return moved;
	}

	/**
	 * 清理音频文件缓存
	 */
	async clearAudioCache() {
		try {
			// 清理内存中的音频缓存
			this.audioCacheManager.clearCache();

			// Only audio files this plugin made (name_hash.mp3) are moved to the trash; folders and anything else in them
			// stay, so an audio folder pointed at a folder of your own never loses your files.
			const audioDir = this.settings.japaneseAudioPath || "Audio/Japanese";
			const dirs = [...new Set([audioDir, "Audio/Japanese", "Polyglot/Audio/Japanese", "40 - Obsidian/附件/Audio/Japanese"])];
			let moved = 0;
			for (const dir of dirs) {
				if (await this.app.vault.adapter.exists(dir)) moved += await this.trashPluginAudio(dir);
			}
			this.logger.info(`音频文件缓存已清理: ${moved}`);

			new Notice(tr("音频缓存已清理", "Audio cache cleared"));
		} catch (error) {
			this.logger.error('清理音频缓存失败', error);
			new Notice(tr("清理音频缓存失败", "Could not clear the audio cache"));
		}
	}

	/**
	 * 清理所有缓存（翻译 + 音频）
	 */
	async clearAllCache() {
		try {
			await this.clearTranslationCache();
			await this.clearAudioCache();
			new Notice(tr("所有缓存已清理", "All caches cleared"));
		} catch (error) {
			this.logger.error('清理所有缓存失败', error);
			new Notice(tr("清理缓存失败", "Could not clear the cache"));
		}
	}

	// 保持向后兼容
	async clearCache() {
		await this.clearAllCache();
	}

	/**
	 * 获取缓存统计信息
	 */
	getCacheStats() {
		return {
			fileCache: this.getFileCacheStats(),
			memoryCache: this.performanceOptimizer.getCacheStats(),
			audioCache: this.audioCacheManager.getCacheStats()
		};
	}

	/**
	 * 获取文件缓存统计
	 */
	async getFileCacheStats(): Promise<{ size: number; files: number }> {
		if (!this.manifest.dir) {
			return { size: 0, files: 0 };
		}

		const cacheDir = `${this.manifest.dir}/.cache`;
		try {
			const files = await this.app.vault.adapter.list(cacheDir);
			let totalSize = 0;
			let fileCount = 0;

			for (const file of files.files) {
				try {
					const stat = await this.app.vault.adapter.stat(file);
					if (stat) {
						totalSize += stat.size;
						fileCount++;
					}
				} catch {
					// 忽略单个文件的错误
				}
			}

			return { size: totalSize, files: fileCount };
		} catch {
			return { size: 0, files: 0 };
		}
	}

	/**
	 * 清理过期缓存
	 */
	async clearExpiredCache(maxAgeHours: number = 24): Promise<void> {
		if (!this.manifest.dir) return;

		const cacheDir = `${this.manifest.dir}/.cache`;
		const cutoffTime = Date.now() - (maxAgeHours * 60 * 60 * 1000);
		let deletedCount = 0;

		try {
			const files = await this.app.vault.adapter.list(cacheDir);

			for (const file of files.files) {
				try {
					const stat = await this.app.vault.adapter.stat(file);
					if (stat && stat.mtime < cutoffTime) {
						await this.app.vault.adapter.remove(file);
						deletedCount++;
					}
				} catch {
					// 忽略单个文件的错误
				}
			}

			new Notice(tr(`已清理 ${deletedCount} 个过期缓存文件`, `Removed ${deletedCount} expired cache files`));
		} catch {
			new Notice(tr("清理过期缓存失败", "Could not remove expired cache files"));
		}
	}

	/** “添加到词汇库”命令：选中的词进正式词表，复习时能练到。有假名或汉字进日语表，其余进英语表。 */
	async addLookedUpWord(word: string, translation: string): Promise<void> {
		this.settings.enableLearningTracker = true;
		if (/[\u3040-\u30ff\u3400-\u9fff]/.test(word)) await this.learningTracker.addJapaneseVocabularyItem(word, word, '', translation);
		else await this.learningTracker.addEnglishVocabularyItem(word, translation);
		this.app.workspace.trigger('polyglot-settings-change');
	}

	// Keep the name check and write together so overlapping imports never own the same backup.
	private llBackupWrite = Promise.resolve();

	// A pending backup can be the only recovery copy of a saved import. Only a rollback
	// witnessed in this session is known not to have changed the live word list.
	private llRolledBack = new Set<string>();

	/**
	 * Merges words read from Language Learner into the word list (settings page, button only; never runs
	 * by itself). With nothing to import, nothing is written. Otherwise the word list is backed up to the
	 * plugin folder first, with a record of what the import added and changed for undo; Language Learner's
	 * data is only read.
	 */
	async importLanguageLearnerWords(words: LlWord[], options: LlImportOptions = {}): Promise<LlImportResult & { pendingBackup?: string }> {
		let backupPath = '';
		// Only a saved import gets a name recognized by "Undo last import".
		const pending = (path: string) => path.replace(/\.json$/, '-pending.json');
		const dropBackup = async () => { if (backupPath) await this.app.vault.adapter.remove(pending(backupPath)).catch(() => undefined); backupPath = ''; };
		const result = await applyLlImport(words, this.settings.englishVocabItems, this.settings.japaneseVocabItems, async (backup) => {
			const dir = this.manifest.dir;
			if (!dir) return;
			const adapter = this.app.vault.adapter;
			const write = this.llBackupWrite.then(async () => {
				const date = new Date().toISOString().slice(0, 10);
				const prefix = `${dir}/${LL_BACKUP_PREFIX}${date}`;
				// A cancelled import can leave a gap. Pending and finished imports both reserve their number.
				let next = 1;
				for (const file of (await adapter.list(dir)).files) {
					if (!file.startsWith(prefix)) continue;
					const match = file.slice(prefix.length).match(/^(?:-(\d+))?(?:-pending)?\.json$/);
					if (match) next = Math.max(next, Number(match[1] ?? 1) + 1);
				}
				const path = next === 1 ? `${prefix}.json` : `${prefix}-${next}.json`;
				await adapter.write(pending(path), JSON.stringify(backup, null, 2));
				backupPath = path;
			});
			this.llBackupWrite = write.catch(() => undefined);
			await write;
		}, Date.now(), options).catch(async (error: unknown) => { await dropBackup(); throw error; });
		if (!llIncoming(result) || !result.backup) return result;
		const counted = result.added + result.senses;
		this.settings.learningStats.totalWords += counted;
		try {
			await this.saveSettings();
		} catch (error: unknown) {
			// Another save may already have persisted the import. Keep its backup outside the undo list.
			const undone = undoLlImport(result.backup, this.settings.englishVocabItems, this.settings.japaneseVocabItems);
			this.settings.learningStats.totalWords = Math.max(0, this.settings.learningStats.totalWords - Math.min(counted, undone.removed));
			if (!backupPath) throw error;
			const reason = error && typeof error === 'object' && 'message' in error ? error.message : error;
			const path = pending(backupPath);
			this.llRolledBack.add(path);
			throw new Error(`${errorMessage(reason)}\n${tr(`备份在 ${path}`, `Backup: ${path}`)}`);
		}
		if (backupPath) {
			try {
				await this.app.vault.adapter.rename(pending(backupPath), backupPath);
			} catch {
				return { ...result, pendingBackup: pending(backupPath) };
			}
		}
		return result;
	}

	/** The newest Language Learner import backup that can still be undone, or null. */
	async lastLanguageLearnerImport(): Promise<{ path: string; backup: LlBackup & { imported: LlImportResult['touched'] } } | null> {
		const dir = this.manifest.dir;
		if (!dir) return null;
		const adapter = this.app.vault.adapter;
		try {
			if (!(await adapter.exists(dir))) return null;
			// A newer pending file blocks undo of an older batch, even after a restart, unless its words never got into the list.
			const paths = (await adapter.list(dir)).files.filter(path => !this.llRolledBack.has(path));
			const files = sortLlBackups(paths, true);
			for (const path of files.reverse()) {
				const backup = JSON.parse(await adapter.read(path)) as LlBackup;
				if (!path.endsWith('-pending.json')) return llBackupUndoable(backup) ? { path, backup } : null;
				if (llImportLanded(backup, this.settings.englishVocabItems, this.settings.japaneseVocabItems)) return null;
			}
			return null;
		} catch {
			return null;
		}
	}

	/** Undoes the last Language Learner import from its backup; the backup is kept and marked as undone. */
	async undoLanguageLearnerImport(path: string, backup: LlBackup): Promise<{ removed: number; restored: number } | null> {
		// Another import may have finished while the confirmation was open.
		if ((await this.lastLanguageLearnerImport())?.path !== path) return null;
		const undone = undoLlImport(backup, this.settings.englishVocabItems, this.settings.japaneseVocabItems);
		this.settings.learningStats.totalWords = Math.max(0, this.settings.learningStats.totalWords - undone.removed);
		await this.saveSettings();
		await this.app.vault.adapter.write(path, JSON.stringify({ ...backup, undoneAt: Date.now() }, null, 2));
		return undone;
	}

	/**
	 * 旧版“词汇库”存在 simpleVocabulary 里，复习看不到；启动时搬进正式词表。收藏、添加日期、复习次数照搬，
	 * 和正式词表释义不同的词另存一个义项。清空前把旧表原样备份到插件文件夹，搬完只保存一次，也不改学习追踪开关。
	 */
	private async moveOldSimpleVocabulary(): Promise<void> {
		const old = this.settings.simpleVocabulary;
		if (!old || !Object.keys(old).length) return;
		// No plugin folder, no backup: leave the old list where it is rather than move it without one.
		const dir = this.manifest.dir;
		if (!dir) return;
		const adapter = this.app.vault.adapter;
		const backup = await freeBackupPath(dir, new Date().toISOString().slice(0, 10), (path) => adapter.exists(path));
		await adapter.write(backup, JSON.stringify(old, null, 2));
		const count = () => Object.keys(this.settings.englishVocabItems).length + Object.keys(this.settings.japaneseVocabItems).length;
		const entriesBefore = count();
		const moved = moveOldVocabulary(old, this.settings.englishVocabItems, this.settings.japaneseVocabItems);
		// The statistics count the cards that are new now, as adding a word by hand does.
		this.settings.learningStats.totalWords += Math.max(0, count() - entriesBefore);
		this.settings.simpleVocabulary = {};
		await this.saveSettings();
		new Notice(
			tr(
				`旧词汇库的 ${moved.moved} 个词已搬进说法本${moved.extraMeanings ? `，其中 ${moved.extraMeanings} 个和已有释义不同，另存为第二个义项` : ''}。原表备份在插件文件夹。`,
				`Moved ${moved.moved} words from the old word list into the phrasebook${moved.extraMeanings ? `; ${moved.extraMeanings} with a different meaning were kept as a second meaning` : ''}. A backup of the old list is in the plugin folder.`,
			),
			10000,
		);
	}
}

/** Puts a word list back to a saved copy, keeping the same object (the settings page holds it). */

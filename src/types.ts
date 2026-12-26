export interface EnglishSections {
    definitions: boolean;
    example: boolean;
    usage: boolean;
    etymology: boolean;
    medical: boolean;
    slang: boolean;
    tatoeba: boolean;
    idioms: boolean;
}

export interface JapaneseSections {
    vocabAnalysis: boolean;
    relatedVocab: boolean;
    sentences: boolean;
    exercise: boolean;
    jisho: boolean;
}

/** One named AI configuration. The key stays in Obsidian's Keychain; the slot holds only its name. */
export interface ApiConfig {
    name: string;
    enabled: boolean;
    ai: import('./vendor/rex-ai-kit/index').AiSlot & { grantExpiry?: string };
}

export interface PolyglotHelperSettings {
    debugMode?: boolean;
    voiceSynthesis?: { rate?: number; voice?: string };
	// General Settings
	outputDestination: 'replace' | 'appendCurrent' | 'newFile' | 'sidebar' | 'fixedFile';
	newFileLocation: string;
	fixedOutputFile: string;

	// 语言特定路径设置（仅用于固定文件和新文件模式）
	japaneseOutputSettings: {
		newFileLocation: string;
		fixedOutputFile: string;
	};
	englishOutputSettings: {
		newFileLocation: string;
		fixedOutputFile: string;
	};
	quickTranslationOutputSettings: {
		newFileLocation: string;
		fixedOutputFile: string;
	};

	// 快速翻译选项
	quickTranslationOptions?: {
		showRomaji: boolean; // 在日语快速翻译结果中标注罗马音
		playAudio: boolean; // 是否播放音频
		outputDestination: 'replace' | 'appendCurrent' | 'newFile' | 'sidebar' | 'fixedFile'; // 快速翻译的专属输出位置
	};

	queryHistory: HistoryItem[];
	forceRefresh: boolean;

	// UI Settings
	autoAddToVocab?: boolean;
	reviewReminder?: boolean;
	theme?: 'auto' | 'light' | 'dark';
	lastSelectedMode?: 'japanese' | 'english' | 'quick_to_japanese' | 'quick_english'; // 记住上次选择的模式
	wordSelectionMode?: boolean; // 选词模式：开启后鼠标选择的词汇直接加入文本框
	showDueInStatusBar?: boolean; // 状态栏显示待复习数，点一下进复习
	vocabExportFolder?: string; // 词库导出（闪卡笔记、Anki 文本）所在文件夹
	serifNumbers?: boolean; // 复习卡上的“到期”数字用 Didot 斜体，默认开
	reviewCardFace?: 'word' | 'sentence'; // 复习卡正面：单词（默认，和旧版一样）或读到它的原句
	noteCssClass?: string; // 写进插件新建笔记（词条文件、固定记录文件）的 cssclasses，留空不加
	highlightSavedWords?: boolean; // 阅读视图里给词库里的词加下划线，悬停看释义
	/** Language of full entries: follows the interface (auto), or always Chinese / English. A data.json from before 1.14 loads as 'zh'. */
	entryLanguage?: 'auto' | 'zh' | 'en';
	highlightSplitPhrases?: boolean; // 带 sb／sth／〜 的条目，拆开出现在同一句里也标出；默认关
	ankiDeck?: string; // “发送到 Anki”放进的牌组
	ankiConnectUrl?: string; // AnkiConnect 地址，默认 http://127.0.0.1:8765
	pickTarget?: 'ja' | 'en'; // “从笔记学说法”默认翻成哪种语言
	pickConfig?: string; // “从笔记学说法”用哪套 AI；留空跟随日语／英语分析
	pickConsent?: boolean; // 第一次运行时已经同意把笔记发给 AI 服务
	pickConsentFor?: string[]; // 已经同意发给哪些服务（服务商加服务器地址）；不在里面的先问
	pickConsentAgy?: boolean; // 用本机 Antigravity 时，已经知道它会存对话
	agyCleanup?: boolean; // 用完删除 agy 对话记录，留空当作开
	phrasebookMode?: 'shelf' | 'tide' | 'topics'; // 说法本上次用的看法
	phraseGroups?: { at: number; groups: { name: string; keys: string[] }[] }; // 说法本“分类”：AI 分好的组（条目键），只在用户点“分组”时更新

	// Audio Settings
	enableTTS?: boolean;
	audioQuality?: 'standard' | 'high' | 'premium';
	speechRate?: number;
	audioStoragePath?: string;
	enableAudioCache?: boolean;
	autoPlayAudio?: boolean;

	// API配置管理
	apiConfigs: ApiConfig[];

	// 功能API选择器
	apiSelectors: {
		quickTranslation: string; // 快速翻译使用的API配置名称
		englishAnalysis: string;  // 英语分析使用的API配置名称
		japaneseAnalysis: string; // 日语分析使用的API配置名称
	};

	/** Names in Obsidian's secret storage of the keys below. Each key field is read from there when used and never saved. */
	keySecrets?: Partial<Record<import('./secrets').KeyField, string>>;

	/** Model lists fetched by Check or Refresh, so opening the settings needs no request. */
	modelCache?: import('./vendor/rex-ai-kit/index').ModelCacheData;

	readonly mwThesaurusKey?: string;
	readonly mwMedicalKey?: string;
	englishSections: EnglishSections;
	japaneseSections: JapaneseSections;

	// TTS Engine for Japanese
	ttsEngine: 'openai' | 'youdao' | 'gemini';
	
	// OpenAI TTS Settings
	readonly openaiTtsApiKey?: string;
	openaiTtsBaseUrl?: string;
	openaiTtsModel?: string;
	openaiTtsVoice?: string;
	openaiTtsSpeed?: number;

	// Youdao TTS Settings
	youdaoAppKey?: string;
	readonly youdaoAppSecret?: string;

	// Gemini TTS Settings
	readonly geminiTtsApiKey?: string;
	geminiTtsBaseUrl?: string;
	geminiTtsModel?: string;
	geminiTtsVoice?: string;
	geminiTtsSpeed?: number;

	// Japanese Processor Settings
	japaneseAudioPath: string;
	autoSaveAudio: boolean;
	forceRefreshAudio: boolean;
	disableJapaneseVoiceDuringAnalysis: boolean;

	// 学习进度追踪设置
	enableLearningTracker: boolean;
	learningStats: LearningStats;

	// 分离的词库
	japaneseVocabItems: Record<string, JapaneseVocabularyItem>;
	englishVocabItems: Record<string, EnglishVocabularyItem>;
	/** 删掉的词：条目 id → 删除时间。多台设备合并词表时，靠它分清“那边删了”和“那边没见过”。 */
	deletedVocab?: Record<string, number>;
	vocabItems: Record<string, VocabularyItem>; // 保留兼容性
	/** The old vocabItems were copied into the two word lists; not copied again. */
	vocabItemsMoved?: boolean;
	
	// 简化的词汇库（新的简化系统）
	simpleVocabulary?: Record<string, SimpleVocabularyItem>;

	dailyGoal: number;
	reviewIntervals: number[];

	// 云同步设置
	cloudSync: {
		enabled: boolean;
		endpoint: string;
		autoSync: boolean;
		syncInterval: number; // 分钟
		lastSync: number;
	};

	// 语音识别和学习计划功能已移除
}

export interface DictionaryInfo {
	phonetics: string;
	meanings: string[];
	examples: string[];
	synonyms: string[];
	antonyms: string[];
}

export interface UrbanDictionaryInfo {
	slang_meaning: string;
	slang_example: string;
	tags: string[];
}

export interface MerriamWebsterInfo {
	medical_definitions?: string[];
	definitions?: string[];
	partOfSpeech?: string;
	synonyms?: string[];
	antonyms?: string[];
}

export interface EtymologyInfo {
	etymology: string;
}

export interface IdiomsInfo {
	idioms: string[];
}

export interface LlmInfo {
	definitions?: { en: string; cn: string }[];
	example_sentence?: { en: string; cn: string };
	etymology?: { en: string; cn: string };
	context_usage?: { en: string; cn: string };
	related_idioms?: { en: string; cn: string }[];
}

export interface HistoryItem {
	query: string;
	type: 'english' | 'japanese' | 'quick_english' | 'quick_to_japanese';
	timestamp?: number;
	sections: EnglishSections | JapaneseSections | Record<string, never>;
	translation?: string; // 用于存储翻译结果
	romaji?: string; // 快速日语翻译的罗马音（可选）
	/** The language a full entry was explained in; missing on items from before 1.14, which were Chinese. */
	entryLanguage?: 'zh' | 'en';
	outputLocation?: {
		destination: 'replace' | 'appendCurrent' | 'newFile' | 'sidebar' | 'fixedFile';
		filePath?: string; // 如果是文件输出，记录文件路径
		fileName?: string; // 如果是新文件，记录文件名
		heading?: string; // 保存标题中的词语部分，用于精确定位
	};
}

// 学习进度追踪相关接口
export interface LearningStats {
	dailyStats: Record<string, DailyRecord>;
	totalWords: number;
	totalReviews: number;
	streakDays: number;
	lastStudyDate: string;
}

export interface DailyRecord {
	date: string;
	newWords: number;
	reviewedWords: number;
	correctCount: number;
	incorrectCount: number;
}

export interface VocabularyItem {
	word: string;
	translation: string;
	notes?: string;
	examples?: string[];
	tags?: string[];
	createdAt: number;
	lastReviewed?: number;
	nextReview?: number;
	reviewCount: number;
	difficulty: number; // 0-4, 0最简单，4最难
	reviewHistory: ReviewRecord[];
	phonetics?: string;
	partOfSpeech?: string;
	masteryLevel?: number;
	addedAt?: number;
}

export interface ReviewRecord {
	timestamp: number;
	performance: number; // 0-5, 0表示不认识，5表示非常熟悉
	timeSpent?: number; // 毫秒
}

// 日语词汇项 - 标题使用原文（中文），日文作为复习单词
export interface JapaneseVocabularyItem {
	id?: string; // 稳定 ID，导出时用来对应同一张卡
	originalText: string; // 原文（中文）- 用作标题
	japaneseText: string; // 日文 - 用作复习单词
	reading?: string; // 读音
	translation: string; // 翻译
	notes?: string;
	examples?: string[];
	tags?: string[];
	createdAt: number;
	reviewCount: number;
	difficulty: number; // 0-4, 0 = mastered
	reviewHistory: ReviewRecord[];
	lastReviewed?: number;
	nextReview?: number;
	isFavorite?: boolean;
	/** 文字（释义、拼写、备注、收藏……）上次在哪台设备上改过的时间；复习不算。多台设备合并时取较新的。 */
	changedAt?: number;
	/** 从别的插件导入时那边的释义；用户改了释义后再导入，仍能认出是同一条。 */
	importedMeaning?: string;
	/** 'produce'：反向卡（看中文，说外语）。没有这个字段的是普通的认读卡。 */
	direction?: 'produce';
	/** 反向卡：AI 给的一句“为什么值得学”。 */
	why?: string;
	/** 反向卡：0–2 个同样地道的别的说法，翻面时一起给。 */
	alts?: string[];
}

// 英语词汇项
export interface EnglishVocabularyItem {
	id?: string; // 稳定 ID，导出时用来对应同一张卡
	word: string; // 英文单词
	translation: string; // 中文翻译
	phonetics?: string; // 音标
	partOfSpeech?: string; // 词性
	definitions?: string[]; // 定义
	notes?: string;
	examples?: string[];
	tags?: string[];
	createdAt: number;
	reviewCount: number;
	difficulty: number; // 0-4, 0 = mastered
	reviewHistory: ReviewRecord[];
	lastReviewed?: number;
	nextReview?: number;
	isFavorite?: boolean;
	/** 文字（释义、拼写、备注、收藏……）上次在哪台设备上改过的时间；复习不算。多台设备合并时取较新的。 */
	changedAt?: number;
	/** 从别的插件导入时那边的释义；用户改了释义后再导入，仍能认出是同一条。 */
	importedMeaning?: string;
	/** 'produce'：反向卡（看中文，说外语）。没有这个字段的是普通的认读卡。 */
	direction?: 'produce';
	/** 反向卡：AI 给的一句“为什么值得学”。 */
	why?: string;
	/** 反向卡：0–2 个同样地道的别的说法，翻面时一起给。 */
	alts?: string[];
}

// 简化的词汇项（新的简化系统）
export interface SimpleVocabularyItem {
	word: string;
	translation: string;
	notes: string;
	createdAt: number;
	lastReviewed: number;
	reviewCount: number;
	isFavorite: boolean;
}

/**
 * Interface language follows Obsidian: Chinese when Obsidian is set to Chinese (zh, zh-TW),
 * English otherwise. Every string carries both versions where it is written, so no entry can be
 * missing in one language.
 */
let chinese = true;

/** Call once on load with Obsidian's getLanguage(); tests keep the Chinese default. */
export function setInterfaceLanguage(code: string | undefined): void {
	chinese = /^zh\b/i.test(code ?? '');
}

export function isChinese(): boolean {
	return chinese;
}

export function tr(zh: string, en: string): string {
	return chinese ? zh : en;
}

/** The language full entries explain in: the saved choice, or the interface language. */
export function entryLanguage(settings: { entryLanguage?: 'auto' | 'zh' | 'en' }): 'zh' | 'en' {
	if (settings.entryLanguage === 'zh' || settings.entryLanguage === 'en') return settings.entryLanguage;
	return chinese ? 'zh' : 'en';
}

/** Settings saved before the choice existed explained in Chinese; they keep doing so. */
export function entryLanguageFromSaved(stored: unknown): 'auto' | 'zh' | 'en' | undefined {
	if (!stored || typeof stored !== 'object') return undefined;
	const saved = (stored as { entryLanguage?: unknown }).entryLanguage;
	if (saved === 'auto' || saved === 'zh' || saved === 'en') return saved;
	return 'zh';
}

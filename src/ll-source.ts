import type { App } from 'obsidian';
import { LL_PLUGIN_ID, llDatabaseName, llSettingsBroken, llUsesServer, toLlWords, type LlExpressionRow, type LlSentenceRow, type LlWord } from './ll-import';

export type LlReadResult =
	| { found: true; dbName: string; words: LlWord[] }
	| { found: false; dbName: string; reason: 'no-database' | 'no-indexeddb' | 'unreadable' | 'server' };

/**
 * Reads Language Learner's word list read-only. Its data lives in IndexedDB of the Obsidian app (shared
 * by every vault on this device), not in the vault. The database is opened only if it already exists,
 * without a version, so it is never created or upgraded; the connection closes right after reading.
 * Language Learner does not need to be enabled or even load.
 */
export async function readLanguageLearner(app: App): Promise<LlReadResult> {
	const dataPath = `${app.vault.configDir}/plugins/${LL_PLUGIN_ID}/data.json`;
	let dataJson: string | null = null;
	try {
		if (await app.vault.adapter.exists(dataPath)) dataJson = await app.vault.adapter.read(dataPath);
	} catch {
		// The settings are there but cannot be read: which database this vault uses is unknown, and another vault's
		// words must not be imported by guessing the default name.
		return { found: false, dbName: llDatabaseName(null), reason: 'unreadable' };
	}
	if (llSettingsBroken(dataJson)) return { found: false, dbName: llDatabaseName(null), reason: 'unreadable' };
	const dbName = llDatabaseName(dataJson);
	// Server mode: the words are on the user's Language Learner server; local rows would be stale or missing.
	if (llUsesServer(dataJson)) return { found: false, dbName, reason: 'server' };
	const idb = activeWindow.indexedDB;
	if (!idb || typeof idb.databases !== 'function') return { found: false, dbName, reason: 'no-indexeddb' };
	const names = (await idb.databases()).map((info) => info.name);
	if (!names.includes(dbName)) return { found: false, dbName, reason: 'no-database' };

	try {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = idb.open(dbName);
			// Only fires for a database that does not exist; never create one under Language Learner's name.
			request.onupgradeneeded = () => request.transaction?.abort();
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error ?? new Error('open failed'));
			request.onblocked = () => reject(new Error('blocked'));
		});
		try {
			if (!db.objectStoreNames.contains('expressions') || !db.objectStoreNames.contains('sentences')) {
				return { found: false, dbName, reason: 'unreadable' };
			}
			const tx = db.transaction(['expressions', 'sentences'], 'readonly');
			const all = <T>(store: string) =>
				new Promise<T[]>((resolve, reject) => {
					const request = tx.objectStore(store).getAll();
					request.onsuccess = () => resolve(request.result as T[]);
					request.onerror = () => reject(request.error ?? new Error('read failed'));
				});
			const [expressions, sentences] = await Promise.all([all<LlExpressionRow>('expressions'), all<LlSentenceRow>('sentences')]);
			return { found: true, dbName, words: toLlWords(expressions, sentences) };
		} finally {
			db.close();
		}
	} catch {
		return { found: false, dbName, reason: 'unreadable' };
	}
}

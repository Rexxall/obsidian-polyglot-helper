import type { App } from 'obsidian';
import type { WordLists } from './word-sync';

/**
 * This device's own copy of the word list, outside the vault so no sync tool replaces it. When two devices were offline
 * and the tool kept only the other one's data.json, the words saved here are put back from it. It is only a safety net:
 * without IndexedDB everything else works the same.
 */
export interface WordCopy {
	read(): Promise<WordLists | null>;
	/** The word lists as JSON text. */
	write(text: string): Promise<void>;
}

const STORE = 'lists';
const VAULT_ID = 'polyglot-helper-word-copy';

export function wordCopy(app: App): WordCopy {
	// Vaults on one device share IndexedDB, so each has a name of its own.
	const name = () => {
		let id: unknown = app.loadLocalStorage(VAULT_ID);
		if (typeof id !== 'string' || !id) {
			id = crypto.randomUUID();
			app.saveLocalStorage(VAULT_ID, id);
		}
		return `polyglot-helper-words-${id as string}`;
	};
	const run = async <T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = window.indexedDB.open(name(), 1);
			request.onupgradeneeded = () => request.result.createObjectStore(STORE);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error ?? new Error('open failed'));
		});
		try {
			return await new Promise<T>((resolve, reject) => {
				const tx = db.transaction(STORE, mode);
				const request = use(tx.objectStore(STORE));
				tx.oncomplete = () => resolve(request.result);
				tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('word copy failed'));
			});
		} finally {
			db.close();
		}
	};
	return {
		read: async () => {
			const text = await run('readonly', (store) => store.get('words') as IDBRequest<string | undefined>);
			return text ? (JSON.parse(text) as WordLists) : null;
		},
		write: async (text) => { await run('readwrite', (store) => store.put(text, 'words')); },
	};
}

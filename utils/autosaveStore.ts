/**
 * Autosave: keeps the latest project (the same .tileproject zip as "Save Project") in the
 * browser's own storage (IndexedDB), so a page refresh or a crash never loses your work.
 * Nothing leaves your PC.
 */
const DB_NAME = 'nectar-injector';
const STORE = 'autosave';
const KEY = 'latest';

export interface AutosaveRecord {
    blob: Blob;
    name: string;
    savedAt: number;
    tileCount: number;
    layerCount: number;
}

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB not available'));
            return;
        }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

export async function writeAutosave(record: AutosaveRecord): Promise<void> {
    const db = await openDb();
    try {
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(record, KEY);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        });
    } finally {
        db.close();
    }
}

export async function readAutosave(): Promise<AutosaveRecord | null> {
    try {
        const db = await openDb();
        try {
            return await new Promise<AutosaveRecord | null>((resolve, reject) => {
                const tx = db.transaction(STORE, 'readonly');
                const req = tx.objectStore(STORE).get(KEY);
                req.onsuccess = () => resolve((req.result as AutosaveRecord) || null);
                req.onerror = () => reject(req.error);
            });
        } finally {
            db.close();
        }
    } catch {
        return null;
    }
}

export async function clearAutosave(): Promise<void> {
    try {
        const db = await openDb();
        try {
            await new Promise<void>((resolve) => {
                const tx = db.transaction(STORE, 'readwrite');
                tx.objectStore(STORE).delete(KEY);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            });
        } finally {
            db.close();
        }
    } catch {
        // ignore
    }
}

export function formatAutosaveTime(ts: number): string {
    const d = new Date(ts);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return sameDay ? `today at ${time}` : `${d.toLocaleDateString()} at ${time}`;
}

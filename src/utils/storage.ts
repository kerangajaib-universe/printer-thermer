import type {ThermerDatabase} from '../types/thermer';

const IDB_NAME = 'thermer_web_storage';
const IDB_VERSION = 1;
const IDB_STORE = 'state';
const DB_KEY = 'current_database';
const LOCAL_STORAGE_KEY = 'thermer_web_db_v1';

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia.'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB.'));
  });
}

export async function saveThermerDb(data: ThermerDatabase): Promise<void> {
  try {
    const db = await openIndexedDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(data, DB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Gagal menyimpan ke IndexedDB.'));
      };
    });
  } catch (err) {
    console.warn('[Thermer Web] IndexedDB unavailable, falling back to localStorage:', err);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    } catch (lsErr) {
      console.error('[Thermer Web] Gagal menyimpan ke localStorage:', lsErr);
    }
  }
}

export async function loadThermerDb(): Promise<ThermerDatabase | null> {
  try {
    const db = await openIndexedDb();
    const result = await new Promise<ThermerDatabase | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(DB_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as ThermerDatabase | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Gagal membaca IndexedDB.'));
      };
    });
    if (result) return result;
  } catch (err) {
    console.warn('[Thermer Web] IndexedDB read fallback:', err);
  }

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ThermerDatabase;
  } catch {
    return null;
  }
}

export async function clearThermerDb(): Promise<void> {
  try {
    const db = await openIndexedDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(DB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore IDB errors on clear.
  }

  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // Ignore localStorage errors on clear.
  }
}

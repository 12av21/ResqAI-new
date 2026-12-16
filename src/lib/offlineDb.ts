import type { OfflineSosRecord } from '../types/domain';

const DB_NAME = 'resqai_offline_db';
const DB_VERSION = 1;
const STORE_SOS = 'offline_sos_queue';
const STORE_READS = 'notification_reads';
const STORE_CACHE = 'entity_cache';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SOS)) {
        db.createObjectStore(STORE_SOS, { keyPath: 'idempotencyKey' });
      }
      if (!db.objectStoreNames.contains(STORE_READS)) {
        db.createObjectStore(STORE_READS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function enqueueOfflineSos(record: OfflineSosRecord): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SOS, 'readwrite');
    tx.objectStore(STORE_SOS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineSosQueue(reporterId: string): Promise<OfflineSosRecord[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SOS, 'readonly');
      const req = tx.objectStore(STORE_SOS).getAll();
      req.onsuccess = () => {
        const all = (req.result as OfflineSosRecord[]) ?? [];
        resolve(
          all
            .filter((item) => item.reporterId === reporterId)
            .sort((a, b) => b.createdAtMillis - a.createdAtMillis)
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function updateOfflineSosSyncState(
  idempotencyKey: string,
  syncStatus: OfflineSosRecord['syncStatus'],
  retryCount: number,
  lastError: string | null
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SOS, 'readwrite');
    const store = tx.objectStore(STORE_SOS);
    const getReq = store.get(idempotencyKey);
    getReq.onsuccess = () => {
      const existing = getReq.result as OfflineSosRecord | undefined;
      if (existing) {
        store.put({
          ...existing,
          syncStatus,
          retryCount,
          lastError,
        });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeOfflineSosRecord(idempotencyKey: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SOS, 'readwrite');
    tx.objectStore(STORE_SOS).delete(idempotencyKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getReadNotificationIds(): Promise<Set<string>> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_READS, 'readonly');
      const req = tx.objectStore(STORE_READS).getAll();
      req.onsuccess = () => {
        const rows = (req.result as Array<{ id: string }>) ?? [];
        resolve(new Set(rows.map((r) => r.id)));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return new Set();
  }
}

export async function markNotificationIdsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_READS, 'readwrite');
      const store = tx.objectStore(STORE_READS);
      for (const id of ids) {
        store.put({ id, readAt: Date.now() });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveCacheSnapshot<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      tx.objectStore(STORE_CACHE).put({ key, value, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cache write errors
  }
}

export async function loadCacheSnapshot<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, 'readonly');
      const req = tx.objectStore(STORE_CACHE).get(key);
      req.onsuccess = () => {
        const row = req.result as { value?: T } | undefined;
        resolve(row?.value ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

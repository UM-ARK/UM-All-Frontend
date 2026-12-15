import axios from 'axios';
import { CLUB_DIRECTORY_URL } from '../../../../utils/pathMap';
import { getLocalStorage, setLocalStorageSilently } from '../../../../utils/storageKits';

const CACHE_TTL = 24 * 60 * 60 * 1000;
const STORAGE_KEY_PREFIX = 'clubDirectoryCache:v1:';

const memoryCache = new Map();
const inflightRequests = new Map();

const getStorageKey = url => STORAGE_KEY_PREFIX + encodeURIComponent(url);

const readCachedEntry = async url => {
    const stored = await getLocalStorage(getStorageKey(url));
    if (
        !stored ||
        typeof stored !== 'object' ||
        !Array.isArray(stored.rows) ||
        typeof stored.savedAt !== 'number'
    ) {
        return null;
    }
    return stored;
};

const isFresh = savedAt => Date.now() - savedAt < CACHE_TTL;

const fetchClubRows = async () => {
    const res = await axios.get(CLUB_DIRECTORY_URL);
    const json = res?.data;
    if (json?.message == 'success') {
        if (!Array.isArray(json.content)) {
            throw new Error('Invalid club directory');
        }
        const entry = { rows: json.content, savedAt: Date.now() };
        memoryCache.set(CLUB_DIRECTORY_URL, entry);
        await setLocalStorageSilently(getStorageKey(CLUB_DIRECTORY_URL), entry);
        return entry.rows;
    }
    const error = new Error(String(json?.message ?? ''));
    error.clubDirectoryMessage = true;
    throw error;
};

// 同一 URL 合併併發請求；背景重新整理成功後通知所有等待者
const startFetch = onRefresh => {
    const url = CLUB_DIRECTORY_URL;
    let pending = inflightRequests.get(url);
    if (pending) {
        if (typeof onRefresh === 'function') {
            pending.listeners.add(onRefresh);
        }
        return pending.promise;
    }

    const listeners = new Set();
    if (typeof onRefresh === 'function') {
        listeners.add(onRefresh);
    }
    pending = { listeners, promise: null };
    pending.promise = fetchClubRows()
        .then(rows => {
            listeners.forEach(callback => {
                try {
                    callback(rows);
                } catch (error) {
                    console.log('clubDirectory onRefresh error', error);
                }
            });
            return rows;
        })
        .finally(() => {
            if (inflightRequests.get(url) === pending) {
                inflightRequests.delete(url);
            }
        });
    inflightRequests.set(url, pending);
    return pending.promise;
};

export async function loadClubDirectory({ force = false, onRefresh } = {}) {
    const url = CLUB_DIRECTORY_URL;
    if (!force) {
        const memoryEntry = memoryCache.get(url);
        if (memoryEntry) {
            if (isFresh(memoryEntry.savedAt)) {
                return memoryEntry.rows;
            }
            startFetch(onRefresh).catch(() => {});
            return memoryEntry.rows;
        }

        const storedEntry = await readCachedEntry(url);
        if (storedEntry) {
            memoryCache.set(url, storedEntry);
            if (isFresh(storedEntry.savedAt)) {
                return storedEntry.rows;
            }
            startFetch(onRefresh).catch(() => {});
            return storedEntry.rows;
        }
    }

    return startFetch();
}

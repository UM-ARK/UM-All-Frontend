import axios from 'axios';
import { CAMPUS_SANDBOX, UM_ORG } from '../../../../utils/pathMap';
import { getLocalStorage, setLocalStorageSilently } from '../../../../utils/storageKits';

const STORAGE_KEY = CAMPUS_SANDBOX ? 'umDepartmentDirectory:local:v2' : 'umDepartmentDirectory:v1';
const CACHE_TTL = 24 * 60 * 60 * 1000;
let cached;
let pending;

async function readDirectory() {
    if (!cached) {
        const stored = await getLocalStorage(STORAGE_KEY);
        if (Array.isArray(stored?.rows) && stored.rows.length) {
            cached = stored;
        }
    }
    if (cached && !CAMPUS_SANDBOX && Date.now() - cached.savedAt < CACHE_TTL) {
        return cached;
    }
    try {
        const { data, status, headers } = await axios.get(UM_ORG, {
            headers: {
                Accept: 'application/json',
                ...(cached?.etag ? { 'If-None-Match': cached.etag } : {}),
            },
            validateStatus: code => code === 200 || code === 304,
            timeout: 8000,
        });
        const unchanged = status === 304 && cached?.etag;
        const rows = unchanged ? cached.rows : data?._embedded;
        if (!Array.isArray(rows) || !rows.length || !rows.every(row => row?.unitCode || row?.unitName || row?.chinUnitName) ||
            (CAMPUS_SANDBOX && rows.some(row => row.unitCode === 'DEMO' && row.unitName === 'Demo Office'))) {
            throw new Error('Invalid UM department directory');
        }
        cached = { rows, savedAt: Date.now(), etag: unchanged ? cached.etag : headers?.etag };
        await setLocalStorageSilently(STORAGE_KEY, cached);
        return cached;
    } catch (error) {
        if (cached) { return { ...cached, stale: true }; }
        throw error;
    }
}

// 輸入期間共用同一次下載，取消個別搜尋不會中斷名錄載入。
export function loadDepartmentSnapshot() {
    if (!pending) {
        pending = readDirectory().finally(() => { pending = null; });
    }
    return pending;
}

export async function loadDepartmentDirectory() {
    return (await loadDepartmentSnapshot()).rows;
}

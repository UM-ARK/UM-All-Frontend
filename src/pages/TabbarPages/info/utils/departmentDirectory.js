import axios from 'axios';
import { UM_API_TOKEN, UM_ORG } from '../../../../utils/pathMap';
import { getLocalStorage, setLocalStorageSilently } from '../../../../utils/storageKits';

const STORAGE_KEY = 'umDepartmentDirectory:v1';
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
    if (cached && Date.now() - cached.savedAt < CACHE_TTL) {
        return cached.rows;
    }
    try {
        const { data } = await axios.get(UM_ORG, {
            headers: { Accept: 'application/json', Authorization: UM_API_TOKEN },
            timeout: 8000,
        });
        const rows = data?._embedded;
        if (!Array.isArray(rows) || !rows.length) {
            throw new Error('Invalid UM department directory');
        }
        cached = { rows, savedAt: Date.now() };
        await setLocalStorageSilently(STORAGE_KEY, cached);
        return rows;
    } catch (error) {
        if (cached) { return cached.rows; }
        throw error;
    }
}

// 輸入期間共用同一次下載，取消個別搜尋不會中斷名錄載入。
export function loadDepartmentDirectory() {
    if (!pending) {
        pending = readDirectory().finally(() => { pending = null; });
    }
    return pending;
}

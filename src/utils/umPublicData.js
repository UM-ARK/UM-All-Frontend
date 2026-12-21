import axios from 'axios';
import { CAMPUS_SANDBOX, UM_EVENTS_API_BASE } from './pathMap';
import {
    readUMOpenDataCache, writeUMOpenDataCache, UM_EVENT_CACHE_KEY, UM_NEWS_CACHE_KEY,
} from './umOpenDataCache';

export const EVENT_CACHE_KEY = CAMPUS_SANDBOX ? 'ARK_UM_OPEN_DATA_EVENT_CACHE_LOCAL_V1' : UM_EVENT_CACHE_KEY;
export const NEWS_CACHE_KEY = CAMPUS_SANDBOX ? 'ARK_UM_OPEN_DATA_NEWS_CACHE_LOCAL_V2' : UM_NEWS_CACHE_KEY;

const sources = {
    agenda: { key: EVENT_CACHE_KEY },
    news: { key: NEWS_CACHE_KEY },
    'car-park': {},
};
const pending = new Map();
let lastCarPark = null;

export async function loadSharedNews(newsId) {
    if (!/^[a-f\d]{24}$/i.test(newsId)) {return null;}
    const matches = item => item?._id === newsId && item.common && Array.isArray(item.details);
    const cached = await readUMOpenDataCache(NEWS_CACHE_KEY);
    const article = cached?.items.find(matches);
    if (article && cached.isFresh) {return article;}
    // 即使新聞已移出最新一批，仍可閱讀裝置上保留的版本。
    try {
        const result = await fetchUMPublicData('news');
        return result.items.find(matches) || article || null;
    } catch {
        return article || null;
    }
}

const validSnapshot = (source, items) => Array.isArray(items) && items.length > 0 && items.every(row => {
    // 舊沙盒以 --noreload 啟動，切換期間可能仍會回傳示例。
    if (CAMPUS_SANDBOX && (source === 'news' && String(row?._id).startsWith('demo-news-') ||
        source === 'car-park' && row?.carParkCode === '示例')) {
        return false;
    }
    if (source === 'car-park') {
        return row?.recordDate && Array.isArray(row.records) && row.records.length > 0;
    }
    return row?.common && Array.isArray(row.details) &&
        (source === 'agenda' ? row.common.dateFrom : row.common.publishDate);
});

async function requestData(source, cached, signal) {
    const response = await axios.get(`${UM_EVENTS_API_BASE}/${source}/`, {
        timeout: 8000,
        signal,
        params: source === 'agenda' ? { fresh: 1 } : undefined,
        headers: {
            Accept: 'application/json',
            ...(cached?.etag ? { 'If-None-Match': cached.etag } : {}),
        },
        validateStatus: status => status === 200 || status === 304,
    });
    if (response.status === 304 && cached?.etag && validSnapshot(source, cached.items)) {
        return cached;
    }
    const items = response.data?._embedded;
    const etag = response.headers?.etag;
    // 舊後端也有日程接口，但未能保證已同步完整日程。
    if (!validSnapshot(source, items) || (!etag && source === 'agenda' && !CAMPUS_SANDBOX)) {
        throw new Error('Invalid campus snapshot');
    }
    const meta = response.data.ark_meta;
    return {
        items,
        etag,
        meta: meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : null,
    };
}

// 共用時間線與獨立列表的請求，車位每次入頁都向後端確認，只在記憶體保留上次回應。
export function fetchUMPublicData(source, signal) {
    if (pending.has(source)) {return pending.get(source);}
    // 放棄預取後，下一次開頁毋須等已取消的請求結束。
    const release = () => {
        if (pending.get(source) === request) {pending.delete(source);}
        signal?.removeEventListener('abort', release);
    };
    const request = (async () => {
        const { key } = sources[source];
        const cached = key ? await readUMOpenDataCache(key) : lastCarPark;
        const result = await requestData(source, cached, signal);
        if (key) {
            await writeUMOpenDataCache(key, result.items, result);
        } else {
            lastCarPark = result;
        }
        return result;
    })().finally(release);
    pending.set(source, request);
    signal?.addEventListener('abort', release);
    return request;
}

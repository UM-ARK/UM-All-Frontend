import axios from 'axios';
import {
    CAMPUS_SANDBOX, UM_EVENTS_API_BASE, UM_API_EVENT, UM_API_NEWS, UM_API_CAR_PARK, UM_API_TOKEN,
} from './pathMap';
import {
    readUMOpenDataCache, writeUMOpenDataCache, UM_EVENT_CACHE_KEY, UM_NEWS_CACHE_KEY,
} from './umOpenDataCache';

export const EVENT_CACHE_KEY = CAMPUS_SANDBOX ? 'ARK_UM_OPEN_DATA_EVENT_CACHE_LOCAL_V1' : UM_EVENT_CACHE_KEY;
export const NEWS_CACHE_KEY = CAMPUS_SANDBOX ? 'ARK_UM_OPEN_DATA_NEWS_CACHE_LOCAL_V1' : UM_NEWS_CACHE_KEY;

const sources = {
    agenda: { key: EVENT_CACHE_KEY, fallback: UM_API_EVENT },
    news: { key: NEWS_CACHE_KEY, fallback: UM_API_NEWS },
    'car-park': { fallback: UM_API_CAR_PARK },
};
const pending = new Map();
let lastCarPark = null;

const validSnapshot = (source, items) => Array.isArray(items) && items.length > 0 && items.every(row => {
    if (source === 'car-park') {
        return row?.recordDate && Array.isArray(row.records) && row.records.length > 0;
    }
    return row?.common && Array.isArray(row.details) &&
        (source === 'agenda' ? row.common.dateFrom : row.common.publishDate);
});

async function requestData(source, cached, params, signal) {
    const { fallback } = sources[source];
    try {
        const response = await axios.get(`${UM_EVENTS_API_BASE}/${source}/`, {
            timeout: 5000,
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
    } catch (error) {
        // 沙盒只用本機快照。校方授權資料只可隨回退請求傳給原有校方網址。
        if (CAMPUS_SANDBOX || signal?.aborted) {throw error;}
        const response = await axios.get(fallback, {
            timeout: 15000,
            signal,
            params,
            headers: { Accept: 'application/json', Authorization: UM_API_TOKEN },
        });
        const items = response.data?._embedded;
        if (!Array.isArray(items)) {throw new Error('Invalid Open Data response');}
        return { items };
    }
}

// 共用時間線與獨立列表的請求，車位每次入頁都向後端確認，只在記憶體保留上次回應。
export function fetchUMPublicData(source, params, signal) {
    if (pending.has(source)) {return pending.get(source);}
    // 放棄預取後，下一次開頁毋須等已取消的請求結束。
    const release = () => {
        if (pending.get(source) === request) {pending.delete(source);}
        signal?.removeEventListener('abort', release);
    };
    const request = (async () => {
        const { key } = sources[source];
        const cached = key ? await readUMOpenDataCache(key) : lastCarPark;
        const result = await requestData(source, cached, params, signal);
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

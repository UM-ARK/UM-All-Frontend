import { CAMPUS_SANDBOX, UM_EVENTS_API_BASE } from '../../../../utils/pathMap';
import {
    getLocalStorage,
    setLocalStorageSilently,
} from '../../../../utils/storageKits';

import { recentBulletins } from './bulletinWindow';

export { filterBulletins } from './umOpenDataSearch';

export const UM_BULLETINS_URL = 'https://e-bulletin.um.edu.mo/wp-json/ebulletin/v1/query?bulletin-board=Student%20bulletin%20board';
export const UM_STAFF_BULLETINS_URL = UM_BULLETINS_URL.replace('Student', 'Staff');
export const UM_BULLETINS_CACHE_KEY = CAMPUS_SANDBOX
    ? 'ARK_SANDBOX_UM_BULLETINS_CACHE_V2'
    : 'ARK_UM_BULLETINS_CACHE_V2';
export const UM_BULLETINS_CACHE_TTL_MS = 5 * 60 * 1000;

const FETCH_TIMEOUT_MS = 15000;
const BOARD_AUDIENCES = {
    'student bulletin board': 'student',
    'staff bulletin board': 'staff',
};
const SCHOOL_ORIGIN = 'https://e-bulletin.um.edu.mo';

const NAMED_HTML_ENTITIES = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    quot: '"',
    nbsp: '\u00a0',
    ndash: '\u2013',
    mdash: '\u2014',
    hellip: '\u2026',
    laquo: '\u00ab',
    raquo: '\u00bb',
    lsquo: '\u2018',
    rsquo: '\u2019',
    ldquo: '\u201c',
    rdquo: '\u201d',
    sbquo: '\u201a',
    bdquo: '\u201e',
    bull: '\u2022',
    middot: '\u00b7',
    copy: '\u00a9',
    reg: '\u00ae',
    trade: '\u2122',
    euro: '\u20ac',
    pound: '\u00a3',
    yen: '\u00a5',
    cent: '\u00a2',
    deg: '\u00b0',
    times: '\u00d7',
    divide: '\u00f7',
    plusmn: '\u00b1',
    para: '\u00b6',
    sect: '\u00a7',
    ensp: '\u2002',
    emsp: '\u2003',
    thinsp: '\u2009',
    zwnj: '\u200c',
    zwj: '\u200d',
    iexcl: '\u00a1',
    iquest: '\u00bf',
    acute: '\u00b4',
    cedil: '\u00b8',
    uml: '\u00a8',
    eacute: '\u00e9',
    egrave: '\u00e8',
    agrave: '\u00e0',
    ccedil: '\u00e7',
    atilde: '\u00e3',
    otilde: '\u00f5',
};

let memoryCache = null;
let inFlightRequest = null;

const decodeHtmlEntities = value => String(value || '').replace(
    /&(#(?:x[0-9a-f]+|\d+)|[a-z][a-z0-9]+);/gi,
    (entity, body) => {
        if (body[0] === '#') {
            const isHex = body[1]?.toLowerCase() === 'x';
            const codePoint = parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
            if (
                !Number.isFinite(codePoint)
                || codePoint <= 0
                || codePoint > 0x10ffff
                || (codePoint >= 0xd800 && codePoint <= 0xdfff)
            ) {
                return entity;
            }
            try {
                return String.fromCodePoint(codePoint);
            } catch {
                return entity;
            }
        }
        return NAMED_HTML_ENTITIES[body.toLowerCase()] ?? entity;
    },
);

const toText = value => (typeof value === 'string' ? value.trim() : '');

const getBoards = value => (Array.isArray(value) ? value : [value]);

const normalizeBulletin = raw => {
    const boards = getBoards(raw?.['bulletin-board']).map(board => toText(board).toLowerCase());
    const audiences = Object.keys(BOARD_AUDIENCES)
        .filter(board => boards.includes(board))
        .map(board => BOARD_AUDIENCES[board]);
    if (!audiences.length) {
        return null;
    }
    const rawId = raw.id;
    if (typeof rawId !== 'number' && typeof rawId !== 'string') {
        return null;
    }
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0) {
        return null;
    }
    return {
        id,
        ...(Array.isArray(raw.aliasIds) ? { aliasIds: raw.aliasIds.filter(value => Number.isSafeInteger(value) && value > 0) } : {}),
        audiences,
        titleZh: decodeHtmlEntities(toText(raw.chi_subject)),
        titleEn: decodeHtmlEntities(toText(raw.eng_subject)),
        department: toText(raw.department),
        category: toText(raw.category),
        date: toText(raw.published_date) || toText(raw.date),
        url: `${SCHOOL_ORIGIN}/notice/${id}/`,
    };
};

const sortByDateDesc = items => items.sort((a, b) => {
    const aTime = Date.parse(a.date);
    const bTime = Date.parse(b.date);
    const aValid = Number.isFinite(aTime);
    const bValid = Number.isFinite(bTime);
    if (aValid && bValid) {
        return bTime - aTime;
    }
    if (aValid) {
        return -1;
    }
    if (bValid) {
        return 1;
    }
    return 0;
});

const normalizeBulletins = rawItems => {
    const byId = new Map();
    for (const item of recentBulletins(rawItems.map(normalizeBulletin).filter(Boolean))) {
        const existing = byId.get(item.id);
        if (existing) {
            existing.audiences = [...new Set([...existing.audiences, ...item.audiences])];
        } else {
            byId.set(item.id, item);
        }
    }
    return sortByDateDesc([...byId.values()]);
};

export const filterBulletinsByAudience = (items, audience) => audience === 'all'
    ? items
    : items.filter(item => (item.audiences ?? ['student']).includes(audience));

const normalizeCachedEntry = stored => {
    if (Array.isArray(stored)) {
        return { items: stored, savedAt: null };
    }
    if (!stored || typeof stored !== 'object' || !Array.isArray(stored.items)) {
        return null;
    }
    const savedAt = Number.isFinite(stored.savedAt)
        ? stored.savedAt
        : Number.isFinite(stored.cachedAt)
            ? stored.cachedAt
            : null;
    return { items: stored.items, savedAt, etag: stored.etag };
};

const readCacheEntry = async () => {
    try {
        const stored = await getLocalStorage(UM_BULLETINS_CACHE_KEY);
        return trimCache(normalizeCachedEntry(stored));
    } catch (error) {
        return null;
    }
};

const isFresh = (savedAt, now = Date.now()) => (
    Number.isFinite(savedAt)
    && now - savedAt >= 0
    && now - savedAt < UM_BULLETINS_CACHE_TTL_MS
);

const fetchBulletinsPayload = async (url, snapshot = false) => {
    const cached = snapshot ? memoryCache : null;
    const controller = new AbortController();
    let timeoutId = null;
    let timedOut = false;

    const request = (async () => {
        const response = await fetch(url, {
            signal: controller.signal,
            ...(cached?.etag ? { headers: { 'If-None-Match': cached.etag } } : {}),
        });
        if (response.status === 304 && cached?.etag) {
            return { items: recentBulletins(cached.items), etag: cached.etag };
        }
        if (response?.ok === false) {
            throw new Error(`讀取電子公告失敗 (${response.status ?? 'unknown'})`);
        }
        const payload = await response.json();
        if (!Array.isArray(payload)) {
            throw new Error('電子公告資料格式錯誤');
        }
        if (!snapshot) {return payload;}
        const etag = response.headers?.get?.('etag');
        const items = normalizeBulletins(payload);
        if (!CAMPUS_SANDBOX && (!etag || !items.length)) {
            throw new Error('公告快照尚未就緒');
        }
        return { items, etag };
    })().catch(error => {
        if (timedOut) {
            throw new Error('讀取電子公告超時');
        }
        throw error;
    });

    const timeout = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
            timedOut = true;
            controller.abort();
            reject(new Error('讀取電子公告超時'));
        }, snapshot ? 5000 : FETCH_TIMEOUT_MS);
    });

    return Promise.race([request, timeout]).finally(() => {
        clearTimeout(timeoutId);
    });
};

const persistCache = async entry => {
    try {
        await setLocalStorageSilently(UM_BULLETINS_CACHE_KEY, entry);
    } catch {
        return;
    }
};

function trimCache(entry) {
    if (!entry) {return null;}
    const items = recentBulletins(entry.items);
    if (items === entry.items) {return entry;}
    const next = { ...entry, items };
    void persistCache(next);
    return next;
}

const fetchBulletins = () => {
    if (inFlightRequest) {
        return inFlightRequest;
    }
    const request = fetchBulletinsPayload(UM_EVENTS_API_BASE + '/bulletins/?fresh=1', true)
        .catch(async error => {
            if (CAMPUS_SANDBOX) {throw error;}
            const payloads = await Promise.all([
                fetchBulletinsPayload(UM_BULLETINS_URL),
                fetchBulletinsPayload(UM_STAFF_BULLETINS_URL),
            ]);
            return { items: normalizeBulletins(payloads.flat()) };
        })
        .then(async result => {
            const entry = {
                ...result,
                savedAt: Date.now(),
            };
            memoryCache = entry;
            await persistCache(entry);
            return entry.items;
        })
        .finally(() => {
            if (inFlightRequest === request) {
                inFlightRequest = null;
            }
        });
    inFlightRequest = request;
    return request;
};

async function loadAllBulletins({ force }) {
    if (!force) {
        if (memoryCache && isFresh(memoryCache.savedAt)) {
            memoryCache = trimCache(memoryCache);
            return memoryCache.items;
        }
        const storedEntry = await readCacheEntry();
        if (storedEntry) {
            memoryCache = storedEntry;
            if (isFresh(storedEntry.savedAt)) {
                return storedEntry.items;
            }
        }
    }
    return fetchBulletins();
}

async function readAllCachedBulletins() {
    if (memoryCache) {
        memoryCache = trimCache(memoryCache);
        return memoryCache.items;
    }
    const storedEntry = await readCacheEntry();
    if (!storedEntry) {
        return [];
    }
    memoryCache = storedEntry;
    return storedEntry.items;
}

export async function loadBulletins({ force = false, audience = 'all' } = {}) {
    return filterBulletinsByAudience(await loadAllBulletins({ force }), audience);
}

export async function readCachedBulletins({ audience = 'all' } = {}) {
    return filterBulletinsByAudience(await readAllCachedBulletins(), audience);
}

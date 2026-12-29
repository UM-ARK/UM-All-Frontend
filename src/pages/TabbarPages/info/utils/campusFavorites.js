import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { CAMPUS_SANDBOX } from '../../../../utils/pathMap';
import {
    getLocalStorage, getLocalStorageKeys, removeLocalStorageItems, setLocalStorageSilently,
} from '../../../../utils/storageKits';
import { nextEventDay } from './umEventAgenda';

// 每項獨立保存，避免多篇新聞的正文累積成一個過大的儲存項目。
const prefix = CAMPUS_SANDBOX ? 'ARK_SANDBOX_CAMPUS_FAVORITE_V1:' : 'ARK_CAMPUS_FAVORITE_V1:';
const listeners = new Set();
const clockListeners = new Set();
let records = new Map();
let state = { favorites: [], loading: true, error: null, retry: load };
let pendingLoad;
let queue = Promise.resolve();
let now = Date.now();
let timer;
let appState;

export function campusFavoriteKey(kind, item) {
    const id = kind === 'event' ? item?.itemId || item?.common?.itemId || item?._id
        : kind === 'news' ? item?._id : kind === 'bulletin' ? item?.id : null;
    return id ? `${kind}:${id}` : null;
}

export function isCampusEventEnded(item, at = Date.now()) {
    return Boolean(item?.common?.dateFrom) && !nextEventDay(item, at);
}

function snapshot(kind, item) {
    if (kind !== 'bulletin') {return item;}
    // 公告只留列表資料，正文仍由詳情頁按原有存取權限載入。
    const { id, titleZh, titleEn, department, category, date, audiences, url } = item;
    return { id, titleZh, titleEn, department, category, date, audiences, url };
}

const notify = () => listeners.forEach(listener => listener());
const expired = (entry, at) => entry.pinnedAt && entry.kind === 'event' && isCampusEventEnded(entry.item, at);

function publish(next) {
    records = next;
    const favorites = [...next.values()].sort((a, b) => b.savedAt - a.savedAt);
    state = { favorites, loading: false, error: null, retry: load };
    updateClock();
    notify();
}

async function readRecords() {
    const keys = await getLocalStorageKeys();
    if (!Array.isArray(keys)) {throw new Error('未能讀取校園收藏');}
    const entries = await Promise.all(keys.filter(key => key.startsWith(prefix)).map(async key => {
        const entry = await getLocalStorage(key);
        if (!entry?.key || prefix + entry.key !== key || campusFavoriteKey(entry.kind, entry.item) !== entry.key) {
            throw new Error('未能讀取校園收藏');
        }
        // 首次顯示前已過期的活動不可短暫佔用置頂名額。
        if (expired(entry, Date.now())) {
            entry.pinnedAt = null;
            await setLocalStorageSilently(key, entry);
        }
        return [entry.key, entry];
    }));
    return new Map(entries);
}

function load() {
    if (pendingLoad || (!state.loading && !state.error)) {return pendingLoad;}
    state = { ...state, loading: true, error: null };
    pendingLoad = readRecords().then(publish).catch(error => {
        state = { ...state, loading: false, error };
        notify();
    }).finally(() => {pendingLoad = null;});
    notify();
    return pendingLoad;
}

async function ready() {
    await load();
    if (state.error) {throw state.error;}
}

// 跨頁的操作與背景更新逐一執行。每筆成功寫入後才會在畫面上生效。
function enqueue(change) {
    const task = queue.then(async () => {
        await ready();
        let next;
        const persist = async (key, entry) => {
            const result = await setLocalStorageSilently(prefix + key, entry);
            if (result !== 'ok') {throw new Error('未能儲存校園收藏');}
            if (!next) {next = new Map(records);}
            next.set(key, entry);
        };
        try {
            await change(persist);
        } finally {
            if (next) {publish(next);}
        }
    });
    queue = task.catch(() => {});
    return task;
}

function expirePins() {
    if (!state.favorites.some(entry => expired(entry, Date.now()))) {return;}
    void enqueue(async persist => {
        for (const entry of state.favorites) {
            if (expired(entry, Date.now())) {
                await persist(entry.key, { ...entry, pinnedAt: null });
            }
        }
    }).catch(() => {});
}

function tick() {
    clearTimeout(timer);
    now = Date.now();
    timer = setTimeout(tick, 60000 - now % 60000);
    expirePins();
    clockListeners.forEach(listener => listener());
}

// 收藏頁顯示時間或有活動置頂才需要計時，一般列表只接收收藏變動。
function updateClock() {
    const needed = clockListeners.size || (listeners.size && state.favorites.some(
        entry => entry.kind === 'event' && entry.pinnedAt,
    ));
    if (!needed) {
        clearTimeout(timer);
        appState?.remove();
        appState = null;
        return;
    }
    if (appState) {return;}
    appState = AppState.addEventListener('change', status => {
        if (status === 'active') {tick();}
    });
    tick();
}

function subscribe(listener) {
    listeners.add(listener);
    if (listeners.size === 1) {
        void load();
        updateClock();
    }
    return () => {
        listeners.delete(listener);
        if (!listeners.size) {updateClock();}
    };
}

function subscribeClock(listener) {
    clockListeners.add(listener);
    updateClock();
    return () => {
        clockListeners.delete(listener);
        updateClock();
    };
}

export function useCampusNow() {
    return useSyncExternalStore(subscribeClock, () => now, () => now);
}

export function useCampusFavorites() {
    return useSyncExternalStore(subscribe, () => state, () => state);
}

export function useCampusFavorite(kind, item) {
    const key = campusFavoriteKey(kind, item);
    return useSyncExternalStore(subscribe, () => records.get(key) || null, () => null);
}

export async function getCampusFavorite(kind, item) {
    await queue;
    await ready();
    return records.get(campusFavoriteKey(kind, item)) || null;
}

// 單項及多選共用一次批量移除，成功後才通知各頁更新。
export function removeCampusFavorites(keys) {
    return enqueue(async () => {
        const selected = [...new Set(keys)].filter(key => records.has(key));
        if (!selected.length) {return;}
        const result = await removeLocalStorageItems(selected.map(key => prefix + key));
        if (result !== 'ok') {throw new Error('未能移除校園收藏');}
        const next = new Map(records);
        selected.forEach(key => next.delete(key));
        publish(next);
    });
}

export async function setCampusFavorite({ kind, item, arkEventId }, action) {
    const key = campusFavoriteKey(kind, item);
    if (!key) {throw new Error('缺少校園資訊編號');}
    if (action === 'remove') {return removeCampusFavorites([key]);}
    return enqueue(async persist => {
        const current = records.get(key);
        if (action === 'unpin') {
            if (current?.pinnedAt) {await persist(key, { ...current, pinnedAt: null });}
            return;
        }
        if (action !== 'pin' && action !== 'save') {throw new Error('未知的收藏操作');}
        if (current && (action === 'save' || current.pinnedAt)) {return;}
        const at = Date.now();
        if (action === 'pin') {
            if (kind === 'event' && isCampusEventEnded(current?.item || item, at)) {
                throw Object.assign(new Error('活動已結束'), { code: 'EVENT_ENDED' });
            }
            if (state.favorites.filter(entry => entry.pinnedAt && !expired(entry, at)).length >= 3) {
                throw Object.assign(new Error('最多可置頂三項'), { code: 'PIN_LIMIT' });
            }
        }
        await persist(key, {
            key, kind, item: current?.item || snapshot(kind, item),
            arkEventId: arkEventId || current?.arkEventId || null,
            savedAt: current?.savedAt || at, pinnedAt: action === 'pin' ? at : null,
        });
    });
}

// 只更新仍在來源列表內的項目，快照過期或來源載入失敗不會刪去收藏。
export function syncCampusFavorites({ events = [], news = [], bulletins = [], meta }) {
    return enqueue(async persist => {
        if (!records.size) {return;}
        for (const [kind, items] of [['event', events], ['news', news], ['bulletin', bulletins]]) {
            for (const item of items) {
                const key = campusFavoriteKey(kind, item);
                const current = records.get(key);
                if (!current) {continue;}
                // 先前查過的詳情可能比剛載入的時間軸快取更新，避免將改期資料還原。
                const saved = Date.parse(current.item.lastModified);
                const incoming = Date.parse(item.lastModified);
                if (Number.isFinite(saved) && (!Number.isFinite(incoming) || incoming < saved)) {continue;}
                const data = snapshot(kind, item);
                const id = kind === 'event' && meta?.[item.itemId || item.common?.itemId]?.id;
                const arkEventId = id || current.arkEventId;
                if (arkEventId === current.arkEventId && (current.item === data ||
                    JSON.stringify(current.item) === JSON.stringify(data))) {continue;}
                const next = { ...current, item: data, arkEventId };
                if (expired(next, Date.now())) {next.pinnedAt = null;}
                await persist(key, next);
            }
        }
    }).catch(() => {});
}

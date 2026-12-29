import { AppState, Platform } from 'react-native';
import { useEffect, useSyncExternalStore } from 'react';
import axios from 'axios';
import { CAMPUS_SANDBOX, SANDBOX_BASE } from './pathMap';
import { getSchedulingDeviceId } from './scheduling/schedulingAuthStorage';
import { getLocalStorage, setLocalStorageSilently } from './storageKits';
import { requestSchedulingWithAuth } from './scheduling/schedulingApi';
import { logToFirebase } from './firebaseAnalytics';
import { noteReviewReading } from './storeReview';

export const campusAvailable = Platform.OS !== 'web' &&
    process.env.EXPO_PUBLIC_CAMPUS_FEED_ENABLED === '1' &&
    process.env.EXPO_PUBLIC_FEED_ENV !== 'local';

let syncReads = false;
let storageKey = null;
const retention = 30 * 24 * 60 * 60 * 1000;
let generation = 0;
const reads = new Map();
const impressions = new Map();
const week = 7 * 24 * 60 * 60 * 1000;
let historyReady = Promise.resolve();
let impressionKey = null;

function recentEntries(entries, duration) {
    const cutoff = Date.now() - duration;
    return [...entries].filter(([, entry]) => entry.at > cutoff)
        .sort((a, b) => b[1].at - a[1].at).slice(0, 500);
}

export function recordFeedImpressions(items) {
    const at = Date.now();
    for (const item of items) {
        const key = String(item._id);
        const earlier = impressions.get(key)?.at || 0;
        impressions.set(key, { at, earlier, signal: item.feed_signal || {} });
    }
    const recent = recentEntries(impressions, week);
    if (impressions.size > recent.length) {
        impressions.clear();
        recent.forEach(([key, entry]) => impressions.set(key, entry));
    }
    if (impressionKey) {void setLocalStorageSilently(impressionKey, recent);}
}

export async function feedHistory() {
    // 首頁可能早於上層的登入狀態 effect 掛載。
    await Promise.resolve();
    await historyReady;
    const rows = new Map();
    for (const [key, entry] of recentEntries(impressions, week)) {
        rows.set(key, [key, entry.at, entry.earlier, entry.signal, 0, 0]);
    }
    for (const [key, entry] of recentEntries(reads, retention)) {
        if (key.startsWith('news:')) {continue;}
        const row = rows.get(key) || [key, 0, 0, {}, 0, 0];
        row[4] = entry.at;
        row[5] = entry.floor;
        rows.set(key, row);
    }
    return [...rows.values()];
}
const listeners = new Set();
const notify = () => listeners.forEach(listener => listener());
const subscribe = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

function remember(key, floor = 0, at = Date.now()) {
    const previous = reads.get(key);
    reads.set(key, {
        floor: Math.max(previous?.floor || 0, floor),
        at: Math.max(previous?.at || 0, at),
    });
}

function saveReads() {
    if (!storageKey) {return;}
    const recent = recentEntries(reads, retention);
    void setLocalStorageSilently(storageKey, recent);
}

export function isCampusCardRead(item) {
    const key = String(item?._id || '');
    const entry = reads.get(key);
    const cutoff = Date.now() - retention;
    if (!entry || entry.at <= cutoff) {
        return Boolean(item?.bulletin?.aliasIds?.some(id => reads.get(`um_bulletin:${id}`)?.at > cutoff));
    }
    if (item.type !== 'HARBOR_TOPIC') {return true;}
    const floor = entry.floor;
    return !floor || floor >= Number(item.highest_post_number || Number(item.reply_count || 0) + 1);
}

export function useCampusCardRead(item) {
    return useSyncExternalStore(subscribe, () => isCampusCardRead(item), () => false);
}

export async function campusRequest(action, data = {}) {
    const current = generation;
    if (CAMPUS_SANDBOX) {
        const response = await axios.post(SANDBOX_BASE + '/sandbox/campus/', {
            action, ...data, user: 1,
        }, { timeout: 5000, withCredentials: false });
        return response.data;
    }
    const installationId = await getSchedulingDeviceId();
    if (current !== generation) {throw new Error('Campus account changed');}
    return requestSchedulingWithAuth({
        method: 'post',
        url: '/push/campus',
        data: { installationId, action, ...data },
    });
}

export function useCampusPresence(status, user) {
    useEffect(() => {
        const current = ++generation;
        const signedIn = status === 'signedIn' && Boolean(user);
        syncReads = CAMPUS_SANDBOX || (campusAvailable && signedIn);
        const owner = signedIn ? user : status === 'signedOut' ? 'guest' : null;
        storageKey = owner && !CAMPUS_SANDBOX
            ? `campusReads:${process.env.EXPO_PUBLIC_FEED_ENV || 'default'}:${owner}`
            : null;
        reads.clear();
        impressions.clear();
        impressionKey = storageKey ? `feedImpressions:${storageKey}` : null;
        historyReady = Promise.resolve();
        notify();
        let disposed = false;
        if (storageKey) {
            historyReady = Promise.all([getLocalStorage(storageKey).then(saved => {
                if (disposed || current !== generation || !Array.isArray(saved)) {return;}
                for (const row of saved) {
                    if (Array.isArray(row) && typeof row[0] === 'string' &&
                        row[1]?.at > Date.now() - retention && Number.isInteger(row[1].floor)) {
                        remember(row[0], row[1].floor, row[1].at);
                    }
                }
                saveReads();
                notify();
            }), getLocalStorage(impressionKey).then(saved => {
                if (disposed || current !== generation || !Array.isArray(saved)) {return;}
                for (const row of saved) {
                    if (Array.isArray(row) && typeof row[0] === 'string' && row[1]?.at > Date.now() - week &&
                        Number.isSafeInteger(row[1].earlier) && row[1].signal && !impressions.has(row[0])) {
                        impressions.set(row[0], row[1]);
                    }
                }
            })]);
        }
        if (!syncReads) {
            return () => {
                disposed = true;
                storageKey = null;
                impressionKey = null;
            };
        }
        const update = async () => {
            if (AppState.currentState !== 'active' || disposed) {
                return;
            }
            const result = await campusRequest('active');
            if (!disposed && current === generation && Array.isArray(result.reads)) {
                result.reads.forEach(([key, floor, at]) => remember(key, floor, at));
                saveReads();
                notify();
            }
        };
        const refresh = () => update().catch(() => {});
        let timer = null;
        const syncPresence = state => {
            if (state !== 'active') {
                clearInterval(timer);
                timer = null;
            } else if (timer === null) {
                refresh();
                timer = setInterval(refresh, 5 * 60 * 1000);
            }
        };
        const listener = AppState.addEventListener('change', syncPresence);
        syncPresence(AppState.currentState);
        return () => {
            disposed = true;
            syncReads = false;
            storageKey = null;
            impressionKey = null;
            listener.remove();
            clearInterval(timer);
        };
    }, [status, user]);
}

export function recordCampusRead(kind, id, postNumber) {
    if (!id) {return;}
    if (kind !== 'harbor') noteReviewReading(kind);
    const key = kind === 'ark' ? String(id) : `${kind}:${id}`;
    const isFirstRead = !reads.has(key);
    remember(key, postNumber);
    if (isFirstRead) {
        const contentType = {
            um: 'um_event',
            um_bulletin: 'um_bulletin',
            news: 'um_news',
            ark: 'ark_event',
            harbor: 'harbor_topic',
        }[kind] || 'other';
        logToFirebase('campus_feed_read', { content_type: contentType });
    }
    notify();
    saveReads();
    if (syncReads) {
        campusRequest('read', { kind, id: String(id), postNumber }).catch(() => {});
    }
}

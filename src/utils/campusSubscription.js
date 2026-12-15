import { AppState, Platform } from 'react-native';
import { useEffect, useSyncExternalStore } from 'react';
import axios from 'axios';
import { CAMPUS_SANDBOX, SANDBOX_BASE } from './pathMap';
import { getSchedulingDeviceId } from './scheduling/schedulingAuthStorage';
import { getLocalStorage, setLocalStorageSilently } from './storageKits';
import { requestSchedulingWithAuth } from './scheduling/schedulingApi';

export const campusAvailable = Platform.OS !== 'web' &&
    process.env.EXPO_PUBLIC_CAMPUS_FEED_ENABLED === '1' &&
    process.env.EXPO_PUBLIC_FEED_ENV !== 'local';

let syncReads = false;
let storageKey = null;
const retention = 30 * 24 * 60 * 60 * 1000;
let generation = 0;
const reads = new Map();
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
    const cutoff = Date.now() - retention;
    const recent = [...reads].filter(([, entry]) => entry.at > cutoff)
        .sort((a, b) => b[1].at - a[1].at).slice(0, 500);
    void setLocalStorageSilently(storageKey, recent);
}

export function isCampusCardRead(item) {
    const key = String(item?._id || '');
    const entry = reads.get(key);
    if (!entry || entry.at <= Date.now() - retention) {return false;}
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
        notify();
        let disposed = false;
        if (storageKey) {
            getLocalStorage(storageKey).then(saved => {
                if (disposed || current !== generation || !Array.isArray(saved)) {return;}
                for (const row of saved) {
                    if (Array.isArray(row) && typeof row[0] === 'string' &&
                        row[1]?.at > Date.now() - retention && Number.isInteger(row[1].floor)) {
                        remember(row[0], row[1].floor, row[1].at);
                    }
                }
                saveReads();
                notify();
            });
        }
        if (!syncReads) {
            return () => {
                disposed = true;
                storageKey = null;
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
            listener.remove();
            clearInterval(timer);
        };
    }, [status, user]);
}

export function recordCampusRead(kind, id, postNumber) {
    if (!id) {return;}
    const key = kind === 'ark' ? String(id) : `${kind}:${id}`;
    remember(key, postNumber);
    notify();
    saveReads();
    if (syncReads) {
        campusRequest('read', { kind, id: String(id), postNumber }).catch(() => {});
    }
}

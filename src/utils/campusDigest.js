import { DeviceEventEmitter } from 'react-native';

import { CAMPUS_SANDBOX } from './pathMap';

export const CAMPUS_DIGEST_EVENT_NAME = 'campusDigest';

let pendingCampusDigestKeys = null;
let pendingCampusDigestEntry = null;
let pendingDigestNavigation = false;

export function isCampusDigestEnabled() {
    return CAMPUS_SANDBOX || process.env.EXPO_PUBLIC_CAMPUS_FEED_ENABLED === '1';
}

function normalizeCampusDigestKeys(keys) {
    if (typeof keys !== 'string') {
        return null;
    }
    const normalized = keys.trim();
    return normalized ? normalized : null;
}

function normalizeCampusDigestEntry(entry) {
    return entry === 'push' || entry === 'foreground' ? entry : 'foreground';
}

export function setPendingCampusDigest(keys, entry = 'foreground') {
    if (!isCampusDigestEnabled()) {
        return null;
    }
    const normalized = normalizeCampusDigestKeys(keys);
    if (!normalized) {
        return null;
    }
    pendingCampusDigestKeys = normalized;
    pendingCampusDigestEntry = normalizeCampusDigestEntry(entry);
    pendingDigestNavigation = true;
    DeviceEventEmitter.emit(CAMPUS_DIGEST_EVENT_NAME, normalized);
    return normalized;
}

// 推薦頁可能仍在等登入狀態。摘要保留給列表，切頁指令只處理一次。
export function takePendingDigestNavigation() {
    const pending = pendingDigestNavigation;
    pendingDigestNavigation = false;
    return pending;
}

export function takePendingDigest() {
    pendingDigestNavigation = false;
    if (!isCampusDigestEnabled()) {
        pendingCampusDigestKeys = null;
        pendingCampusDigestEntry = null;
        return null;
    }
    const keys = pendingCampusDigestKeys;
    const entry = pendingCampusDigestEntry;
    pendingCampusDigestKeys = null;
    pendingCampusDigestEntry = null;
    if (!keys) {
        return null;
    }
    return {
        keys,
        entry: entry || 'foreground',
    };
}

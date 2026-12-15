import { DeviceEventEmitter } from 'react-native';

import { CAMPUS_SANDBOX } from './pathMap';

export const CAMPUS_DIGEST_EVENT_NAME = 'campusDigest';

let pendingCampusDigestKeys = null;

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

export function setPendingCampusDigest(keys) {
    if (!isCampusDigestEnabled()) {
        return null;
    }
    const normalized = normalizeCampusDigestKeys(keys);
    if (!normalized) {
        return null;
    }
    pendingCampusDigestKeys = normalized;
    DeviceEventEmitter.emit(CAMPUS_DIGEST_EVENT_NAME, normalized);
    return normalized;
}

export function hasPendingDigest() {
    return pendingCampusDigestKeys !== null;
}

export function takePendingDigest() {
    if (!isCampusDigestEnabled()) {
        pendingCampusDigestKeys = null;
        return null;
    }
    const keys = pendingCampusDigestKeys;
    pendingCampusDigestKeys = null;
    return keys;
}

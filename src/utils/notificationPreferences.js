import axios from 'axios';
import { CAMPUS_SANDBOX, SANDBOX_BASE } from './pathMap';
import { getSchedulingDeviceId } from './scheduling/schedulingAuthStorage';
import { requestSchedulingWithAuth } from './scheduling/schedulingApi';

const PREFERENCES_URL = SANDBOX_BASE + '/push/preferences';
const REQUEST_OPTIONS = { timeout: 5000, withCredentials: false };

function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

function validateTitle(title, label) {
    if (!isRecord(title) || !isNonEmptyString(title['zh-HK']) || !isNonEmptyString(title.en)) {
        throw new Error(`通知偏好標題格式不正確：${label}`);
    }
}

function validateNotificationPreferences(data) {
    if (!isRecord(data) || !Array.isArray(data.groups) || typeof data.current !== 'boolean') {
        throw new Error('通知偏好資料格式不正確');
    }
    const groupIds = new Set();
    const itemIds = new Set();
    for (const group of data.groups) {
        if (!isRecord(group) || !isNonEmptyString(group.id) || !Array.isArray(group.items)) {
            throw new Error('通知偏好分組格式不正確');
        }
        if (groupIds.has(group.id)) {
            throw new Error(`通知偏好分組重複：${group.id}`);
        }
        groupIds.add(group.id);
        validateTitle(group.title, group.id);
        for (const item of group.items) {
            if (!isRecord(item) || !isNonEmptyString(item.id) ||
                typeof item.enabled !== 'boolean' || typeof item.requiresLogin !== 'boolean') {
                throw new Error('通知偏好項目格式不正確');
            }
            if (itemIds.has(item.id)) {
                throw new Error(`通知偏好項目重複：${item.id}`);
            }
            itemIds.add(item.id);
            validateTitle(item.title, item.id);
        }
    }
    return data;
}

export function preferenceTitle(title, language) {
    if (typeof title === 'string') {
        return title;
    }
    if (!isRecord(title)) {
        return '';
    }
    const requested = typeof language === 'string' ? language.trim() : '';
    const candidates = [
        requested,
        requested ? requested.split('-')[0] : '',
        'zh-HK',
        'en',
    ];
    for (const candidate of candidates) {
        if (candidate && isNonEmptyString(title[candidate])) {
            return title[candidate];
        }
    }
    const fallback = Object.values(title).find(isNonEmptyString);
    return fallback || '';
}

export const canEditNotification = (item, preferences) =>
    !item.requiresLogin || preferences.current;

export const needsNotificationTransfer = (preferences, pushStatus) =>
    !CAMPUS_SANDBOX && !preferences?.multiDevice && preferences?.bound &&
    !preferences.current && pushStatus !== 'needs_permission';

export async function getNotificationPreferences() {
    if (!CAMPUS_SANDBOX) {
        return validateNotificationPreferences(await requestSchedulingWithAuth({
            method: 'get', url: '/push/preferences',
            params: { installationId: await getSchedulingDeviceId() },
        }));
    }
    const response = await axios.get(PREFERENCES_URL, REQUEST_OPTIONS);
    return validateNotificationPreferences(response?.data);
}

export async function setNotificationPreference(id, enabled) {
    if (!isNonEmptyString(id)) {
        throw new Error('通知偏好項目編號不正確');
    }
    if (typeof enabled !== 'boolean') {
        throw new Error('通知偏好開關狀態不正確');
    }
    if (!CAMPUS_SANDBOX) {
        return validateNotificationPreferences(await requestSchedulingWithAuth({
            method: 'patch', url: '/push/preferences',
            data: { installationId: await getSchedulingDeviceId(), [id]: enabled },
        }));
    }
    const response = await axios.patch(PREFERENCES_URL, {[id]: enabled}, REQUEST_OPTIONS);
    return validateNotificationPreferences(response?.data);
}

import { useEffect } from 'react';
import { AppState } from 'react-native';
import axios from 'axios';
import * as Notifications from 'expo-notifications';
import { CAMPUS_SANDBOX, SANDBOX_BASE } from './pathMap';
import { setPendingCampusDigest } from './campusDigest';

// 校園動態本機聯測專用：只在 CAMPUS_SANDBOX 開啟時啟用，正式推送流程不受影響。
// App 在前景時定期輪詢沙盒通知接口，出現新內容時發一條本機通知，
// title／body／data 與正式推送同形，走同一條
// addNotificationResponseReceivedListener → 內容詳情，舊摘要仍可置頂。
const POLL_INTERVAL_MS = 15000;
const REQUEST_TIMEOUT_MS = 5000;

// 上一條已顯示通知的識別，避免同一條重複顯示。
let lastShownKey = null;

function getNotificationUrl() {
    return SANDBOX_BASE + '/sandbox/notification/?user=1';
}

function getNotificationKey(notification) {
    try {
        return JSON.stringify(notification);
    } catch {
        return null;
    }
}

export async function showSandboxNotification(notification, { force = false } = {}) {
    if (!CAMPUS_SANDBOX || !notification) {
        return null;
    }
    const key = getNotificationKey(notification);
    if (!force && key !== null && key === lastShownKey) {
        return null;
    }
    lastShownKey = key;
    const data = notification?.data && typeof notification.data === 'object'
        ? notification.data
        : {};
    if (typeof data.keys === 'string' && data.keys.trim()) {
        setPendingCampusDigest(data.keys, 'foreground');
    }
    try {
        // 只為手動放入的點擊案例申請本機通知權限，不註冊遠端推送。
        if (notification.tapFixture === true) {
            const permission = await Notifications.getPermissionsAsync();
            if (permission.status === 'undetermined') {
                await Notifications.requestPermissionsAsync();
            }
        }
        await Notifications.scheduleNotificationAsync({
            content: {
                title: notification.title || '',
                body: notification.body || '',
                data,
            },
            trigger: null,
        });
    } catch {
        // 沙盒測試不打擾，安靜失敗。
    }
    return notification;
}

async function pollSandboxNotificationOnce() {
    try {
        const response = await axios.get(getNotificationUrl(), {
            timeout: REQUEST_TIMEOUT_MS,
            withCredentials: false,
        });
        const notification = response.data?.notification || null;
        if (notification) {
            await showSandboxNotification(notification);
        }
    } catch {
        // 沙盒輪詢失敗要安靜，不得彈錯。
    }
}

export function useCampusSandboxNotification() {
    useEffect(() => {
        if (!CAMPUS_SANDBOX) {
            return undefined;
        }
        let disposed = false;
        const poll = () => {
            if (!disposed && AppState.currentState === 'active') {
                pollSandboxNotificationOnce();
            }
        };
        poll();
        const timer = setInterval(poll, POLL_INTERVAL_MS);
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active' && !disposed) {
                pollSandboxNotificationOnce();
            }
        });
        return () => {
            disposed = true;
            clearInterval(timer);
            subscription.remove();
        };
    }, []);
}

import React, { useSyncExternalStore } from 'react';
import { AppState, Keyboard, View } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Application from 'expo-application';
import { COURSE_HOME_ROUTE, COURSE_TIMETABLE_SEGMENT } from './courseNavigation';

const KEY = 'ARK_StoreReview';
const DAY = 86400000;
const MIN_ACTIVE_DAYS = 7;
const REVIEW_DELAY = 2000;
const MIN_READING_TIME = 8000;
const macauDay = now => Math.floor((now + 8 * 3600000) / DAY);
const readingRoutes = {
    ark: 'EventDetail',
    um: 'UMEventDetail',
    um_bulletin: 'BulletinDetail',
    news: 'NewsDetail',
    harbor: 'HarborTopicDetail',
};
const lists = new Set(['NewsHome', 'HarborFeedHome', 'ArkEvents', 'AllEvents', 'CampusFavorites']);
const details = new Set(Object.values(readingRoutes));
const overlays = new Set();
let session;
let timer = null;
let notifyRoot;

// 只在等候邀請的兩秒內接收觸碰，子樹沿用原有 children。
const subscribe = notify => {
    notifyRoot = notify;
    return () => { notifyRoot = undefined; };
};
const waiting = () => timer !== null;
export function StoreReviewRoot(props) {
    const pending = useSyncExternalStore(subscribe, waiting);
    return <View {...props} onTouchStart={pending ? cancel : undefined} />;
}

function cancel() {
    if (!waiting()) return;
    clearTimeout(timer);
    timer = null;
    notifyRoot?.();
}

export function setReviewOverlay(owner, visible) {
    if (visible) {
        overlays.add(owner);
        cancel();
    } else {
        overlays.delete(owner);
    }
}

function canPresent() {
    return AppState.currentState === 'active' && !overlays.size && !Keyboard.isVisible();
}

export function maybeRequestReview(source) {
    const current = session;
    if (!current?.eligible || waiting() || !canPresent()) return;
    const { key, name } = current.navigation.getCurrentRoute() ?? {};
    if (!key) return;
    if (source === 'features' && name !== 'FeaturesHome') return;
    if ((source === 'image' || source === 'import') && name !== COURSE_TIMETABLE_SEGMENT && name !== COURSE_HOME_ROUTE) return;
    timer = setTimeout(() => {
        cancel();
        if (session !== current || !current.eligible || !canPresent() ||
            current.navigation.getCurrentRoute()?.key !== key || macauDay(Date.now()) !== current.day) return;

        // StoreKit 不會回報有否顯示或提交。每個版本只記一次請求，即使系統沒有顯示。
        current.eligible = false;
        current.requested = true;
        current.stopWatching();
        if (!current.preview) {
            const { setLocalStorageSilently } = require('./storageKits');
            setLocalStorageSilently(KEY, {
                activeDays: current.history.activeDays,
                lastRequestedAt: Date.now(),
                lastRequestedVersion: Application.nativeApplicationVersion,
            });
            const { logToFirebase } = require('./firebaseAnalytics');
            logToFirebase('store_review_request', { source });
        }
        // 系統不可用時繼續原有流程，不另開商店或顯示錯誤彈窗。
        current.store.requestReview().catch(() => {});
    }, REVIEW_DELAY);
    notifyRoot?.();
}

// 只在內容載入成功後開始計時，閱讀期間不監聽捲動。
export function noteReviewReading(kind) {
    const current = session;
    if (!current?.eligible) return;
    const name = readingRoutes[kind];
    const route = current.navigation.getCurrentRoute();
    if (!name || (route?.name !== name && route?.name !== 'HomeCardDetail')) return;
    // 首頁卡片內層詳情可能先載入，稍後才收到導覽的 state 事件。
    current.reading ??= { name };
    if (current.reading.name === name) current.reading.readyAt ??= Date.now();
}

function watchRoutes(current) {
    let previous = current.navigation.getCurrentRoute();
    const remove = current.navigation.addListener('state', () => {
        const next = current.navigation.getCurrentRoute();
        if (previous?.key === next?.key) return;
        cancel();
        if (next?.name === 'HomeCardDetail') return;
        const read = current.reading;
        current.reading = null;
        if (next && lists.has(previous?.name) && details.has(next.name)) {
            current.reading = {
                name: next.name,
                returnKey: previous.key,
                readyAt: read?.name === next.name ? read.readyAt : undefined,
            };
        } else if (read?.returnKey && read.readyAt && next?.key === read.returnKey && Date.now() - read.readyAt >= MIN_READING_TIME) {
            maybeRequestReview('read');
        }
        previous = next;
    });
    const keyboard = Keyboard.addListener('keyboardWillShow', cancel);
    current.stopWatching = () => {
        remove();
        keyboard.remove();
        current.reading = null;
        current.stopWatching = null;
    };
}

async function refresh(current) {
    if (session !== current || current.requested || AppState.currentState !== 'active') return;
    const now = Date.now();
    const day = macauDay(now);
    if (current.day === day) return;
    current.day = day;
    current.eligible = false;
    current.stopWatching?.();
    const version = Application.nativeApplicationVersion;
    if (!version) return;
    if (!current.preview) {
        const { getLocalStorage, setLocalStorageSilently } = require('./storageKits');
        if (!current.history) {
            const stored = await getLocalStorage(KEY);
            if (stored instanceof Error || (stored != null && !Array.isArray(stored.activeDays))) return;
            current.history = stored ?? { activeDays: [] };
        }
        const history = current.history;
        const days = history.activeDays.filter(value => Number.isInteger(value) && value > day - 30 && value < day);
        const activeDays = [...new Set(days)].slice(1 - MIN_ACTIVE_DAYS).concat(day);
        if (!history.activeDays.includes(day)) {
            const next = { ...history, activeDays };
            if (await setLocalStorageSilently(KEY, next) !== 'ok') return;
            current.history = next;
        }
        if (activeDays.length < MIN_ACTIVE_DAYS || history.lastRequestedVersion === version ||
            now - history.lastRequestedAt < 120 * DAY) return;
        current.installedAt ??= (await Application.getInstallationTimeAsync()).getTime();
        if (!(now - current.installedAt >= 14 * DAY)) return;
    }
    // 先兼容仍未包含 ExpoStoreReview 的舊開發版，避免載入套件時拋出原生模組錯誤。
    if (!requireOptionalNativeModule('ExpoStoreReview')) return;
    const store = require('expo-store-review');
    if (!await store.isAvailableAsync() || session !== current || day !== current.day) return;
    current.store = store;
    current.eligible = true;
    watchRoutes(current);
}

export function startStoreReview(navigation) {
    const current = {
        navigation,
        // 開發版驗收只模擬達標，不讀寫日常的使用與冷卻紀錄。
        preview: __DEV__ && process.env.EXPO_PUBLIC_STORE_REVIEW_PREVIEW === '1',
    };
    session = current;
    const activate = () => {
        // 冷啟動不阻塞首屏。舊版原生程式缺少模組或本機資料無法讀取時略過邀請。
        refresh(current).catch(() => {});
    };
    const startup = setTimeout(activate, 1000);
    const foreground = AppState.addEventListener('change', state => {
        if (state === 'active') {
            activate();
        } else {
            current.reading = null;
            cancel();
        }
    });
    return () => {
        clearTimeout(startup);
        foreground.remove();
        current.stopWatching?.();
        cancel();
        session = null;
    };
}

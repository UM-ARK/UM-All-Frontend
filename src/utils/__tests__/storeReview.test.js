import { dirname } from 'node:path';
import React, { act } from 'react';
import { AppState, Keyboard, View } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Application from 'expo-application';
import * as Store from 'expo-store-review';
import { getLocalStorage, setLocalStorageSilently } from '../storageKits';
import { logToFirebase } from '../firebaseAnalytics';
import { maybeRequestReview, noteReviewReading, setReviewOverlay, startStoreReview, StoreReviewRoot } from '../storeReview.ios';
import * as other from '../storeReview.js';

jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn() }));
jest.mock('../firebaseAnalytics', () => ({ logToFirebase: jest.fn() }));
jest.mock('expo-application', () => ({
    nativeApplicationVersion: '2.0',
    getInstallationTimeAsync: jest.fn(),
}));
jest.mock('expo-store-review', () => ({
    isAvailableAsync: jest.fn(),
    requestReview: jest.fn(),
}));
jest.mock('../storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorageSilently: jest.fn(),
}));

const DAY = 86400000;
const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));
const now = Date.parse('2026-12-29T08:00:00+08:00');
const today = Math.floor(now / DAY);
const week = [6, 5, 4, 3, 2, 1, 0].map(offset => today - offset);
const advance = ms => jest.advanceTimersByTimeAsync(ms);
let stop, route, navigate, changeState, showKeyboard;
const navigation = {
    getCurrentRoute: () => route,
    addListener: jest.fn((_, callback) => {
        navigate = next => {
            route = next;
            callback();
        };
        return () => { navigate = null; };
    }),
};

const originalState = AppState.currentState;
beforeEach(() => {
    jest.useFakeTimers({ now });
    jest.clearAllMocks();
    route = { name: 'FeaturesHome', key: 'services' };
    AppState.currentState = 'active';
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, callback) => {
        changeState = state => {
            AppState.currentState = state;
            callback(state);
        };
        return { remove: jest.fn() };
    });
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
    jest.spyOn(Keyboard, 'addListener').mockImplementation((_, callback) => {
        showKeyboard = callback;
        return { remove: jest.fn() };
    });
    Application.getInstallationTimeAsync.mockResolvedValue(new Date(now - 14 * DAY));
    requireOptionalNativeModule.mockReturnValue({});
    getLocalStorage.mockResolvedValue({ activeDays: week });
    setLocalStorageSilently.mockResolvedValue('ok');
    Store.isAvailableAsync.mockResolvedValue(true);
    Store.requestReview.mockResolvedValue(undefined);
});

afterEach(() => {
    stop?.();
    stop = null;
    setReviewOverlay('sheet', false);
    AppState.currentState = originalState;
    jest.restoreAllMocks();
    jest.useRealTimers();
});

async function start() {
    stop = startStoreReview(navigation);
    await advance(1100);
}

test('Android、Web 使用普通容器，沒有儲存、監聽或評價請求', () => {
    expect(other.StoreReviewRoot).toBe(View);
    other.startStoreReview(navigation);
    other.noteReviewReading('news');
    other.maybeRequestReview('features');
    expect(AppState.addEventListener).not.toHaveBeenCalled();
    expect(getLocalStorage).not.toHaveBeenCalled();
    expect(navigation.addListener).not.toHaveBeenCalled();
    expect(Store.requestReview).not.toHaveBeenCalled();
});

test('舊版升級沒有歷史時從今天算起，同日多次返回前景不再讀寫，跨澳門午夜才新增一天', async () => {
    getLocalStorage.mockResolvedValue(undefined);
    await start();
    for (let i = 0; i < 100; i++) {
        changeState('background');
        changeState('active');
        maybeRequestReview('features');
    }
    expect(getLocalStorage).toHaveBeenCalledTimes(1);
    expect(setLocalStorageSilently).toHaveBeenCalledTimes(1);
    expect(Store.isAvailableAsync).not.toHaveBeenCalled();
    expect(navigation.addListener).not.toHaveBeenCalled();
    jest.setSystemTime(Date.parse('2026-12-30T00:00:00+08:00'));
    changeState('active');
    await advance(1);
    expect(setLocalStorageSilently).toHaveBeenLastCalledWith(expect.any(String), { activeDays: [today, today + 1] });
});

test('七個不同活躍日即可，排除三十日前的紀錄，同時發生多個操作只請求一次', async () => {
    const previous = [31, 30, 29, 20, 19, 19, 8, 7, 2].map(offset => today - offset);
    getLocalStorage.mockResolvedValue({ activeDays: previous });
    await start();
    expect(setLocalStorageSilently).toHaveBeenCalledWith(expect.any(String), {
        activeDays: [29, 20, 19, 8, 7, 2, 0].map(offset => today - offset),
    });
    await advance(5000);
    expect(Store.requestReview).not.toHaveBeenCalled();
    for (let i = 0; i < 100; i++) maybeRequestReview('features');
    await advance(1999);
    expect(Store.requestReview).not.toHaveBeenCalled();
    await advance(1);
    expect(Store.requestReview).toHaveBeenCalledTimes(1);
    expect(logToFirebase.mock.calls).toEqual([['store_review_request', { source: 'features' }]]);
    expect(setLocalStorageSilently).toHaveBeenCalledTimes(2);
    expect(setLocalStorageSilently).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({
        lastRequestedAt: Date.now(), lastRequestedVersion: '2.0',
    }));
    changeState('active');
    maybeRequestReview('features');
    await advance(3000);
    expect(Store.requestReview).toHaveBeenCalledTimes(1);
});

test.each([
    ['只有六天', { activeDays: [today - 30, ...week.slice(1)] }],
    ['日期重複', { activeDays: [today - 1, ...week.slice(1)] }],
    ['同版本', { activeDays: week, lastRequestedVersion: '2.0', lastRequestedAt: now - 150 * DAY }],
    ['跨版本冷卻中', { activeDays: week, lastRequestedVersion: '1.0', lastRequestedAt: now - 119 * DAY }],
    ['讀取失敗', new Error('storage')],
    ['無效紀錄', { activeDays: 'invalid' }],
])('%s 不會請求評分', async (_, history) => {
    getLocalStorage.mockResolvedValue(history);
    await start();
    maybeRequestReview('features');
    await advance(3000);
    expect(Store.requestReview).not.toHaveBeenCalled();
    expect(Store.isAvailableAsync).not.toHaveBeenCalled();
});

test.each(['安裝未滿十四天', '儲存失敗', 'TestFlight', '舊版缺少模組', '原生模組不可用'])('%s 略過且不跳轉商店', async reason => {
    if (reason === '安裝未滿十四天') Application.getInstallationTimeAsync.mockResolvedValue(new Date(now - 13 * DAY));
    if (reason === '儲存失敗') {
        getLocalStorage.mockResolvedValue({ activeDays: week.slice(0, 6) });
        setLocalStorageSilently.mockResolvedValue(new Error('storage'));
    }
    if (reason === 'TestFlight') Store.isAvailableAsync.mockResolvedValue(false);
    if (reason === '舊版缺少模組') requireOptionalNativeModule.mockReturnValue(null);
    if (reason === '原生模組不可用') Store.isAvailableAsync.mockRejectedValue(new Error('native'));
    await start();
    maybeRequestReview('features');
    await advance(3000);
    expect(Store.requestReview).not.toHaveBeenCalled();
    if (reason === '舊版缺少模組') expect(Store.isAvailableAsync).not.toHaveBeenCalled();
});

test('只有等候期間才掛接觸碰，繼續操作就取消，之後仍可重新觸發', async () => {
    const previous = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const root = createRoot();
    try {
        await act(async () => root.render(<StoreReviewRoot testID="review-root" />));
        const touch = () => root.container.queryAll(node => node.props.testID === 'review-root')[0].props.onTouchStart;
        await start();
        expect(touch()).toBeUndefined();
        await act(async () => maybeRequestReview('features'));
        await act(async () => touch()());
        await advance(3000);
        expect(Store.requestReview).not.toHaveBeenCalled();
        expect(setLocalStorageSilently).not.toHaveBeenCalled();
        expect(touch()).toBeUndefined();
        await act(async () => maybeRequestReview('features'));
        await act(async () => advance(2000));
        expect(Store.requestReview).toHaveBeenCalledTimes(1);
        expect(touch()).toBeUndefined();
    } finally {
        await act(async () => root.unmount());
        global.IS_REACT_ACT_ENVIRONMENT = previous;
    }
});

test.each(['background', 'route', 'keyboard', 'sheet', 'unmount'])('等待時發生 %s 取消，不消耗冷卻', async reason => {
    await start();
    maybeRequestReview('features');
    await advance(1000);
    if (reason === 'background') {
        changeState('background');
        changeState('active');
    }
    if (reason === 'route') navigate({ name: 'FeaturesHome', key: 'other' });
    if (reason === 'keyboard') showKeyboard();
    if (reason === 'sheet') {
        setReviewOverlay('sheet', true);
        setReviewOverlay('sheet', false);
    }
    if (reason === 'unmount') {
        stop();
        stop = null;
    }
    await advance(3000);
    expect(Store.requestReview).not.toHaveBeenCalled();
    expect(setLocalStorageSilently).not.toHaveBeenCalled();
});

test('新版本滿 120 天，面板關閉後才可因課表操作請求；原生失敗亦不連續重試', async () => {
    getLocalStorage.mockResolvedValue({ activeDays: week, lastRequestedVersion: '1.0', lastRequestedAt: now - 120 * DAY });
    Store.requestReview.mockRejectedValue(new Error('no scene'));
    route = { name: 'CourseTimetableSegment', key: 'timetable' };
    await start();
    setReviewOverlay('sheet', true);
    maybeRequestReview('import');
    await advance(2100);
    expect(Store.requestReview).not.toHaveBeenCalled();
    setReviewOverlay('sheet', false);
    maybeRequestReview('image');
    await advance(2100);
    maybeRequestReview('import');
    await advance(2100);
    expect(Store.requestReview).toHaveBeenCalledTimes(1);
});

test('首頁卡片先載入再進入內層活動頁，仍可在返回原列表後邀請', async () => {
    const list = { name: 'NewsHome', key: 'home' };
    route = list;
    await start();
    route = { name: 'HomeCardDetail', key: 'card' };
    noteReviewReading('um');
    navigate({ name: 'UMEventDetail', key: 'event' });
    await advance(8000);
    navigate(list);
    await advance(2000);
    expect(Store.requestReview).toHaveBeenCalledTimes(1);
});

test.each([['news', 'NewsDetail'], ['harbor', 'HarborTopicDetail']])('%s 成功載入、停留後返回原列表才邀請', async (kind, name) => {
    const list = { name: 'NewsHome', key: 'home' };
    route = list;
    await start();
    navigate({ name, key: 'failed' });
    await advance(10000);
    navigate(list);
    await advance(2500);
    navigate({ name, key: 'brief' });
    noteReviewReading(kind);
    navigate(list);
    await advance(2500);
    expect(Store.requestReview).not.toHaveBeenCalled();
    navigate({ name, key: 'read' });
    noteReviewReading(kind);
    await advance(8000);
    expect(Store.requestReview).not.toHaveBeenCalled();
    navigate(list);
    await advance(2000);
    expect(Store.requestReview).toHaveBeenCalledTimes(1);
});

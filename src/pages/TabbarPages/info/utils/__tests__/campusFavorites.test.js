import { formatFavoriteEventSchedule, nextEventDay } from '../umEventAgenda';
import en from '../../../../../i18n/en-us.json';

const mockStorage = new Map();
let mockSandbox;
let mockAppState;
const mockWrite = jest.fn(async (key, value) => {
    mockStorage.set(key, JSON.stringify(value));
    return 'ok';
});
const mockRemove = jest.fn(async keys => {
    keys.forEach(key => mockStorage.delete(key));
    return 'ok';
});

jest.mock('../../../../../utils/storageKits', () => ({
    getLocalStorageKeys: async () => [...mockStorage.keys()],
    getLocalStorage: async key => JSON.parse(mockStorage.get(key)),
    setLocalStorageSilently: mockWrite,
    removeLocalStorageItems: mockRemove,
}));
jest.mock('../../../../../utils/pathMap', () => ({ CAMPUS_SANDBOX: mockSandbox }));
jest.mock('react', () => ({ useSyncExternalStore: (subscribe, read) => ({ subscribe, read }) }));
jest.mock('react-native', () => ({
    AppState: {
        addEventListener: (name, listener) => {
            mockAppState = listener;
            return { remove: () => {mockAppState = null;} };
        },
    },
}));

const reload = (sandbox = false) => {
    jest.resetModules();
    mockSandbox = sandbox;
    return require('../campusFavorites');
};
const lecture = {
    _id: 'source-id', itemId: 9, lastModified: '2026-12-01T10:00:00+08:00',
    common: { dateFrom: '2026-12-07', timeTo: '1970-01-01T15:00:00+08:00' },
    details: [{ title: '講座' }],
};
const event = { kind: 'event', item: lecture, arkEventId: 'ark-id' };
const news = { kind: 'news', item: { _id: '9', details: [{ title: '新聞', content: '新聞正文' }] } };
const bulletin = { kind: 'bulletin', item: {
    id: 9, titleZh: '通知', url: 'https://e-bulletin.um.edu.mo/notice/9/', sections: [{ html: '受限正文' }],
} };
const beforeEnd = Date.parse('2026-12-07T06:59:00Z');

beforeEach(() => {
    jest.useFakeTimers({ now: beforeEnd });
    jest.clearAllMocks();
    mockStorage.clear();
    mockAppState = null;
});

afterEach(() => {
    jest.useRealTimers();
});

it('不同來源的同號內容分開保存，跨日活動只存一次，重開後仍有詳情和原文連結', async () => {
    const store = reload();
    await store.setCampusFavorite(event, 'save');
    await store.setCampusFavorite({ ...event, item: { ...lecture, _id: 'other' } }, 'save');
    await store.setCampusFavorite(news, 'save');
    await store.setCampusFavorite(bulletin, 'save');
    expect(mockWrite).toHaveBeenCalledTimes(3);
    expect(await reload(true).getCampusFavorite('event', lecture)).toBeNull();
    const reopened = reload();
    expect(await reopened.getCampusFavorite('event', lecture)).toMatchObject(event);
    expect(await reopened.getCampusFavorite('news', news.item)).toMatchObject(news);
    expect((await reopened.getCampusFavorite('bulletin', bulletin.item)).item).toEqual({
        id: 9, titleZh: '通知', url: bulletin.item.url,
    });
});

it('並行置頂最多三項，取消置頂後仍收藏，取消收藏一併移除置頂', async () => {
    const store = reload();
    const fourth = { kind: 'news', item: { _id: 'another' } };
    const results = await Promise.allSettled([event, news, bulletin, fourth].map(
        source => store.setCampusFavorite(source, 'pin'),
    ));
    expect(results.map(result => result.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'rejected']);
    expect(results[3].reason.code).toBe('PIN_LIMIT');
    expect(await store.getCampusFavorite('news', fourth.item)).toBeNull();
    await store.setCampusFavorite(event, 'unpin');
    await store.setCampusFavorite(fourth, 'pin');
    await store.setCampusFavorite(news, 'remove');
    const reopened = reload();
    expect(await reopened.getCampusFavorite('event', lecture)).toMatchObject({ pinnedAt: null, savedAt: beforeEnd });
    expect(await reopened.getCampusFavorite('news', fourth.item)).toMatchObject({ pinnedAt: beforeEnd });
    expect(await reopened.getCampusFavorite('news', news.item)).toBeNull();
});

it('無收藏時只載入一次，來源重新整理和每分鐘計時不刷新列表', async () => {
    const store = reload();
    const view = store.useCampusFavorites();
    const listener = jest.fn();
    const unsubscribe = view.subscribe(listener);
    await store.getCampusFavorite('event', lecture);
    listener.mockClear();
    await store.syncCampusFavorites({ events: [lecture] });
    jest.advanceTimersByTime(120000);
    expect(listener).not.toHaveBeenCalled();
    expect(mockWrite).not.toHaveBeenCalled();
    unsubscribe();
});

it.each(['到達結束時間', '回到前台'])('%s時自動解除置頂，保留收藏且不可重新置頂', async reason => {
    const store = reload();
    const view = store.useCampusFavorites();
    const unsubscribe = view.subscribe(jest.fn());
    await store.setCampusFavorite(event, 'pin');
    expect(view.read().favorites[0].pinnedAt).toBe(beforeEnd);
    if (reason === '回到前台') {
        jest.setSystemTime(beforeEnd + 60000);
        mockAppState('active');
    } else {
        jest.advanceTimersByTime(60000);
    }
    expect(await store.getCampusFavorite('event', lecture)).toMatchObject({ pinnedAt: null });
    await expect(store.setCampusFavorite(event, 'pin')).rejects.toMatchObject({ code: 'EVENT_ENDED' });
    unsubscribe();
    expect(mockAppState).toBeNull();
});

it('離線期間過期的活動重開後首次讀取已解除置頂', async () => {
    await reload().setCampusFavorite(event, 'pin');
    jest.setSystemTime(beforeEnd + 60000);
    expect(await reload().getCampusFavorite('event', lecture)).toMatchObject({ pinnedAt: null });
});

it('新活動資料更新後，較舊快取不能覆蓋改期資料或取消置頂，來源移出列表仍保留收藏', async () => {
    const store = reload();
    await store.setCampusFavorite(event, 'pin');
    await store.setCampusFavorite(news, 'save');
    const updated = {
        ...lecture, common: { dateFrom: '2026-12-30' }, lastModified: '2026-12-02T10:00:00+08:00',
    };
    await store.syncCampusFavorites({ events: [updated], meta: { 9: { id: 'updated-id' } } });
    jest.setSystemTime(beforeEnd + 60000);
    await store.syncCampusFavorites({ events: [lecture] });
    await store.syncCampusFavorites({ events: [], news: [] });
    expect(await store.getCampusFavorite('event', lecture)).toMatchObject({
        item: updated, arkEventId: 'updated-id', pinnedAt: beforeEnd,
    });
    expect(await store.getCampusFavorite('news', news.item)).toMatchObject(news);
    expect(mockWrite).toHaveBeenCalledTimes(3);
});

it('存入或移除失敗不改畫面狀態，之後仍能重試', async () => {
    const store = reload();
    mockWrite.mockResolvedValueOnce(new Error('儲存失敗'));
    await expect(store.setCampusFavorite(event, 'save')).rejects.toThrow();
    expect(await store.getCampusFavorite('event', lecture)).toBeNull();
    await store.setCampusFavorite(event, 'pin');
    mockRemove.mockResolvedValueOnce(new Error('移除失敗'));
    await expect(store.setCampusFavorite(event, 'remove')).rejects.toThrow();
    expect(await store.getCampusFavorite('event', lecture)).toMatchObject({ pinnedAt: beforeEnd });
    await store.setCampusFavorite(event, 'remove');
    expect(await store.getCampusFavorite('event', lecture)).toBeNull();
});

describe('formatFavoriteEventSchedule', () => {
    const schedule = (common, compact, language = 'tc') => formatFavoriteEventSchedule({ common }, {
        now: beforeEnd, compact, language,
        t: (key, options) => (language === 'en' ? en.common[key] : key).replace('{{date}}', options?.date),
    });
    const exhibition = { dateFrom: '2026-11-19', dateTo: '2027-03-31', timeFrom: '1970-01-01T08:00:00+08:00' };

    it('進行中只顯示結束日，置頂省略狀態，收藏仍沿用 itemId', () => {
        expect(schedule(exhibition, true)).toBe('至 3月31日');
        expect(schedule(exhibition, false)).toBe('進行中 · 至 3月31日');
        expect(schedule(exhibition, true, 'en')).toBe('Until Mar 31');
        expect(schedule(exhibition, false, 'en')).toBe('Ongoing · Until Mar 31');
        expect(reload().campusFavoriteKey('event', { ...lecture, common: exhibition })).toBe('event:9');
    });

    it.each([true, false])('精簡模式 %s，未開始用開始日，已結束保留原日期', compact => {
        const future = { ...exhibition, dateFrom: '2026-12-10', recurringDaysOfWeek: [1] };
        expect(schedule(future, compact)).toBe('12月10日 開始');
        expect(schedule(future, compact, 'en')).toBe('Starts Dec 10');
        expect(schedule({ ...exhibition, dateTo: '2026-12-06' }, compact)).toBe('2026-12-06');
    });

    it('短期活動保留最近一場的日期和鐘點', () => {
        const today = { ...lecture.common, timeFrom: '1970-01-01T14:30:00+08:00' };
        const weekly = { ...today, dateTo: '2026-12-13', recurringDaysOfWeek: [2] };
        expect(schedule(today, true)).toBe('今天 14:30');
        expect(schedule(weekly, true)).toBe('明天 14:30');
        expect(schedule(weekly, false)).toBe('2026-12-08 14:30');
        expect(schedule({ ...today, dateFrom: '2027-01-05' }, true)).toBe('1月5日 14:30');
    });
});

it('按澳門時間處理全日與跨午夜活動', () => {
    const allDay = { common: { dateFrom: '2026-12-07' } };
    expect(nextEventDay(allDay, '2026-12-07T15:59:59Z')).toBe('2026-12-07');
    expect(nextEventDay(allDay, '2026-12-07T16:00:00Z')).toBe('');
    const overnight = { common: {
        dateFrom: '2026-12-07', timeFrom: '1970-01-01T23:00:00+08:00', timeTo: '1970-01-01T01:30:00+08:00',
    } };
    expect(nextEventDay(overnight, '2026-12-07T17:29:00Z')).toBe('2026-12-07');
    expect(nextEventDay(overnight, '2026-12-07T17:30:00Z')).toBe('');
});

it('每週活動今日結束後跳至下次開放日期，只在最後一場後結束', () => {
    const recurring = { common: { ...lecture.common, dateTo: '2026-12-17', recurringDaysOfWeek: [1, 3] } };
    expect(nextEventDay(recurring, beforeEnd)).toBe('2026-12-07');
    expect(nextEventDay(recurring, beforeEnd + 60000)).toBe('2026-12-09');
    expect(nextEventDay(recurring, '2026-12-16T06:59:59Z')).toBe('2026-12-16');
    expect(nextEventDay(recurring, '2026-12-16T07:00:00Z')).toBe('');
});

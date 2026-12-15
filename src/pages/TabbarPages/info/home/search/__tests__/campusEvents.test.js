jest.mock('axios', () => ({
    get: jest.fn(),
}));
jest.mock('../../../../../../utils/pathMap', () => ({
    BASE_HOST: 'https://umall.one',
    UM_EVENTS_API_BASE: 'https://events.test/api/v2/um-events',
}));
jest.mock('../../../../../../i18n/i18n', () => ({
    __esModule: true,
    default: { resolvedLanguage: 'tc', language: 'tc' },
}));
jest.mock('../../../../../../utils/browser', () => ({
    openLink: jest.fn(),
}));
jest.mock('../../../../../../utils/firebaseAnalytics', () => ({
    logToFirebase: jest.fn(),
}));
jest.mock('../../../../../../navigation/modalNavigation', () => ({
    navigateAfterDismissingModals: jest.fn(),
}));

import axios from 'axios';
import i18n from '../../../../../../i18n/i18n';
import { openLink } from '../../../../../../utils/browser';
import { logToFirebase } from '../../../../../../utils/firebaseAnalytics';
import { navigateAfterDismissingModals } from '../../../../../../navigation/modalNavigation';
import { openCampusEvent, searchCampusEvents } from '../campusEvents';

const makeUmItem = (overrides = {}) => ({
    id: 'um:0123456789abcdef01234567',
    source: 'um',
    title: '後端標題',
    organizer: '後端主辦',
    image: 'http://img.test/poster.jpg',
    startdatetime: '2026-03-05T10:00:00+08:00',
    enddatetime: '2026-03-06T12:00:00+08:00',
    status: 'upcoming',
    um_event: {
        common: { itemId: '0123456789abcdef01234567' },
        details: [
            { locale: 'zh_TW', title: '中文活動', organizedBys: '學生會' },
            { locale: 'en_US', title: 'English Event', organizedBys: 'Student Union' },
        ],
    },
    ark_event_id: 'ark0123456789abcdef01234',
    discussion: { reply_count: 2 },
    ...overrides,
});

const makeArkItem = (overrides = {}) => ({
    id: 'ark:activity-1',
    source: 'ark',
    title: 'ARK 活動',
    organizer: 'ARK 主辦',
    image: '',
    startdatetime: '2026-03-05T10:00:00Z',
    enddatetime: '2026-03-05T12:00:00Z',
    status: 'active',
    activity: {
        _id: 'activity-1',
        title: 'ARK 活動',
        type: 'EVENT',
        club_name: 'ARK 主辦',
        link: '',
    },
    activity_id: 'activity-1',
    ...overrides,
});

describe('campusEvents 校園搜尋活動結果', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        i18n.resolvedLanguage = 'tc';
        i18n.language = 'tc';
    });

    it('按契約發出搜尋請求並驗證回應格式', async () => {
        const signal = new AbortController().signal;
        axios.get.mockResolvedValueOnce({
            data: { items: [], has_more: false, page: 1, total: 0 },
        });

        const result = await searchCampusEvents({ query: '測試', page: 2, signal });

        expect(axios.get).toHaveBeenCalledWith(
            'https://events.test/api/v2/um-events/search/',
            {
                params: { q: '測試', page: 2, limit: 20 },
                signal,
                timeout: 8000,
            },
        );
        expect(result).toEqual({ items: [], hasMore: false });
    });

    it.each([
        [{}],
        [{ data: null }],
        [{ data: { items: {}, has_more: false } }],
        [{ data: { items: [], has_more: 'false' } }],
        [{ data: { items: [] } }],
    ])('回應格式錯誤時拋出錯誤 %#', async response => {
        axios.get.mockResolvedValueOnce(response);
        await expect(searchCampusEvents({ query: '測試' })).rejects.toThrow(
            'Invalid campus search response',
        );
    });

    it('網路錯誤與取消直接往上拋出', async () => {
        const error = Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' });
        axios.get.mockRejectedValueOnce(error);
        await expect(searchCampusEvents({ query: '測試' })).rejects.toBe(error);
    });

    it('繁中環境轉換澳大活動標題、主辦、海報與日期區間', async () => {
        axios.get.mockResolvedValueOnce({
            data: {
                items: [makeUmItem(), makeArkItem()],
                has_more: true,
            },
        });

        const result = await searchCampusEvents({ query: '活動' });

        expect(result.hasMore).toBe(true);
        const [umItem, arkItem] = result.items;
        expect(umItem).toMatchObject({
            id: 'um:0123456789abcdef01234567',
            source: 'um',
            title: '中文活動',
            organizer: '學生會',
            image: 'https://img.test/poster.jpg',
            subtitle: '3月5日–3月6日 · 學生會',
            ark_event_id: 'ark0123456789abcdef01234',
            discussion: { reply_count: 2 },
        });
        expect(umItem.um_event).toBeTruthy();
        expect(arkItem).toMatchObject({
            id: 'ark:activity-1',
            source: 'ark',
            title: 'ARK 活動',
            organizer: 'ARK 主辦',
            image: null,
            subtitle: '3月5日 · ARK 主辦',
            activity_id: 'activity-1',
        });
        expect(arkItem.activity).toBeTruthy();
    });

    it('英文環境使用英文日期與英文詳情文字', async () => {
        i18n.resolvedLanguage = 'en';
        i18n.language = 'tc';
        axios.get.mockResolvedValueOnce({
            data: { items: [makeUmItem()], has_more: false },
        });

        const result = await searchCampusEvents({ query: 'event' });

        expect(result.items[0]).toMatchObject({
            title: 'English Event',
            organizer: 'Student Union',
            subtitle: 'Mar 5–Mar 6 · Student Union',
        });
    });

    it('無 um_event 詳情時回退欄位並以 activity.club_name 補主辦', async () => {
        axios.get.mockResolvedValueOnce({
            data: {
                items: [
                    makeArkItem({ organizer: '', image: 'https://img.test/a.png' }),
                ],
                has_more: false,
            },
        });

        const result = await searchCampusEvents({ query: 'ark' });

        expect(result.items[0]).toMatchObject({
            title: 'ARK 活動',
            organizer: 'ARK 主辦',
            image: 'https://img.test/a.png',
            subtitle: '3月5日 · ARK 主辦',
        });
    });

    it('相對海報路徑補上主機，避免無效圖片 URL', async () => {
        axios.get.mockResolvedValueOnce({
            data: {
                items: [
                    makeArkItem({
                        image: '/static/images/activity/a/cover.png',
                    }),
                ],
                has_more: false,
            },
        });

        const result = await searchCampusEvents({ query: 'ark' });

        expect(result.items[0].image).toBe(
            'https://umall.one/static/images/activity/a/cover.png',
        );
    });

    it('日期無效時不顯示 Invalid date', async () => {
        axios.get.mockResolvedValueOnce({
            data: {
                items: [
                    makeArkItem({
                        startdatetime: '',
                        enddatetime: 'not-a-date',
                    }),
                ],
                has_more: false,
            },
        });

        const result = await searchCampusEvents({ query: 'ark' });

        expect(result.items[0].subtitle).toBe('ARK 主辦');
    });

    it('開啟澳大活動詳情時帶齊 data、arkEventId 與 discussion', () => {
        const navigation = {};
        const item = makeUmItem();

        openCampusEvent(navigation, item);

        expect(navigateAfterDismissingModals).toHaveBeenCalledWith(
            navigation,
            'UMEventDetail',
            {
                data: item.um_event,
                arkEventId: item.ark_event_id,
                discussion: item.discussion,
            },
        );
    });

    it('澳大活動無關聯欄位時不傳 arkEventId 與 discussion', () => {
        const navigation = {};
        const item = makeUmItem({
            ark_event_id: '',
            discussion: null,
        });

        openCampusEvent(navigation, item);

        expect(navigateAfterDismissingModals).toHaveBeenCalledWith(
            navigation,
            'UMEventDetail',
            { data: item.um_event },
        );
    });

    it('開啟 ARK 活動詳情時傳入 activity data 與 eventId', () => {
        const navigation = {};
        const item = makeArkItem();

        openCampusEvent(navigation, item);

        expect(navigateAfterDismissingModals).toHaveBeenCalledWith(
            navigation,
            'EventDetail',
            {
                eventId: 'activity-1',
                data: item.activity,
            },
        );
    });

    it('ARK 活動缺少 activity 時以 activity_id 或 id 後備開啟', () => {
        const navigation = {};
        openCampusEvent(navigation, {
            id: 'ark:fallback',
            activity_id: 'activity-2',
        });

        expect(navigateAfterDismissingModals).toHaveBeenCalledWith(
            navigation,
            'EventDetail',
            { eventId: 'activity-2' },
        );
    });

    it('ARK 網站活動以 openLink 開啟並記錄埋點', () => {
        const navigation = {};
        openCampusEvent(
            navigation,
            makeArkItem({
                activity: {
                    _id: 'activity-3',
                    type: 'WEBSITE',
                    link: 'https://um.edu.mo/event',
                },
            }),
        );

        expect(openLink).toHaveBeenCalledWith('https://um.edu.mo/event');
        expect(logToFirebase).toHaveBeenCalledWith('funcUse', {
            funcName: 'campus_search_ark_website',
        });
        expect(navigateAfterDismissingModals).not.toHaveBeenCalled();
    });

    it('無效項目安全返回且不導航', () => {
        const navigation = {};
        openCampusEvent(navigation, null);
        openCampusEvent(navigation, {});

        expect(navigateAfterDismissingModals).not.toHaveBeenCalled();
        expect(openLink).not.toHaveBeenCalled();
    });
});

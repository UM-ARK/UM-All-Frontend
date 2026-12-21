jest.mock('../../../../../utils/pathMap', () => ({
    CAMPUS_SANDBOX: false, UM_EVENTS_API_BASE: '/api/v2/um-events',
}));
jest.mock('../../../../../utils/storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorageSilently: jest.fn(),
}));
jest.mock('../../../../../navigation/modalNavigation', () => ({ navigateAfterDismissingModals: jest.fn() }));
jest.mock('../../../../../utils/firebaseAnalytics', () => ({ logToFirebase: jest.fn() }));

import { navigateAfterDismissingModals } from '../../../../../navigation/modalNavigation';
import { bulletinTitle, openBulletin, searchBulletins } from '../bulletinDisplay';
import { loadBulletins, filterBulletins } from '../umBulletins';

test('公告分頁及綜合搜尋共用雙欄，切頁不重抓，搜尋詞不送往校方', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-17T01:16:00+08:00'));
    const original = global.fetch;
    const rows = Array.from({ length: 21 }, (_, i) => ({
        id: 479216 + i, chi_subject: '水質測試結果', eng_subject: 'Water Quality Test Results',
        department: 'HSEO', published_date: '2026-12-16', 'bulletin-board': [i === 20 ? 'Staff bulletin board' : 'Student bulletin board'],
    }));
    global.fetch = jest.fn().mockResolvedValue({
        ok: true, headers: { get: () => '"merged"' }, json: async () => rows,
    });
    try {
        const list = filterBulletins(await loadBulletins({ audience: 'all' }), '水質');
        const search = page => searchBulletins({ query: 'Water Quality HSEO', page, signal: { aborted: false } });
        const first = await search(1);
        const second = await search(2);
        expect(first.hasMore).toBe(true);
        expect(second.hasMore).toBe(false);
        expect([...first.items, ...second.items]).toEqual(list);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch.mock.calls[0][0]).toBe('/api/v2/um-events/bulletins/?fresh=1');
        expect(bulletinTitle(second.items[0], 'tc')).toBe('水質測試結果');
        const navigation = {};
        openBulletin(navigation, second.items[0], 'home_search');
        expect(navigateAfterDismissingModals).toHaveBeenCalledWith(navigation, 'BulletinDetail', {
            bulletin: second.items[0],
        });
    } finally {
        clock.mockRestore();
        global.fetch = original;
    }
});

test.each(['bulletin_list', 'info_feed', 'home_search'])('%s 只開啟校方公告的原生詳情', source => {
    const navigation = {};
    const item = { id: 566247, url: 'https://e-bulletin.um.edu.mo/notice/566247/' };
    navigateAfterDismissingModals.mockClear();
    openBulletin(navigation, { ...item, url: 'https://example.org/notice/566247/' }, source);
    expect(navigateAfterDismissingModals).not.toHaveBeenCalled();
    openBulletin(navigation, item, source);
    expect(navigateAfterDismissingModals).toHaveBeenCalledWith(navigation, 'BulletinDetail', { bulletin: item });
});

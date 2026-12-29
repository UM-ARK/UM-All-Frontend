jest.mock('../../../../../utils/pathMap', () => ({
    CAMPUS_SANDBOX: false,
    UM_EVENTS_API_BASE: 'http://localhost:8019/api/v2/um-events',
}));

jest.mock('../../../../../utils/storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorageSilently: jest.fn(),
}));

const originalFetch = global.fetch;
const now = Date.parse('2026-12-17T01:16:00+08:00');

const jsonResponse = data => Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(data),
});

const rawBulletin = overrides => ({
    id: 100,
    published_date: '2026-12-10',
    eng_subject: 'English title',
    chi_subject: '中文標題',
    category: 'Bulletin / 公告',
    permalink: 'https://e-bulletin.um.edu.mo/notice/100/',
    department: 'SAO',
    'bulletin-board': ['Student bulletin board'],
    ...overrides,
});

describe('umBulletins', () => {
    let storageKits;
    let umBulletins;

    beforeEach(() => {
        jest.resetModules();
        jest.clearAllMocks();
        jest.useRealTimers();
        jest.spyOn(Date, 'now').mockReturnValue(now);
        storageKits = require('../../../../../utils/storageKits');
        storageKits.getLocalStorage.mockResolvedValue(undefined);
        storageKits.setLocalStorageSilently.mockResolvedValue('ok');
        global.fetch = jest.fn();
        umBulletins = require('../umBulletins');
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        global.fetch = originalFetch;
    });

    test('舊後端回退雙欄、按 ID 去重、解碼標題、過濾不安全連結並按日期倒序', async () => {
        global.fetch.mockReturnValueOnce(jsonResponse([rawBulletin({ id: 999 })])).mockReturnValueOnce(jsonResponse([
            rawBulletin({
                id: 1,
                published_date: '2026-12-01',
                chi_subject: '較早 &amp; 公告',
                eng_subject: 'Earlier &#8217;notice',
                department: false,
                permalink: 'javascript:alert(1)',
            }),
            rawBulletin({
                id: '3',
                published_date: '2026-12-12',
                permalink: 'https://e-bulletin.um.edu.mo/notice/3/',
            }),
            rawBulletin({
                id: 4,
                published_date: '2026-12-13',
                permalink: 'http://e-bulletin.um.edu.mo/notice/4/',
            }),
        ])).mockReturnValueOnce(jsonResponse([
            rawBulletin({
                id: 2,
                published_date: '2026-12-16',
                chi_subject: '最新 &quot;公告&quot;',
                eng_subject: 'Latest &ndash; notice',
                permalink: 'https://example.com/phishing',
                'bulletin-board': ['Staff bulletin board'],
            }),
            rawBulletin({ id: '4', 'bulletin-board': 'Staff bulletin board' }),
        ]));

        const items = await umBulletins.loadBulletins({ audience: 'all' });

        expect(global.fetch).toHaveBeenCalledTimes(3);
        expect(global.fetch.mock.calls[1][0]).toBe(umBulletins.UM_BULLETINS_URL);
        expect(global.fetch.mock.calls[2][0]).toBe(umBulletins.UM_STAFF_BULLETINS_URL);
        expect(global.fetch.mock.calls[0][1].signal).toBeTruthy();
        expect(items).toEqual([
            {
                id: 2,
                audiences: ['staff'],
                titleZh: '最新 "公告"',
                titleEn: 'Latest – notice',
                department: 'SAO',
                category: 'Bulletin / 公告',
                date: '2026-12-16',
                url: 'https://e-bulletin.um.edu.mo/notice/2/',
            },
            {
                id: 4,
                audiences: ['student', 'staff'],
                titleZh: '中文標題',
                titleEn: 'English title',
                department: 'SAO',
                category: 'Bulletin / 公告',
                date: '2026-12-13',
                url: 'https://e-bulletin.um.edu.mo/notice/4/',
            },
            {
                id: 3,
                audiences: ['student'],
                titleZh: '中文標題',
                titleEn: 'English title',
                department: 'SAO',
                category: 'Bulletin / 公告',
                date: '2026-12-12',
                url: 'https://e-bulletin.um.edu.mo/notice/3/',
            },
            {
                id: 1,
                audiences: ['student'],
                titleZh: '較早 & 公告',
                titleEn: 'Earlier ’notice',
                department: '',
                category: 'Bulletin / 公告',
                date: '2026-12-01',
                url: 'https://e-bulletin.um.edu.mo/notice/1/',
            },
        ]);
        expect(umBulletins.filterBulletinsByAudience(items, 'student').map(item => item.id)).toEqual([4, 3, 1]);
        expect(umBulletins.filterBulletinsByAudience(items, 'staff').map(item => item.id)).toEqual([2, 4]);
        expect(storageKits.setLocalStorageSilently).toHaveBeenCalledWith(
            umBulletins.UM_BULLETINS_CACHE_KEY,
            expect.objectContaining({
                items,
                savedAt: expect.any(Number),
            }),
        );
    });

    test('5 分鐘內使用快取，逾期或 force 會重新讀取', async () => {
        global.fetch.mockImplementation(() => jsonResponse([]));
        const cached = [{ id: 7, date: '2026-12-10' }];
        storageKits.getLocalStorage.mockResolvedValue({
            items: cached,
            savedAt: now - umBulletins.UM_BULLETINS_CACHE_TTL_MS + 1,
        });

        await expect(umBulletins.loadBulletins({ audience: 'all' })).resolves.toBe(cached);
        expect(global.fetch).not.toHaveBeenCalled();

        await expect(umBulletins.loadBulletins({ force: true })).resolves.toEqual([]);
        expect(global.fetch).toHaveBeenCalledTimes(3);

        Date.now.mockReturnValue(now + umBulletins.UM_BULLETINS_CACHE_TTL_MS);
        storageKits.getLocalStorage.mockResolvedValue({
            items: cached,
            savedAt: now,
        });
        await expect(umBulletins.loadBulletins()).resolves.toEqual([]);
        expect(global.fetch).toHaveBeenCalledTimes(6);
    });

    test('readCachedBulletins 容忍無效資料並可讀回快取', async () => {
        storageKits.getLocalStorage.mockResolvedValueOnce({ items: 'bad' });
        storageKits.getLocalStorage.mockResolvedValueOnce({
            items: [{ id: 1, date: '2026-12-16' }],
            savedAt: 123,
        });

        await expect(umBulletins.readCachedBulletins()).resolves.toEqual([]);
        await expect(umBulletins.readCachedBulletins()).resolves.toEqual([{ id: 1, date: '2026-12-16' }]);
    });

    test('合併並發請求，失敗後清理 in-flight 並可重試', async () => {
        let resolveFetch;
        global.fetch.mockReturnValue(jsonResponse([])).mockReturnValueOnce(new Promise(resolve => {
            resolveFetch = resolve;
        }));

        const first = umBulletins.loadBulletins();
        const second = umBulletins.loadBulletins();
        for (let index = 0; index < 5; index += 1) {
            await Promise.resolve();
        }
        resolveFetch({
            ok: true,
            status: 200,
            headers: { get: () => '"v1"' },
            json: () => Promise.resolve([rawBulletin({ id: 5 })]),
        });

        const [firstItems, secondItems] = await Promise.all([first, second]);
        expect(firstItems).toEqual(secondItems);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        global.fetch.mockResolvedValueOnce({ status: 304, ok: false });
        await expect(umBulletins.loadBulletins({ force: true })).resolves.toEqual(firstItems);
        expect(global.fetch.mock.calls[1][1].headers).toEqual({ 'If-None-Match': '"v1"' });
    });

    test('請求失敗後可重試', async () => {
        global.fetch.mockReturnValue(jsonResponse([])).mockResolvedValueOnce({ ok: false, status: 503 })
            .mockRejectedValueOnce(new Error('network down'));
        await expect(umBulletins.loadBulletins()).rejects.toThrow('network down');

        global.fetch.mockResolvedValueOnce({ ok: false, status: 404 })
            .mockReturnValueOnce(jsonResponse([rawBulletin({ id: 8 })]));
        await expect(umBulletins.loadBulletins()).resolves.toHaveLength(1);
        expect(global.fetch).toHaveBeenCalledTimes(6);
    });

    test('沙盒只讀後端的原始公告陣列', async () => {
        jest.resetModules();
        require('../../../../../utils/storageKits').setLocalStorageSilently.mockResolvedValue('ok');
        require('../../../../../utils/pathMap').CAMPUS_SANDBOX = true;
        umBulletins = require('../umBulletins');
        global.fetch.mockReturnValue(jsonResponse([
            rawBulletin({ id: 9, 'bulletin-board': ['Staff bulletin board'] }),
        ]));

        await expect(umBulletins.loadBulletins({ audience: 'all' })).resolves.toEqual([
            expect.objectContaining({ id: 9, audiences: ['staff'] }),
        ]);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch.mock.calls[0][0]).toBe('http://localhost:8019/api/v2/um-events/bulletins/?fresh=1');
    });

    test('合併公告保留舊編號，學生及教職員共用同一則快取', async () => {
        global.fetch.mockResolvedValue({
            ...await jsonResponse([rawBulletin({
                id: 567163,
                aliasIds: [567430],
                'bulletin-board': ['Student bulletin board', 'Staff bulletin board'],
            })]),
            headers: { get: () => '"merged"' },
        });
        const items = await umBulletins.loadBulletins({ audience: 'student' });
        expect(items).toEqual([expect.objectContaining({
            id: 567163, aliasIds: [567430], audiences: ['student', 'staff'],
        })]);
        await expect(umBulletins.readCachedBulletins({ audience: 'staff' })).resolves.toEqual(items);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('請求超時會中止並報錯', async () => {
        jest.useFakeTimers();
        let signal;
        global.fetch.mockImplementation((url, options) => {
            signal = options.signal;
            return new Promise(() => {});
        });

        const expectation = expect(umBulletins.loadBulletins()).rejects.toThrow('讀取電子公告超時');
        for (let index = 0; index < 5; index += 1) {
            await Promise.resolve();
        }
        await jest.advanceTimersByTimeAsync(20000);

        await expectation;
        expect(signal.aborted).toBe(true);
    });

    test('只快取澳門今天及前 89 天的公告，跨日會淘汰最早一天', async () => {
        const dates = ['2026-09-18', '2026-09-19', '2026-12-17', '2026-12-18'];
        global.fetch.mockReturnValue(jsonResponse(dates.map((date, id) =>
            rawBulletin({ id: id + 1, published_date: date }),
        )));
        const items = await umBulletins.loadBulletins();
        expect(items.map(item => item.date)).toEqual(['2026-12-17', '2026-09-19']);
        Date.now.mockReturnValue(now + 86400000);
        expect(await umBulletins.readCachedBulletins()).toEqual([items[0]]);
    });

    test('filterBulletins 支援雙語、多詞及大小寫不敏感', () => {
        const items = [
            {
                id: 1,
                titleZh: '澳門大學 開放日',
                titleEn: 'UM Open Day',
            },
            {
                id: 2,
                titleZh: '圖書館 開放時間',
                titleEn: 'Library Opening Hours',
            },
        ];

        expect(umBulletins.filterBulletins(items, '澳門 開放')).toEqual([items[0]]);
        expect(umBulletins.filterBulletins(items, 'um DAY')).toEqual([items[0]]);
        expect(umBulletins.filterBulletins(items, '图书馆 library')).toEqual([items[1]]);
        expect(umBulletins.filterBulletins(items, '圖書館 library')).toEqual([items[1]]);
        expect(umBulletins.filterBulletins(items, '澳門 library')).toEqual([]);
        expect(umBulletins.filterBulletins(items, '   ')).toBe(items);
        expect(umBulletins.filterBulletins(null, 'um')).toEqual([]);
    });
});

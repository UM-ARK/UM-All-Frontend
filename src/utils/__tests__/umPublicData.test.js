jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorageSilently: jest.fn(),
}));
jest.mock('../pathMap', () => ({
    CAMPUS_SANDBOX: false,
    UM_EVENTS_API_BASE: '/api/v2/um-events',
    UM_API_EVENT: 'um/events',
    UM_API_NEWS: 'um/news',
    UM_API_CAR_PARK: 'um/parking',
    UM_API_TOKEN: 'test-only',
}));

const rows = [{
    itemId: 71, common: { dateFrom: '2026-12-19', publishDate: '2026-12-19' }, details: [{ title: '音樂會' }],
}];
const meta = { 71: { id: 'local-id', discussion: { topic_id: 4 } } };
const snapshot = { status: 200, data: { _embedded: rows, ark_meta: meta }, headers: { etag: '"demo"' } };

let get;
let cache;
let api;
beforeEach(() => {
    jest.resetModules();
    get = require('axios').get;
    cache = new Map();
    const storage = require('../storageKits');
    storage.getLocalStorage.mockImplementation(async key => cache.get(key));
    storage.setLocalStorageSilently.mockImplementation(async (key, data) => cache.set(key, data));
    api = require('../umPublicData');
});

it('日程合併同時請求，304 後沿用討論資料及更新檢查時間', async () => {
    get.mockResolvedValueOnce(snapshot).mockResolvedValueOnce({ status: 304 });
    const first = api.fetchUMPublicData('agenda');
    expect(api.fetchUMPublicData('agenda')).toBe(first);
    await first;
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0]).toEqual(['/api/v2/um-events/agenda/', expect.objectContaining({
        headers: { Accept: 'application/json' }, params: { fresh: 1 },
    })]);
    const saved = cache.get(api.EVENT_CACHE_KEY);
    saved.cachedAt -= 3600000;
    expect(await api.fetchUMPublicData('agenda')).toMatchObject({ items: rows, meta });
    expect(get.mock.calls[1][1].headers['If-None-Match']).toBe('"demo"');
    expect(cache.get(api.EVENT_CACHE_KEY).cachedAt).toBeGreaterThan(saved.cachedAt);
});

it.each([
    ['agenda', 'um/events', { data: { _embedded: rows } }],
    ['news', 'um/news', { status: 200, data: '<html>' }],
    ['news', 'um/news', { status: 304 }],
    ['news', 'um/news', { data: { _embedded: [null] } }],
    ['car-park', 'um/parking', { data: { _embedded: [] } }],
])('%s 快照缺失、舊版或格式異常時改用原校方接口', async (source, fallback, response) => {
    get.mockResolvedValueOnce(response).mockResolvedValueOnce({ data: { _embedded: rows } });
    const params = source === 'car-park' ? { date_from: '2026-12-19T12:00:00' } : undefined;
    expect((await api.fetchUMPublicData(source, params)).items).toEqual(rows);
    expect(get.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
    expect(get.mock.calls[1]).toEqual([fallback, expect.objectContaining({
        params, headers: { Accept: 'application/json', Authorization: 'test-only' },
    })]);
});

it('後端未部署，回退請求失敗時保留快取並可重試', async () => {
    get.mockResolvedValueOnce(snapshot).mockRejectedValueOnce(new Error('404'))
        .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ status: 304 });
    await api.fetchUMPublicData('news');
    const saved = cache.get(api.NEWS_CACHE_KEY);
    await expect(api.fetchUMPublicData('news')).rejects.toThrow('offline');
    expect(cache.get(api.NEWS_CACHE_KEY)).toBe(saved);
    expect((await api.fetchUMPublicData('news')).items).toEqual(rows);
});

it('車位只保留在記憶體，不將校方查詢時間帶到共用快照', async () => {
    const parking = [{ recordDate: '2026-12-19T15:00:00', records: [{ noOfAvailableSpace: 3 }] }];
    get.mockResolvedValueOnce({ ...snapshot, data: { _embedded: parking } }).mockResolvedValueOnce({ status: 304 });
    await api.fetchUMPublicData('car-park', { date_from: 'now' });
    await api.fetchUMPublicData('car-park');
    expect(get.mock.calls[0][1].params).toBeUndefined();
    expect(get.mock.calls[1][1].headers['If-None-Match']).toBe('"demo"');
    expect(cache.size).toBe(0);
});

it('沙盒無快照不連校方或讀正式環境的快取', async () => {
    jest.resetModules();
    require('../pathMap').CAMPUS_SANDBOX = true;
    const local = require('../umPublicData');
    expect(local.NEWS_CACHE_KEY).not.toBe(api.NEWS_CACHE_KEY);
    expect(local.EVENT_CACHE_KEY).not.toBe(api.EVENT_CACHE_KEY);
    const request = require('axios').get.mockRejectedValue(new Error('503'));
    for (const source of ['agenda', 'news', 'car-park']) {
        await expect(local.fetchUMPublicData(source)).rejects.toThrow('503');
    }
    expect(request).toHaveBeenCalledTimes(3);
});

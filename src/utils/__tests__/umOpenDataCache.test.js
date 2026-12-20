jest.mock('../storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorageSilently: jest.fn(),
}));

import {
    getLocalStorage,
    setLocalStorageSilently,
} from '../storageKits';
import {
    readUMOpenDataCache,
    UM_EVENT_CACHE_KEY,
    writeUMOpenDataCache,
} from '../umOpenDataCache';

describe('澳大 Open Data 列表快取', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('30 分鐘內的資料標記為新鮮', async () => {
        getLocalStorage.mockResolvedValue({
            cachedAt: 1_000_000,
            items: [{ _id: 'event-1' }],
        });

        await expect(
            readUMOpenDataCache(UM_EVENT_CACHE_KEY, 1_000_000 + 29 * 60 * 1000),
        ).resolves.toEqual({
            items: [{ _id: 'event-1' }],
            cachedAt: 1_000_000,
            isFresh: true,
        });
    });

    test('快照 10 分鐘後重新確認，保留 ETag 及活動討論資料', async () => {
        const meta = { 32: { id: 'event-id', discussion: { topic_id: 3 } } };
        const cached = { cachedAt: 1000, items: [{ itemId: 32 }], etag: '"events"', meta };
        getLocalStorage.mockResolvedValue(cached);
        const boundary = 1000 + 10 * 60 * 1000;
        expect((await readUMOpenDataCache(UM_EVENT_CACHE_KEY, boundary - 1)).isFresh).toBe(true);
        expect(await readUMOpenDataCache(UM_EVENT_CACHE_KEY, boundary)).toMatchObject({
            isFresh: false, meta, etag: cached.etag,
        });
    });

    test('超過 30 分鐘仍可先展示並背景更新', async () => {
        getLocalStorage.mockResolvedValue({
            cachedAt: 1_000_000,
            items: [{ _id: 'event-1' }],
        });

        await expect(
            readUMOpenDataCache(UM_EVENT_CACHE_KEY, 1_000_000 + 31 * 60 * 1000),
        ).resolves.toEqual({
            items: [{ _id: 'event-1' }],
            cachedAt: 1_000_000,
            isFresh: false,
        });
    });

    test('忽略超過 7 天或格式錯誤的資料', async () => {
        getLocalStorage.mockResolvedValueOnce({
            cachedAt: 1_000_000,
            items: [{ _id: 'event-1' }],
        });
        await expect(
            readUMOpenDataCache(UM_EVENT_CACHE_KEY, 1_000_000 + 8 * 24 * 60 * 60 * 1000),
        ).resolves.toBeNull();

        getLocalStorage.mockResolvedValueOnce({ cachedAt: 1_000_000 });
        await expect(
            readUMOpenDataCache(UM_EVENT_CACHE_KEY, 1_000_000),
        ).resolves.toBeNull();
    });

    test('成功資料會連同寫入時間保存', async () => {
        const items = [{ _id: 'event-1' }];
        jest.spyOn(Date, 'now').mockReturnValue(2_000_000);

        await writeUMOpenDataCache(UM_EVENT_CACHE_KEY, items);

        expect(setLocalStorageSilently).toHaveBeenCalledWith(
            UM_EVENT_CACHE_KEY,
            { cachedAt: 2_000_000, items },
        );
        Date.now.mockRestore();
    });
});

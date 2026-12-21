import axios from 'axios';
import {
    COURSE_CATALOG_STORAGE_KEYS,
    HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX,
    POSTGRADUATE_CATALOG_STORAGE_KEYS,
    buildHistoricalCourseCatalog,
    createCourseCatalogSession,
    getCourseCatalogUpdateVersion,
    getCourseCatalogs,
    getHistoricalCourseCatalog,
    getPostgraduateCatalog,
    getRecentCoursePeriods,
    getUnclassifiedCourseReference,
    isBundledCatalogNewer,
    isValidCourseCatalog,
    pruneHistoricalCourseData,
    refreshActiveCourseCatalogs,
    refreshCourseCatalogs,
    refreshPostgraduateCatalog,
    subscribeCourseCatalogUpdate,
} from '../checkCoursesKits';
import { PROGRAMME_LEVEL_STORAGE_KEY } from '../courseProgramme';
import {
    getLocalStorage,
    getLocalStorageKeys,
    removeLocalStorageItems,
    setLocalStorage,
} from '../storageKits';

jest.mock('axios');
jest.mock('../pathMap', () => ({
    COURSE_API_CF_WORKERS: 'https://course-api.test',
    HISTORICAL_COURSE_API_BASE: 'https://history.test',
}));
jest.mock('../appUpdateKits', () => ({
    getLocalAppVersion: () => '9.8.7',
}));
jest.mock('../storageKits', () => ({
    getLocalStorage: jest.fn(),
    getLocalStorageKeys: jest.fn(),
    removeLocalStorageItems: jest.fn(),
    setLocalStorage: jest.fn(),
    logAllStorage: jest.fn(),
}));
jest.mock('../../static/UMCourses/courseCatalogs', () => ({
    preenrollCatalog: {
        schemaVersion: 2,
        mode: 'preenroll',
        updateTime: '2026-04-22',
        academicYear: '26/27',
        sem: '1',
        revision: 'preenroll-2026-04-22-bundled',
        Courses: [{ 'Course Code': 'BUNDLED-PRE' }],
    },
    adddropCatalog: {
        schemaVersion: 2,
        mode: 'adddrop',
        updateTime: '2026-04-02',
        academicYear: '25/26',
        sem: '2',
        revision: 'adddrop-2026-04-02-bundled',
        Courses: [{ 'Course Code': 'BUNDLED-AD' }],
    },
    postgraduateCatalog: {
        schemaVersion: 2,
        mode: 'postgraduate',
        updateTime: '2026-08-18',
        academicYear: '26/27',
        sem: '1',
        revision: 'postgraduate-2026-08-18-bundled',
        Courses: [{ 'Course Code': 'BUNDLED-PG' }],
    },
}));

const makeCatalog = (mode, revision, courseCode = revision, updateTime = '2026-08-07') => ({
    schemaVersion: 2,
    mode,
    updateTime,
    academicYear: '26/27',
    sem: '1',
    revision,
    Courses: [{ 'Course Code': courseCode }],
});

const setStorageValues = values => {
    getLocalStorage.mockImplementation(key => Promise.resolve(values[key]));
};

describe('v2 course catalog adapter', () => {
    const onCatalogUpdate = jest.fn();
    let initialVersion;
    let unsubscribe;

    beforeEach(() => {
        jest.clearAllMocks();
        axios.get.mockReset();
        getLocalStorage.mockReset();
        onCatalogUpdate.mockReset();
        getLocalStorageKeys.mockResolvedValue([]);
        removeLocalStorageItems.mockResolvedValue('ok');
        setLocalStorage.mockResolvedValue('ok');
        initialVersion = getCourseCatalogUpdateVersion();
        unsubscribe = subscribeCourseCatalogUpdate(onCatalogUpdate);
    });

    afterEach(() => unsubscribe?.());

    const expectCatalogUpdates = count => {
        expect(getCourseCatalogUpdateVersion()).toBe(initialVersion + count);
        expect(onCatalogUpdate.mock.calls).toEqual(
            Array.from({length: count}, (_, index) => [initialVersion + index + 1]),
        );
    };

    test('只接受包含完整 metadata 的 v2 catalog', () => {
        expect(isValidCourseCatalog(
            makeCatalog('adddrop', 'adddrop-2026-08-07-hash'),
            'adddrop',
        )).toBe(true);
        expect(isValidCourseCatalog({ Courses: [] }, 'adddrop')).toBe(false);
        expect(isValidCourseCatalog(
            makeCatalog('preenroll', 'preenroll-2026-08-07-hash'),
            'adddrop',
        )).toBe(false);
        expect(isValidCourseCatalog(
            makeCatalog('postgraduate', 'postgraduate-2026-08-18-hash'),
            'postgraduate',
        )).toBe(true);
    });

    test('isBundledCatalogNewer 僅在 updateTime 嚴格較新時為 true', () => {
        expect(isBundledCatalogNewer(
            {updateTime: '2026-08-10'},
            {updateTime: '2026-08-07'},
        )).toBe(true);
        expect(isBundledCatalogNewer(
            {updateTime: '2026-08-07'},
            {updateTime: '2026-08-10'},
        )).toBe(false);
        expect(isBundledCatalogNewer(
            {updateTime: '2026-08-07'},
            {updateTime: '2026-08-07'},
        )).toBe(false);
    });

    test('v2 緩存缺失或不合法時使用 bundled catalog', async () => {
        setStorageValues({
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: { Courses: [] },
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: undefined,
            [COURSE_CATALOG_STORAGE_KEYS.metadata]: undefined,
        });

        const catalogs = await getCourseCatalogs();

        expect(catalogs.preenrollCatalog.Courses[0]['Course Code']).toBe(
            'BUNDLED-PRE',
        );
        expect(catalogs.adddropCatalog.Courses[0]['Course Code']).toBe(
            'BUNDLED-AD',
        );
        expect(setLocalStorage).not.toHaveBeenCalled();
    });

    test('打包種子比緩存新時抬升並寫回 storage、清除舊 ETag', async () => {
        const staleAdddrop = makeCatalog(
            'adddrop',
            'adddrop-2026-03-01-old',
            'STALE-AD',
            '2026-03-01',
        );
        const newerPreenroll = makeCatalog(
            'preenroll',
            'preenroll-2026-05-01-cloud',
            'CLOUD-PRE',
            '2026-05-01',
        );
        setStorageValues({
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: newerPreenroll,
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: staleAdddrop,
            [COURSE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                lastCheckedAt: new Date().toISOString(),
                preenroll: {
                    revision: 'preenroll-2026-05-01-cloud',
                    etag: '"sha256-pre"',
                },
                adddrop: {
                    revision: 'adddrop-2026-03-01-old',
                    etag: '"sha256-stale-ad"',
                },
            },
        });

        const catalogs = await getCourseCatalogs();

        expect(catalogs.adddropCatalog.Courses[0]['Course Code']).toBe(
            'BUNDLED-AD',
        );
        expect(catalogs.preenrollCatalog.Courses[0]['Course Code']).toBe(
            'CLOUD-PRE',
        );
        expect(catalogs.metadata.adddrop).toEqual({
            revision: 'adddrop-2026-04-02-bundled',
            updateTime: '2026-04-02',
            academicYear: '25/26',
            sem: '2',
        });
        expect(catalogs.metadata.adddrop.etag).toBeUndefined();
        expect(catalogs.metadata.preenroll.etag).toBe('"sha256-pre"');
        expect(setLocalStorage).toHaveBeenCalledWith(
            COURSE_CATALOG_STORAGE_KEYS.adddrop,
            expect.objectContaining({revision: 'adddrop-2026-04-02-bundled'}),
        );
        expect(setLocalStorage).toHaveBeenCalledWith(
            COURSE_CATALOG_STORAGE_KEYS.metadata,
            expect.objectContaining({
                adddrop: expect.objectContaining({
                    revision: 'adddrop-2026-04-02-bundled',
                }),
                preenroll: expect.objectContaining({
                    etag: '"sha256-pre"',
                }),
            }),
        );
        expect(setLocalStorage).not.toHaveBeenCalledWith(
            COURSE_CATALOG_STORAGE_KEYS.preenroll,
            expect.anything(),
        );
        expectCatalogUpdates(1);
    });

    test('本科打包種子抬升寫入失敗時仍回傳新種子但不發通知', async () => {
        setStorageValues({
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: makeCatalog(
                'adddrop',
                'adddrop-2026-03-01-old',
                'STALE-AD',
                '2026-03-01',
            ),
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: makeCatalog(
                'preenroll',
                'preenroll-2026-05-01-cloud',
                'CLOUD-PRE',
                '2026-05-01',
            ),
        });
        setLocalStorage.mockResolvedValueOnce(new Error('storage full'));

        const catalogs = await getCourseCatalogs();

        expect(catalogs.adddropCatalog.Courses[0]['Course Code']).toBe('BUNDLED-AD');
        expectCatalogUpdates(0);
    });

    test('緩存不舊於打包種子時維持緩存且不寫入', async () => {
        const preenrollCatalog = makeCatalog('preenroll', 'pre-cache');
        const adddropCatalog = makeCatalog('adddrop', 'ad-cache');
        setStorageValues({
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: preenrollCatalog,
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: adddropCatalog,
            [COURSE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                lastCheckedAt: new Date().toISOString(),
                preenroll: { revision: 'pre-cache' },
                adddrop: { revision: 'ad-cache' },
            },
        });

        const catalogs = await getCourseCatalogs();

        expect(catalogs.preenrollCatalog).toBe(preenrollCatalog);
        expect(catalogs.adddropCatalog).toBe(adddropCatalog);
        expect(setLocalStorage).not.toHaveBeenCalled();
    });

    test('新鮮 metadata 在六小時內不重複請求', async () => {
        const preenrollCatalog = makeCatalog('preenroll', 'pre-cache');
        const adddropCatalog = makeCatalog('adddrop', 'ad-cache');
        setStorageValues({
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: preenrollCatalog,
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: adddropCatalog,
            [COURSE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                lastCheckedAt: new Date().toISOString(),
                preenroll: { revision: 'pre-cache' },
                adddrop: { revision: 'ad-cache' },
            },
        });

        await expect(refreshCourseCatalogs()).resolves.toMatchObject({
            preenrollCatalog,
            adddropCatalog,
        });
        expect(axios.get).not.toHaveBeenCalled();
        expect(setLocalStorage).not.toHaveBeenCalled();
        expectCatalogUpdates(0);
    });

    test.each(['undergraduate', 'postgraduate'])('選課頁 %s 初始化和聚焦共用本機讀取，過期後仍會刷新', async level => {
        const pg = level === 'postgraduate';
        const keys = pg ? POSTGRADUATE_CATALOG_STORAGE_KEYS : COURSE_CATALOG_STORAGE_KEYS;
        const modes = pg ? ['postgraduate'] : ['preenroll', 'adddrop'];
        const metadata = { schemaVersion: 2, lastCheckedAt: new Date().toISOString() };
        const values = { [keys.metadata]: metadata };
        for (const mode of modes) {
            values[pg ? keys.catalog : keys[mode]] = makeCatalog(mode, mode, 'LOCAL', '2099-01-01');
            metadata[mode] = { revision: mode, etag: '"local"' };
        }
        setStorageValues(values);
        const session = createCourseCatalogSession(level);
        const [initial, focused] = await Promise.all([session.read(), session.refresh()]);
        const again = await session.refresh();
        const field = pg ? 'catalog' : 'adddropCatalog';
        expect(focused[field]).toBe(initial[field]);
        expect(again[field]).toBe(initial[field]);
        expect(getLocalStorage).toHaveBeenCalledTimes(Object.keys(keys).length);
        expect(axios.get).not.toHaveBeenCalled();

        axios.get.mockResolvedValue({ status: 304 });
        const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 7 * 3600000);
        try {
            await session.refresh();
            expect(axios.get).toHaveBeenCalledTimes(modes.length);
            expect(setLocalStorage.mock.calls.map(([key]) => key)).toEqual([keys.metadata]);
        } finally {
            clock.mockRestore();
        }
    });

    test('同一選課頁手動更新成功後沿用新目錄，寫入失敗後重新讀取本機資料', async () => {
        setStorageValues({});
        const session = createCourseCatalogSession('undergraduate');
        axios.get.mockImplementation(async url => ({
            status: 200, data: makeCatalog(url.split('/').pop(), 'remote'),
        }));
        const first = await session.refresh();
        const refreshed = await session.refresh({ force: true });
        expect(axios.get).toHaveBeenCalledTimes(4);
        expect((await session.read()).adddropCatalog).toBe(refreshed.adddropCatalog);
        expect(first.adddropCatalog.revision).toBe('remote');
        setLocalStorage.mockResolvedValueOnce(new Error('storage full'));
        await expect(session.refresh({ force: true })).rejects.toThrow('storage full');
        getLocalStorage.mockClear();
        await session.read();
        expect(getLocalStorage).toHaveBeenCalledWith(COURSE_CATALOG_STORAGE_KEYS.adddrop);
    });

    test('force refresh 略過六小時限制並送出版本 headers 與 ETag', async () => {
        const preenrollCatalog = makeCatalog('preenroll', 'pre-cache');
        const adddropCatalog = makeCatalog('adddrop', 'ad-cache');
        setStorageValues({
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: preenrollCatalog,
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: adddropCatalog,
            [COURSE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                lastCheckedAt: new Date().toISOString(),
                preenroll: { revision: 'pre-cache', etag: '"sha256-pre"' },
                adddrop: { revision: 'ad-cache', etag: '"sha256-ad"' },
            },
        });
        axios.get.mockResolvedValue({ status: 304, headers: {} });

        await refreshCourseCatalogs({ force: true });

        expect(axios.get).toHaveBeenCalledTimes(2);
        expect(axios.get).toHaveBeenCalledWith(
            expect.stringContaining('/v2/catalog/preenroll'),
            expect.objectContaining({
                headers: expect.objectContaining({
                    'If-None-Match': '"sha256-pre"',
                    'X-UMall-App-Version': '9.8.7',
                    'X-UMall-Course-Schema': '2',
                }),
                validateStatus: expect.any(Function),
            }),
        );
        expect(setLocalStorage.mock.calls.map(([key]) => key)).toEqual([
            COURSE_CATALOG_STORAGE_KEYS.metadata,
        ]);
        expectCatalogUpdates(0);
    });

    test('cache 缺失時不沿用舊 ETag，意外 304 會 unconditional retry', async () => {
        const adddropCatalog = makeCatalog('adddrop', 'ad-cache');
        const remotePreenroll = makeCatalog('preenroll', 'pre-remote', 'REMOTE-PRE');
        setStorageValues({
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: undefined,
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: adddropCatalog,
            [COURSE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                preenroll: { revision: 'pre-stale', etag: '"sha256-stale"' },
                adddrop: { revision: 'ad-cache', etag: '"sha256-ad"' },
            },
        });
        let preenrollRequestCount = 0;
        axios.get.mockImplementation(url => {
            if (url.endsWith('/v2/catalog/preenroll')) {
                preenrollRequestCount += 1;
                return Promise.resolve(
                    preenrollRequestCount === 1
                        ? { status: 304, headers: {} }
                        : { status: 200, data: remotePreenroll, headers: { etag: '"sha256-new"' } },
                );
            }
            return Promise.resolve({ status: 304, headers: {} });
        });

        const result = await refreshCourseCatalogs({ force: true });

        const preenrollCalls = axios.get.mock.calls.filter(([url]) =>
            url.endsWith('/v2/catalog/preenroll'),
        );
        expect(preenrollCalls).toHaveLength(2);
        expect(preenrollCalls[0][1].headers['If-None-Match']).toBeUndefined();
        expect(preenrollCalls[1][1].headers['If-None-Match']).toBeUndefined();
        expect(result.preenrollCatalog.Courses[0]['Course Code']).toBe('REMOTE-PRE');
        expect(setLocalStorage.mock.calls.map(([key]) => key)).toEqual([
            COURSE_CATALOG_STORAGE_KEYS.preenroll,
            COURSE_CATALOG_STORAGE_KEYS.metadata,
        ]);
        expect(setLocalStorage.mock.calls[1][1].preenroll.etag).toBe(
            '"sha256-new"',
        );
    });

    test('v2 失敗時只在 adapter 回退指定 v1 routes', async () => {
        setStorageValues({});
        axios.get.mockImplementation(url => {
            if (url.includes('/v2/catalog/')) {
                return Promise.reject(new Error('v2 unavailable'));
            }
            if (url.endsWith('/adddrop')) {
                return Promise.resolve({
                    status: 200,
                    data: { Courses: [{ 'Course Code': 'LEGACY-PRE' }] },
                });
            }
            if (url.endsWith('/timetable')) {
                return Promise.resolve({
                    status: 200,
                    data: { Courses: [{ 'Course Code': 'LEGACY-AD' }] },
                });
            }
            return Promise.reject(new Error(`unexpected route ${url}`));
        });

        const result = await refreshCourseCatalogs({ force: true });

        expect(result.preenrollCatalog.Courses[0]['Course Code']).toBe('LEGACY-PRE');
        expect(result.adddropCatalog.Courses[0]['Course Code']).toBe('LEGACY-AD');
        expect(result.metadata.lastCheckedAt).toEqual(expect.any(String));
        expectCatalogUpdates(1);
        expect(axios.get.mock.calls.map(([url]) => url)).not.toEqual(
            expect.arrayContaining([
                expect.stringMatching(/\/version$/),
                expect.stringMatching(/\/pre$/),
            ]),
        );
    });

    test.each(['adddrop', 'preenroll'])('本科 %s 的 revision 更新時通知一次', async mode => {
        const current = {
            preenroll: makeCatalog('preenroll', 'pre-cache'),
            adddrop: makeCatalog('adddrop', 'ad-cache'),
        };
        setStorageValues({
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: current.preenroll,
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: current.adddrop,
        });
        axios.get.mockImplementation(async url => {
            const requestedMode = url.split('/').pop();
            return {
                status: 200,
                data: requestedMode === mode
                    ? makeCatalog(mode, `${mode}-remote`)
                    : current[requestedMode],
            };
        });

        await refreshCourseCatalogs();
        expectCatalogUpdates(1);
    });

    test.each([undefined, '2020-01-01T00:00:00.000Z'])(
        '本科請求全敗不寫磁碟、單邊失敗不鎖六小時冷卻，雙邊成功才更新檢查時間 (%s)',
        async lastCheckedAt => {
            const preenroll = makeCatalog('preenroll', 'pre-cache');
            const adddrop = makeCatalog('adddrop', 'ad-cache');
            const values = {
                [COURSE_CATALOG_STORAGE_KEYS.preenroll]: preenroll,
                [COURSE_CATALOG_STORAGE_KEYS.adddrop]: adddrop,
                [COURSE_CATALOG_STORAGE_KEYS.metadata]: {
                    schemaVersion: 2,
                    lastCheckedAt,
                    preenroll: {revision: preenroll.revision},
                    adddrop: {revision: adddrop.revision},
                },
            };
            setStorageValues(values);
            setLocalStorage.mockImplementation(async (key, value) => {
                values[key] = value;
                return 'ok';
            });
            axios.get.mockRejectedValue(new Error('offline'));

            await expect(refreshCourseCatalogs()).resolves.toMatchObject({
                preenrollCatalog: preenroll,
                adddropCatalog: adddrop,
                metadata: {lastCheckedAt},
            });
            expect(axios.get.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
                '/v2/catalog/preenroll', '/v2/catalog/adddrop', '/adddrop', '/timetable',
            ]);
            expect(setLocalStorage).not.toHaveBeenCalled();
            expect(values[COURSE_CATALOG_STORAGE_KEYS.metadata].lastCheckedAt).toBe(lastCheckedAt);
            expectCatalogUpdates(0);

            axios.get.mockImplementation(async url => {
                if (url.endsWith('/v2/catalog/adddrop')) {
                    return {status: 200, data: adddrop};
                }
                if (url.endsWith('/adddrop')) {
                    return {status: 500, data: {Courses: []}};
                }
                throw new Error('offline');
            });
            const partial = await refreshCourseCatalogs();

            expect(partial.metadata.lastCheckedAt).toBe(lastCheckedAt);
            expect(setLocalStorage.mock.calls.map(([key]) => key)).toEqual([
                COURSE_CATALOG_STORAGE_KEYS.adddrop,
                COURSE_CATALOG_STORAGE_KEYS.metadata,
            ]);
            expectCatalogUpdates(0);

            axios.get.mockImplementation(async url => {
                const requestedMode = url.split('/').pop();
                return {
                    status: 200,
                    data: requestedMode === 'adddrop' ? adddrop : preenroll,
                };
            });
            const retried = await refreshCourseCatalogs();

            expect(retried.metadata.lastCheckedAt).toEqual(expect.any(String));
            expect(retried.metadata.lastCheckedAt).not.toBe(lastCheckedAt);
            expectCatalogUpdates(0);
        },
    );

    test('單一訂閱者拋錯後仍通知其他訂閱者，並可取消訂閱', async () => {
        const notified = jest.fn();
        const unsubscribeThrowing = subscribeCourseCatalogUpdate(() => {
            throw new Error('訂閱者失敗');
        });
        const unsubscribeNotified = subscribeCourseCatalogUpdate(notified);
        setStorageValues({
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog]: makeCatalog(
                'postgraduate', 'stale-pg', 'STALE-PG', '2026-08-17',
            ),
        });
        axios.get.mockResolvedValue({
            status: 200,
            data: makeCatalog('postgraduate', 'remote-pg', 'REMOTE-PG', '2026-08-20'),
        });

        try {
            await getPostgraduateCatalog();
            expect(notified.mock.calls).toEqual([[initialVersion + 1]]);
            unsubscribeNotified();

            setStorageValues({});
            await refreshPostgraduateCatalog();
            expectCatalogUpdates(2);
            expect(notified).toHaveBeenCalledTimes(1);
        } finally {
            unsubscribeThrowing();
            unsubscribeNotified();
        }
    });

    test.each([
        [undefined, ['preenroll', 'adddrop'], POSTGRADUATE_CATALOG_STORAGE_KEYS],
        ['invalid-level', ['preenroll', 'adddrop'], POSTGRADUATE_CATALOG_STORAGE_KEYS],
        ['undergraduate', ['preenroll', 'adddrop'], POSTGRADUATE_CATALOG_STORAGE_KEYS],
        ['postgraduate', ['postgraduate'], COURSE_CATALOG_STORAGE_KEYS],
    ])('按目前學位 %s 啟動時只刷新對應目錄並支援 force 透傳', async (level, modes, otherKeys) => {
        const now = new Date().toISOString();
        const freshPre = makeCatalog('preenroll', 'pre-fresh');
        const freshAd = makeCatalog('adddrop', 'ad-fresh');
        const freshPg = makeCatalog('postgraduate', 'pg-fresh', 'PG-FRESH', '2026-08-19');
        setStorageValues({
            ...(level !== undefined ? {[PROGRAMME_LEVEL_STORAGE_KEY]: level} : {}),
            [COURSE_CATALOG_STORAGE_KEYS.preenroll]: freshPre,
            [COURSE_CATALOG_STORAGE_KEYS.adddrop]: freshAd,
            [COURSE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                lastCheckedAt: now,
                preenroll: {revision: freshPre.revision},
                adddrop: {revision: freshAd.revision},
            },
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog]: freshPg,
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                lastCheckedAt: now,
                postgraduate: {revision: freshPg.revision},
            },
        });
        axios.get.mockImplementation(async url => {
            const mode = url.split('/').pop();
            return {status: 200, data: makeCatalog(mode, `${mode}-remote`)};
        });

        await refreshActiveCourseCatalogs({force: true});

        expect(axios.get.mock.calls.map(([url]) => url.split('/').pop())).toEqual(modes);
        Object.values(otherKeys).forEach(key => {
            expect(getLocalStorage).not.toHaveBeenCalledWith(key);
            expect(setLocalStorage).not.toHaveBeenCalledWith(key, expect.anything());
        });
    });

    test('研究生緩存缺失時只讀 bundled catalog', async () => {
        setStorageValues({});

        const result = await getPostgraduateCatalog();

        expect(result.catalog.Courses[0]['Course Code']).toBe('BUNDLED-PG');
        expect(axios.get).not.toHaveBeenCalled();
        expect(setLocalStorage).not.toHaveBeenCalled();
    });

    test('研究生打包種子抬升後寫入目錄與 metadata，再發出通知', async () => {
        setStorageValues({
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog]: makeCatalog(
                'postgraduate', 'stale-pg', 'STALE-PG', '2026-08-17',
            ),
        });
        let keysAtNotification;
        onCatalogUpdate.mockImplementationOnce(() => {
            keysAtNotification = setLocalStorage.mock.calls.map(([key]) => key);
        });

        const {catalog} = await getPostgraduateCatalog();

        expect(catalog.Courses[0]['Course Code']).toBe('BUNDLED-PG');
        expect(keysAtNotification).toEqual([
            POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog,
            POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata,
        ]);
        expectCatalogUpdates(1);
    });

    test('研究生 catalog 六小時內不重複請求', async () => {
        const catalog = makeCatalog(
            'postgraduate',
            'postgraduate-cache',
            'postgraduate-cache',
            '2026-08-19',
        );
        setStorageValues({
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog]: catalog,
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                lastCheckedAt: new Date().toISOString(),
                postgraduate: {revision: 'postgraduate-cache'},
            },
        });

        await expect(refreshPostgraduateCatalog()).resolves.toMatchObject({
            catalog,
        });
        expect(axios.get).not.toHaveBeenCalled();
        expect(setLocalStorage).not.toHaveBeenCalled();
        expectCatalogUpdates(0);
    });

    test('研究生 304 回應保留緩存與版本號', async () => {
        const catalog = makeCatalog('postgraduate', 'pg-cache', 'CACHE-PG', '2026-08-19');
        setStorageValues({
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog]: catalog,
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                postgraduate: {revision: catalog.revision, etag: '"sha256-pg"'},
            },
        });
        axios.get.mockResolvedValue({status: 304});

        await expect(refreshPostgraduateCatalog()).resolves.toMatchObject({catalog});
        expect(axios.get).toHaveBeenCalledTimes(1);
        expectCatalogUpdates(0);
    });

    test('研究生刷新成功時先寫 catalog 再寫獨立 metadata', async () => {
        const current = makeCatalog(
            'postgraduate',
            'postgraduate-cache',
            'postgraduate-cache',
            '2026-08-19',
        );
        const remote = makeCatalog(
            'postgraduate',
            'postgraduate-remote',
            'REMOTE-PG',
            '2026-08-20',
        );
        setStorageValues({
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog]: current,
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                postgraduate: {
                    revision: 'postgraduate-cache',
                    etag: '"sha256-pg"',
                },
            },
        });
        axios.get.mockResolvedValue({
            status: 200,
            data: remote,
            headers: {etag: '"sha256-pg-new"'},
        });

        const result = await refreshPostgraduateCatalog({force: true});

        expect(result.catalog.Courses[0]['Course Code']).toBe('REMOTE-PG');
        expect(axios.get).toHaveBeenCalledTimes(1);
        expect(axios.get.mock.calls[0][0]).toMatch(
            /\/v2\/catalog\/postgraduate$/,
        );
        expect(axios.get.mock.calls[0][1].headers).toMatchObject({
            'If-None-Match': '"sha256-pg"',
            'X-UMall-App-Version': '9.8.7',
            'X-UMall-Course-Schema': '2',
        });
        expect(setLocalStorage.mock.calls.map(([key]) => key)).toEqual([
            POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog,
            POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata,
        ]);
        expect(setLocalStorage.mock.calls[1][1]).toMatchObject({
            lastCheckedAt: expect.any(String),
            postgraduate: {
                revision: 'postgraduate-remote',
                etag: '"sha256-pg-new"',
            },
        });
        expectCatalogUpdates(1);
    });

    test('研究生刷新失敗保留 fallback 且不走本科 legacy route', async () => {
        const current = makeCatalog(
            'postgraduate',
            'postgraduate-cache',
            'postgraduate-cache',
            '2026-08-19',
        );
        setStorageValues({
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog]: current,
            [POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata]: {
                schemaVersion: 2,
                postgraduate: {revision: 'postgraduate-cache'},
            },
        });
        axios.get.mockRejectedValue(new Error('offline'));

        const result = await refreshPostgraduateCatalog({force: true});

        expect(result.catalog).toBe(current);
        expect(axios.get.mock.calls.map(([url]) => url)).toEqual([
            'https://course-api.test/v2/catalog/postgraduate',
        ]);
        expect(setLocalStorage).toHaveBeenCalledTimes(1);
        expect(setLocalStorage).toHaveBeenCalledWith(
            POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata,
            expect.objectContaining({
                lastAttemptAt: expect.any(String),
                postgraduate: expect.objectContaining({
                    revision: 'postgraduate-cache',
                }),
            }),
        );
        expect(setLocalStorage.mock.calls[0][1].lastCheckedAt).toBeUndefined();
        expectCatalogUpdates(0);
    });

    test('最近兩學年只列出已到達的學期', () => {
        expect(getRecentCoursePeriods({
            academicYear: '26/27',
            sem: '1',
        })).toEqual([
            expect.objectContaining({id: 'current', year: 2026, sem: '1'}),
            expect.objectContaining({id: '2025-2', academicYear: '25/26', sem: '2'}),
            expect.objectContaining({id: '2025-1', academicYear: '25/26', sem: '1'}),
        ]);
        expect(getRecentCoursePeriods({
            academicYear: '26/27',
            sem: '2',
        }).map(period => period.id)).toEqual([
            'current',
            '2026-1',
            '2025-2',
            '2025-1',
        ]);
    });

    test('清除已退出最近兩學年的同類歷史緩存', async () => {
        const staleStorageKeys = [
            `${HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX}_undergraduate_2024_2`,
            'ARK_Timetable_Storage_history_2024_1',
            'ARK_Timetable_Storage_history_2024_1_backup',
            'ARK_WeekTimetable_Storage_history_2023_2',
        ];
        getLocalStorageKeys.mockResolvedValue([
            ...staleStorageKeys,
            `${HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX}_undergraduate_2025_2`,
            'ARK_Timetable_Storage_history_2025_1',
            'ARK_Timetable_Storage_history_2025_1_backup',
            'ARK_WeekTimetable_Storage_history_2025_2',
            `${HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX}_postgraduate_2024_2`,
            'ARK_Timetable_Storage',
            'unrelated-storage-key',
        ]);

        await expect(pruneHistoricalCourseData('undergraduate', {
            academicYear: '26/27',
            sem: '1',
        })).resolves.toEqual(staleStorageKeys);
        expect(removeLocalStorageItems).toHaveBeenCalledWith(staleStorageKeys);
    });

    test('當前學期 metadata 不合法時不清除任何歷史緩存', async () => {
        await expect(pruneHistoricalCourseData('undergraduate', {}))
            .resolves.toEqual([]);
        expect(getLocalStorageKeys).not.toHaveBeenCalled();
        expect(removeLocalStorageItems).not.toHaveBeenCalled();
    });

    test('歷史 Courses 與指定課程目錄按 courseCode 合併並展開課節', () => {
        const catalog = buildHistoricalCourseCatalog({
            programmeLevel: 'postgraduate',
            year: 2025,
            sem: '2',
            cachedAt: '2026-08-18T01:02:03.000Z',
            catalogRows: [{
                courseCode: 'TEST7001',
                courseTitle: 'TEST COURSE',
                credits: '3.0',
                offeringUnit: 'FST',
                offeringDept: '',
                offeringProgLevel: 'PG',
                mediumOfInstruction: 'English',
                courseType: 'Non-GE',
            }],
            courseRows: [
                {
                    courseCode: 'TEST7001',
                    courseTitleEng: 'TEST COURSE',
                    courseTitleChi: '測試課程',
                    sections: [{
                        sectionCode: '001',
                        classForDetails: 'Class for :<br> - FST<br>',
                        instructors: [{name: ' TEST TEACHER '}],
                        schedules: [{
                            day: 2,
                            componentType: 'LA',
                            timeFrom: '09:00:00',
                            timeTo: '10:00:00',
                            room1: 'E11-1001',
                        }],
                    }],
                },
                {courseCode: 'UG1000', sections: []},
            ],
        });

        expect(catalog).toMatchObject({
            mode: 'historical',
            programmeLevel: 'postgraduate',
            academicYear: '25/26',
            sem: '2',
            updateTime: '2026-08-18',
        });
        expect(catalog.Courses).toEqual([
            expect.objectContaining({
                'Course Code': 'TEST7001',
                'Credit Units': '3.0',
                Section: '001',
                Day: 'TUE',
                'Lecture / Lab': 'Lab',
                'Time From': '09:00',
                'Teacher Information': 'TEST TEACHER',
                '"Class For / Class Not For" Information': 'Class for :\n - FST',
            }),
        ]);
    });

    test('已離開目錄的課號只讀取指定學期的班別，不混入分級緩存', async () => {
        axios.get.mockResolvedValue({data: {
            schemaVersion: 1, year: 2019, sem: '1', level: 'unclassified', catalogRows: [],
            courseRows: [
                {courseCode: 'HONR1000', courseTitleEng: 'HONOURS PROJECT', sections: [{sectionCode: '001'}]},
                {courseCode: 'HONR1001', sections: [{sectionCode: '002'}]},
            ],
        }});
        const {catalog} = await getUnclassifiedCourseReference({
            courseCode: 'HONR1000', programmeLevel: 'undergraduate', year: 2019, sem: '1',
        });
        expect(catalog.Courses).toEqual([expect.objectContaining({
            'Course Code': 'HONR1000', 'Course Title': 'HONOURS PROJECT', Section: '001',
        })]);
        expect(axios.get).toHaveBeenCalledTimes(1);
        expect(axios.get).toHaveBeenCalledWith('https://history.test/v2/catalog/historical/2019/1/unclassified',
            {timeout: expect.any(Number)});
        expect(setLocalStorage).not.toHaveBeenCalled();
    });

    test('歷史課表合法緩存永久優先，不再請求網絡', async () => {
        const cached = buildHistoricalCourseCatalog({
            programmeLevel: 'undergraduate',
            year: 2025,
            sem: '2',
            catalogRows: [{courseCode: 'TEST1000'}],
            courseRows: [{courseCode: 'TEST1000', sections: []}],
        });
        setStorageValues({
            [`${HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX}_undergraduate_2025_2`]: cached,
        });

        await expect(getHistoricalCourseCatalog({
            programmeLevel: 'undergraduate',
            year: 2025,
            sem: '2',
        })).resolves.toEqual({catalog: cached, source: 'cache'});
        expect(axios.get).not.toHaveBeenCalled();
        expect(setLocalStorage).not.toHaveBeenCalled();
    });

    test('歷史舊緩存離線或目錄為空時保留原資料，重試只補學分並共用請求', async () => {
        const period = {programmeLevel: 'undergraduate', year: 2026, sem: '1'};
        const key = `${HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX}_undergraduate_2026_1`;
        const cached = {
            ...makeCatalog('historical', 'old'),
            ...period,
            schemaVersion: 1,
            Courses: [
                {'Course Code': 'CIVL1004', Section: '001', Day: 'MON', 'Time From': '15:00'},
                {'Course Code': 'CIVL1004', Section: '001', Day: 'THU', 'Time From': '15:00'},
                {'Course Code': 'ZERO'},
                {'Course Code': 'UNKNOWN'},
            ],
        };
        setStorageValues({[key]: cached});
        axios.get.mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce({data: {schemaVersion: 1, level: 'UG', catalogRows: []}})
            .mockResolvedValueOnce({data: {schemaVersion: 1, level: 'PG', catalogRows: [
                {courseCode: 'CIVL1004', credits: '9.0'},
            ]}})
            .mockResolvedValueOnce({data: {schemaVersion: 1, level: 'UG', catalogRows: [
                {courseCode: 'CIVL1004', credits: '3.0'},
                {courseCode: 'ZERO', credits: 0},
            ]}});

        for (let attempt = 0; attempt < 3; attempt += 1) {
            await expect(getHistoricalCourseCatalog(period))
                .resolves.toEqual({catalog: cached, source: 'cache'});
        }
        expect(setLocalStorage).not.toHaveBeenCalled();
        const [first, second] = await Promise.all([
            getHistoricalCourseCatalog(period),
            getHistoricalCourseCatalog(period),
        ]);
        expect(first).toEqual(second);
        expect(axios.get).toHaveBeenCalledTimes(4);
        expect(axios.get).toHaveBeenLastCalledWith('https://history.test/v2/course-catalog/UG',
            {timeout: expect.any(Number)});
        expect(first.catalog).toEqual({
            ...cached,
            schemaVersion: 2,
            Courses: cached.Courses.map((row, index) => ({
                ...row,
                'Credit Units': ['3.0', '3.0', '0', ''][index],
            })),
        });
        expect(setLocalStorage).toHaveBeenCalledTimes(1);
        expect(setLocalStorage).toHaveBeenCalledWith(key, first.catalog);
    });

    test('歷史課表首次下載只取一次指定學期快照並寫入獨立緩存', async () => {
        setStorageValues({});
        axios.get.mockResolvedValue({data: {
            schemaVersion: 1, year: 2025, sem: '2', level: 'PG',
            catalogRows: [{courseCode: 'TEST7001', offeringUnit: 'FST', credits: '3.0'}],
            courseRows: [{
                courseCode: 'TEST7001',
                sections: [{sectionCode: '001', schedules: []}],
            }],
        }});

        const result = await getHistoricalCourseCatalog({
            programmeLevel: 'postgraduate',
            year: 2025,
            sem: '2',
        });

        expect(result.source).toBe('network');
        expect(result.catalog.Courses[0]).toMatchObject({
            'Course Code': 'TEST7001',
            'Credit Units': '3.0',
            Section: '001',
        });
        expect(axios.get).toHaveBeenCalledTimes(1);
        expect(axios.get).toHaveBeenCalledWith('https://history.test/v2/catalog/historical/2025/2/PG',
            {timeout: expect.any(Number)});
        expect(setLocalStorage).toHaveBeenCalledWith(
            `${HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX}_postgraduate_2025_2`,
            result.catalog,
        );
    });

    test.each([
        {schemaVersion: 2},
        {year: 2024},
        {sem: '2'},
        {level: 'PG'},
        {catalogRows: []},
        {courseRows: [{courseCode: 'TEST1001'}, null]},
    ])('歷史課表快照不符時不寫入緩存 %j', async mismatch => {
        setStorageValues({});
        axios.get.mockResolvedValue({data: {
            schemaVersion: 1, year: 2025, sem: '1', level: 'UG',
            catalogRows: [{courseCode: 'TEST1001'}],
            courseRows: [{courseCode: 'TEST1001'}],
            ...mismatch,
        }});
        await expect(getHistoricalCourseCatalog({
            programmeLevel: 'undergraduate', year: 2025, sem: '1',
        })).rejects.toThrow('Invalid historical course snapshot');
        expect(axios.get).toHaveBeenCalledTimes(1);
        expect(setLocalStorage).not.toHaveBeenCalled();
    });
});

jest.mock('axios', () => ({get: jest.fn()}));
jest.mock('../appUpdateKits', () => ({getLocalAppVersion: () => '1.0'}));
jest.mock('../pathMap', () => ({
    COURSE_OFFERINGS_API: 'https://course-api.test/v2/course-offerings',
}));
jest.mock('../storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorageSilently: jest.fn(),
}));
jest.mock('../../static/UMCourses/courseOfferings.json', () => ({
    schemaVersion: 1,
    updatedAt: '2026-08-01',
    periods: Array.from({length: 16}, (_, i) => `${2018 + Math.floor(i / 2)}-${i % 2 + 1}`),
    courses: {
        UG: {
            LAWS1017: [1, 14],
            LAWS2017: [14, 15],
            LAWS3017: [15],
        },
        PG: {LAWS3017: [4], LAWS1017: [5]},
        unclassified: {HONR1000: [1, 2]},
    },
    aliases: {LAWS1017: 'LAWS2017', LAWS2017: 'LAWS3017'},
}));

const STORAGE_KEY = 'ARK_CourseOfferings_v1';
const DAY = 24 * 60 * 60 * 1000;
const CURRENT = {year: 2026, sem: '2', isHistorical: false};
const PREVIOUS = {year: 2026, sem: '1', isHistorical: true};
const NEXT = {year: 2027, sem: '1', isHistorical: false};

let axios;
let storage;
let getBundledCourseOfferings;
let getCourseOfferingHistory;
let getOfferingStatus;
let loadCourseOfferings;
let bundled;

const makeIndex = (...additionalPeriods) => ({
    ...bundled,
    updatedAt: '2026-08-20',
    periods: [...bundled.periods, ...additionalPeriods],
});

beforeEach(() => {
    jest.resetModules();
    axios = require('axios');
    storage = require('../storageKits');
    ({getBundledCourseOfferings, getCourseOfferingHistory, getOfferingStatus, loadCourseOfferings} = require('../courseOfferings'));
    bundled = getBundledCourseOfferings();
    storage.getLocalStorage.mockResolvedValue(undefined);
    storage.setLocalStorageSilently.mockResolvedValue('ok');
});

afterEach(() => jest.restoreAllMocks());

test.each([
    [[], PREVIOUS, 'first'],
    [[], {year: 2018, sem: '1'}, 'unknown'],
    [[], CURRENT, 'unknown'],
    [[15], CURRENT, 'partial'],
    [[15], PREVIOUS, 'recent'],
    [[11], PREVIOUS, 'other'],
    [[10, 12, 14], PREVIOUS, 'usual', '1'],
    [[11, 13, 15], PREVIOUS, 'usual', '2'],
    [[10, 11, 12, 13, 14, 15], PREVIOUS, 'every'],
    [[3, 10, 15], PREVIOUS, 'other'],
    [[4, 9], PREVIOUS, 'returning'],
    [[2], PREVIOUS, 'returning'],
])('以 %j 和學期 %j 判斷 %s', (offsets, period, kind, sem = undefined) => {
    const index = {...bundled, courses: {...bundled.courses, UG: {TEST1000: offsets}}};
    const history = getCourseOfferingHistory(index, 'undergraduate', 'TEST1000', period);
    const status = getOfferingStatus(history, ' test1000 ', period);
    expect(status.kind).toBe(kind);
    expect(status.sem).toBe(sem);
});

test('新課號沿用實際開課次數最多的舊號，只有一次舊號紀錄也不當作新課', () => {
    const index = {
        ...bundled,
        courses: {...bundled.courses, UG: {HSCI1003: [12, 13, 14], BMSC1003: [15], CISC1000: [15]}},
        aliases: {HSCI1003: 'BMSC1003', CISC1000: 'CSCI1000'},
    };
    for (const [alias, code] of Object.entries(index.aliases)) {
        const history = getCourseOfferingHistory(index, 'undergraduate', code, PREVIOUS);
        expect(getOfferingStatus(history, code, PREVIOUS)).toEqual({kind: 'alias', alias});
    }
});

test('手動刷新會在 24 小時內以現有版本再確認開課索引', async () => {
    storage.getLocalStorage.mockResolvedValue({index: bundled, etag: '"cached"', lastCheckedAt: Date.now()});
    axios.get.mockResolvedValue({status: 304});
    expect(await loadCourseOfferings(PREVIOUS, undefined, true)).toBe(bundled);
    expect(axios.get).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({headers: {'If-None-Match': '"cached"'}}));
});

test('本科沿新舊課號雙向查詢，按學期去重並保留當期實際課號', () => {
    const historicalPeriod = {year: 2025, sem: '2', isHistorical: true};
    expect(getCourseOfferingHistory(bundled, 'undergraduate', ' laws3017 ', historicalPeriod)).toEqual({
        complete: true,
        periods: [
            {year: 2025, sem: '1', academicYear: '25/26', id: '2025-1', isHistorical: true, courseCode: 'LAWS2017'},
            {year: 2018, sem: '2', academicYear: '18/19', id: '2018-2', isHistorical: true, courseCode: 'LAWS1017'},
        ],
    });
    const {complete, periods} = getCourseOfferingHistory(bundled, 'undergraduate', 'LAWS1017', CURRENT);
    expect(complete).toBe(false);
    expect(periods.map(({id, courseCode}) => [id, courseCode])).toEqual([
        ['2025-2', 'LAWS2017'],
        ['2025-1', 'LAWS1017'],
        ['2018-2', 'LAWS1017'],
    ]);
});

test('研究生按原課號查詢，並區分齊全零紀錄與收錄未齊', () => {
    expect(getCourseOfferingHistory(bundled, 'postgraduate', 'LAWS3017', PREVIOUS)).toEqual({
        complete: true,
        periods: [
            {year: 2020, sem: '1', academicYear: '20/21', id: '2020-1', isHistorical: true, courseCode: 'LAWS3017'},
        ],
    });
    const history = period => getCourseOfferingHistory(bundled, 'postgraduate', 'LAWS9999', period);
    expect(history({year: 2018, sem: '1'})).toEqual({complete: true, periods: []});
    expect(history(PREVIOUS)).toEqual({complete: true, periods: []});
    expect(history(CURRENT)).toEqual({complete: false, periods: []});
});

test('現行目錄以外的班別保留原課號，另走唯讀詳情', () => {
    const history = getCourseOfferingHistory(bundled, 'undergraduate', 'HONR1000', PREVIOUS);
    expect(history.periods.map(p => [p.id, p.courseCode, p.unclassified])).toEqual([
        ['2019-1', 'HONR1000', true], ['2018-2', 'HONR1000', true],
    ]);
});

test('同一份索引只準備一次，查不同課號時毋須再掃其他課程', () => {
    const unrelated = jest.fn(() => []);
    const ug = {...bundled.courses.UG};
    Object.defineProperty(ug, 'LAWS9999', {enumerable: true, get: unrelated});
    const index = {...bundled, courses: {...bundled.courses, UG: ug}};

    getCourseOfferingHistory(index, 'undergraduate', 'LAWS3017', PREVIOUS);
    getCourseOfferingHistory(index, 'undergraduate', 'LAWS1017', PREVIOUS);

    expect(unrelated).toHaveBeenCalledTimes(1);
});

test('同樣收錄範圍時採用日期較新的本地索引，24 小時內略過 API', async () => {
    const cached = makeIndex();
    storage.getLocalStorage.mockResolvedValue({index: cached, etag: '"cached"', lastCheckedAt: Date.now()});

    expect(getBundledCourseOfferings()).toBe(bundled);
    expect(await loadCourseOfferings(PREVIOUS)).toBe(cached);
    expect(storage.getLocalStorage).toHaveBeenCalledWith(STORAGE_KEY);
    expect(axios.get).not.toHaveBeenCalled();
});

test('同一天補入的歷史別名不受舊快取影響', async () => {
    storage.getLocalStorage.mockResolvedValue({index: {...bundled, aliases: {}}});
    axios.get.mockResolvedValue({status: 200, data: {...bundled, aliases: {}}});
    expect(await loadCourseOfferings(PREVIOUS)).toBe(bundled);
    expect(axios.get.mock.calls[0][1].headers).toBeUndefined();
});

test('學期齊全時先顯示舊索引，僅別名更新也會在 24 小時後生效', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const cached = makeIndex();
    const fresh = {...cached, aliases: {...cached.aliases, CISC2005: 'CSCI2005'}};
    storage.getLocalStorage.mockResolvedValue({index: cached, etag: '"cached"'});
    axios.get.mockResolvedValueOnce({status: 304});
    expect(await loadCourseOfferings(PREVIOUS)).toBe(cached);
    now.mockReturnValue(1000 + DAY - 1);
    expect(await loadCourseOfferings(PREVIOUS)).toBe(cached);
    expect(axios.get).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1000 + DAY);
    const showLocal = jest.fn();
    axios.get.mockImplementationOnce(async () => {
        expect(showLocal).toHaveBeenCalledWith(cached);
        return {status: 200, data: fresh, headers: {etag: '"fresh"'}};
    });
    expect(await loadCourseOfferings(PREVIOUS, showLocal)).toBe(fresh);
    expect(axios.get.mock.calls[1][1].headers).toEqual({'If-None-Match': '"cached"'});
    expect(await loadCourseOfferings(PREVIOUS)).toBe(fresh);
    expect(axios.get).toHaveBeenCalledTimes(2);
});

test('每日檢查失敗不推遲至明天，短暫退避後可以重試', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    axios.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({status: 200, data: bundled});
    expect(await loadCourseOfferings(PREVIOUS)).toBe(bundled);
    expect(await loadCourseOfferings(PREVIOUS)).toBe(bundled);
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(storage.setLocalStorageSilently).not.toHaveBeenCalled();
    now.mockReturnValue(1000 + 5 * 60 * 1000);
    await loadCourseOfferings(PREVIOUS);
    expect(axios.get).toHaveBeenCalledTimes(2);
});

test('打包索引範圍較廣時優先採用，刷新不會帶上舊快取的 ETag', async () => {
    const cached = {...bundled, updatedAt: '2026-08-20', periods: bundled.periods.slice(0, -1),
        courses: {UG: {LAWS1017: [1]}, PG: {}, unclassified: {}}};
    storage.getLocalStorage.mockResolvedValue({index: cached, etag: '"cached"'});
    axios.get.mockRejectedValue(new Error('offline'));

    expect(await loadCourseOfferings(CURRENT)).toBe(bundled);
    expect(axios.get.mock.calls[0][1].headers).toBeUndefined();
});

test('並發載入共用本地讀取及刷新，保存新版索引與 ETag', async () => {
    const cached = makeIndex();
    const fresh = makeIndex('2026-1');
    storage.getLocalStorage.mockResolvedValue({index: cached, etag: '"cached"'});
    axios.get.mockResolvedValue({status: 200, data: fresh, headers: {etag: '"fresh"'}});

    expect(await Promise.all([loadCourseOfferings(CURRENT), loadCourseOfferings(CURRENT)])).toEqual([fresh, fresh]);
    expect(storage.getLocalStorage).toHaveBeenCalledTimes(1);
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(axios.get).toHaveBeenCalledWith('https://course-api.test/v2/course-offerings', expect.objectContaining({
        headers: {'If-None-Match': '"cached"'},
    }));
    expect(storage.setLocalStorageSilently).toHaveBeenCalledWith(STORAGE_KEY, {
        index: fresh, etag: '"fresh"', lastCheckedAt: expect.any(Number),
    });
    expect(await loadCourseOfferings(CURRENT)).toBe(fresh);
    expect(axios.get).toHaveBeenCalledTimes(1);
});

test('跨多學期先呈現磁碟可用紀錄，再等網絡補齊', async () => {
    const cached = makeIndex('2026-1');
    const fresh = makeIndex('2026-1', '2026-2');
    storage.getLocalStorage.mockResolvedValue({index: cached, lastCheckedAt: Date.now()});
    const showLocal = jest.fn();
    axios.get.mockImplementation(async () => {
        expect(showLocal).toHaveBeenCalledWith(cached);
        return {status: 200, data: fresh};
    });
    expect(await loadCourseOfferings(NEXT, showLocal)).toBe(fresh);
});

test('304 保留本地索引並退避，下次可刷新時沿用同一 ETag', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const cached = makeIndex();
    storage.getLocalStorage.mockResolvedValue({index: cached, etag: '"cached"'});
    axios.get.mockResolvedValue({status: 304});

    expect(await loadCourseOfferings(CURRENT)).toBe(cached);
    expect(await loadCourseOfferings(CURRENT)).toBe(cached);
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(storage.setLocalStorageSilently).toHaveBeenCalledWith(STORAGE_KEY, {
        index: cached, etag: '"cached"', lastCheckedAt: 1000,
    });

    now.mockReturnValue(1000 + 5 * 60 * 1000);
    await loadCourseOfferings(CURRENT);
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(axios.get.mock.calls[1][1].headers).toEqual({'If-None-Match': '"cached"'});
});

test('API 只補到部分學期時採用並退避，離線也保留已有紀錄', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const partial = makeIndex('2026-1');
    axios.get.mockResolvedValueOnce({status: 200, data: partial}).mockRejectedValue(new Error('offline'));

    expect(await loadCourseOfferings(NEXT)).toBe(partial);
    expect(await loadCourseOfferings(NEXT)).toBe(partial);
    expect(axios.get).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1000 + 5 * 60 * 1000);
    expect(await loadCourseOfferings(NEXT)).toBe(partial);
    expect(await loadCourseOfferings(NEXT)).toBe(partial);
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(storage.setLocalStorageSilently).toHaveBeenCalledTimes(1);
});

test.each([
    ['收錄範圍較短', () => bundled],
    ['學期不連續', () => makeIndex('2026-2')],
    ['課號索引越界', () => ({...makeIndex('2026-1'), courses: {UG: {LAWS1017: [17]}, PG: {}, unclassified: {}}})],
])('%s的 API 回應不會覆蓋快取', async (_, invalidIndex) => {
    const cached = makeIndex('2026-1');
    storage.getLocalStorage.mockResolvedValue({index: cached, etag: '"cached"'});
    axios.get.mockResolvedValue({status: 200, data: invalidIndex()});

    expect(await loadCourseOfferings(NEXT)).toBe(cached);
    expect(await loadCourseOfferings(NEXT)).toBe(cached);
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(storage.setLocalStorageSilently).not.toHaveBeenCalled();
});

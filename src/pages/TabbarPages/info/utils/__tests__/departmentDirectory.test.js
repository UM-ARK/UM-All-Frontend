jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../../../utils/pathMap', () => ({
    CAMPUS_SANDBOX: false,
    UM_ORG: '/api/v2/um-events/organizations/',
}));
jest.mock('../../../../../utils/storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorageSilently: jest.fn(),
}));

const rows = [{ unitCode: 'LIB', unitName: 'Library', subUnit: [{ subUnitCode: 'A' }] }];
const old = { rows, etag: '"old"', savedAt: Date.now() - 90000000 };
let storage;
let get;
beforeEach(() => {
    jest.resetModules();
    storage = require('../../../../../utils/storageKits');
    get = require('axios').get;
});

it('搜尋和服務頁共用後端請求，24 小時內直接用快取', async () => {
    const { loadDepartmentDirectory, loadDepartmentSnapshot } = require('../departmentDirectory');
    get.mockResolvedValueOnce({ status: 200, data: { _embedded: rows }, headers: { etag: '"new"' } });
    const [result, snapshot] = await Promise.all([loadDepartmentDirectory(), loadDepartmentSnapshot()]);
    expect(result).toEqual(rows);
    expect(snapshot.rows).toBe(result);
    expect(await loadDepartmentDirectory()).toBe(result);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('/api/v2/um-events/organizations/', expect.objectContaining({
        headers: { Accept: 'application/json' },
    }));
    expect(storage.setLocalStorageSilently).toHaveBeenCalledWith('umDepartmentDirectory:v1', snapshot);
});

it('名錄 304 保留子部門及更新快取時間', async () => {
    storage.getLocalStorage.mockResolvedValueOnce(old);
    get.mockResolvedValueOnce({ status: 304 });
    const result = await require('../departmentDirectory').loadDepartmentSnapshot();
    expect(result.rows).toEqual(rows);
    expect(result.savedAt).toBeGreaterThan(old.savedAt);
    expect(get.mock.calls[0][1].headers['If-None-Match']).toBe(old.etag);
});

it('空名錄不覆蓋舊資料，保留上次更新時間', async () => {
    storage.getLocalStorage.mockResolvedValueOnce(old);
    get.mockResolvedValueOnce({ status: 200, data: { _embedded: [] } });
    expect(await require('../departmentDirectory').loadDepartmentSnapshot()).toEqual({ ...old, stale: true });
    expect(storage.setLocalStorageSilently).not.toHaveBeenCalled();
});

it('沙盒名錄失敗不讀取正式快取或改用校方接口', async () => {
    require('../../../../../utils/pathMap').CAMPUS_SANDBOX = true;
    get.mockRejectedValueOnce(new Error('503'));
    await expect(require('../departmentDirectory').loadDepartmentDirectory()).rejects.toThrow('503');
    expect(storage.getLocalStorage).toHaveBeenCalledWith('umDepartmentDirectory:local:v2');
    expect(get).toHaveBeenCalledTimes(1);
});

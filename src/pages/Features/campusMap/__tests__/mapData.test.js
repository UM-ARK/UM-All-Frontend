import {createHash} from 'node:crypto';

import {getLocalStorage, setLocalStorageSilently} from '../../../../utils/storageKits';
import {getClassroomBuildings, getVenueBuilding} from '../../../../utils/campusMapLink';
import {getHoursToday} from '../hours';
import {createMapStore} from '../mapData';
import {getWalkingRoute} from '../walking';

jest.mock('expo-crypto', () => ({
    CryptoDigestAlgorithm: {SHA256: 'sha256'},
    digestStringAsync: async (algo, data) => require('node:crypto').createHash(algo).update(data).digest('hex'),
}));
jest.mock('../../../../utils/pathMap', () => ({CAMPUS_MAP_BASE: '/map/', CAMPUS_SANDBOX: true}));
jest.mock('../../../../utils/storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorageSilently: jest.fn(),
}));

const bundle = createMapStore().getSnapshot();
const originalFetch = global.fetch;
const oldShop = bundle.places.places.find(p => p.id === 'node/13081996909');
const shop = {...oldShop, id: 'node/100000001', name: '測試新店', hours: '10:00-18:00', lat: oldShop.lat + .0001};
const updated = {
    ...bundle.places,
    places: [...bundle.places.places.filter(p => p !== oldShop), shop],
    idAliases: {[oldShop.id]: shop.id},
};
const nextDay = () => jest.advanceTimersByTime(86400000);
const copy = value => JSON.parse(JSON.stringify(value));
let disk, files, manifest;

function publish(changes) {
    const layers = copy(bundle.manifest.files);
    for (const [key, value] of Object.entries(changes)) {
        const body = JSON.stringify(value);
        const version = createHash('sha256').update(body).digest('hex');
        const url = key + '-' + version + '.json';
        layers[key] = {...layers[key], version, url};
        files.set('/map/' + url, body);
    }
    manifest = {revision: (manifest || bundle.manifest).revision + 1, files: layers};
}

beforeEach(() => {
    jest.useFakeTimers();
    disk = new Map();
    files = new Map();
    manifest = null;
    getLocalStorage.mockImplementation(async key => disk.get(key));
    setLocalStorageSilently.mockImplementation(async (key, data) => {
        disk.set(key, copy(data));
        return 'ok';
    });
    global.fetch = jest.fn(async (url, options) => {
        const etag = '"' + manifest.revision + '"';
        if (options.headers['If-None-Match'] === etag) return {status: 304};
        const body = url === '/map/manifest.json' ? JSON.stringify(manifest) : files.get(url);
        return {status: body ? 200 : 404, headers: {get: () => etag}, text: async () => body};
    });
    publish({places: updated});
});

afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
    jest.clearAllMocks();
});

test('首次離線沿用內置資料，重複進入只檢查一次，24 小時後以 ETag 續用', async () => {
    const store = createMapStore();
    global.fetch.mockRejectedValueOnce(new Error('offline'));
    await store.refresh();
    expect(store.getSnapshot()).toBe(bundle);
    expect(disk.size).toBe(0);
    await Promise.all([store.refresh(), store.refresh()]);
    const active = store.getSnapshot();
    expect(active.manifest).toEqual(manifest);
    expect(active.walking).toBe(bundle.walking);
    expect(active.basemap).toBe(bundle.basemap);
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
        '/map/manifest.json', '/map/manifest.json', '/map/' + manifest.files.places.url,
    ]);
    await store.refresh();
    expect(global.fetch).toHaveBeenCalledTimes(3);
    nextDay();
    await store.refresh();
    expect(global.fetch.mock.calls[3][1].headers['If-None-Match']).toBe('"' + manifest.revision + '"');
    expect(store.getSnapshot()).toBe(active);
    await store.refresh();
    expect(global.fetch).toHaveBeenCalledTimes(4);
});

test('離線重開後仍能搜尋搬遷地點、套用營業時間和收藏對照，回退時不會誤連新店', async () => {
    expect(bundle.directory.search('測試新店')).toEqual([]);
    await createMapStore().refresh();
    const reopened = createMapStore();
    await reopened.load();
    const {directory} = reopened.getSnapshot();
    const [moved] = directory.search('測試新店');
    expect(moved).toMatchObject(shop);
    expect(directory.origins([oldShop.id])[0]).toBe(moved);
    expect(directory.byId.get(directory.resolveId(oldShop.id))).toBe(moved);
    expect(getHoursToday(moved.hours, new Date('2026-12-29T04:00:00Z')).open).toBe(true);
    expect(getHoursToday(moved.hours, new Date('2026-12-29T10:00:00Z')).open).toBe(false);
    expect(getHoursToday('Mo-Fr 10:00-18:00; PH off')).toBeNull();
    expect(getHoursToday('')).toBeNull();
    publish({places: {...updated, idAliases: {}}});
    nextDay();
    await reopened.refresh();
    expect(reopened.getSnapshot().directory.byId.has(oldShop.id)).toBe(false);
    expect(reopened.getSnapshot().directory.origins([oldShop.id])).not.toContainEqual(moved);
    nextDay();
    publish({});
    await reopened.refresh();
    expect(reopened.getSnapshot().directory.byId.get(oldShop.id)).toMatchObject(oldShop);
    expect(reopened.getSnapshot().directory.search('測試新店')).toEqual([]);
});

test('整組切換後使用新樓宇索引及路網，重開時離線仍然有效', async () => {
    expect(getClassroomBuildings([{Classroom: 'E21'}])).toEqual(['E21A', 'E21B']);
    expect(getVenueBuilding('E88 測試樓')).toBeNull();
    const from = {lat: 22.13, lng: 113.54};
    const to = {lat: 22.131, lng: 113.541};
    const building = {...to, name: '測試樓', id: 'way/1234', category: 'building', isBuilding: true, code: 'E88'};
    const network = {...bundle.walking, points: [[113.54, 22.13], [113.541, 22.131]],
        paths: [[0, 1]], stairs: [], entrances: {E88: [1]}};
    const base = {...bundle.basemap, building: [...bundle.basemap.building, [1, 1, 3, 1, 3, 3, 1, 1]]};
    publish({places: {...updated, places: [...updated.places, building]}, walking: network, basemap: base});
    const store = createMapStore();
    const listener = jest.fn();
    store.subscribe(listener);
    await store.refresh();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledTimes(4);
    nextDay();
    global.fetch.mockRejectedValueOnce(new Error('offline'));
    const reopened = createMapStore();
    await reopened.refresh();
    const data = reopened.getSnapshot();
    expect(data.basemap).toEqual(base);
    expect(getClassroomBuildings([{Classroom: 'E88-1024'}], data.directory.buildings)).toEqual(['E88']);
    expect(getVenueBuilding('E88 測試樓', data.directory.buildings)).toBe('E88');
    expect(data.directory.search('E88-1024')[0]).toMatchObject(building);
    expect(getWalkingRoute(from, building, {network: data.walking}).coordinates).toEqual(network.points);
    expect(getWalkingRoute(from, building, {network: {...network, paths: [], stairs: [[0, 1]]}, avoidSteps: true})).toBeNull();
});

test('快取部分缺失時立即恢復內置資料，忽略失效快取的 ETag 及冷卻時間', async () => {
    await createMapStore().refresh();
    const saved = [...disk.values()].find(item => item.manifest);
    delete saved.basemap;
    const reopened = createMapStore();
    await reopened.load();
    expect(reopened.getSnapshot()).toBe(bundle);
    await reopened.refresh();
    expect(global.fetch.mock.calls[2][1].headers).toEqual({});
    expect(reopened.getSnapshot().manifest).toEqual(manifest);
});

test.each(['missing', 'corrupt', 'empty', 'invalid', 'storage', 'schema', 'external', 'aliases', 'older', 'category'])(
    '更新出錯時仍使用上一整組，重開亦一樣：%s', async failure => {
        const store = createMapStore();
        await store.refresh();
        const previous = store.getSnapshot();
        nextDay();
        publish({
            places: failure === 'empty' ? {...updated, places: []}
                : failure === 'category' ? {...updated, places: [{...shop, category: 'invalid'}]}
                : failure === 'aliases' ? {...updated, idAliases: {gone: 'missing'}} : bundle.places,
            walking: {...bundle.walking, stairs: [[0, failure === 'invalid' ? 999999 : 1]]},
        });
        const file = manifest.files.walking;
        if (failure === 'missing') files.delete('/map/' + file.url);
        if (failure === 'corrupt') files.set('/map/' + file.url, '{}');
        if (failure === 'storage') setLocalStorageSilently.mockResolvedValueOnce(new Error('full'));
        if (failure === 'schema') file.schemaVersion = 2;
        if (failure === 'external') file.url = 'https://invalid.example/';
        if (failure === 'older') manifest.revision = bundle.manifest.revision;
        await store.refresh();
        expect(store.getSnapshot()).toBe(previous);
        const reopened = createMapStore();
        await reopened.load();
        expect(reopened.getSnapshot().manifest).toEqual(previous.manifest);
        expect(global.fetch.mock.calls.every(([url]) => url.startsWith('/map/'))).toBe(true);
    },
);

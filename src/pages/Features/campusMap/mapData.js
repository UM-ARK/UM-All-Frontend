import {useEffect, useSyncExternalStore} from 'react';
import {Platform} from 'react-native';
import {CryptoDigestAlgorithm, digestStringAsync} from 'expo-crypto';

import manifest from '../../../static/campusMap/manifest.json';
import places from '../../../static/campusMap/places.json';
import basemap from '../../../static/campusMap/basemap.json';
import walking from '../../../static/campusMap/walking.json';
import {CAMPUS_MAP_BASE, CAMPUS_SANDBOX} from '../../../utils/pathMap';
import {getLocalStorage, setLocalStorageSilently} from '../../../utils/storageKits';
import {bundledDirectory, createDirectory, isPlaceCategory} from './places';

const BUNDLE = {manifest, places, basemap, walking, directory: bundledDirectory};
const LAYERS = ['places', 'basemap', 'walking'];
const KEY = CAMPUS_SANDBOX ? 'campusMap.local.v1' : 'campusMap.v1';
const CHECK = KEY + '.check';
const DAY = 86400000;
const [south, west, north, east] = walking.bounds;
const inside = (lng, lat) => Number.isFinite(lng) && Number.isFinite(lat) &&
    lng >= west && lng <= east && lat >= south && lat <= north;
const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);

function validManifest(value) {
    return Number.isSafeInteger(value?.revision) && value.revision >= manifest.revision &&
        LAYERS.every(name => {
            const file = value.files?.[name];
            return file?.schemaVersion === 1 && typeof file.version === 'string' &&
                /^[a-f0-9]{64}$/.test(file.version) && file.url === name + '-' + file.version + '.json' &&
                typeof file.source === 'string' && file.source && Number.isFinite(Date.parse(file.asOf));
        });
}

function validPlaces(data) {
    if (!Array.isArray(data.places) || !data.places.length) return false;
    const ids = new Set();
    const strings = ['code', 'nameEn', 'description', 'descriptionEn', 'hours', 'website', 'stopCode', 'parkingCode'];
    for (const row of data.places) {
        if (!isRecord(row) || typeof row.id !== 'string' || !row.id || row.id === 'harbor-point' || ids.has(row.id) ||
            typeof row.name !== 'string' || !row.name || !isPlaceCategory(row.category) ||
            !inside(row.lng, row.lat) || strings.some(key => key in row && typeof row[key] !== 'string') ||
            ('isBuilding' in row && typeof row.isBuilding !== 'boolean') || (row.isBuilding && !row.code)) return false;
        ids.add(row.id);
    }
    return data.idAliases === undefined || (isRecord(data.idAliases) &&
        Object.entries(data.idAliases).every(([from, to]) => from && !ids.has(from) && ids.has(to)));
}

function validLayer(name, data, file) {
    if (!isRecord(data) || data.source !== file.source || data.asOf !== file.asOf) return false;
    if (name === 'places') return validPlaces(data);
    // 第一版的投影及校園範圍固定，改動邊界須升級格式。
    if (!Array.isArray(data.bounds) || data.bounds.length !== 4 ||
        !walking.bounds.every((n, i) => n === data.bounds[i])) return false;
    if (name === 'basemap') {
        return ['road', 'building', 'path'].every(key => Array.isArray(data[key]) && data[key].length &&
            data[key].every(line => Array.isArray(line) && line.length >= (key === 'building' ? 6 : 4) &&
                line.length % 2 === 0 && line.every(n => Number.isInteger(n) && Math.abs(n) <= 2500)));
    }
    const indices = (line, min) => Array.isArray(line) && line.length >= min &&
        line.every(i => Number.isInteger(i) && i >= 0 && i < data.points.length);
    return Array.isArray(data.points) && data.points.length &&
        data.points.every(p => Array.isArray(p) && p.length === 2 && inside(p[0], p[1])) &&
        Array.isArray(data.paths) && data.paths.length && data.paths.every(line => indices(line, 2)) &&
        Array.isArray(data.stairs) && data.stairs.every(line => indices(line, 2)) &&
        isRecord(data.entrances) && Object.values(data.entrances).every(line => indices(line, 1));
}

async function request(file, etag) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
        const response = await fetch(CAMPUS_MAP_BASE + file, {
            signal: controller.signal,
            headers: etag ? {'If-None-Match': etag} : {},
        });
        if (response.status === 304 && etag) return {etag};
        if (response.status !== 200) throw new Error('未能下載校園地圖');
        return {body: await response.text(), etag: response.headers.get('ETag')};
    } finally {
        clearTimeout(timer);
    }
}

// 暫存在記憶體，三份資料連同清單一次寫入同一個儲存鍵，成功後才通知畫面。
export function createMapStore() {
    let current = BUNDLE;
    let loading, updating;
    const listeners = new Set();
    const subscribe = listener => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    };
    function activate(next) {
        const directory = next.places === current.places ? current.directory : createDirectory(next.places);
        current = {...next, directory};
        listeners.forEach(listener => listener());
    }
    async function restore() {
        const cached = await getLocalStorage(KEY);
        if (validManifest(cached?.manifest) &&
            LAYERS.every(name => validLayer(name, cached[name], cached.manifest.files[name]))) {
            activate(cached);
        }
    }
    const load = () => {
        if (!loading) loading = restore().catch(() => {});
        return loading;
    };

    async function update() {
        await load();
        const check = await getLocalStorage(CHECK);
        const matched = check?.revision === current.manifest.revision;
        const age = Date.now() - check?.time;
        if (matched && age >= 0 && age < DAY) return;
        const {body, etag} = await request('manifest.json', matched && check.etag);
        if (body !== undefined) {
            const next = {manifest: JSON.parse(body)};
            if (!validManifest(next.manifest) || next.manifest.revision < current.manifest.revision) return;
            if (next.manifest.revision > current.manifest.revision) {
                await Promise.all(LAYERS.map(async name => {
                    const file = next.manifest.files[name];
                    if (current.manifest.files[name].version === file.version) {
                        next[name] = current[name];
                    } else if (manifest.files[name].version === file.version) {
                        next[name] = BUNDLE[name];
                    } else {
                        const result = await request(file.url);
                        const version = await digestStringAsync(CryptoDigestAlgorithm.SHA256, result.body);
                        if (version !== file.version) throw new Error('地圖版本不符');
                        next[name] = JSON.parse(result.body);
                    }
                    if (!validLayer(name, next[name], file)) throw new Error('地圖資料格式不符');
                }));
                if (await setLocalStorageSilently(KEY, next) !== 'ok') return;
                activate(next);
            }
        }
        await setLocalStorageSilently(CHECK, {revision: current.manifest.revision, etag, time: Date.now()});
    }
    function refresh() {
        if (!updating) {
            // 背景更新失敗不影響已開啟的地圖，下一次進入時重試。
            updating = update().catch(() => {}).finally(() => { updating = null; });
        }
        return updating;
    }
    return {subscribe, getSnapshot: () => current, load, refresh};
}

const store = createMapStore();

export function useCampusMapData(active) {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
    useEffect(() => {
        if (active) store.refresh();
    }, [active]);
    return snapshot;
}

// 課表和活動只需已安裝的樓宇索引，毋須觸發網絡更新。
export const getBuildings = () => store.getSnapshot().directory.buildings;
export function useCampusBuildings() {
    useEffect(() => {
        if (Platform.OS !== 'web') store.load();
    }, []);
    return useSyncExternalStore(store.subscribe, getBuildings, getBuildings);
}

import {dirname} from 'node:path';
import React, {act} from 'react';
import {Alert, Linking, Platform} from 'react-native';
import * as Location from 'expo-location';

import network from '../../../../static/campusMap/walking.json';
import {openLink} from '../../../../utils/browser';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {openExternalNavigation} from '../externalNavigation';
import {getSuggestedOrigins, PLACES} from '../places';
import useCampusLocation from '../useCampusLocation';
import {distanceMeters, distanceToCampus, isOnCampus} from '../walking';

const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('react-native', () => ({
    Alert: {alert: jest.fn()},
    Linking: {canOpenURL: jest.fn(), openSettings: jest.fn()},
    Platform: {OS: 'ios'},
    StyleSheet: {create: styles => styles},
}));
jest.mock('expo-location', () => ({
    Accuracy: {Balanced: 3, High: 4},
    requestForegroundPermissionsAsync: jest.fn(),
    getLastKnownPositionAsync: jest.fn(),
    getCurrentPositionAsync: jest.fn(),
    watchPositionAsync: jest.fn(),
}));
jest.mock('react-i18next', () => {
    const t = key => key;
    return {useTranslation: () => ({t})};
});
jest.mock('phosphor-react-native/src/icons/Info', () => ({}));
jest.mock('react-native-size-matters', () => ({scale: value => value}));
jest.mock('../../../../components/ScalePressable', () => ({}));
jest.mock('../../../../components/ThemeContext', () => ({}));
jest.mock('../../../../utils/browser', () => ({openLink: jest.fn()}));
jest.mock('../../../../utils/firebaseAnalytics', () => ({logToFirebase: jest.fn()}));
jest.mock('../../../../utils/glassEffect', () => ({}));
jest.mock('../../../../utils/pathMap', () => ({}));

const [south, west, north, east] = network.bounds;
const lat = (south + north) / 2;
const lng = (west + east) / 2;

describe('校園步行範圍', () => {
    it.each([{lat, lng}, {lat: south, lng: west}, {lat: north, lng: east}])('包括邊界 %j', point => {
        expect(isOnCampus(point)).toBe(true);
        expect(distanceToCampus(point)).toBe(0);
    });

    it.each([
        [{lat: north + 0.01, lng}, {lat: north, lng}],
        [{lat: south - 0.01, lng}, {lat: south, lng}],
        [{lat, lng: west - 0.01}, {lat, lng: west}],
        [{lat, lng: east + 0.01}, {lat, lng: east}],
        [{lat: north + 0.01, lng: west - 0.01}, {lat: north, lng: west}],
    ])('校外位置 %j 量度至最近的邊界或角落', (point, boundary) => {
        expect(isOnCampus(point)).toBe(false);
        expect(distanceToCampus(point)).toBeCloseTo(distanceMeters(point, boundary));
    });

    it.each([null, {}, {lat: NaN, lng}, {lat, lng: Infinity}, {lat: 91, lng}, {lat, lng: -181}])(
        '無效座標 %j 不計算距離', point => {
            expect(isOnCampus(point)).toBe(false);
            expect(distanceToCampus(point)).toBe(Infinity);
        },
    );
});

describe('建議步行起點', () => {
    const building = code => PLACES.find(p => p.isBuilding && p.code === code);
    const hubs = [
        ...['node/3396928056', 'node/2561573384', 'node/11530209502'].map(id => PLACES.find(p => p.id === id)),
        ...['E2', 'S8', 'E31'].map(building),
    ];

    it('順序列出到校站點和地標，預設最多五個', () => {
        expect(getSuggestedOrigins()).toEqual(hubs.slice(0, 5));
        expect(getSuggestedOrigins([], null, 10)).toEqual(hubs);
    });

    it('優先取首兩個有效收藏，略過目的地、重複和已移除的地點', () => {
        const [first, second, third] = ['E11', 'N8', 'E3'].map(building);
        const ids = ['missing', hubs[0].id, first.id, first.id, second.id, third.id];
        expect(getSuggestedOrigins(ids, hubs[0].id)).toEqual([first, second, ...hubs.slice(1, 4)]);
    });

    it('收藏與地標去重，較小的上限亦適用於收藏', () => {
        const ids = [hubs[3].id, hubs[0].id];
        expect(getSuggestedOrigins(ids)).toEqual([hubs[3], hubs[0], hubs[1], hubs[2], hubs[4]]);
        expect(getSuggestedOrigins(ids, null, 1)).toEqual([hubs[3]]);
        expect(getSuggestedOrigins(ids, null, 0)).toEqual([]);
    });
});

describe('校園定位', () => {
    const previous = global.IS_REACT_ACT_ENVIRONMENT;
    const fix = (timestamp, heading = -1) => ({
        coords: {latitude: lat, longitude: lng, accuracy: 12, heading}, timestamp,
    });
    let root, state, remove;
    function Probe({active}) {
        state = useCampusLocation(active);
        return null;
    }
    const render = (active = true) => act(async () => { root.render(<Probe active={active} />); });
    const locate = () => act(async () => { await state.locate(); });

    beforeEach(async () => {
        global.IS_REACT_ACT_ENVIRONMENT = true;
        jest.useFakeTimers();
        jest.clearAllMocks();
        remove = jest.fn();
        Location.requestForegroundPermissionsAsync.mockResolvedValue({granted: true});
        Location.getLastKnownPositionAsync.mockResolvedValue(null);
        Location.getCurrentPositionAsync.mockResolvedValue(null);
        Location.watchPositionAsync.mockResolvedValue({remove});
        root = createRoot();
        await render();
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        global.IS_REACT_ACT_ENVIRONMENT = previous;
        jest.useRealTimers();
    });

    it('主動定位前不讀取位置，拒絕權限後亦不啟動定位', async () => {
        expect(state).toMatchObject({position: null, busy: false});
        expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
        Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({granted: false});
        await locate();
        expect(Location.getLastKnownPositionAsync).not.toHaveBeenCalled();
        expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
        expect(Location.watchPositionAsync).not.toHaveBeenCalled();
        expect(Alert.alert.mock.calls[0][0]).toBe('未能使用定位');
        expect(state.busy).toBe(false);
    });

    it('並行讀取三個來源，接受五分鐘內的快取，再用較新的監聽結果更新', async () => {
        const now = Date.now();
        Location.getLastKnownPositionAsync.mockResolvedValueOnce(fix(now - 240000));
        Location.getCurrentPositionAsync.mockRejectedValueOnce(new Error());
        await locate();
        expect(Location.getLastKnownPositionAsync).toHaveBeenCalledWith({maxAge: 300000});
        expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({accuracy: Location.Accuracy.Balanced});
        const [options, publish, onError] = Location.watchPositionAsync.mock.calls[0];
        expect(options).toEqual({accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 4000});
        expect(state.position).toEqual({lat, lng, accuracy: 12, heading: null});
        expect(state.busy).toBe(false);
        act(() => publish(fix(now, 0)));
        act(() => publish(fix(now - 1000, 30)));
        expect(state.position.heading).toBe(0);
        act(() => publish(fix(now, 45)));
        act(() => { onError(); jest.advanceTimersByTime(20000); });
        expect(state.position.heading).toBe(45);
        expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('監聽先報錯仍等待單次定位，遲到的快取不覆蓋結果', async () => {
        let resolveCurrent, resolveCache;
        Location.getCurrentPositionAsync.mockReturnValueOnce(new Promise(resolve => { resolveCurrent = resolve; }));
        Location.getLastKnownPositionAsync.mockReturnValueOnce(new Promise(resolve => { resolveCache = resolve; }));
        await locate();
        act(() => Location.watchPositionAsync.mock.calls[0][2]());
        expect(state.busy).toBe(true);
        await act(async () => resolveCurrent(fix(Date.now(), 120)));
        await act(async () => resolveCache(fix(Date.now() - 10000)));
        expect(state.position.heading).toBe(120);
        expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('單次定位失敗後仍接受靜止裝置超過一分鐘的首筆監聽位置', async () => {
        Location.getLastKnownPositionAsync.mockRejectedValueOnce(new Error());
        Location.getCurrentPositionAsync.mockRejectedValueOnce(new Error());
        await locate();
        act(() => Location.watchPositionAsync.mock.calls[0][1](fix(Date.now() - 120000)));
        act(() => jest.advanceTimersByTime(20000));
        expect(state.position).toMatchObject({lat, lng});
        expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('無效座標不會取消逾時，二十秒後只提示一次並可重試', async () => {
        Location.getCurrentPositionAsync.mockResolvedValueOnce({coords: {latitude: NaN, longitude: lng}});
        await locate();
        const [, publish, onError] = Location.watchPositionAsync.mock.calls[0];
        act(() => publish({coords: {latitude: lat, longitude: Infinity}}));
        act(() => jest.advanceTimersByTime(19999));
        expect(state.busy).toBe(true);
        expect(Alert.alert).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(1));
        act(() => onError());
        expect(Alert.alert).toHaveBeenCalledTimes(1);
        expect(Alert.alert.mock.calls[0][0]).toBe('未能取得位置');
        expect(state).toMatchObject({busy: false, position: null});
        expect(remove).toHaveBeenCalledTimes(1);
        Location.getCurrentPositionAsync.mockResolvedValueOnce(fix(Date.now()));
        await locate();
        expect(state.position).toMatchObject({lat, lng});
    });

    it('單次定位與監聽都失敗時立即提示', async () => {
        Location.getCurrentPositionAsync.mockRejectedValueOnce(new Error());
        Location.watchPositionAsync.mockRejectedValueOnce(new Error());
        await locate();
        expect(Alert.alert.mock.calls[0][0]).toBe('未能取得位置');
        expect(state.busy).toBe(false);
    });

    it('離開時清除位置和監聽，重新進入後忽略上一輪回調', async () => {
        Location.getLastKnownPositionAsync.mockResolvedValueOnce(fix(Date.now()));
        await locate();
        const [, publish, onError] = Location.watchPositionAsync.mock.calls[0];
        await render(false);
        expect(remove).toHaveBeenCalledTimes(1);
        expect(state).toMatchObject({busy: false, position: null});
        await render();
        act(() => { publish(fix(Date.now())); onError(); });
        expect(state).toMatchObject({busy: true, position: null});
        expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
        expect(Alert.alert).not.toHaveBeenCalled();
    });
});

describe('外部導航', () => {
    const t = key => key;
    const origin = PLACES.find(place => place.isBuilding && place.code === 'W22');
    const destination = PLACES.find(place => place.isBuilding && place.code === 'E32');
    const choose = text => Alert.alert.mock.calls[0][2].find(button => button.text === text).onPress();

    beforeEach(() => {
        jest.clearAllMocks();
        Platform.OS = 'ios';
        Platform.Version = '18.4';
        Linking.canOpenURL.mockResolvedValue(true);
        openLink.mockResolvedValue(undefined);
    });

    it('無效座標不開啟地圖或記錄使用事件', async () => {
        await openExternalNavigation({destination: {lat, lng: NaN}, t});
        expect(Linking.canOpenURL).not.toHaveBeenCalled();
        expect(openLink).not.toHaveBeenCalled();
        expect(logToFirebase).not.toHaveBeenCalled();
    });

    it('選擇 Apple 地圖後才交出兩端的步行入口，使用事件不包含地點', async () => {
        const walking = {coordinates: [[113.5412, 22.1291], [113.5438, 22.1265]]};
        await openExternalNavigation({origin, destination, walking, avoidSteps: true, t});
        expect(openLink).not.toHaveBeenCalled();
        expect(logToFirebase).not.toHaveBeenCalled();
        await choose('Apple 地圖');
        expect(openLink).toHaveBeenCalledWith({
            URL: 'https://maps.apple.com/directions?destination=22.1265,113.5438&source=22.1291,113.5412&mode=walking&avoid=stairs',
            mode: 'external',
        });
        expect(logToFirebase).toHaveBeenCalledWith('funcUse', {
            funcName: 'campus_map_external_nav', source: 'campus_map',
        });
    });

    it('Android 高德連結失敗時保留兩端改用同一地圖的網頁，兩者都失敗才提示', async () => {
        Platform.OS = 'android';
        openLink.mockRejectedValueOnce(new Error()).mockRejectedValueOnce(new Error());
        await openExternalNavigation({origin, destination, t});
        await choose('高德地圖');
        const native = new URL(openLink.mock.calls[0][0].URL);
        const web = new URL(openLink.mock.calls[1][0].URL);
        expect(native.protocol).toBe('amapuri:');
        expect(native.searchParams.get('t')).toBe('2');
        expect(native.searchParams.get('dev')).toBe('0');
        expect(web.hostname).toBe('uri.amap.com');
        expect(web.searchParams.get('mode')).toBe('walk');
        expect(web.searchParams.get('from')).toBe([native.searchParams.get('slon'), native.searchParams.get('slat')].join(','));
        expect(web.searchParams.get('to')).toBe([native.searchParams.get('dlon'), native.searchParams.get('dlat')].join(','));
        expect(Alert.alert).toHaveBeenLastCalledWith('未能開啟外部地圖');
    });
});

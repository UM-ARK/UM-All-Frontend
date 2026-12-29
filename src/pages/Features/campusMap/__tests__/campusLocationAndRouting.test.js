import {Alert, Linking, Platform} from 'react-native';

import {openLink} from '../../../../utils/browser';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {openExternalNavigation} from '../externalNavigation';
import {PLACES} from '../places';

jest.mock('react-native', () => ({
    Alert: {alert: jest.fn()},
    Linking: {canOpenURL: jest.fn(), openSettings: jest.fn()},
    Platform: {OS: 'ios'},
    StyleSheet: {create: styles => styles},
}));
jest.mock('../../../../utils/browser', () => ({openLink: jest.fn()}));
jest.mock('../../../../utils/firebaseAnalytics', () => ({logToFirebase: jest.fn()}));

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

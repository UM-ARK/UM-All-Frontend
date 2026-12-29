import {Alert, Linking, Platform} from 'react-native';

import {openLink} from '../../../utils/browser';
import {logToFirebase} from '../../../utils/firebaseAnalytics';
import {getPlaceName} from './places';
import {isOnCampus} from './walking';

// 校園資料用 WGS-84。只在跳轉至高德底圖時，將校內兩端近似換算成 GCJ-02。
function toGcj02({lat, lng}) {
    const x = lng - 105;
    const y = lat - 35;
    const {PI, sin, cos, sqrt, abs} = Math;
    const wave = (v, a, b, divisorA = 1, divisorB = 3) =>
        (a * sin(v * PI / divisorA) + b * sin(v * PI / divisorB)) * 2 / 3;
    const common = wave(6 * x, 20, 20) + 0.1 * x * y;
    const north = common - 100 + 2 * x + 3 * y + 0.2 * y * y + 0.2 * sqrt(abs(x))
        + wave(y, 20, 40) + wave(y, 160, 320, 12, 30);
    const east = common + 300 + x + 2 * y + 0.1 * x * x + 0.1 * sqrt(abs(x))
        + wave(x, 20, 40) + wave(x, 150, 300, 12, 30);
    const rad = lat * PI / 180;
    const eccentricitySquared = 0.006693421622965943;
    const factor = 1 - eccentricitySquared * sin(rad) ** 2;
    const radius = 6378245 / sqrt(factor);
    return {
        lat: (lat + north * 180 * factor / (PI * radius * (1 - eccentricitySquared))).toFixed(6),
        lng: (lng + east * 180 / (PI * radius * cos(rad))).toFixed(6),
    };
}

const latLng = point => `${point.lat},${point.lng}`;
const lngLat = point => `${point.lng},${point.lat}`;

function appleUrl(from, to, avoidSteps) {
    if (parseFloat(Platform.Version) >= 18.4) {
        const source = from ? `&source=${latLng(from)}` : '';
        return `https://maps.apple.com/directions?destination=${latLng(to)}${source}&mode=walking` +
            (avoidSteps ? '&avoid=stairs' : '');
    }
    const start = from ? `&saddr=${latLng(from)}` : '';
    return `https://maps.apple.com/?daddr=${latLng(to)}${start}&dirflg=w`;
}

function googleUrls(from, to, useIosApp) {
    const start = from && encodeURIComponent(latLng(from));
    const end = encodeURIComponent(latLng(to));
    // Android 的 google.navigation 會忽略自選起點，交由通用路線連結開啟 App 或網頁。
    const universal = `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${end}` +
        (start ? `&origin=${start}` : '');
    if (!useIosApp) return {url: universal};
    return {
        url: `comgooglemaps://?directionsmode=walking&daddr=${end}` + (start ? `&saddr=${start}` : ''),
        fallback: universal,
    };
}

function amapUrls(from, to, origin, destination, english) {
    const scheme = Platform.OS === 'ios' ? 'iosamap://path' : 'amapuri://route/plan/';
    const name = place => encodeURIComponent(getPlaceName(place, english));
    const start = from ? `&slat=${from.lat}&slon=${from.lng}&sname=${name(origin)}` : '';
    const end = destination.id === 'harbor-point' ? '' : `&dname=${name(destination)}`;
    return {
        url: `${scheme}?sourceApplication=ARK%20ALL&dev=0&t=2&m=0${start}&dlat=${to.lat}&dlon=${to.lng}${end}`,
        fallback: `https://uri.amap.com/navigation?mode=walk&src=ARK%20ALL&to=${lngLat(to)}` +
            (from ? `&from=${lngLat(from)}` : ''),
    };
}

async function launch({url, fallback}, t) {
    logToFirebase('funcUse', {funcName: 'campus_map_external_nav', source: 'campus_map'});
    try {
        await openLink({URL: url, mode: 'external'});
    } catch {
        if (!fallback) return Alert.alert(t('未能開啟外部地圖'));
        try {
            await openLink({URL: fallback, mode: 'external'});
        } catch {
            Alert.alert(t('未能開啟外部地圖'));
        }
    }
}

// 有步行路線時沿用畫面上的入口或步道，沒有路線時使用地點本身。
function endpoint(place, coordinate) {
    if (!coordinate) return place;
    const [lng, lat] = coordinate;
    return {lat, lng};
}

export async function openExternalNavigation({origin, destination, walking, avoidSteps, english, t}) {
    // 「我的位置」交由外部地圖定位，毋須把裝置位置放進連結。
    const start = origin === 'gps' ? null : origin;
    const points = walking?.coordinates;
    const from = start && endpoint(start, points?.[0]);
    const to = endpoint(destination, points?.[points.length - 1]);
    if (!isOnCampus(to) || (from && !isOnCampus(from))) {
        Alert.alert(t('未能開啟外部地圖'));
        return;
    }

    const ios = Platform.OS === 'ios';
    // 只查詢指定連結能否開啟。舊版 App 未宣告查詢權限時仍保留選項。
    const [google, amap] = await Promise.all([
        Linking.canOpenURL(ios ? 'comgooglemaps://' : 'google.navigation:q=0,0').catch(() => false),
        Linking.canOpenURL(ios ? 'iosamap://path' : 'amapuri://route/plan/').catch(() => false),
    ]);
    const localFrom = from && toGcj02(from);
    const localTo = toGcj02(to);
    const maps = [
        {text: 'Google Maps', ...googleUrls(from, to, ios && google)},
        {text: t('高德地圖'), ...amapUrls(localFrom, localTo, start, destination, english)},
    ];
    if (amap && !google) maps.reverse();
    const message = [`${start ? getPlaceName(start, english) : t('我的位置')} → ${getPlaceName(destination, english)}`];
    if (ios) {
        maps.unshift(
            {text: t('Apple 地圖'), url: appleUrl(from, to, avoidSteps)},
            {text: t('Apple 地圖（高德底圖）'), url: appleUrl(localFrom, localTo, avoidSteps)},
        );
        message.push(t('如 Apple 地圖左下角顯示「高德地圖」，請選用高德底圖。'));
    }
    const buttons = maps.map(map => ({text: map.text, onPress: () => launch(map, t)}));
    buttons.push({text: t('取消選擇'), style: 'cancel'});
    Alert.alert(t('外部地圖導航'), message.join('\n\n'), buttons, {cancelable: true});
}

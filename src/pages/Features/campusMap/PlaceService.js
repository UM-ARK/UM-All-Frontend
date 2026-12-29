import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import moment from 'moment-timezone';
import {Bus} from 'phosphor-react-native/src/icons/Bus';
import {CaretRight} from 'phosphor-react-native/src/icons/CaretRight';
import {LetterCircleP} from 'phosphor-react-native/src/icons/LetterCircleP';
import {useTranslation} from 'react-i18next';
import {scale} from 'react-native-size-matters';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {useForeground} from '../../../utils/useForeground';
import {
    getEtaDisplay,
    getVehicleDestinationEta,
    isBusLiveSnapshotFresh,
    isOutsideOperatingHours,
    normalizeBusLive,
    sortVehiclesByDestinationEta,
} from '../bus/busModel';
import {busLiveRequest, carParkRequest} from '../serviceRequests';

const PERMITS = {Visitor: '訪客', Staff: '職員', 'Monthly Pass': '月票'};
const VEHICLES = {'Light Vehicle': '輕型汽車', Motorcycle: '電單車'};

function parkingSummary(items, code, t) {
    // P5 的合計不能當作 P5A 或 P5B 的餘位。後端已按澳門時間新至舊排列。
    const park = items.find(item => item.carParkCode === code);
    if (!park) { return ''; }
    const time = moment.tz(park.recordDate, 'Asia/Macau');
    const age = Date.now() - time.valueOf();
    if (!time.isValid() || age < 0 || age >= 30 * 60 * 1000) { return ''; }
    const lines = [];
    for (const record of park.records) {
        const permit = PERMITS[record.parkingType];
        const type = VEHICLES[record.vehicleType];
        const spaces = record.noOfAvailableSpace;
        if (!permit || !type || !/^\d+$/.test(String(spaces))) { continue; }
        lines.push(t('{{permit}} · {{type}} 餘 {{spaces}} 個', {
            permit: t(permit),
            type: t(type),
            spaces,
        }));
    }
    if (!lines.length) { return ''; }
    lines.push(t('{{time}} 更新', {time: time.format('HH:mm')}));
    return lines.join('\n');
}

function busSummary(snapshot, stop, t) {
    if (!isBusLiveSnapshotFresh(snapshot)) { return t('暫時無法取得巴士資料'); }
    if (snapshot.serviceStatus === 'stopped') { return t('目前停駛'); }
    if (snapshot.vehicles.some(vehicle => vehicle.positionCode === stop)) { return t('已到站'); }
    if (isOutsideOperatingHours(snapshot)) { return t('非正常營運時段，暫不提供預計時間'); }
    for (const vehicle of sortVehiclesByDestinationEta(snapshot.vehicles, stop)) {
        const eta = getVehicleDestinationEta(vehicle, stop);
        const display = getEtaDisplay(eta, snapshot.observedAt);
        if (display.kind === 'unavailable') { continue; }
        if (display.kind !== 'minutes') { return t('即將到站'); }
        const {minimumMinutes: minimum, maximumMinutes: maximum} = display;
        const time = minimum === maximum
            ? t('約 {{minutes}} 分鐘', {minutes: minimum})
            : t('約 {{minimum}}–{{maximum}} 分鐘', {minimum, maximum});
        return t('{{eta}}到達 {{station}}', {eta: time, station: stop});
    }
    return t('所選站暫無預計時間');
}

function LiveService({place, navigation}) {
    const {theme} = useTheme();
    const {t} = useTranslation('features');
    const [result, setResult] = useState(null);
    const request = useRef(null);
    const isBus = Boolean(place.stopCode);

    useEffect(() => {
        let timer;
        let closed = false;
        async function load() {
            const {controller, promise} = (isBus ? busLiveRequest : carParkRequest).take();
            request.current = controller;
            try {
                const response = await promise;
                if (closed || controller.signal.aborted) { return; }
                setResult({data: isBus ? normalizeBusLive(response.data) : response.items});
            } catch {
                if (closed || controller.signal.aborted) { return; }
                setResult({failed: true});
            }
            if (!closed && !controller.signal.aborted) {
                timer = setTimeout(load, isBus ? 10000 : 30000);
            }
        }
        load();
        return () => {
            closed = true;
            clearTimeout(timer);
            request.current?.abort();
        };
    }, [isBus]);

    const open = () => {
        // 先釋放共用的車位請求，讓服務頁可立即接手。
        request.current?.abort();
        const screen = isBus ? 'Bus' : 'CarPark';
        const params = isBus ? {stopCode: place.stopCode} : undefined;
        const {routes, index} = navigation.getState();
        if (routes.slice(0, index).some(route => route.name === screen)) {
            navigation.popTo(screen, params);
        } else {
            navigation.navigate(screen, params);
        }
    };

    const Icon = isBus ? Bus : LetterCircleP;
    const title = isBus ? t('查看校巴到站情況') : t('剩餘車位');
    let subtitle = '';
    if (result?.failed) {
        subtitle = isBus ? t('暫時無法取得巴士資料') : t('未能更新車位資料', {ns: 'common'});
    } else if (result) {
        subtitle = isBus
            ? busSummary(result.data, place.stopCode, t)
            : parkingSummary(result.data, place.parkingCode, t);
    }

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={[title, subtitle].filter(Boolean).join(' · ')}
            style={[styles.row, {backgroundColor: theme.tonal.primary15}]}
            onPress={open}>
            <Icon weight="duotone" color={theme.themeColor} size={scale(23)} />
            <View style={styles.text}>
                <Text style={[styles.title, {color: theme.black.main}]}>{title}</Text>
                {subtitle ? (
                    <Text style={[styles.detail, {color: theme.black.second}]}>{subtitle}</Text>
                ) : null}
            </View>
            {!result && <ActivityIndicator size="small" color={theme.themeColor} />}
            <CaretRight weight="regular" color={theme.black.third} size={scale(15)} />
        </ScalePressable>
    );
}

export default function PlaceService({place, active, navigation}) {
    const focused = useIsFocused();
    const enabled = useForeground(active && focused && Boolean(place?.stopCode || place?.parkingCode));
    if (!enabled) { return null; }
    return <LiveService key={place.id} place={place} navigation={navigation} />;
}

const styles = StyleSheet.create({
    row: {
        alignSelf: 'stretch',
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: scale(10),
        padding: scale(12),
        borderRadius: scale(14),
    },
    text: {flex: 1, rowGap: scale(3)},
    title: {...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600'},
    detail: {...uiStyle.defaultText, fontSize: scale(13), lineHeight: scale(19)},
});

import {useCallback, useEffect, useRef, useState} from 'react';
import {Alert, Linking} from 'react-native';
import {useTranslation} from 'react-i18next';

// 位置只留在地圖頁的記憶體內。用戶主動定位後，才在前景訂閱。
export default function useCampusLocation(active) {
    const {t} = useTranslation('features');
    const [enabled, setEnabled] = useState(false);
    const [requesting, setRequesting] = useState(false);
    const [position, setPosition] = useState(null);
    const mounted = useRef(true);
    const pending = useRef(false);
    const locationModule = useRef(null);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const locate = useCallback(async () => {
        if (pending.current || enabled) return;
        pending.current = true;
        setRequesting(true);
        try {
            // 舊開發版未包含原生模組時，仍可用手動起點及地點搜尋。
            const Location = require('expo-location');
            locationModule.current = Location;
            const permission = await Location.requestForegroundPermissionsAsync();
            if (!mounted.current) return;
            if (!permission.granted) {
                const buttons = [{text: t('知道了')}];
                if (!permission.canAskAgain) {
                    buttons.push({
                        text: t('開啟設定'),
                        onPress: () => Linking.openSettings().catch(() => Alert.alert(t('未能開啟設定'))),
                    });
                }
                Alert.alert(t('未能使用定位'), t('你仍可搜尋地點及自行選擇步行起點。'), buttons);
                return;
            }
            setEnabled(true);
        } catch {
            if (mounted.current) Alert.alert(t('未能使用定位'), t('請確認已開啟裝置定位及使用支援定位的 App 版本。'));
        } finally {
            pending.current = false;
            if (mounted.current) setRequesting(false);
        }
    }, [enabled, t]);

    useEffect(() => {
        if (!active || !enabled) {
            setPosition(null);
            return;
        }
        const Location = locationModule.current;
        let cancelled = false;
        let subscription;
        let hasFix = false;
        let lastTimestamp = 0;
        let lookupsSettled = false;
        let watchFailed = false;
        const fail = () => {
            if (cancelled || hasFix) return;
            cancelled = true;
            clearTimeout(timeout);
            setEnabled(false);
            setPosition(null);
            Alert.alert(t('未能取得位置'), t('請檢查定位設定，或到空曠地方再試。你也可以手動選擇起點。'));
        };
        const timeout = setTimeout(fail, 20000);
        const publish = location => {
            if (cancelled || !location?.coords) return;
            const {coords, timestamp} = location;
            const {latitude: lat, longitude: lng, accuracy, heading} = coords;
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
            if (hasFix && timestamp && lastTimestamp && timestamp < lastTimestamp) return;
            hasFix = true;
            lastTimestamp = timestamp || Date.now();
            clearTimeout(timeout);
            setPosition({lat, lng, accuracy, heading: heading >= 0 ? heading : null});
        };
        // 靜止時未必有新定位，先顯示可用的位置，再由較新的結果更新。
        const lookup = async request => {
            try {
                publish(await request());
            } catch {
                // 其餘來源仍可提供位置。
            }
        };
        Promise.all([
            lookup(() => Location.getLastKnownPositionAsync?.({maxAge: 300000})),
            lookup(() => Location.getCurrentPositionAsync?.({accuracy: Location.Accuracy.Balanced})),
        ]).then(() => {
            lookupsSettled = true;
            if (watchFailed) fail();
        });
        const onWatchError = () => {
            watchFailed = true;
            if (lookupsSettled) fail();
        };
        const startWatch = async () => {
            try {
                const watch = await Location.watchPositionAsync({
                    accuracy: Location.Accuracy.High,
                    distanceInterval: 5,
                    timeInterval: 4000,
                }, publish, onWatchError);
                if (cancelled) watch.remove();
                else subscription = watch;
            } catch {
                onWatchError();
            }
        };
        startWatch();
        return () => {
            cancelled = true;
            clearTimeout(timeout);
            subscription?.remove();
        };
    }, [active, enabled, t]);

    return {
        locate,
        position: active ? position : null,
        busy: requesting || (active && enabled && !position),
    };
}

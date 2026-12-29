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
        const fail = () => {
            if (cancelled) return;
            cancelled = true;
            clearTimeout(timeout);
            setEnabled(false);
            setPosition(null);
            Alert.alert(t('未能取得位置'), t('請檢查定位設定，或到空曠地方再試。你也可以手動選擇起點。'));
        };
        const timeout = setTimeout(fail, 20000);
        Location.watchPositionAsync({
            accuracy: Location.Accuracy.High,
            distanceInterval: 5,
            timeInterval: 4000,
        }, ({coords, timestamp}) => {
            if (cancelled || Date.now() - timestamp > 60000) return;
            clearTimeout(timeout);
            const {latitude: lat, longitude: lng, accuracy, heading} = coords;
            setPosition({lat, lng, accuracy, heading: heading >= 0 ? heading : null});
        }, fail).then(watch => {
            if (cancelled) watch.remove();
            else subscription = watch;
        }).catch(fail);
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

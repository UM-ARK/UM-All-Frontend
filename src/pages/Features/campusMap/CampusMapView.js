import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {useTranslation} from 'react-i18next';
import {KeyboardStickyView} from 'react-native-keyboard-controller';
import {scale} from 'react-native-size-matters';
import {WebView} from 'react-native-webview';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../contexts/ReducedMotionContext';
import {campusMapHtml, campusMapPalette} from './campusMapHtml';
import {getPlaceName} from './places';

// 只給內嵌文件及 Blob Worker 一個獨立來源，不會向此網址發請求。
const mapOrigin = 'https://campus-map.invalid';
const source = {html: campusMapHtml(), baseUrl: `${mapOrigin}/`};
const credits = [
    ['OpenFreeMap', 'https://openfreemap.org/'],
    ['© OpenMapTiles', 'https://openmaptiles.org/'],
    ['© OpenStreetMap', 'https://www.openstreetmap.org/copyright'],
];

// 所有外鏈由原生署名按鈕開啟，WebView 只載入這個內嵌文件。
const allowDocument = ({url}) =>
    url === 'about:blank' || url === source.baseUrl || url === mapOrigin;

export default function CampusMapView({
    basemap,
    places, results, selected, location, route, focus, isEnglish, mapHeight, covered, keyboardDock,
    onSelect, onDeselect, onPan, onOverviewChange, onError, onReady, onOpenLink, onRetry, onModeChange,
}) {
    const {theme} = useTheme();
    const {t} = useTranslation('features');
    const reducedMotion = useAppReducedMotion();
    const webView = useRef(null);
    const failed = useRef(false);
    const errorCallback = useRef(onError);
    const [initialized, setInitialized] = useState(false);
    const [ready, setReady] = useState(false);
    const [mode, setMode] = useState('local');
    const lastFocus = useRef(null);
    const manualCamera = useRef(false);
    errorCallback.current = onError;

    const reportError = useCallback(reason => {
        if (failed.current) { return; }
        failed.current = true;
        if (__DEV__) console.warn('[CampusMap] WebView', reason);
        errorCallback.current?.();
    }, []);

    useEffect(() => {
        if (ready) { return undefined; }
        const timer = setTimeout(() => reportError('local-timeout'), 10000);
        return () => clearTimeout(timer);
    }, [ready, reportError]);

    const send = useCallback((key, data) => {
        if (failed.current) { return; }
        webView.current?.injectJavaScript(
            `window.arkCampus && window.arkCampus("${key}",${JSON.stringify(data)});true;`,
        );
    }, []);

    const handleMessage = useCallback(event => {
        if (failed.current) { return; }
        let message;
        try {
            message = JSON.parse(event.nativeEvent.data);
        } catch {
            return;
        }
        switch (message?.type) {
            case 'init':
                setInitialized(true);
                break;
            case 'ready':
                setReady(true);
                onReady?.();
                break;
            case 'error':
                reportError('canvas');
                break;
            case 'offline':
                setMode('offline');
                onModeChange?.('offline');
                if (__DEV__ && typeof message.id === 'string' && /^[a-z-]{1,32}$/.test(message.id)) {
                    console.warn('[CampusMap] Using local map', message.id);
                }
                break;
            case 'online':
                setMode('online');
                onModeChange?.('online');
                break;
            case 'pan':
                manualCamera.current = true;
                onPan?.();
                break;
            case 'overview':
                if (typeof message.id === 'boolean') onOverviewChange(message.id);
                break;
            case 'select':
                if (places.some(place => place.id === message.id)) {
                    onSelect?.(message.id);
                }
                break;
            case 'deselect':
                onDeselect?.();
                break;
        }
    }, [onDeselect, onModeChange, onOverviewChange, onPan, onReady, onSelect, places, reportError]);

    const point = useCallback(place => ({
        id: place.id, code: place.code, category: place.category,
        lat: place.lat, lng: place.lng, label: getPlaceName(place, isEnglish),
    }), [isEnglish]);
    const buildings = useMemo(
        () => places.filter(place => place.isBuilding && place.code).map(point),
        [places, point],
    );

    // 分層更新。GPS 更新只移動藍點，鏡頭僅跟隨父層明確發出的 focus。
    useEffect(() => {
        if (initialized) {
            const {road, building, path} = basemap;
            send('basemap', {road, building, path});
        }
    }, [initialized, send, basemap]);
    useEffect(() => {
        if (initialized) { send('reducedMotion', reducedMotion); }
    }, [initialized, send, reducedMotion]);
    useEffect(() => {
        if (initialized) { send('colors', campusMapPalette(theme)); }
    }, [initialized, send, theme]);
    useEffect(() => {
        if (ready) { send('buildings', buildings); }
    }, [ready, send, buildings]);
    useEffect(() => {
        if (ready) { send('results', results.filter(place => place.id !== selected?.id).map(point)); }
    }, [ready, send, results, selected?.id, point]);
    useEffect(() => {
        if (ready) { send('selected', selected ? point(selected) : null); }
    }, [ready, send, selected, point]);
    useEffect(() => {
        if (ready) {
            const {lat, lng, accuracy, heading} = location || {};
            send('location', location ? {lat, lng, accuracy, heading} : null);
        }
    }, [ready, send, location]);
    useEffect(() => {
        if (ready) { send('walk', route?.coordinates ?? null); }
    }, [ready, send, route?.coordinates]);
    useEffect(() => {
        // 搜尋鍵盤或全高列表遮住地圖時，保留原本的鏡頭。
        if (!ready || !focus || covered == null) { return; }
        const reposition = focus !== lastFocus.current;
        if (!reposition && manualCamera.current) {
            // 手動取景時只更新可見範圍，保留使用者的鏡頭。
            send('covered', covered);
            return;
        }
        manualCamera.current = false;
        lastFocus.current = focus;
        send('focus', {target: focus, covered, animate: !reducedMotion});
    }, [ready, send, focus, covered, reducedMotion]);

    return (
        <View style={styles.container}>
            <WebView
                ref={webView}
                containerStyle={[styles.surface, {height: mapHeight}]}
                source={source}
                originWhitelist={['*']}
                onShouldStartLoadWithRequest={allowDocument}
                onMessage={handleMessage}
                onError={event => reportError(event.nativeEvent.code)}
                onContentProcessDidTerminate={() => reportError('process-terminated')}
                onRenderProcessGone={() => reportError('process-gone')}
                geolocationEnabled={false}
                allowFileAccess={false}
                allowsLinkPreview={false}
                mixedContentMode="never"
                setSupportMultipleWindows={false}
                thirdPartyCookiesEnabled={false}
                scrollEnabled={false}
                bounces={false}
                overScrollMode="never"
                style={{backgroundColor: theme.bg_color}}
            />
            <KeyboardStickyView {...keyboardDock} style={[styles.credits, {backgroundColor: theme.white}]}>
                {mode === 'offline' && (
                    <ScalePressable accessibilityRole="button" accessibilityLabel={t('重新載入地圖')}
                        style={styles.link} onPress={onRetry}>
                        <Text style={[uiStyle.defaultText, styles.caption, {color: theme.accentForeground}]}>
                            {t('本機地圖 · 重試連線')}
                        </Text>
                    </ScalePressable>
                )}
                {(mode === 'online' ? credits : credits.slice(-1)).map(([label, url]) => (
                    <ScalePressable
                        key={url}
                        accessibilityRole="link"
                        onPress={() => onOpenLink(url)}
                        style={styles.link}>
                        <Text
                            maxFontSizeMultiplier={1.2}
                            style={[uiStyle.defaultText, styles.caption, {color: theme.black.second}]}>
                            {label}
                        </Text>
                    </ScalePressable>
                ))}
            </KeyboardStickyView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    surface: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        flex: 0,
    },
    credits: {
        position: 'absolute',
        left: 0,
        bottom: 0,
        flexDirection: 'row',
        flexWrap: 'wrap',
        maxWidth: '86%',
        borderTopRightRadius: scale(8),
    },
    link: {
        paddingHorizontal: scale(4),
        paddingVertical: scale(5),
    },
    caption: {
        fontSize: scale(10),
    },
});

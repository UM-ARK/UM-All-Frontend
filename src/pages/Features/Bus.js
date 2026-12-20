import React, {useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect} from 'react';
import {Image, Platform, RefreshControl, ScrollView, StyleSheet, View} from 'react-native';
import Animated, {useAnimatedStyle, useSharedValue} from 'react-native-reanimated';
import {isLiquidGlassSupported} from '../../utils/glassEffect';
import {useHeaderHeight} from '@react-navigation/elements';
import {useIsFocused} from '@react-navigation/native';
import {useForeground} from '../../utils/useForeground';
import {useTranslation} from 'react-i18next';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

// 引入本地工具
import {useTheme} from '../../components/ThemeContext';
import ARKImageView from '../../components/ARKImageView';
import ScalePressable from '../../components/ScalePressable';
import {UM_BUS_LIVE, UM_BUS_LOOP_ZH, UM_BUS_LOOP_EN, UM_BUS_LOOP_SERVICE, UM_BUS_STATS, UM_MAP} from '../../utils/pathMap';
import {openLink} from '../../utils/browser';
import {logToFirebase} from '../../utils/firebaseAnalytics';
import {getLocalStorage, setLocalStorageSilently} from '../../utils/storageKits';
import {trigger} from '../../utils/trigger';
import {useWindowSizeClass} from '../../utils/windowSizeClass';
import {DOMParser} from 'react-native-html-parser';
import {scale} from 'react-native-size-matters';
import axios from 'axios';
import Toast from 'react-native-simple-toast';
import { Globe } from 'phosphor-react-native/src/icons/Globe';
import { Info } from 'phosphor-react-native/src/icons/Info';
import BusArrivalPanel, {getBusPanelBaseHeight} from './bus/BusArrivalPanel';
import BusEtaStatsSheet from './bus/BusEtaStatsSheet';
import BusRouteMap from './bus/BusRouteMap';
import {
    BUS_STATS_CACHE_MS,
    BUS_STATS_CACHE_PREFIX,
    BUS_STATS_DEFAULT_DAYS,
    BUS_STOPS,
    createFallbackBusLive,
    extractVehiclePlates,
    isBusLiveSnapshotFresh,
    isCachedBusLiveUsable,
    normalizeBusLive,
} from './bus/busModel';

const stopImgArr = [
    require('../../static/img/Bus/stopImg/PGH.jpg'),
    require('../../static/img/Bus/stopImg/E4.jpg'),
    require('../../static/img/Bus/stopImg/N2.jpg'),
    require('../../static/img/Bus/stopImg/N6.jpg'),
    require('../../static/img/Bus/stopImg/E11.jpg'),
    require('../../static/img/Bus/stopImg/E21.jpg'),
    require('../../static/img/Bus/stopImg/E32.jpg'),
    require('../../static/img/Bus/stopImg/S4.jpg'),
];

// 解析campus Bus的HTML
function getBusData(busInfoHtml) {
    // 使用第三方插件react-native-html-parser，以使用DomParser（為了懶寫代碼，複用Vue寫的解析邏輯）
    // https://bestofreactjs.com/repo/g6ling-react-native-html-parser-react-native-utilities
    let doc = new DOMParser().parseFromString(busInfoHtml, 'text/html');

    // 主要的巴士資訊都存放在span內
    let mainInfo = doc.getElementsByTagName('span');
    let busInfoArr = [];

    // 到站時車牌屬於span（13個span）。未到站時車牌屬於div（12個span）
    // 無車服務時只有0~2的下標為busInfo（11個span）。有車服務時，0~3的下標都是busInfo（至少12個span）
    let infoIndex = mainInfo.length >= 12 ? 3 : 2;

    // 分隔車輛運行資訊
    for (let i = 0; i < mainInfo.length; i++) {
        let text = mainInfo[i].textContent;
        if (i <= infoIndex) {
            busInfoArr.push(text);
        } else {
            break;
        }
    }
    // console.log("busInfoArr為:",    busInfoArr);

    // 車輛和站點都在class=main的div標籤內
    let arriveInfoBuffer = doc.getElementsByClassName('left', false);
    // console.log("巴士到達資訊HTML節點形式:",arriveInfoBuffer);

    // 將節點文字數據存入Array，用於以車牌判斷巴士到達位置
    let arriveInfoArr = [];
    // 解析巴士到站數據
    for (let i = 0; i < arriveInfoBuffer.length; i++) {
        let item = arriveInfoBuffer[i].textContent;
        // 刪除字符串內的\t \n
        arriveInfoArr.push(item.replace(/[\t\n]/g, ''));
    }
    // index 0：PGH 站點
    // 1：PGH ~ E4 路上
    // 2：E4 站點，以此類推
    // 15：S4 下方的虛無站
    // console.log("巴士到站狀態數組為:",arriveInfoArr);

    // 判斷目前有無巴士
    let busPositionArr = [];
    for (let i = 0; i < arriveInfoArr.length; i++) {
        let item = arriveInfoArr[i];
        extractVehiclePlates(item).forEach(number => {
            busPositionArr.push({number, index: i});
        });
    }
    // console.log("Bus車牌、位置總數據：",busPositionArr);

    return {
        busInfoArr,
        busPositionArr,
    };
}

const BUS_LIVE_SNAPSHOT_KEY = 'busLiveSnapshot';
const BUS_SELECTED_STOP_KEY = 'busSelectedStop';
const BUS_REFRESH_INTERVAL_MS = 10000;
const GLASS_PHONE_BAR_HEIGHT = 54;
const ROUTE_PADDING_TOP = 4;
const ROUTE_PADDING_BOTTOM = 8;
const BUS_PANEL_MAX_HEIGHT_RATIO = 0.65;
const EMPTY_VEHICLES = [];
const staticStyles = StyleSheet.create({
    headerRightRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    headerButton: {
        width: scale(36),
        height: scale(36),
        borderRadius: scale(18),
        alignItems: 'center',
        justifyContent: 'center',
    },
});

// 巴士報站頁 - 畫面佈局與渲染
const BusScreen = ({navigation}) => {
    const {t, i18n} = useTranslation('features');
    const isFocused = useIsFocused();
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const {width, height, isCompact, isExpanded} = useWindowSizeClass();
    const sideBySide = isExpanded || (!isCompact && width > height);
    const glassPhonePortrait = isLiquidGlassSupported && !Platform.isPad && height > width;
    const {theme} = useTheme();
    const {
        black,
        featuresScreen,
        successForeground,
        warning,
    } = theme;
    const s = useMemo(() => StyleSheet.create({
        container: {
            flex: 1,
            // 與地圖底色一致，透明標題欄下不會露出突兀白邊
            backgroundColor: featuresScreen.bg_color,
        },
        body: {
            flex: 1,
        },
        bodySideBySide: {
            flexDirection: 'row',
        },
        routeScroll: {
            flex: 1,
        },
        routeContent: {
            flexGrow: 1,
            justifyContent: 'center',
            paddingTop: ROUTE_PADDING_TOP,
            paddingBottom: ROUTE_PADDING_BOTTOM,
        },
        routeCanvas: {
            justifyContent: 'center',
            transformOrigin: 'center top',
        },
        panelSide: {
            width: '52%',
            maxWidth: 420,
            alignSelf: 'flex-end',
        },
        panelOverlay: {
            position: 'absolute',
            bottom: 0,
        },
    }), [featuresScreen.bg_color]);

    const [snapshot, setSnapshot] = useState(null);
    const [statsDocument, setStatsDocument] = useState(null);
    const [selectedStop, setSelectedStop] = useState(undefined);
    const [selectedVehiclePlate, setSelectedVehiclePlate] = useState(null);
    const [panelExpanded, setPanelExpanded] = useState(false);
    const [statsVisible, setStatsVisible] = useState(false);
    // 直向 iPhone 的透明頂欄頁佔滿視窗，首幀就能畫圖，其後仍跟隨實際佈局。
    const [screenHeight, setScreenHeight] = useState(glassPhonePortrait ? height : 0);
    const [routeWidth, setRouteWidth] = useState(glassPhonePortrait ? width - insets.left - insets.right : 0);
    const extraPanelHeight = useSharedValue(0);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const isAppActive = useForeground(isFocused);
    const imageViewerRef = useRef(null);
    const controllerRef = useRef(null);
    const requestInFlightRef = useRef(false);
    const snapshotRef = useRef(null);
    // iPhone 直向推入時，原生頂欄回報前的預設值偏矮。留白與地圖高度同一幀更新。
    const topInset = isLiquidGlassSupported
        ? Math.max(headerHeight, glassPhonePortrait ? insets.top + GLASS_PHONE_BAR_HEIGHT : 0)
        : 0;
    const bodyHeight = screenHeight - topInset;
    const panelMaxHeight = bodyHeight > 0
        ? bodyHeight * (sideBySide ? 1 : BUS_PANEL_MAX_HEIGHT_RATIO)
        : Infinity;
    // 固定底圖座標，額外到站行只縮放整張圖，拖動面板不改變取景。
    const routeBottomInset = sideBySide ? insets.bottom : getBusPanelBaseHeight(insets.bottom, panelMaxHeight);
    const routeMapHeight = bodyHeight - routeBottomInset - ROUTE_PADDING_TOP - ROUTE_PADDING_BOTTOM;
    const routeScaleStyle = useAnimatedStyle(() => ({
        transform: [{
            scale: sideBySide || routeMapHeight <= 0
                ? 1
                : Math.max(0, 1 - extraPanelHeight.value / routeMapHeight),
        }],
    }));

    const busUrl = i18n.resolvedLanguage === 'en' ? UM_BUS_LOOP_EN : UM_BUS_LOOP_ZH;

    // 右上角：官方網站 / 服務說明（液態玻璃 iOS 走原生 UIBarButtonItem，保留液態玻璃）
    const openBusOfficialPage = useCallback(() => {
        logToFirebase('funcUse', {
            funcName: 'bus_official_web',
            source: 'bus',
        });
        openLink(busUrl);
    }, [busUrl]);

    const openBusServiceInfo = useCallback(() => {
        logToFirebase('funcUse', {
            funcName: 'bus_service_info',
            source: 'bus',
        });
        openLink(UM_BUS_LOOP_SERVICE);
    }, []);

    useLayoutEffect(() => {
        navigation.setOptions({
            headerRight:
                isLiquidGlassSupported
                    ? undefined
                    : () => (
                        <View style={staticStyles.headerRightRow}>
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={t('官方網站')}
                                onPressIn={() => {
                                    trigger();
                                }}
                                onPress={openBusOfficialPage}
                                style={staticStyles.headerButton}>
                                <Globe
                                    weight="regular"
                                    size={scale(20)}
                                    color={black.main}
                                />
                            </ScalePressable>
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={t('官方資訊')}
                                onPressIn={() => {
                                    trigger();
                                }}
                                onPress={openBusServiceInfo}
                                style={staticStyles.headerButton}>
                                <Info
                                    weight="regular"
                                    size={scale(20)}
                                    color={black.main}
                                />
                            </ScalePressable>
                        </View>
                    ),
            unstable_headerRightItems:
                isLiquidGlassSupported
                    ? () => [
                        {
                            type: 'button',
                            label: t('官方資訊'),
                            accessibilityLabel: t('官方資訊'),
                            icon: {
                                type: 'sfSymbol',
                                name: 'info.circle',
                            },
                            tintColor: black.main,
                            onPress: () => {
                                trigger();
                                openBusServiceInfo();
                            },
                        },
                        {
                            type: 'button',
                            label: t('官方網站'),
                            accessibilityLabel: t('官方網站'),
                            icon: {
                                type: 'sfSymbol',
                                name: 'globe',
                            },
                            tintColor: black.main,
                            onPress: () => {
                                trigger();
                                openBusOfficialPage();
                            },
                        },
                    ]
                    : undefined,
        });
    }, [navigation, openBusOfficialPage, openBusServiceInfo, t, black.main]);

    // 將 stopImgArr 轉換為 ARKImageView 可用的格式
    const processedStopImages = useMemo(() => {
        return stopImgArr.map(img => {
            if (typeof img === 'number') {
                // 本地 require 的圖片
                return { uri: Image.resolveAssetSource(img).uri };
            }
            return { uri: img };
        });
    }, []);

    useEffect(() => {
        snapshotRef.current = snapshot;
    }, [snapshot]);

    useLayoutEffect(() => {
        getLocalStorage(BUS_SELECTED_STOP_KEY).then(value => {
            const savedStop = typeof value === 'string' ? value : null;
            setSelectedStop(current => current === undefined ? savedStop : current);
        });
    }, []);

    useEffect(() => {
        let active = true;
        const controller = new AbortController();
        const cacheKey = `${BUS_STATS_CACHE_PREFIX}:${BUS_STATS_DEFAULT_DAYS}`;
        const loadStats = async () => {
            let cached = null;
            try {
                cached = await getLocalStorage(cacheKey);
            } catch (_storageError) {
                cached = null;
            }
            if (!active) {
                return;
            }
            const cachedAt = Date.parse(cached?.receivedAt || '');
            const cachedDocument = cached?.document?.lookbackDays === BUS_STATS_DEFAULT_DAYS
                ? cached.document
                : null;
            if (cachedDocument) {
                setStatsDocument(cachedDocument);
                if (Number.isFinite(cachedAt) && Date.now() - cachedAt < BUS_STATS_CACHE_MS) {
                    return;
                }
            }
            try {
                const response = await axios.get(UM_BUS_STATS, {
                    params: {days: BUS_STATS_DEFAULT_DAYS},
                    signal: controller.signal,
                    timeout: 8000,
                });
                if (!active || response.data?.lookbackDays !== BUS_STATS_DEFAULT_DAYS) {
                    return;
                }
                setStatsDocument(response.data);
                setLocalStorageSilently(cacheKey, {
                    receivedAt: new Date().toISOString(),
                    document: response.data,
                });
            } catch (_statsError) {
                // 統計預載失敗時保留既有快取或改用即時 ETA / 預設值
            }
        };
        loadStats();
        return () => {
            active = false;
            controller.abort();
        };
    }, []);

    const fetchBusInfo = useCallback(async ({manual = false} = {}) => {
        if (requestInFlightRef.current) {
            return;
        }
        requestInFlightRef.current = true;
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;
        if (manual) {
            setIsRefreshing(true);
        } else if (!snapshotRef.current) {
            setIsLoading(true);
        }

        let staleLive = null;
        try {
            const response = await axios.get(UM_BUS_LIVE, {
                signal: controller.signal,
                timeout: 8000,
                // 避免 Android OkHttp 的 HTTP 磁碟快取回傳過時的校巴快照。
                headers: {'Cache-Control': 'no-cache'},
            });
            const live = normalizeBusLive(response.data);
            if (!isBusLiveSnapshotFresh(live)) {
                staleLive = live;
                throw new Error('Bus live response is stale or expired');
            }
            setSnapshot(live);
            setLocalStorageSilently(BUS_LIVE_SNAPSHOT_KEY, live);
        } catch (error) {
            if (controller.signal.aborted) {
                return;
            }
            let cached = snapshotRef.current;
            if (!isCachedBusLiveUsable(cached)) {
                try {
                    cached = await getLocalStorage(BUS_LIVE_SNAPSHOT_KEY);
                } catch (_storageError) {
                    cached = null;
                }
            }
            if (isCachedBusLiveUsable(cached)) {
                try {
                    setSnapshot(normalizeBusLive(cached, 'cache'));
                    return;
                } catch (_cacheError) {
                    cached = null;
                }
            }
            try {
                const response = await axios.get(busUrl, {
                    signal: controller.signal,
                    timeout: 8000,
                });
                setSnapshot(createFallbackBusLive(getBusData(response.data)));
            } catch (_fallbackError) {
                if (controller.signal.aborted) {
                    return;
                }
                const lastSnapshot = staleLive || cached || snapshotRef.current;
                if (lastSnapshot) {
                    setSnapshot({
                        ...lastSnapshot,
                        stale: true,
                        deliverySource: 'stale',
                    });
                }
                if (manual) {
                    Toast.show(t('暫時無法更新巴士資料'));
                }
            }
        } finally {
            if (controllerRef.current === controller) {
                controllerRef.current = null;
                requestInFlightRef.current = false;
                setIsLoading(false);
                setIsRefreshing(false);
            }
        }
    }, [busUrl, t]);

    useEffect(() => {
        if (!isFocused || !isAppActive) {
            return undefined;
        }
        fetchBusInfo();
        const timer = setInterval(fetchBusInfo, BUS_REFRESH_INTERVAL_MS);
        return () => {
            clearInterval(timer);
            const controller = controllerRef.current;
            controllerRef.current = null;
            requestInFlightRef.current = false;
            controller?.abort();
        };
    }, [fetchBusInfo, isAppActive, isFocused]);

    // 控制彈出層打開 or 關閉
    const toggleModal = useCallback(index => {
        // 使用 ARKImageView 打開圖片
        imageViewerRef.current?.handleOpenImage(index);
    }, []);

    const openSelectedStopImage = useCallback(() => {
        const index = BUS_STOPS.findIndex(stop => stop.code === selectedStop);
        if (index >= 0) {
            toggleModal(index);
        }
    }, [selectedStop, toggleModal]);

    const handleRefresh = () => {
        fetchBusInfo({manual: true});
    };

    const handlePanelRefresh = useCallback(() => {
        fetchBusInfo({manual: true});
    }, [fetchBusInfo]);

    const handleSelectStop = useCallback(code => {
        setSelectedStop(code);
        setLocalStorageSilently(BUS_SELECTED_STOP_KEY, code);
    }, []);

    const handleSelectVehicleFromMap = useCallback(plate => {
        setSelectedVehiclePlate(plate);
        setPanelExpanded(true);
    }, []);

    const togglePanel = useCallback(() => setPanelExpanded(value => !value), []);

    const getStatusPresentation = useCallback(now => {
        if (!snapshot) {
            return {
                color: black.third,
                icon: 'hourglass-medium',
                text: isLoading ? t('正在載入巴士資料') : t('暫時無法取得巴士資料'),
            };
        }
        if (snapshot.stale || snapshot.deliverySource === 'stale') {
            return {
                color: warning,
                icon: 'warning-circle',
                text: t('資料更新較慢，顯示最後位置'),
            };
        }
        if (snapshot.deliverySource === 'fallback') {
            return {
                color: warning,
                icon: 'cloud-slash',
                text: snapshot.vehicles?.length > 0
                    ? t('即時位置可用，預計時間暫不可用')
                    : t('暫未偵測到行駛中的巴士'),
            };
        }
        if (snapshot.deliverySource === 'cache') {
            return {
                color: warning,
                icon: 'clock-counter-clockwise',
                text: t('暫時使用最近更新的資料'),
            };
        }
        if (snapshot.serviceStatus === 'stopped') {
            return {
                color: black.third,
                icon: 'stop-circle',
                text: snapshot.observerMode === 'scheduled_idle'
                    ? t('目前停駛')
                    : t('巴士服務暫停'),
            };
        }
        if (snapshot.serviceStatus === 'running' && snapshot.vehicles?.length === 0) {
            return {
                color: black.third,
                icon: 'clock',
                text: t('服務時段內，暫未有巴士出現'),
            };
        }
        const observedAt = Date.parse(snapshot.observedAt || '');
        const elapsedMinutes = Number.isFinite(observedAt)
            ? Math.max(0, Math.floor((now - observedAt) / 60000))
            : 0;
        return {
            color: successForeground,
            icon: 'bus',
            text: elapsedMinutes < 1
                ? t('服務中 · 剛剛更新')
                : t('服務中 · 約 {{minutes}} 分鐘前更新', {minutes: elapsedMinutes}),
        };
    }, [black.third, isLoading, snapshot, successForeground, t, warning]);

    const vehicles = snapshot?.vehicles?.length ? snapshot.vehicles : EMPTY_VEHICLES;

    return (
        <View
            onLayout={event => setScreenHeight(event.nativeEvent.layout.height)}
            style={[s.container, {paddingTop: topInset}]}>
            <View
                style={[s.body, sideBySide && s.bodySideBySide, {paddingLeft: insets.left, paddingRight: insets.right}]}>
                <ScrollView
                    style={[s.routeScroll, {marginBottom: routeBottomInset}]}
                    onLayout={event => setRouteWidth(event.nativeEvent.layout.width)}
                    contentContainerStyle={s.routeContent}
                    automaticallyAdjustContentInsets={false}
                    contentInsetAdjustmentBehavior="never"
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={isRefreshing}
                            onRefresh={() => {
                                trigger();
                                handleRefresh();
                            }}
                            tintColor={black.second}
                            colors={[black.second]}
                        />
                    }>
                    {routeWidth > 0 && routeMapHeight > 0 ? (
                        <Animated.View style={[s.routeCanvas, {height: routeMapHeight}, routeScaleStyle]}>
                            <BusRouteMap
                                countdownEnabled={Boolean(
                                    isFocused
                                    && isAppActive
                                    && vehicles.length
                                    && !snapshot.stale
                                    && snapshot.deliverySource !== 'fallback'
                                    && snapshot.deliverySource !== 'stale'
                                )}
                                maxHeight={routeMapHeight}
                                maxWidth={routeWidth}
                                motionEnabled={isFocused && isAppActive && !snapshot?.stale}
                                observedAt={vehicles.length ? snapshot.observedAt : undefined}
                                onSelectStop={handleSelectStop}
                                onSelectVehicle={handleSelectVehicleFromMap}
                                selectedStop={selectedStop ?? null}
                                selectedVehiclePlate={selectedVehiclePlate}
                                statsDocument={vehicles.length ? statsDocument : null}
                                theme={theme}
                                translate={t}
                                vehicles={vehicles}
                            />
                        </Animated.View>
                    ) : null}
                </ScrollView>

                <View
                    pointerEvents="box-none"
                    style={sideBySide ? s.panelSide : [s.panelOverlay, {left: insets.left, right: insets.right}]}>
                    <BusArrivalPanel
                        active={isFocused && isAppActive}
                        expanded={panelExpanded}
                        extraPanelHeight={extraPanelHeight}
                        getStatusPresentation={getStatusPresentation}
                        maxHeight={panelMaxHeight}
                        onOpenMap={() => {
                            logToFirebase('funcUse', {
                                funcName: 'bus_campus_map',
                                source: 'bus',
                            });
                            openLink({URL: UM_MAP, mode: 'fullScreen'});
                        }}
                        onOpenStats={() => setStatsVisible(true)}
                        onRefresh={handlePanelRefresh}
                        onSelectStop={handleSelectStop}
                        onSelectVehicle={setSelectedVehiclePlate}
                        onToggleExpanded={togglePanel}
                        onViewStop={openSelectedStopImage}
                        refreshing={isRefreshing}
                        selectedStop={selectedStop}
                        selectedVehiclePlate={selectedVehiclePlate}
                        snapshot={snapshot}
                        theme={theme}
                        translate={t}
                    />
                </View>
            </View>

            {statsVisible ? (
                <BusEtaStatsSheet
                    visible
                    onClose={() => setStatsVisible(false)}
                    selectedStop={selectedStop}
                    selectedVehiclePlate={selectedVehiclePlate}
                    snapshot={snapshot}
                />
            ) : null}

            {/* ARKImageView 圖片查看器 */}
            <ARKImageView
                ref={imageViewerRef}
                imageUrls={processedStopImages}
            />
        </View>
    );
};

export default BusScreen;

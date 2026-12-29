import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, Alert, BackHandler, Keyboard, StyleSheet, View} from 'react-native';
import {useHeaderHeight} from '@react-navigation/elements';
import {useIsFocused} from '@react-navigation/native';
import {Crosshair} from 'phosphor-react-native/src/icons/Crosshair';
import {CornersOut} from 'phosphor-react-native/src/icons/CornersOut';
import {useTranslation} from 'react-i18next';
import {KeyboardStickyView, useKeyboardState} from 'react-native-keyboard-controller';
import Animated, {Easing, FadeIn, FadeOut, Keyframe, LinearTransition, ReduceMotion} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {scale} from 'react-native-size-matters';

import Text from '../../components/AppText';
import ScalePressable from '../../components/ScalePressable';
import SheetActionButton from '../../components/SheetActionButton';
import {uiStyle, useTheme} from '../../components/ThemeContext';
import {useAppReducedMotion} from '../../contexts/ReducedMotionContext';
import {isLiquidGlassSupported} from '../../utils/glassEffect';
import {UM_MAP_DIRECTIONS} from '../../utils/pathMap';
import {useForeground} from '../../utils/useForeground';
import {useWindowSizeClass} from '../../utils/windowSizeClass';
import CampusMapView from './campusMap/CampusMapView';
import {CAMPUS_BOUNDS} from './campusMap/campusMapHtml';
import MapPanel, {getPanelStops, PANEL_INSET} from './campusMap/MapPanel';
import NextClass from './campusMap/NextClass';
import PlaceDetails from './campusMap/PlaceDetails';
import PlaceList, {formatDistance} from './campusMap/PlaceList';
import RoutePlanner from './campusMap/RoutePlanner';
import {getHoursToday} from './campusMap/hours';
import {openMapWeb, openOfficialMap, useMapHeader} from './campusMap/mapHeader';
import {useCampusMapData} from './campusMap/mapData';
import {openExternalNavigation} from './campusMap/externalNavigation';
import useCampusLocation from './campusMap/useCampusLocation';
import useMapFavorites from './campusMap/useMapFavorites';
import {distanceMeters, getWalkingRoute, isOnCampus, distanceToCampus} from './campusMap/walking';

const EMPTY = [];
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const PANEL_DEPTH = {browse: 0, detail: 1, route: 2, 'pick-origin': 3, 'pick-destination': 3};
const panelEnterForward = new Keyframe({
    0: {opacity: 0, transform: [{translateY: 8}]},
    100: {opacity: 1, transform: [{translateY: 0}], easing: EASE_OUT},
}).duration(190);
const panelEnterBack = new Keyframe({
    0: {opacity: 0, transform: [{translateY: -8}]},
    100: {opacity: 1, transform: [{translateY: 0}], easing: EASE_OUT},
}).duration(190);
const panelExitUp = new Keyframe({
    0: {opacity: 1, transform: [{translateY: 0}]},
    100: {opacity: 0, transform: [{translateY: -4}], easing: EASE_OUT},
}).duration(110);
const panelExitDown = new Keyframe({
    0: {opacity: 1, transform: [{translateY: 0}]},
    100: {opacity: 0, transform: [{translateY: 4}], easing: EASE_OUT},
}).duration(110);
const panelEnterReduced = FadeIn.duration(140).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const bannerEnter = new Keyframe({
    0: {opacity: 0, transform: [{translateY: -8}, {scale: 0.96}]},
    100: {opacity: 1, transform: [{translateY: 0}, {scale: 1}], easing: EASE_OUT},
}).duration(190);
const bannerExit = new Keyframe({
    0: {opacity: 1, transform: [{translateY: 0}, {scale: 1}]},
    100: {opacity: 0, transform: [{translateY: -6}, {scale: 0.97}], easing: EASE_OUT},
}).duration(130);
const controlEnter = new Keyframe({
    0: {opacity: 0, transform: [{scale: 0.92}]},
    100: {opacity: 1, transform: [{scale: 1}], easing: EASE_OUT},
}).duration(170);
const controlExit = new Keyframe({
    0: {opacity: 1, transform: [{scale: 1}]},
    100: {opacity: 0, transform: [{scale: 0.92}], easing: EASE_OUT},
}).duration(120);
const controlsLayout = LinearTransition.duration(200).easing(EASE_OUT);
const fadeEnterReduced = FadeIn.duration(130).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const fadeExitReduced = FadeOut.duration(110).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
// 手動拖動後，重複顯示全校也要向地圖發出新的取景指令。
const campusFocus = () => ({bounds: CAMPUS_BOUNDS, overview: true});
const focusOn = place => ({lat: place.lat, lng: place.lng, zoom: 17.8});
const focusPosition = pos => isOnCampus(pos) ? focusOn(pos) : {lat: pos.lat, lng: pos.lng, zoom: 16};
const boundsOf = places => ({bounds: places.map(place => [place.lng, place.lat])});

function PanelStage({viewKey, reduced, children}) {
    const previous = useRef(viewKey);
    const goingBack = PANEL_DEPTH[viewKey] < PANEL_DEPTH[previous.current];
    const entering = viewKey === previous.current ? undefined
        : reduced ? panelEnterReduced : goingBack ? panelEnterBack : panelEnterForward;
    useEffect(() => {
        previous.current = viewKey;
    }, [viewKey]);
    // 離場動畫在舊視圖掛載時註冊，選點頁只會退回路線頁。
    const exiting = reduced ? fadeExitReduced : viewKey.startsWith('pick-') ? panelExitDown : panelExitUp;
    return (
        <View style={styles.panelStage} collapsable={false}>
            <Animated.View key={viewKey} entering={entering} exiting={exiting} style={styles.panelView}>
                {children}
            </Animated.View>
        </View>
    );
}

function entryPlace(params, t, places) {
    const {point, stopCode, buildingCode} = params || {};
    if (point && Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
        point.lat >= 22.12 && point.lat <= 22.137 && point.lng >= 113.539 && point.lng <= 113.548) {
        const name = String(point.label || t('帖子標記')).slice(0, 80);
        return {
            id: 'harbor-point', name, nameEn: name, lat: point.lat, lng: point.lng,
            code: '', category: 'other', description: t('帖子標記'), hours: '',
        };
    }
    if (stopCode) return places.find(item => item.stopCode === stopCode);
    if (buildingCode) return places.find(item => item.isBuilding && item.code === buildingCode);
    return null;
}

export default function CampusMap({route, navigation}) {
    const {theme} = useTheme();
    const reduced = useAppReducedMotion();
    const {t, i18n} = useTranslation('features');
    const english = i18n.resolvedLanguage === 'en';
    const insets = useSafeAreaInsets();
    const {width, height, isCompact, isExpanded} = useWindowSizeClass();
    const wide = isExpanded || (!isCompact && width > height);
    const headerHeight = useHeaderHeight();
    const top = isLiquidGlassSupported ? headerHeight : 0;
    const keyboardHeight = useKeyboardState(state => state.isVisible ? state.height : 0);
    const keyboard = keyboardHeight > 0;
    const [frameHeight, setFrameHeight] = useState(height - headerHeight + top);
    const [dragging, setDragging] = useState(false);
    const focused = useIsFocused();
    const active = useForeground(focused) && focused;
    const {locate, position, busy} = useCampusLocation(active);
    const {directory, basemap, walking: network, manifest} = useCampusMapData(active);
    const {places, byId, resolveId, search, origins} = directory;
    const {favorites, canSave, toggle} = useMapFavorites(resolveId);
    useMapHeader(navigation);

    const [selected, setSelected] = useState(() => entryPlace(route.params, t, places));
    const [category, setCategory] = useState(route.params?.category || null);
    const [query, setQuery] = useState('');
    const [openOnly, setOpenOnly] = useState(false);
    const [level, setLevel] = useState(selected || category ? 1 : 0);
    const [routeMode, setRouteMode] = useState(false);
    const [pickingField, setPickingField] = useState(null);
    const [origin, setOrigin] = useState(null);
    const [following, setFollowing] = useState(false);
    const [waitingForLocate, setWaitingForLocate] = useState(null);
    const [mapMode, setMapMode] = useState('local');
    const [offlineLocateHint, setOfflineLocateHint] = useState(false);
    const [focus, setFocus] = useState(() => selected ? focusOn(selected) : campusFocus());
    const [atCampusView, setAtCampusView] = useState(true);
    const [status, setStatus] = useState('loading');
    const [attempt, setAttempt] = useState(0);
    const [now, setNow] = useState(() => new Date());
    // 只在切換目錄時重新對應地點。GPS 和帖子標記並非目錄中的地點。
    const [previousDirectory, setPreviousDirectory] = useState(directory);
    if (directory !== previousDirectory) {
        setPreviousDirectory(directory);
        const resolve = place => !place || place === 'gps' || place.id === 'harbor-point'
            ? place : byId.get(resolveId(place.id)) || null;
        const destination = selected === undefined ? entryPlace(route.params, t, places) : resolve(selected);
        const from = resolve(origin);
        setSelected(destination);
        setOrigin(destination && from?.id !== destination.id ? from : null);
        if (selected && !destination) {
            setRouteMode(false);
            setPickingField(null);
            setWaitingForLocate(null);
            setFocus(campusFocus());
        } else if (destination && (destination.lat !== selected?.lat || destination.lng !== selected?.lng)) {
            if (!selected) setLevel(1);
            setFocus(focusOn(destination));
        }
    }
    const onCampus = Boolean(position && isOnCampus(position));
    const offCampus = Boolean(position && !onCampus);
    const campusDistance = offCampus ? distanceToCampus(position) : 0;
    const inCampusPosition = onCampus ? position : null;
    const suggestedOrigins = useMemo(() => origins(favorites, selected?.id, 5), [origins, favorites, selected?.id]);
    const showCampusBanner = status === 'ready' && offCampus && (!atCampusView || offlineLocateHint) && (wide || level < 2);
    const panelMode = pickingField || !selected ? 'list' : routeMode ? 'route' : 'detail';
    const panelViewKey = pickingField ? `pick-${pickingField}` : panelMode === 'list' ? 'browse' : panelMode;
    const bottom = keyboard && level === 2 ? 0 : Math.max(insets.bottom, 10);
    // 面板拖動只改變地圖的可見範圍。WebView 保持整頁高度，停靠後才調整取景。
    const mapHeight = Math.max(1, frameHeight - top - (wide ? insets.bottom : 0));
    // 搜尋結果由列表自行避開鍵盤，寬屏只需讓地圖按鈕和署名跟隨鍵盤。
    const keyboardDock = {enabled: wide && !reduced, offset: {opened: insets.bottom}};
    const mapBottom = reduced ? Math.max(insets.bottom, keyboardHeight) : insets.bottom;
    const stops = useMemo(() => getPanelStops(mapHeight, bottom, panelMode), [mapHeight, bottom, panelMode]);
    const covered = wide ? 0 : keyboard || level === 2 ? null : stops[level];
    const ready = useCallback(() => setStatus('ready'), []);
    const failed = useCallback(() => setStatus('failed'), []);
    const stopFollowing = useCallback(() => {
        setFollowing(false);
        setWaitingForLocate(value => value === 'map' ? null : value);
    }, []);

    useEffect(() => {
        if (!active) return;
        setNow(new Date());
        const timer = setInterval(() => setNow(new Date()), 60000);
        return () => clearInterval(timer);
    }, [active]);

    const matches = useMemo(() => {
        let list = search(query, category === 'saved' ? null : category);
        if (category === 'saved') list = list.filter(place => favorites.includes(place.id));
        if (openOnly) list = list.filter(place => getHoursToday(place.hours, now)?.open);
        return list;
    }, [category, favorites, now, openOnly, query, search]);
    const results = useMemo(() => {
        if (!inCampusPosition || query.trim()) return matches;
        return matches.map(place => ({place, distance: distanceMeters(inCampusPosition, place)}))
            .sort((a, b) => a.distance - b.distance).map(item => item.place);
    }, [matches, inCampusPosition, query]);
    const pins = query.trim() || category ? matches : EMPTY;

    // 起點可來自校內地點或 GPS。粗略定位時不把錯誤範圍當作入口。
    const start = origin === 'gps' ? inCampusPosition : origin;
    const walking = useMemo(() => (
        routeMode && !pickingField && start && selected && !(start.accuracy > 80)
            ? getWalkingRoute(start, selected, {network}) : null
    ), [network, pickingField, routeMode, start, selected]);
    // 同一次提交交給地圖新的停靠高度與取景。選點期間清空記錄，GPS 更新則保留手動視角。
    const routeKey = walking ? [
        selected.id, selected.lat, selected.lng, origin.id || origin, origin.lat, origin.lng,
        manifest.files.walking.version,
    ].join(':') : null;
    const [lastRoute, setLastRoute] = useState(null);
    if (routeKey !== lastRoute) {
        setLastRoute(routeKey);
        if (walking) setFocus({bounds: walking.coordinates});
    }
    const returnToCampus = useCallback(() => {
        stopFollowing();
        setOfflineLocateHint(false);
        setFocus(campusFocus());
    }, [stopFollowing]);
    const showOfflineHint = useCallback(() => {
        stopFollowing();
        setOfflineLocateHint(true);
        setFocus(campusFocus());
    }, [stopFollowing]);
    useEffect(() => {
        if (onCampus || mapMode === 'online') setOfflineLocateHint(false);
        if (!following || !position) return;
        if (onCampus || mapMode === 'online') setFocus(focusPosition(position));
        else showOfflineHint();
    }, [following, mapMode, onCampus, position, showOfflineHint]);

    const resetFilters = useCallback(() => {
        setQuery('');
        setCategory(null);
        setOpenOnly(false);
    }, []);
    const finishPick = useCallback(destination => {
        Keyboard.dismiss();
        setFollowing(false);
        setWaitingForLocate(null);
        setPickingField(null);
        setLevel(1);
        resetFilters();
        if (destination) setFocus(focusOn(destination));
    }, [resetFilters]);
    const chooseOrigin = useCallback(place => {
        let nextOrigin;
        if (place === 'gps') {
            if (!position) {
                setFollowing(false);
                setWaitingForLocate('route');
                locate();
                return;
            }
            nextOrigin = onCampus ? 'gps' : null;
        } else {
            if (place.id === selected?.id) {
                Alert.alert(t('請選擇不同的起點和終點'));
                return;
            }
            nextOrigin = place;
        }
        setOrigin(nextOrigin);
        setRouteMode(true);
        finishPick(selected);
    }, [finishPick, locate, onCampus, position, selected, t]);
    useEffect(() => {
        if (!waitingForLocate) return;
        if (position) {
            if (waitingForLocate === 'route') chooseOrigin('gps');
            else setWaitingForLocate(null);
        } else if (active && !busy) {
            setWaitingForLocate(null);
            if (waitingForLocate === 'map') setFollowing(false);
        }
    }, [active, busy, chooseOrigin, position, waitingForLocate]);
    const chooseDestination = place => {
        if (origin && origin !== 'gps' && place.id === origin.id) {
            Alert.alert(t('請選擇不同的起點和終點'));
            return;
        }
        setSelected(place);
        finishPick(place);
    };
    const swapRoute = () => {
        if (!origin || origin === 'gps' || !selected) return;
        setOrigin(selected);
        setSelected(origin);
        finishPick(origin);
    };
    const select = place => {
        if (!place) return;
        if (pickingField === 'origin') {
            chooseOrigin(place);
            return;
        }
        if (pickingField === 'destination') {
            chooseDestination(place);
            return;
        }
        Keyboard.dismiss();
        setFollowing(false);
        setWaitingForLocate(null);
        setSelected(place);
        if (!routeMode || place.id === origin?.id) setOrigin(null);
        setLevel(1);
        setFocus(focusOn(place));
    };
    const startWalking = () => {
        Keyboard.dismiss();
        stopFollowing();
        setRouteMode(true);
        setPickingField(null);
        setOrigin(onCampus && !(position.accuracy > 80) ? 'gps' : null);
        setLevel(1);
    };
    const cancelPick = useCallback(() => {
        finishPick(selected);
    }, [finishPick, selected]);
    const closeRoute = useCallback(() => {
        Keyboard.dismiss();
        setWaitingForLocate(null);
        setPickingField(null);
        setRouteMode(false);
        setOrigin(null);
        setFollowing(false);
        setLevel(1);
        if (selected) setFocus(focusOn(selected));
    }, [selected]);
    const dismiss = useCallback(() => {
        if (pickingField) {
            cancelPick();
            return;
        }
        Keyboard.dismiss();
        setWaitingForLocate(value => value === 'route' ? null : value);
        setRouteMode(false);
        setSelected(null);
        setOrigin(null);
        setLevel(selected && (category || query) ? 1 : 0);
    }, [cancelPick, category, pickingField, query, selected]);
    const back = useCallback(() => {
        if (pickingField) cancelPick();
        else if (routeMode) closeRoute();
        else if (selected || level) dismiss();
        else return false;
        return true;
    }, [cancelPick, closeRoute, dismiss, level, pickingField, routeMode, selected]);
    useEffect(() => {
        if (!focused) return;
        const subscription = BackHandler.addEventListener('hardwareBackPress', back);
        return () => subscription.remove();
    }, [back, focused]);

    const navigateExternal = useCallback(() => {
        if (!selected) return;
        openExternalNavigation({
            origin: routeMode ? origin : null, destination: selected, walking,
            english, t,
        });
    }, [english, origin, routeMode, selected, t, walking]);
    const startPicking = field => {
        resetFilters();
        setWaitingForLocate(null);
        setPickingField(field);
        returnToCampus();
        setLevel(1);
    };
    const usePosition = () => {
        Keyboard.dismiss();
        if (pickingField === 'origin') {
            chooseOrigin('gps');
            return;
        }
        if (offCampus && mapMode !== 'online') {
            showOfflineHint();
            return;
        }
        setOfflineLocateHint(false);
        setFollowing(true);
        if (position) setFocus(focusPosition(position));
        else {
            setWaitingForLocate('map');
            locate();
        }
        setLevel(selected ? 1 : 0);
    };
    const filter = key => {
        Keyboard.dismiss();
        stopFollowing();
        setQuery('');
        setOpenOnly(false);
        setCategory(key);
        setLevel(key || pickingField ? 1 : 0);
        const list = key === 'saved' ? favorites.map(id => byId.get(id)).filter(Boolean)
            : key ? search('', key) : EMPTY;
        setFocus(list.length === 1 ? focusOn(list[0]) : list.length ? boundsOf(list) : campusFocus());
    };
    const retry = () => {
        setMapMode('local');
        setStatus('loading');
        setAttempt(value => value + 1);
    };

    return (
        <View onLayout={event => setFrameHeight(event.nativeEvent.layout.height)}
            style={[styles.flex, {backgroundColor: theme.bg_color, paddingTop: top}]}>
            <View style={[styles.body, {marginLeft: insets.left, marginRight: insets.right}, wide && styles.wide]}>
                <View style={[styles.map, wide && {marginBottom: mapBottom}]}>
                    {status === 'failed' ? (
                        <View style={styles.fallback}>
                            <Text style={[styles.fallbackText, {color: theme.black.second}]}>
                                {t('未能載入底圖，仍可搜尋校園地點。')}
                            </Text>
                            <View style={styles.actions}>
                                <SheetActionButton compact variant="tonal" label={t('重新載入地圖')} onPress={retry} />
                                <SheetActionButton compact label={t('官方地圖')} onPress={openOfficialMap} />
                            </View>
                        </View>
                    ) : (
                        <CampusMapView key={attempt} places={places} results={pins} basemap={basemap}
                            mapHeight={mapHeight} covered={covered} keyboardDock={keyboardDock}
                            selected={selected || null} location={position} route={walking}
                            focus={focus} isEnglish={english} onPan={stopFollowing}
                            onOverviewChange={setAtCampusView} onModeChange={setMapMode}
                            onSelect={id => select(byId.get(id))}
                            onDeselect={dismiss} onReady={ready} onError={failed} onOpenLink={openMapWeb}
                            onRetry={retry} />
                    )}
                    {status === 'loading' && (
                        <ActivityIndicator color={theme.themeColor} pointerEvents="none" style={StyleSheet.absoluteFill} />
                    )}
                    {showCampusBanner && (
                        <Animated.View
                            entering={reduced ? fadeEnterReduced : bannerEnter}
                            exiting={reduced ? fadeExitReduced : bannerExit}
                            style={[styles.banner, theme.viewShadow, {backgroundColor: theme.white}]}>
                            <Text style={[styles.bannerText, {color: theme.black.main}]}>
                                {offlineLocateHint
                                    ? t('目前位於校外（約 {{distance}}），離線地圖僅顯示校園範圍', {distance: formatDistance(campusDistance, t)})
                                    : t('目前位於校外 · 距澳大約 {{distance}}', {distance: formatDistance(campusDistance, t)})}
                            </Text>
                            <ScalePressable accessibilityRole="button" style={styles.bannerAction}
                                onPress={offlineLocateHint ? () => setOfflineLocateHint(false) : returnToCampus}>
                                <Text style={[styles.bannerLabel, {color: theme.accentForeground}]}>
                                    {offlineLocateHint ? t('知道了') : t('返回校園')}
                                </Text>
                            </ScalePressable>
                        </Animated.View>
                    )}
                    {status === 'ready' && !showCampusBanner && !selected && !query && !category && (wide || level === 0) && (
                        <Animated.View
                            pointerEvents="box-none"
                            style={StyleSheet.absoluteFill}
                            entering={reduced ? fadeEnterReduced : bannerEnter}
                            exiting={reduced ? fadeExitReduced : bannerExit}>
                            <NextClass places={places} network={network} now={now} position={inCampusPosition} onPress={(building, hasWalk) => {
                                select(building);
                                if (hasWalk) {
                                    setRouteMode(true);
                                    setOrigin('gps');
                                }
                            }} />
                        </Animated.View>
                    )}
                    {status !== 'failed' && (wide || (!keyboard && level < 2)) && (
                        <KeyboardStickyView {...keyboardDock} layout={reduced ? undefined : controlsLayout}
                            style={[styles.controls, theme.viewShadow, {backgroundColor: theme.white}]}>
                            {!atCampusView && (
                                <Animated.View
                                    entering={reduced ? fadeEnterReduced : controlEnter}
                                    exiting={reduced ? fadeExitReduced : controlExit}>
                                    <ScalePressable accessibilityRole="button" accessibilityLabel={t('顯示全校')}
                                        style={styles.control} onPress={() => {
                                            returnToCampus();
                                            setLevel(0);
                                        }}>
                                        <CornersOut color={theme.black.main} size={scale(22)} />
                                    </ScalePressable>
                                </Animated.View>
                            )}
                            <ScalePressable accessibilityLabel={t('我的位置')} accessibilityRole="button"
                                accessibilityState={{busy}} disabled={busy} style={styles.control} onPress={usePosition}>
                                {busy ? <ActivityIndicator color={theme.themeColor} /> :
                                    <Crosshair color={position ? theme.accentForeground : theme.black.main}
                                        weight={following && position ? 'fill' : 'regular'} size={scale(23)} />}
                            </ScalePressable>
                        </KeyboardStickyView>
                    )}
                </View>
                <MapPanel wide={wide} stops={stops} bottom={bottom} onDragging={setDragging}
                    level={level} onLevel={setLevel}>
                    <PanelStage viewKey={panelViewKey} reduced={reduced}>
                        {panelMode === 'route' ? (
                            <RoutePlanner origin={origin} destination={selected} position={position}
                                onCampus={onCampus} offCampus={offCampus} campusDistance={campusDistance}
                                busy={busy} english={english} walking={walking}
                                suggestedOrigins={suggestedOrigins} onPickOrigin={() => startPicking('origin')}
                                onPickDestination={() => startPicking('destination')} onSelectOrigin={chooseOrigin}
                                onSwap={swapRoute}
                                onShowRoute={() => {
                                    if (!walking) return;
                                    stopFollowing();
                                    setFocus({bounds: walking.coordinates});
                                    setLevel(1);
                                }}
                                onExternalNav={navigateExternal} onOpenOfficial={() => openMapWeb(
                                    UM_MAP_DIRECTIONS + encodeURIComponent([selected.lng, selected.lat].join(',')),
                                    'campus_map_official_place',
                                )} onClose={closeRoute} />
                        ) : panelMode === 'detail' ? (
                            <PlaceDetails key={selected.id} place={selected} places={places} active={active} navigation={navigation}
                                position={position} onCampus={onCampus} offCampus={offCampus}
                                english={english} now={now} saved={favorites.includes(selected.id)}
                                canSave={canSave} onSave={() => toggle(selected.id)} onSelect={select}
                                onClose={dismiss} onWalk={startWalking} onExternalNav={navigateExternal} openWeb={openMapWeb} />
                        ) : (
                            <PlaceList wide={wide} query={query} category={category} results={results}
                                onQuery={text => { setQuery(text); setLevel(2); }}
                                onCategory={filter} onFocus={() => setLevel(2)}
                                onSelect={select} visible={wide || dragging || level > 0} position={inCampusPosition} now={now}
                                english={english} pickingField={pickingField} offCampus={offCampus}
                                suggestedOrigins={suggestedOrigins} onCancel={cancelPick} locate={usePosition}
                                busy={busy} openOnly={openOnly} onOpenOnly={() => setOpenOnly(value => !value)} />
                        )}
                    </PanelStage>
                </MapPanel>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    flex: {flex: 1},
    body: {flex: 1, overflow: 'hidden'},
    panelStage: {position: 'relative', flex: 1, overflow: 'hidden', marginHorizontal: -PANEL_INSET},
    panelView: {...StyleSheet.absoluteFill, paddingHorizontal: PANEL_INSET},
    wide: {flexDirection: 'row-reverse'},
    map: {flex: 1},
    banner: {
        position: 'absolute', left: 14, top: 12, maxWidth: '92%', flexDirection: 'row',
        alignItems: 'center', gap: scale(8), borderRadius: scale(15), paddingLeft: scale(13),
    },
    bannerText: {...uiStyle.defaultText, flexShrink: 1, fontSize: scale(13), paddingVertical: scale(10)},
    bannerAction: {minHeight: 44, justifyContent: 'center', paddingRight: scale(13), paddingLeft: scale(4)},
    bannerLabel: {...uiStyle.defaultText, fontSize: scale(13), fontWeight: '600'},
    controls: {position: 'absolute', bottom: 14, right: 14, borderRadius: 18},
    control: {width: 46, height: 46, justifyContent: 'center', alignItems: 'center'},
    fallback: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: scale(8)},
    fallbackText: {...uiStyle.defaultText, fontSize: scale(14), textAlign: 'center'},
    actions: {flexDirection: 'row', gap: scale(10), marginTop: scale(10)},
});

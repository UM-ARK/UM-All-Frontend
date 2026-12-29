import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, Alert, BackHandler, Keyboard, StyleSheet, View} from 'react-native';
import {useHeaderHeight} from '@react-navigation/elements';
import {useIsFocused} from '@react-navigation/native';
import {Crosshair} from 'phosphor-react-native/src/icons/Crosshair';
import {MapTrifold} from 'phosphor-react-native/src/icons/MapTrifold';
import {useTranslation} from 'react-i18next';
import {KeyboardAvoidingView, useKeyboardState} from 'react-native-keyboard-controller';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {scale} from 'react-native-size-matters';

import Text from '../../components/AppText';
import ScalePressable from '../../components/ScalePressable';
import SheetActionButton from '../../components/SheetActionButton';
import {uiStyle, useTheme} from '../../components/ThemeContext';
import {isLiquidGlassSupported} from '../../utils/glassEffect';
import {useForeground} from '../../utils/useForeground';
import {useWindowSizeClass} from '../../utils/windowSizeClass';
import CampusMapView from './campusMap/CampusMapView';
import MapPanel, {getPanelStops} from './campusMap/MapPanel';
import NextClass from './campusMap/NextClass';
import PlaceDetails from './campusMap/PlaceDetails';
import PlaceList from './campusMap/PlaceList';
import {getHoursToday} from './campusMap/hours';
import {openExternalNavigation} from './campusMap/externalNavigation';
import {openMapWeb, openOfficialMap, useMapHeader} from './campusMap/mapHeader';
import {useCampusMapData} from './campusMap/mapData';
import useCampusLocation from './campusMap/useCampusLocation';
import useMapFavorites from './campusMap/useMapFavorites';
import {distanceMeters, getWalkingRoute} from './campusMap/walking';

const EMPTY = [];
const CAMPUS = {bounds: [[113.5398, 22.1206], [113.5476, 22.1364]]};
const focusOn = place => ({lat: place.lat, lng: place.lng, zoom: 17.8});
const boundsOf = places => ({bounds: places.map(place => [place.lng, place.lat])});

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
    const {t, i18n} = useTranslation('features');
    const english = i18n.resolvedLanguage === 'en';
    const insets = useSafeAreaInsets();
    const {width, height, isCompact, isExpanded} = useWindowSizeClass();
    const wide = isExpanded || (!isCompact && width > height);
    const headerHeight = useHeaderHeight();
    const top = isLiquidGlassSupported ? headerHeight : 0;
    const keyboard = useKeyboardState(state => state.isVisible);
    const [bodyHeight, setBodyHeight] = useState(height - headerHeight);
    const [frameHeight, setFrameHeight] = useState(height - headerHeight + top);
    const [dragging, setDragging] = useState(false);
    const focused = useIsFocused();
    const active = useForeground(focused) && focused;
    const {locate, position, busy} = useCampusLocation(active);
    const {directory, basemap, walking: network, manifest} = useCampusMapData(active);
    const {places, byId, resolveId, search} = directory;
    const {favorites, canSave, toggle} = useMapFavorites(resolveId);
    useMapHeader(navigation);

    const [selected, setSelected] = useState(() => entryPlace(route.params, t, places));
    const [category, setCategory] = useState(route.params?.category || null);
    const [query, setQuery] = useState('');
    const [openOnly, setOpenOnly] = useState(false);
    const [level, setLevel] = useState(selected || category ? 1 : 0);
    const [picking, setPicking] = useState(false);
    const [origin, setOrigin] = useState(null);
    const [avoidSteps, setAvoidSteps] = useState(false);
    const [following, setFollowing] = useState(false);
    const [waitingForStart, setWaitingForStart] = useState(false);
    const [focus, setFocus] = useState(() => selected ? focusOn(selected) : CAMPUS);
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
            setPicking(false);
            setWaitingForStart(false);
            setFocus(CAMPUS);
        } else if (destination && (destination.lat !== selected?.lat || destination.lng !== selected?.lng)) {
            if (!selected) setLevel(1);
            setFocus(focusOn(destination));
        }
    }
    const detail = !!selected && !picking;
    const bottom = keyboard ? 0 : Math.max(insets.bottom, 10);
    const stops = useMemo(() => getPanelStops(bodyHeight, bottom, detail), [bodyHeight, bottom, detail]);
    // 面板拖動只改變地圖的可見範圍。WebView 保持整頁高度，停靠後才調整取景。
    const mapHeight = Math.max(1, frameHeight - top - (wide ? insets.bottom : 0));
    const covered = wide ? 0 : keyboard || level === 2 ? null : stops[level];
    const ready = useCallback(() => setStatus('ready'), []);
    const failed = useCallback(() => setStatus('failed'), []);
    const stopFollowing = useCallback(() => setFollowing(false), []);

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
        if (!position || query.trim()) return matches;
        return matches.map(place => ({place, distance: distanceMeters(position, place)}))
            .sort((a, b) => a.distance - b.distance).map(item => item.place);
    }, [matches, position, query]);
    const pins = query.trim() || category ? matches : EMPTY;

    // 起點可來自校內地點或 GPS。粗略定位時不把錯誤範圍當作入口。
    const start = origin === 'gps' ? position : origin;
    const walking = useMemo(() => (
        !picking && start && selected && !(start.accuracy > 80)
            ? getWalkingRoute(start, selected, {avoidSteps, network}) : null
    ), [avoidSteps, network, picking, start, selected]);
    const lastRoute = useRef(null);
    useEffect(() => {
        if (!walking) {
            lastRoute.current = null;
            return;
        }
        const key = [
            selected.id, selected.lat, selected.lng, origin.id || origin, origin.lat, origin.lng,
            avoidSteps, manifest.files.walking.version,
        ].join(':');
        if (key !== lastRoute.current) {
            setFocus({bounds: walking.coordinates});
            lastRoute.current = key;
        }
    }, [avoidSteps, manifest.files.walking.version, origin, selected, walking]);
    useEffect(() => {
        if (following && position) setFocus(focusOn(position));
    }, [following, position]);

    const resetFilters = useCallback(() => {
        setQuery('');
        setCategory(null);
        setOpenOnly(false);
    }, []);
    const chooseOrigin = useCallback(place => {
        if (place === selected) {
            Alert.alert(t('請選擇不同的起點和終點'));
            return;
        }
        Keyboard.dismiss();
        setFollowing(false);
        setPicking(false);
        setOrigin(place);
        setLevel(1);
        resetFilters();
        setFocus(focusOn(selected));
    }, [resetFilters, selected, t]);
    useEffect(() => {
        if (!waitingForStart) return;
        if (picking && position) chooseOrigin('gps');
        if (!picking || position || (active && !busy)) setWaitingForStart(false);
    }, [active, busy, chooseOrigin, picking, position, waitingForStart]);
    const select = place => {
        if (!place) return;
        if (picking) {
            chooseOrigin(place);
            return;
        }
        Keyboard.dismiss();
        setFollowing(false);
        setSelected(place);
        setOrigin(null);
        setLevel(1);
        setFocus(focusOn(place));
    };
    const cancelPick = useCallback(() => {
        Keyboard.dismiss();
        setPicking(false);
        resetFilters();
        setLevel(1);
        setFocus(focusOn(selected));
    }, [resetFilters, selected]);
    const dismiss = useCallback(() => {
        Keyboard.dismiss();
        if (picking) {
            cancelPick();
            return;
        }
        setSelected(null);
        setOrigin(null);
        setLevel(selected && (category || query) ? 1 : 0);
    }, [cancelPick, category, picking, query, selected]);
    const back = useCallback(() => {
        if (picking) cancelPick();
        else if (origin) {
            setFollowing(false);
            setOrigin(null);
            setFocus(focusOn(selected));
        } else if (selected || level) dismiss();
        else return false;
        return true;
    }, [cancelPick, dismiss, level, origin, picking, selected]);
    useEffect(() => {
        if (!focused) return;
        const subscription = BackHandler.addEventListener('hardwareBackPress', back);
        return () => subscription.remove();
    }, [back, focused]);

    const navigateExternal = useCallback(() => {
        if (!selected) return;
        openExternalNavigation({
            origin, destination: selected, walking,
            english, t,
        });
    }, [english, origin, selected, t, walking]);
    const startPicking = () => {
        resetFilters();
        setFollowing(false);
        setPicking(true);
        setFocus(CAMPUS);
        setLevel(1);
    };
    const usePosition = () => {
        Keyboard.dismiss();
        if (picking) {
            if (position) chooseOrigin('gps');
            else {
                setWaitingForStart(true);
                locate();
            }
            return;
        }
        setFollowing(true);
        if (position) setFocus(focusOn(position));
        else locate();
        setLevel(selected ? 1 : 0);
    };
    const filter = key => {
        Keyboard.dismiss();
        setFollowing(false);
        setQuery('');
        setOpenOnly(false);
        setCategory(key);
        setLevel(key || picking ? 1 : 0);
        const list = key === 'saved' ? favorites.map(id => byId.get(id)).filter(Boolean)
            : key ? search('', key) : EMPTY;
        setFocus(list.length === 1 ? focusOn(list[0]) : list.length ? boundsOf(list) : CAMPUS);
    };
    const retry = () => {
        setStatus('loading');
        setAttempt(value => value + 1);
    };

    return (
        <KeyboardAvoidingView automaticOffset behavior="padding"
            onLayout={event => setFrameHeight(event.nativeEvent.layout.height)}
            style={[styles.flex, {backgroundColor: theme.bg_color, paddingTop: top}]}>
            <View onLayout={event => setBodyHeight(event.nativeEvent.layout.height)}
                style={[styles.body, {marginLeft: insets.left, marginRight: insets.right}, wide && styles.wide]}>
                <View style={[styles.map, wide && {marginBottom: insets.bottom}]}>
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
                            mapHeight={mapHeight} covered={covered}
                            selected={selected || null} location={position} route={walking}
                            focus={focus} isEnglish={english} onPan={stopFollowing}
                            onSelect={id => select(byId.get(id))}
                            onDeselect={dismiss} onReady={ready} onError={failed} onOpenLink={openMapWeb}
                            onRetry={retry} />
                    )}
                    {status === 'loading' && (
                        <ActivityIndicator color={theme.themeColor} pointerEvents="none" style={StyleSheet.absoluteFill} />
                    )}
                    {status === 'ready' && !selected && !query && !category && (wide || level === 0) && (
                        <NextClass places={places} network={network} now={now} position={position} onPress={(building, hasWalk) => {
                            select(building);
                            setAvoidSteps(false);
                            if (hasWalk) setOrigin('gps');
                        }} />
                    )}
                    {status !== 'failed' && (wide || (!keyboard && level < 2)) && (
                        <View style={[styles.controls, theme.viewShadow, {backgroundColor: theme.white}]}>
                            <ScalePressable accessibilityRole="button" accessibilityLabel={t('顯示全校')}
                                style={styles.control} onPress={() => {
                                    setFollowing(false);
                                    setFocus(CAMPUS);
                                    setLevel(0);
                                }}>
                                <MapTrifold weight="duotone" color={theme.black.main} size={scale(22)} />
                            </ScalePressable>
                            <ScalePressable accessibilityLabel={t('我的位置')} accessibilityRole="button"
                                accessibilityState={{busy}} disabled={busy} style={styles.control} onPress={usePosition}>
                                {busy ? <ActivityIndicator color={theme.themeColor} /> :
                                    <Crosshair color={position ? theme.accentForeground : theme.black.main}
                                        weight={following && position ? 'fill' : 'regular'} size={scale(23)} />}
                            </ScalePressable>
                        </View>
                    )}
                </View>
                <MapPanel wide={wide} stops={stops} bottom={bottom} onDragging={setDragging}
                    level={level} onLevel={setLevel}>
                    {detail ? (
                        <PlaceDetails key={selected.id} place={selected} places={places} active={active} navigation={navigation}
                            position={position} english={english} now={now} saved={favorites.includes(selected.id)}
                            canSave={canSave} onSave={() => toggle(selected.id)} onSelect={select}
                            onClose={dismiss} onWalk={() => position ? chooseOrigin('gps') : startPicking()}
                            onExternalNav={navigateExternal} onChangeOrigin={startPicking} onStop={back} onShowRoute={() => {
                                setFollowing(false);
                                setFocus({bounds: walking.coordinates});
                                setLevel(1);
                            }}
                            walking={walking} origin={origin} avoidSteps={avoidSteps}
                            toggleSteps={() => setAvoidSteps(value => !value)} openWeb={openMapWeb} />
                    ) : (
                        <PlaceList query={query} category={category} results={results}
                            onQuery={text => { setQuery(text); setLevel(2); }}
                            onCategory={filter} onFocus={() => setLevel(2)}
                            onSelect={select} visible={wide || dragging || level > 0} position={position} now={now}
                            english={english} picking={picking} onCancel={cancelPick} locate={usePosition}
                            busy={busy} openOnly={openOnly} onOpenOnly={() => setOpenOnly(value => !value)} />
                    )}
                </MapPanel>
            </View>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    flex: {flex: 1},
    body: {flex: 1, overflow: 'hidden'},
    wide: {flexDirection: 'row-reverse'},
    map: {flex: 1},
    controls: {position: 'absolute', bottom: 14, right: 14, borderRadius: 18},
    control: {width: 46, height: 46, justifyContent: 'center', alignItems: 'center'},
    fallback: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: scale(8)},
    fallbackText: {...uiStyle.defaultText, fontSize: scale(14), textAlign: 'center'},
    actions: {flexDirection: 'row', gap: scale(10), marginTop: scale(10)},
});

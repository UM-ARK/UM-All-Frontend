import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Keyboard,
    Modal,
    Platform,
    StyleSheet,
    View,
} from 'react-native';
import {WebView} from 'react-native-webview';

import {KeyboardAwareScrollView} from 'react-native-keyboard-controller';
import {MagnifyingGlass} from 'phosphor-react-native/src/icons/MagnifyingGlass';
import {Trash} from 'phosphor-react-native/src/icons/Trash';
import {X} from 'phosphor-react-native/src/icons/X';
import {useTranslation} from 'react-i18next';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {scale, verticalScale} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import TextInput from '../../../../components/AppTextInput';
import ScalePressable from '../../../../components/ScalePressable';
import searchFieldStyles, {
    SEARCH_FIELD_CLEAR_ICON_SIZE,
    SEARCH_FIELD_ICON_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
} from '../../../../components/searchFieldStyles';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {ARK_HARBOR} from '../../../../utils/pathMap';
import {trigger} from '../../../../utils/trigger';
import {
    DEFAULT_MAP_ZOOM,
    formatArkMapBlock,
    isValidArkMapPoint,
    parseArkMapBlock,
    sanitizeArkMapLabel,
    searchCampusBuildings,
} from './harborMapBlockUtils';

const MAX_PICKER_POINTS = 40;
const MAPLIBRE_BASE = '/ark-maps/5.6.2/';
const BUILDINGS_PATH = '/ark-maps/buildings.json';

let campusBuildingsCache = null;
let campusBuildingsPromise = null;

function loadCampusBuildings() {
    if (campusBuildingsCache) {
        return Promise.resolve(campusBuildingsCache);
    }
    if (campusBuildingsPromise) {
        return campusBuildingsPromise;
    }
    campusBuildingsPromise = fetch(`${ARK_HARBOR}${BUILDINGS_PATH}`)
        .then(response => {
            if (!response.ok) {
                throw new Error('buildings');
            }
            return response.json();
        })
        .then(data => {
            campusBuildingsCache =
                data && typeof data === 'object' && !Array.isArray(data)
                    ? data
                    : null;
            return campusBuildingsCache;
        })
        .catch(() => {
            campusBuildingsPromise = null;
            return null;
        });
    return campusBuildingsPromise;
}

function pointKey(point) {
    return Number(point.lat).toFixed(6) + ',' + Number(point.lng).toFixed(6);
}

function clampWikiZoom(value) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) {
        return DEFAULT_MAP_ZOOM;
    }
    return Math.min(21, Math.max(1, n));
}

function harborBaseUrl() {
    return ARK_HARBOR.endsWith('/') ? ARK_HARBOR : `${ARK_HARBOR}/`;
}

// MapLibre 向量樣式色值在 HTML 字串內以 hx("rrggbb") 拼接，避免 RN 源碼出現引號包住的 hex。
function buildHarborPickerMapHtml({harborOrigin, isDark, initialMap}) {
    const firstPoint = initialMap?.points[0];
    return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<style>
  html,body{margin:0;width:100%;height:100%;background:transparent;color-scheme:${isDark ? 'dark' : 'light'};}
  html,body{overflow:hidden;-webkit-user-select:none;user-select:none;}
  .canvas{position:absolute;top:0;right:0;bottom:0;left:0;width:100%;height:100%;}
  .ark-picker-pin{
    display:grid;place-items:center;width:28px;height:28px;box-sizing:border-box;
    border-radius:50%;background:#1965c3;color:white;font:600 14px system-ui,sans-serif;
    box-shadow:0 2px 6px #0004;border:2px solid white;cursor:grab;
  }
  .ark-picker-pin.is-active{background:#094394;outline:4px solid #327cee45;}
  .ark-picker-pin:active{cursor:grabbing;}
</style>
</head>
<body>
<div id="canvas" class="canvas"></div>
<script>
(function(){
  var HARBOR = ${JSON.stringify(harborOrigin)};
  var BASE = HARBOR + ${JSON.stringify(MAPLIBRE_BASE)};
  var CAMPUS = [113.5438, 22.1295];
  var PADDING = {top:40, bottom:60, left:44, right:44};
  var dark = ${isDark ? 'true' : 'false'};
  function hx(code){ return "#" + code; }
  function color(day, night){ return dark ? night : day; }
  function post(payload){
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  }
  function fail(){
    post({type:"error"});
  }
  function loadCss(href){
    return new Promise(function(resolve, reject){
      var el = document.createElement("link");
      el.rel = "stylesheet";
      el.href = href;
      el.onload = resolve;
      el.onerror = function(){ reject(new Error("css")); };
      document.head.appendChild(el);
    });
  }
  function loadScript(src){
    return new Promise(function(resolve, reject){
      var el = document.createElement("script");
      el.src = src;
      el.onload = resolve;
      el.onerror = function(){ reject(new Error("js")); };
      document.head.appendChild(el);
    });
  }
  function wikiZoom(value){
    var n = Math.round(Number(value));
    if (!Number.isFinite(n)) { return 14; }
    return Math.min(21, Math.max(1, n));
  }
  function pair(point){ return [+point.lng, +point.lat]; }
  function vectorSource(){
    return fetch("https://tiles.openfreemap.org/planet").then(function(response){
      if (!response.ok) { throw new Error("tiles"); }
      return response.json();
    }).then(function(data){
      return {
        type: "vector",
        tiles: data.tiles,
        maxzoom: data.maxzoom,
        attribution: '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>'
      };
    });
  }
  function campusLabels(){
    return fetch(HARBOR + ${JSON.stringify(BUILDINGS_PATH)}).then(function(response){
      if (!response.ok) { throw new Error("labels"); }
      return response.json();
    }).then(function(json){
      var features = [];
      var codes = Object.keys(json);
      for (var i = 0; i < codes.length; i++) {
        var code = codes[i];
        var row = json[code];
        if (!row || !row.length) { continue; }
        features.push({
          type: "Feature",
          properties: {code: code, name: String(row[0] || "")},
          geometry: {type: "Point", coordinates: [row[1], row[2]]}
        });
      }
      return {type: "FeatureCollection", features: features};
    });
  }
  function campusStyle(positions, narrow){
    return Promise.all([campusLabels(), vectorSource()]).then(function(parts){
      var campus = parts[0];
      var source = parts[1];
      var pinned = campus.features.filter(function(f){
        var xy = f.geometry.coordinates;
        return positions.some(function(pos){
          return Math.abs(pos[0] - xy[0]) < 0.00001 && Math.abs(pos[1] - xy[1]) < 0.00001;
        });
      }).map(function(f){ return f.properties.code; });
      function layer(id, sourceLayer, type, paint, filter){
        var item = {id: id, source: "planet", "source-layer": sourceLayer, type: type, paint: paint};
        if (filter) { item.filter = filter; }
        return item;
      }
      function width(a, b){
        return ["interpolate", ["exponential", 2], ["zoom"], 13, a, 18, b];
      }
      var path = ["in", "class", "path", "track", "pedestrian", "footway", "steps", "cycleway"];
      return {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {
          planet: source,
          campus: {type: "geojson", data: campus}
        },
        layers: [
          {id: "land", type: "background", paint: {"background-color": color(hx("f6f4ec"), hx("202a32"))}},
          layer("green", "landcover", "fill", {"fill-color": color(hx("cce7c6"), hx("28473c"))}),
          layer("gardens", "landuse", "fill", {"fill-color": color(hx("d4edca"), hx("294a40"))},
            ["in", "class", "grass", "park", "garden", "recreation_ground", "forest"]),
          layer("park", "park", "fill", {"fill-color": color(hx("c5e7bd"), hx("23443a"))}),
          layer("water", "water", "fill", {"fill-color": color(hx("a5d9f4"), hx("204e68"))}),
          layer("outline", "transportation", "line", {
            "line-color": color(hx("d5d5cc"), hx("26333f")), "line-width": width(1.5, 24)
          }, ["!in"].concat(path.slice(1))),
          layer("roads", "transportation", "line", {
            "line-color": color(hx("ffffff"), hx("455463")), "line-width": width(0.8, 21)
          }, ["!in"].concat(path.slice(1))),
          layer("paths", "transportation", "line", {
            "line-color": color(hx("dec39d"), hx("786c5e")), "line-width": width(0.4, 4),
            "line-dasharray": [2, 1]
          }, path),
          layer("buildings", "building", "fill", {
            "fill-color": color(hx("d7dfea"), hx("425569")),
            "fill-outline-color": color(hx("acbacb"), hx("64788b"))
          }),
          {
            id: "building-names", type: "symbol", source: "campus", minzoom: 14,
            layout: {
              "text-field": ["step", ["zoom"], ["get", "code"], narrow && positions.length > 2 ? 17.5 : 16,
                ["concat", ["get", "code"], "\\n", ["get", "name"]]],
              "text-font": ["Noto Sans Regular"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 14, 11, 18, 15],
              "text-max-width": 10, "text-line-height": 1.35,
              "text-anchor": ["case", ["in", ["get", "code"], ["literal", pinned]], "top", "center"],
              "text-offset": ["case", ["in", ["get", "code"], ["literal", pinned]],
                ["literal", [0, 0.4]], ["literal", [0, 0]]]
            },
            paint: {
              "text-color": color(hx("253e60"), hx("f3f8ff")),
              "text-halo-color": color(hx("f8fafc"), hx("233344")), "text-halo-width": 1.6
            }
          }
        ]
      };
    });
  }
  var list = [];
  var markers = [];
  var active = -1;
  var dragging = 0;
  var map;
  var dead = false;
  var lib;
  function pinEl(index){
    var el = document.createElement("div");
    el.className = "ark-picker-pin";
    if (index === active) { el.classList.add("is-active"); }
    el.textContent = String(index + 1);
    el.setAttribute("aria-label", "位置 " + (index + 1));
    el.addEventListener("click", function(event){
      event.stopPropagation();
      if (dragging) { return; }
      post({type:"selectPoint", index: index});
    });
    return el;
  }
  function bindMarker(marker, index){
    marker.on("dragstart", function(){ dragging += 1; });
    marker.on("dragend", function(){
      requestAnimationFrame(function(){
        dragging = Math.max(0, dragging - 1);
      });
      if (dead) { return; }
      var ll = marker.getLngLat().wrap();
      post({type:"movePoint", index: index, lat: ll.lat, lng: ll.lng});
    });
    return marker;
  }
  function paint(){
    if (!map || !lib) { return; }
    if (markers.length === list.length) {
      list.forEach(function(point, index){
        markers[index].setLngLat(pair(point));
        var el = markers[index].getElement();
        el.classList.toggle("is-active", index === active);
        el.textContent = String(index + 1);
      });
      return;
    }
    markers.forEach(function(marker){ marker.remove(); });
    markers = list.map(function(point, index){
      return bindMarker(new lib.Marker({
        element: pinEl(index),
        draggable: true,
        anchor: "bottom",
        offset: [0, 4]
      }).setLngLat(pair(point)).addTo(map), index);
    });
  }
  window.__arkMapPicker = {
    setPoints: function(points, activeIndex){
      if (dead) { return; }
      list = Array.isArray(points) ? points.slice() : [];
      active = Number.isInteger(activeIndex) ? activeIndex : -1;
      paint();
    },
    focusPoint: function(index){
      var point = list[index];
      if (dead || !point || !map) { return; }
      map.easeTo({center: pair(point), zoom: Math.max(map.getZoom(), 16), duration: 350});
    }
  };
  loadCss(BASE + "maplibre-gl.css").then(function(){
    return loadScript(BASE + "maplibre-gl-csp.js");
  }).then(function(){
    lib = window.maplibregl;
    if (!lib) { throw new Error("missing"); }
    if (typeof lib.setWorkerUrl === "function") {
      lib.setWorkerUrl(BASE + "maplibre-gl-csp-worker.js");
    }
    if (typeof lib.supported === "function" && !lib.supported()) {
      throw new Error("unsupported");
    }
    var container = document.getElementById("canvas");
    return campusStyle([], container.clientWidth < 420).then(function(style){
      var initialWiki = wikiZoom(${initialMap?.zoom ?? DEFAULT_MAP_ZOOM});
      var initialMap = Math.max(0, initialWiki - 1);
      map = new lib.Map({
        container: container,
        style: style,
        center: ${firstPoint ? JSON.stringify([firstPoint.lng, firstPoint.lat]) : 'CAMPUS'},
        zoom: initialMap,
        maxZoom: 20,
        minPitch: 0,
        maxPitch: 0,
        pitch: 0,
        bearing: 0,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: false
      });
      map.addControl(new lib.AttributionControl({compact: false}));
      if (map.touchZoomRotate) { map.touchZoomRotate.disableRotation(); }
      if (map.keyboard) { map.keyboard.disableRotation(); }
      map.addControl(new lib.NavigationControl({showCompass: false, visualizePitch: false}), "top-left");
      map.on("click", function(event){
        var target = event.originalEvent && event.originalEvent.target;
        if (dead || dragging || (target && target.closest && target.closest(".ark-picker-pin, .maplibregl-ctrl, .maplibregl-marker"))) {
          return;
        }
        var ll = event.lngLat.wrap();
        post({type:"addPoint", lat: ll.lat, lng: ll.lng});
      });
      map.on("zoomend", function(){
        post({type:"zoomChange", zoom: wikiZoom(map.getZoom() + 1)});
      });
      map.once("load", function(){
        if (!dead) {
          map.resize();
          setTimeout(function(){ if (!dead && map) { map.resize(); } }, 350);
        }
        post({type:"ready"});
      });
      if (typeof ResizeObserver === "function") {
        new ResizeObserver(function(){
          if (!dead && map) { map.resize(); }
        }).observe(container);
      }
    });
  }).catch(function(){
    fail();
  });
})();
</script>
</body>
</html>`;
}

const HarborMapPickerModal = ({
    visible,
    initialRaw,
    onClose,
    onConfirm,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const insets = useSafeAreaInsets();
    const webViewRef = useRef(null);
    const pointsRef = useRef([]);
    const pendingFocusRef = useRef(null);
    const [points, setPoints] = useState([]);
    const [zoom, setZoom] = useState(DEFAULT_MAP_ZOOM);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [query, setQuery] = useState('');
    const [buildings, setBuildings] = useState(campusBuildingsCache);
    const [mapReady, setMapReady] = useState(false);
    const [mapFailed, setMapFailed] = useState(false);
    const [mapSession, setMapSession] = useState(0);

    pointsRef.current = points;
    const isEdit = Boolean(initialRaw);
    const canConfirm = points.length > 0;

    const pickerMapHtml = useMemo(
        () =>
            buildHarborPickerMapHtml({
                harborOrigin: ARK_HARBOR,
                isDark: !theme.isLight,
                initialMap: parseArkMapBlock(initialRaw),
            }),
        [theme.isLight, initialRaw],
    );

    const buildingHits = useMemo(
        () => searchCampusBuildings(buildings, query, 8),
        [buildings, query],
    );

    useEffect(() => {
        if (!visible) {
            return undefined;
        }
        const parsed = parseArkMapBlock(initialRaw);
        const nextPoints = parsed?.points ?? [];
        setPoints(nextPoints);
        setZoom(parsed?.zoom ?? DEFAULT_MAP_ZOOM);
        setActiveIndex(nextPoints.length ? 0 : -1);
        setQuery('');
        setMapReady(false);
        setMapFailed(false);
        setMapSession(current => current + 1);
        pendingFocusRef.current = null;
        let cancelled = false;
        loadCampusBuildings().then(data => {
            if (!cancelled && data) {
                setBuildings(data);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [visible, initialRaw]);

    const injectPickerState = useCallback((nextPoints, nextActive) => {
        try {
            webViewRef.current?.injectJavaScript(
                `try{window.__arkMapPicker&&window.__arkMapPicker.setPoints(${JSON.stringify(nextPoints)},${JSON.stringify(nextActive)})}catch(e){}true;`,
            );
        } catch {
            // WebView 未就緒時由 ready 事件再同步
        }
    }, []);

    const injectFocus = useCallback(index => {
        if (!Number.isInteger(index) || index < 0) {
            return;
        }
        try {
            webViewRef.current?.injectJavaScript(
                `try{window.__arkMapPicker&&window.__arkMapPicker.focusPoint(${index})}catch(e){}true;`,
            );
        } catch {
            // WebView 未就緒時忽略
        }
    }, []);

    useEffect(() => {
        if (!visible || !mapReady || mapFailed) {
            return;
        }
        injectPickerState(points, activeIndex);
        if (Number.isInteger(pendingFocusRef.current)) {
            const index = pendingFocusRef.current;
            pendingFocusRef.current = null;
            injectFocus(index);
        }
    }, [
        visible,
        mapReady,
        mapFailed,
        points,
        activeIndex,
        injectPickerState,
        injectFocus,
    ]);

    const addPoint = useCallback((incoming, {focus} = {}) => {
        if (!isValidArkMapPoint(+incoming.lat, +incoming.lng)) {
            return;
        }
        const current = pointsRef.current;
        if (current.length >= MAX_PICKER_POINTS) {
            return;
        }
        const key = pointKey(incoming);
        const duplicate = current.findIndex(point => pointKey(point) === key);
        if (duplicate >= 0) {
            setActiveIndex(duplicate);
            if (focus) {
                pendingFocusRef.current = duplicate;
                injectFocus(duplicate);
            }
            return;
        }
        const nextIndex = current.length;
        setPoints(prev => [
            ...prev,
            {
                lat: +incoming.lat,
                lng: +incoming.lng,
                label: sanitizeArkMapLabel(incoming.label),
            },
        ]);
        setActiveIndex(nextIndex);
        if (focus) {
            pendingFocusRef.current = nextIndex;
        }
    }, [injectFocus]);

    const handleWebViewMessage = useCallback(event => {
        let payload = null;
        try {
            payload = JSON.parse(event?.nativeEvent?.data);
        } catch {
            return;
        }
        if (!payload || typeof payload !== 'object') {
            return;
        }
        if (payload.type === 'ready') {
            setMapFailed(false);
            setMapReady(true);
            return;
        }
        if (payload.type === 'error') {
            setMapReady(false);
            setMapFailed(true);
            return;
        }
        if (payload.type === 'addPoint') {
            addPoint({lat: payload.lat, lng: payload.lng, label: ''});
            return;
        }
        if (payload.type === 'movePoint') {
            const index = payload.index;
            if (!Number.isInteger(index)) {
                return;
            }
            if (!isValidArkMapPoint(+payload.lat, +payload.lng)) {
                injectPickerState(pointsRef.current, activeIndex);
                return;
            }
            setPoints(current =>
                current.map((point, pointIndex) =>
                    pointIndex === index
                        ? {...point, lat: +payload.lat, lng: +payload.lng}
                        : point,
                ),
            );
            setActiveIndex(index);
            return;
        }
        if (payload.type === 'selectPoint') {
            if (Number.isInteger(payload.index)) {
                setActiveIndex(payload.index);
            }
            return;
        }
        if (payload.type === 'zoomChange') {
            setZoom(clampWikiZoom(payload.zoom));
        }
    }, [activeIndex, addPoint, injectPickerState]);

    const handleClose = useCallback(() => {
        trigger();
        onClose?.();
    }, [onClose]);

    const handleConfirm = useCallback(() => {
        if (!canConfirm) {
            return;
        }
        trigger();
        onConfirm?.(formatArkMapBlock(points, zoom));
    }, [canConfirm, onConfirm, points, zoom]);

    const handleSelectBuilding = useCallback(item => {
        trigger();
        Keyboard.dismiss();
        addPoint(
            {lat: item.lat, lng: item.lng, label: item.label},
            {focus: true},
        );
        setQuery('');
    }, [addPoint]);

    const handleClearQuery = useCallback(() => {
        trigger();
        setQuery('');
    }, []);

    const handleFocusPoint = useCallback(index => {
        trigger();
        setActiveIndex(index);
        pendingFocusRef.current = index;
        injectFocus(index);
    }, [injectFocus]);

    const handleChangeLabel = useCallback((index, label) => {
        setPoints(current =>
            current.map((point, pointIndex) =>
                pointIndex === index ? {...point, label} : point,
            ),
        );
    }, []);

    const handleDeletePoint = useCallback(index => {
        trigger();
        const current = pointsRef.current;
        const next = current.filter((_, pointIndex) => pointIndex !== index);
        setPoints(next);
        setActiveIndex(next.length ? Math.min(index, next.length - 1) : -1);
    }, []);

    const handleMapError = useCallback(() => {
        setMapReady(false);
        setMapFailed(true);
    }, []);

    return (
        <Modal
            visible={visible}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={handleClose}>
            <View
                style={[
                    styles.page,
                    {
                        backgroundColor: theme.bg_color,
                        paddingTop:
                            Platform.OS === 'ios'
                                ? verticalScale(8)
                                : insets.top,
                        paddingBottom: insets.bottom,
                    },
                ]}>
                <View
                    style={[
                        styles.header,
                        {borderBottomColor: theme.themeColorUltraLight},
                    ]}>
                    <ScalePressable
                        accessibilityLabel={t('取消')}
                        accessibilityRole="button"
                        hitSlop={scale(8)}
                        onPress={handleClose}
                        style={styles.headerSide}>
                        <Text
                            style={[
                                styles.headerAction,
                                {color: theme.black.second},
                            ]}>
                            {t('取消')}
                        </Text>
                    </ScalePressable>
                    <Text
                        numberOfLines={1}
                        style={[styles.headerTitle, {color: theme.black.main}]}>
                        {isEdit ? t('編輯地圖') : t('插入地圖')}
                    </Text>
                    <ScalePressable
                        accessibilityLabel={
                            isEdit ? t('儲存地圖') : t('插入地圖')
                        }
                        accessibilityRole="button"
                        disabled={!canConfirm}
                        hitSlop={scale(8)}
                        onPress={handleConfirm}
                        style={styles.headerSideEnd}>
                        <Text
                            style={[
                                styles.headerAction,
                                styles.headerActionPrimary,
                                {
                                    color: canConfirm
                                        ? theme.themeColor
                                        : theme.disabled,
                                },
                            ]}>
                            {isEdit ? t('儲存地圖') : t('插入地圖')}
                        </Text>
                    </ScalePressable>
                </View>

                <View style={styles.searchWrap}>
                    <View
                        style={[
                            searchFieldStyles.field,
                            searchFieldStyles.borderedField,
                            {
                                backgroundColor: theme.harborSearch.background,
                                borderColor: theme.themeColorUltraLight,
                            },
                        ]}>
                        <MagnifyingGlass
                            color={theme.black.third}
                            size={SEARCH_FIELD_ICON_SIZE}
                            weight="duotone"
                        />
                        <TextInput
                            autoCapitalize="none"
                            autoCorrect={false}
                            clearButtonMode="never"
                            maxFontSizeMultiplier={
                                SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER
                            }
                            onChangeText={setQuery}
                            placeholder={t('搜尋樓號，如 E11、圖書館')}
                            placeholderTextColor={theme.black.third}
                            returnKeyType="search"
                            selectionColor={theme.themeColor}
                            style={[
                                searchFieldStyles.text,
                                searchFieldStyles.input,
                                {color: theme.black.main},
                            ]}
                            value={query}
                        />
                        {query ? (
                            <ScalePressable
                                accessibilityLabel={t('清除搜尋內容')}
                                accessibilityRole="button"
                                hitSlop={scale(8)}
                                onPress={handleClearQuery}
                                style={searchFieldStyles.clearButton}>
                                <X
                                    color={theme.black.third}
                                    size={SEARCH_FIELD_CLEAR_ICON_SIZE}
                                    weight="regular"
                                />
                            </ScalePressable>
                        ) : null}
                    </View>
                    {buildingHits.length > 0 ? (
                        <View
                            style={[
                                styles.dropdown,
                                {
                                    backgroundColor: theme.white,
                                    borderColor: theme.themeColorUltraLight,
                                },
                                theme.viewShadow,
                            ]}>
                            {buildingHits.map(item => (
                                <ScalePressable
                                    key={item.code}
                                    accessibilityLabel={item.label}
                                    accessibilityRole="button"
                                    onPress={() => handleSelectBuilding(item)}
                                    style={styles.dropdownRow}>
                                    <Text
                                        numberOfLines={1}
                                        style={[
                                            styles.dropdownCode,
                                            {color: theme.themeColor},
                                        ]}>
                                        {item.code}
                                    </Text>
                                    <Text
                                        numberOfLines={1}
                                        style={[
                                            styles.dropdownName,
                                            {color: theme.black.main},
                                        ]}>
                                        {item.name}
                                    </Text>
                                </ScalePressable>
                            ))}
                        </View>
                    ) : null}
                </View>

                <View
                    style={[
                        styles.mapWrap,
                        {backgroundColor: theme.tonal.primary08},
                    ]}>
                    {mapFailed ? (
                        <View style={styles.mapFallback}>
                            <Text
                                style={[
                                    styles.fallbackText,
                                    {color: theme.black.third},
                                ]}>
                                {t('地圖暫時無法顯示，仍可搜尋建築')}
                            </Text>
                        </View>
                    ) : (
                        <WebView
                            key={mapSession}
                            ref={webViewRef}
                            originWhitelist={['*']}
                            source={{
                                html: pickerMapHtml,
                                baseUrl: harborBaseUrl(),
                            }}
                            javaScriptEnabled
                            domStorageEnabled
                            mixedContentMode="always"
                            nestedScrollEnabled
                            scrollEnabled={false}
                            bounces={false}
                            overScrollMode="never"
                            setSupportMultipleWindows={false}
                            showsHorizontalScrollIndicator={false}
                            showsVerticalScrollIndicator={false}
                            style={styles.webView}
                            onMessage={handleWebViewMessage}
                            onError={handleMapError}
                        />
                    )}
                </View>

                <View style={styles.hintRow}>
                    <Text
                        style={[styles.hintText, {color: theme.black.third}]}>
                        {t('點選地圖新增位置，拖動圖釘微調')}
                    </Text>
                    <View
                        style={[
                            styles.zoomPill,
                            {backgroundColor: theme.tonal.primary15},
                        ]}>
                        <Text
                            style={[
                                styles.zoomText,
                                {color: theme.themeColor},
                            ]}>
                            {t('縮放 {{zoom}}', {zoom})}
                        </Text>
                    </View>
                </View>

                <KeyboardAwareScrollView
                    bottomOffset={verticalScale(24)}
                    keyboardShouldPersistTaps="handled"
                    style={styles.list}
                    contentContainerStyle={styles.listContent}>
                    {points.length === 0 ? (
                        <Text
                            style={[
                                styles.emptyHint,
                                {color: theme.black.third},
                            ]}>
                            {t('請搜尋澳大樓號或點選地圖新增位置')}
                        </Text>
                    ) : (
                        points.map((point, index) => (
                            <View
                                key={`${point.lat},${point.lng},${index}`}
                                style={styles.pinRow}>
                                <ScalePressable
                                    accessibilityLabel={t(
                                        '定位到第 {{index}} 個位置',
                                        {index: index + 1},
                                    )}
                                    accessibilityRole="button"
                                    onPress={() => handleFocusPoint(index)}
                                    style={[
                                        styles.pinBadge,
                                        {
                                            backgroundColor:
                                                index === activeIndex
                                                    ? theme.themeColor
                                                    : theme.tonal.primary30,
                                        },
                                    ]}>
                                    <Text
                                        style={[
                                            styles.pinBadgeText,
                                            {color: theme.trueWhite},
                                        ]}>
                                        {index + 1}
                                    </Text>
                                </ScalePressable>
                                <TextInput
                                    maxLength={80}
                                    onChangeText={text =>
                                        handleChangeLabel(index, text)
                                    }
                                    placeholder={t('位置名稱（選填）')}
                                    placeholderTextColor={theme.black.third}
                                    selectionColor={theme.themeColor}
                                    style={[
                                        styles.pinInput,
                                        {
                                            backgroundColor: theme.white,
                                            borderColor:
                                                theme.themeColorUltraLight,
                                            color: theme.black.main,
                                        },
                                    ]}
                                    value={point.label}
                                />
                                <ScalePressable
                                    accessibilityLabel={t('移除位置')}
                                    accessibilityRole="button"
                                    hitSlop={scale(8)}
                                    onPress={() => handleDeletePoint(index)}
                                    style={styles.deleteButton}>
                                    <Trash
                                        color={theme.unread}
                                        size={scale(18)}
                                        weight="duotone"
                                    />
                                </ScalePressable>
                            </View>
                        ))
                    )}
                </KeyboardAwareScrollView>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    page: {
        flex: 1,
    },
    header: {
        minHeight: verticalScale(48),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(12),
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    headerSide: {
        flex: 1,
        alignItems: 'flex-start',
        justifyContent: 'center',
        minHeight: verticalScale(36),
        zIndex: 1,
    },
    headerSideEnd: {
        flex: 1,
        alignItems: 'flex-end',
        justifyContent: 'center',
        minHeight: verticalScale(36),
        zIndex: 1,
    },
    headerAction: {
        ...uiStyle.defaultText,
        fontSize: scale(15),
    },
    headerActionPrimary: {
        fontWeight: '700',
    },
    headerTitle: {
        ...uiStyle.defaultText,
        position: 'absolute',
        left: scale(12),
        right: scale(12),
        textAlign: 'center',
        fontSize: scale(16),
        fontWeight: '700',
    },
    searchWrap: {
        zIndex: 4,
        paddingHorizontal: scale(12),
        paddingTop: verticalScale(10),
        paddingBottom: verticalScale(8),
    },
    dropdown: {
        position: 'absolute',
        left: scale(12),
        right: scale(12),
        top: '100%',
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: scale(12),
        overflow: 'hidden',
        zIndex: 5,
    },
    dropdownRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        minHeight: verticalScale(44),
        paddingHorizontal: scale(12),
    },
    dropdownCode: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        fontWeight: '700',
        minWidth: scale(36),
    },
    dropdownName: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(14),
    },
    mapWrap: {
        flex: 1,
        minHeight: 0,
        marginHorizontal: scale(12),
        borderRadius: scale(12),
        overflow: 'hidden',
    },
    webView: {
        backgroundColor: 'transparent',
        flex: 1,
        opacity: 0.99,
    },
    mapFallback: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(24),
    },
    fallbackText: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        textAlign: 'center',
        lineHeight: scale(20),
    },
    hintRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        paddingHorizontal: scale(12),
        paddingTop: verticalScale(8),
        paddingBottom: verticalScale(6),
    },
    hintText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(12),
    },
    zoomPill: {
        borderRadius: scale(999),
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(4),
    },
    zoomText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '600',
    },
    list: {
        maxHeight: verticalScale(200),
        flexGrow: 0,
    },
    listContent: {
        paddingHorizontal: scale(12),
        paddingBottom: verticalScale(12),
        gap: verticalScale(8),
    },
    emptyHint: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        paddingVertical: verticalScale(8),
    },
    pinRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
    },
    pinBadge: {
        width: scale(28),
        height: scale(28),
        borderRadius: scale(14),
        alignItems: 'center',
        justifyContent: 'center',
    },
    pinBadgeText: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '700',
    },
    pinInput: {
        ...uiStyle.defaultText,
        flex: 1,
        minWidth: 0,
        minHeight: verticalScale(40),
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: scale(10),
        paddingHorizontal: scale(10),
        fontSize: scale(14),
    },
    deleteButton: {
        width: scale(36),
        height: scale(36),
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default HarborMapPickerModal;

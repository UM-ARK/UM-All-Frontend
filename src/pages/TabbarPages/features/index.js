import React, { useState, useRef, useCallback, useContext, useMemo, useEffect, useLayoutEffect } from 'react';
import {
    Animated as RNAnimated,
    BackHandler,
    Platform,
    StyleSheet,
    View,
} from 'react-native';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import AnimatedActionIcon from '../../../components/AnimatedActionIcon';
import { serviceIconAnimations } from '../../../components/AnimatedServiceIcons';
import IconMotion from '../../../components/IconMotion';
import SheetActionButton from '../../../components/SheetActionButton';
import { SEGMENTED_TAB_CONTROL_HEIGHT } from '../../../components/SegmentedTabControl';
import { SEGMENTED_TOP_TAB_BAR_HEIGHT } from '../../../components/SegmentedTopTabBar';
import TopScrollEdgeBackdrop, {
    SCROLL_EDGE_FADE_DISTANCE,
    SCROLL_EDGE_FADE_HEIGHT,
} from '../../../components/TopScrollEdgeBackdrop';
import {
    SEARCH_FIELD_MIN_HEIGHT,
    TOP_SEGMENT_SEARCH_GAP,
} from '../../../components/searchFieldStyles';
import { useTheme, uiStyle } from '../../../components/ThemeContext';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { useHarborSession } from '../../../contexts/HarborSessionContext';
import { logToFirebase } from '../../../utils/firebaseAnalytics';
import { openLink } from '../../../utils/browser';
import { trigger } from '../../../utils/trigger';
import {
    COURSE_TAB_ROUTE,
    navigateToCourseTab,
} from '../../../utils/courseNavigation';
import { canNavigateTo } from '../../../utils/routeAvailability';
import {
    addCustomFrequentFeatureKey,
    getCustomFrequentFeatureKeys,
    removeCustomFrequentFeatureKey,
    reorderCustomFrequentFeatureKeys,
    resolveCustomFrequentFeatures,
    saveCustomFrequentFeatureKeys,
} from '../../../utils/customFrequentFeatures';
import FrequentFeaturesGrid, {
    FeatureCornerBadge,
    FeatureGridIcon,
    useWiggleViewport,
    WiggleIconWrapper,
} from './FrequentFeaturesGrid';
import {
    getFeatureSearchText,
    getUmWebSearchUrl,
    normalizeSearchText,
} from '../../../utils/featureSearch';
import { addSearchHistory } from '../../../utils/searchHistory';
import {
    WIDE_CONTENT_MAX_WIDTH,
    useWindowSizeClass,
} from '../../../utils/windowSizeClass';
import { balanceColumns } from '../../../utils/balanceColumns';
import CustomBottomSheet from '../../../utils/BottomSheet';
import { getFunctionArr } from './FeatureList';
import FeatureSearchBar from './FeatureSearchBar';
import { FeaturesChromeProvider, useFeaturesChrome } from './FeaturesChromeContext';
import ImportantDates, { DateDetailSheet, DateTerms, SearchMatch, datePreview } from './calendar/ImportantDatesPanel';
import { groupDates, useImportantDates, withImportantDates } from './calendar/registryDates';
import FeaturesCoastCalendar from './calendar/FeaturesCoastCalendar';
import { SKY_GAP, useSummerCoast } from './calendar/CoastSky';
import { LighthouseBeaconIcon } from './calendar/NauticalSymbols';
import {
    classifyCalendarEvent,
    dedupeUMCalendarEvents,
    formatEventDateRange,
    getJumpDateForEvent,
    searchCalendarEvents,
} from './calendar/nauticalCalendar';
import { UMCalendar } from '../../../static/UMCalendar/UMCalendar';
import FeatureIcon from '../info/home/search/components/FeatureIcon';
import InfoSearchOverlay from '../info/components/InfoSearchOverlay';

import moment from 'moment';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { FlatGrid } from 'react-native-super-grid';
import { HeaderHeightContext } from '@react-navigation/elements';
import * as Clipboard from 'expo-clipboard';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import { scale, verticalScale } from 'react-native-size-matters';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { Check } from 'phosphor-react-native/src/icons/Check';
import { PushPin } from 'phosphor-react-native/src/icons/PushPin';
import { SlidersHorizontal } from 'phosphor-react-native/src/icons/SlidersHorizontal';
import Toast from 'react-native-simple-toast';
import TouchableScale from '../../../components/TouchableScale';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
    cubicBezier,
    useAnimatedReaction,
    useAnimatedScrollHandler,
    useAnimatedStyle,
    useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useAppReducedMotion } from '../../../contexts/ReducedMotionContext';

// 功能詳情內容精簡；預設檔需高於底部懸浮 Tab Bar 避免遮擋按鈕，長說明可再上拉
const FEATURE_SHEET_SNAP_POINTS = ['44%', '56%'];
/** 分類卡欄數：expanded 兩欄、large 三欄；手機與 medium 維持單欄 */
const CARD_COLUMN_COUNT = {
    compact: 1,
    medium: 1,
    expanded: 2,
    large: 3,
};
/** 每行圖標上限：手機 4 個保持舒展留白；寬屏放寬到 8 個 */
const COMPACT_GRID_MAX_ITEMS_PER_ROW = 4;
const WIDE_GRID_MAX_ITEMS_PER_ROW = 8;
const SEARCH_HIGHLIGHT_ANIMATION = {
    animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
    animationDuration: 180,
    animationTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
};

const getGridItemsPerRow = (width, itemDimension, spacing, maxItemsPerRow) =>
    Math.max(1, Math.min(maxItemsPerRow, Math.floor((width - spacing) / (itemDimension + spacing))));

const getUrlHost = url => {
    if (!url || typeof url !== 'string') {
        return '';
    }
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return '';
    }
};

function FeatureSectionGrid({ data, matchedFeatures, ...gridProps }) {
    const [width, setWidth] = useState(0);
    const { itemDimension, spacing, maxItemsPerRow } = gridProps;
    const visibleItems = useMemo(() => {
        if (!matchedFeatures) {
            return data;
        }
        if (!width) {
            return [];
        }

        // 使用同一個實測寬度分行。保留命中行的整排圖示，避免命中項換欄。
        const itemsPerRow = getGridItemsPerRow(width, itemDimension, spacing, maxItemsPerRow);
        const items = [];
        for (let index = 0; index < data.length; index += itemsPerRow) {
            const row = data.slice(index, index + itemsPerRow);
            if (row.some(item => matchedFeatures.has(item))) {
                items.push(...row);
            }
        }
        return items;
    }, [data, matchedFeatures, width, itemDimension, spacing, maxItemsPerRow]);

    return (
        <FlatGrid
            {...gridProps}
            data={visibleItems}
            staticDimension={width || undefined}
            onLayout={event => setWidth(event.nativeEvent.layout.width)}
        />
    );
}

function ServiceBeach({ color, children }) {
    const { theme } = useTheme();
    const { isLight, featuresScreen } = theme;
    // 淺色模式讓沙灘延伸至下一組服務，兩端放慢淡出，避免卡片之間出現色帶。
    return (
        <View style={{ width: '100%' }}>
            <LinearGradient
                pointerEvents="none"
                colors={isLight
                    ? [color, `${color}E6`, `${color}80`, `${color}1A`, `${color}00`]
                    : [color, color, featuresScreen.bg_color]}
                locations={isLight ? [0, 0.2, 0.5, 0.8, 1] : [0, children ? 0.72 : 0, 1]}
                style={[StyleSheet.absoluteFill, isLight && { bottom: -verticalScale(116) }]}
            />
            {children || <View style={{ height: verticalScale(14) }} />}
        </View>
    );
}

function CopyServiceLinkButton({ url }) {
    const { theme } = useTheme();
    const { t } = useTranslation('common');
    const [status, setStatus] = useState('idle');
    const copied = status === 'copied';
    const color = theme.black.second;

    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setStatus('idle'), 1400);
        return () => clearTimeout(timer);
    }, [copied]);

    const copyLink = async () => {
        if (status === 'copying') return;
        setStatus('copying');
        let success = false;
        try {
            success = await Clipboard.setStringAsync(url);
        } catch {
            // 剪貼簿拒絕寫入和回傳 false 都要提示重試。
        }
        setStatus(success ? 'copied' : 'idle');
        trigger(success ? 'success' : 'error');
        if (!success) Toast.show(t('未能複製連結，請再試一次。'));
    };

    return (
        <SheetActionButton
            style={{ flex: 1 }}
            variant="secondary"
            label={copied ? t('已複製連結') : t('複製連結')}
            leadingIcon={<AnimatedActionIcon name="link" size={scale(15)} color={color} />}
            checked={copied}
            busy={status === 'copying'}
            haptic={false}
            onPress={copyLink}
        />
    );
}

function FeatureListPage({ navigation, datesOpen, setDatesOpen, coast, progress }) {
    const { theme } = useTheme();
    const {
        white,
        trueWhite,
        black,
        accentForeground,
        featuresScreen,
        coastCalendar,
        viewShadow,
    } = theme;
    const { status: harborStatus, user: harborUser, login } = useHarborSession();
    const { t, i18n } = useTranslation(['common', 'home', 'features']);
    const functionArr = useMemo(() => getFunctionArr(t), [t]);
    const { width: windowWidth, sizeClass, isCompact } = useWindowSizeClass();
    const isTc = i18n.language === 'tc';
    const fontSize = isTc ? verticalScale(11) : verticalScale(9);
    const [bottomSheetInfo, setBottomSheetInfo] = useState(null);
    const [frequentKeys, setFrequentKeys] = useState([]);
    const frequentState = useRef({ keys: null, saved: null, pending: null });
    const [isDraggingFrequent, setIsDraggingFrequent] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');

    const [termFilter, setTermFilter] = useState(null);
    const [datesQuery, setDatesQuery] = useState('');
    const [dateDetail, setDateDetail] = useState(null);
    const datesListRef = useRef(null);
    const datesInputRef = useRef(null);
    const normalizedQuery = normalizeSearchText(searchQuery);
    const isSearching = !!normalizedQuery;
    const dates = useImportantDates();
    const dateGroups = useMemo(() => isSearching ? groupDates(dates, normalizedQuery) : [], [dates, isSearching, normalizedQuery]);
    const overviewGroups = useMemo(() => datesOpen ? groupDates(dates, datesQuery) : [], [dates, datesOpen, datesQuery]);
    const bottomSheetRef = useRef(null);
    const searchInputRef = useRef(null);
    const listRef = useRef(null);
    const coastCalendarRef = useRef(null);
    const coastExpandedRef = useRef(false);
    const isUserDraggingScrollRef = useRef(false);
    const pendingCalendarJumpRef = useRef(null);
    const reducedMotion = useAppReducedMotion();
    const insets = useSafeAreaInsets();
    const {
        topChromeHeight,
        useNativeLiquidGlassHeader,
        isEditingFrequent,
        setIsEditingFrequent,
        coastHeaderTint,
    } = useFeaturesChrome();
    const scrollY = useRef(new RNAnimated.Value(0)).current;
    const coastScrollY = useSharedValue(0);
    const deepExtraHeightSV = useSharedValue(0);
    const [searchHeaderHeight, setSearchHeaderHeight] = useState(
        SEARCH_FIELD_MIN_HEIGHT + 2 + TOP_SEGMENT_SEARCH_GAP,
    );
    const totalSearchHeaderHeight = topChromeHeight + searchHeaderHeight;
    const tabBarHeight =
        useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    const wiggleViewport = useWiggleViewport(
        listRef, totalSearchHeaderHeight, isLiquidGlassSupported ? tabBarHeight : 0,
    );
    const skyHeight = totalSearchHeaderHeight + SKY_GAP;
    const baseDeepSeaHeight = skyHeight + verticalScale(12);
    const baseDeepSeaHeightSV = useSharedValue(baseDeepSeaHeight);
    const topChromeHeightSV = useSharedValue(topChromeHeight);
    const isSearchingSV = useSharedValue(false);

    useEffect(() => {
        baseDeepSeaHeightSV.set(baseDeepSeaHeight);
    }, [baseDeepSeaHeight, baseDeepSeaHeightSV]);

    useEffect(() => {
        topChromeHeightSV.set(topChromeHeight);
    }, [topChromeHeight, topChromeHeightSV]);

    const nativeScrollGesture = useMemo(() => Gesture.Native(), []);
    const handleSearchChromeScrollBeginDrag = useCallback(() => {
        isUserDraggingScrollRef.current = true;
    }, []);

    const handleSearchChromeScrollJS = useCallback(offsetY => {
        scrollY.setValue(offsetY);
        wiggleViewport.onScroll(offsetY);
        if (isUserDraggingScrollRef.current && !isSearching && offsetY < -verticalScale(38) && !coastExpandedRef.current) {
            isUserDraggingScrollRef.current = false;
            coastCalendarRef.current?.expand();
        }
    }, [isSearching, scrollY, wiggleViewport]);

    const handleSearchChromeScroll = useAnimatedScrollHandler({
        onScroll: event => {
            const offsetY = event.contentOffset.y;
            coastScrollY.set(offsetY);
            scheduleOnRN(handleSearchChromeScrollJS, offsetY);
        },
    });

    const handleSearchChromeScrollEndDrag = useCallback(event => {
        const offsetY = event.nativeEvent.contentOffset.y;
        const wasDragging = isUserDraggingScrollRef.current;
        isUserDraggingScrollRef.current = false;
        if (wasDragging && !isSearching && offsetY < -verticalScale(22) && !coastExpandedRef.current) {
            coastCalendarRef.current?.expand();
        }
    }, [isSearching]);
    const handleSearchHeaderLayout = useCallback(event => {
        const nextHeight = event.nativeEvent.layout.height;
        setSearchHeaderHeight(current => (
            Math.abs(current - nextHeight) > 0.5 ? nextHeight : current
        ));
    }, []);
    // 同 courseSim：非液態玻璃場景底已在 Tab 上方；液態玻璃浮動 Tab 需自行預留
    const listBottomPad =
        isLiquidGlassSupported
            ? tabBarHeight + verticalScale(10)
            : verticalScale(10);
    // 液態玻璃 sheet 延伸至螢幕底時，內容勿被 Tab 擋住
    const sheetContentBottomPad =
        isLiquidGlassSupported
            ? tabBarHeight + verticalScale(12)
            : Math.max(insets.bottom, verticalScale(12)) + verticalScale(8);

    const featureByKey = useMemo(() => {
        const map = new Map();
        functionArr.forEach(section => {
            section.fn.forEach(item => {
                const key = item.key_name || item.fn_name;
                if (key) {
                    map.set(key, item);
                }
            });
        });
        return map;
    }, [functionArr]);

    const frequentFeatures = useMemo(
        () => resolveCustomFrequentFeatures(featureByKey, frequentKeys),
        [featureByKey, frequentKeys],
    );
    const frequentKeySet = useMemo(
        () => new Set(frequentFeatures.map(item => item.key_name || item.fn_name)),
        [frequentFeatures],
    );

    const searchTextByFeature = useMemo(() => new Map(
        functionArr.flatMap(({ title, fn }) =>
            fn.map(item => [item, getFeatureSearchText(item, title)]),
        ),
    ), [functionArr]);

    useEffect(() => {
        isSearchingSV.set(isSearching);
    }, [isSearching, isSearchingSV]);

    const seaBackdropStyle = useAnimatedStyle(() => {
        if (isSearchingSV.get()) {
            return { height: 0, opacity: 0 };
        }
        const height = baseDeepSeaHeightSV.get() + deepExtraHeightSV.get();
        const offset = coastScrollY.get();
        return {
            height,
            opacity: 1,
            transform: [
                { translateY: -Math.max(0, offset) },
                { scaleY: 1 + Math.max(0, -offset) / Math.max(1, height) },
            ],
        };
    });

    useAnimatedReaction(
        () => {
            if (isSearchingSV.get()) {
                return 0;
            }
            if (!useNativeLiquidGlassHeader) {
                return 1 - Math.max(0, Math.min(1, coastScrollY.get() / SCROLL_EDGE_FADE_DISTANCE));
            }
            const height = baseDeepSeaHeightSV.get() + deepExtraHeightSV.get();
            const topH = topChromeHeightSV.get();
            return topH > 0 ? Math.max(0, Math.min(1, (height - coastScrollY.get()) / topH)) : 1;
        },
        coverage => {
            coastHeaderTint?.set(coverage);
        },
        [coastHeaderTint, useNativeLiquidGlassHeader],
    );
    const matchedFeatures = useMemo(() => {
        if (!normalizedQuery) {
            return null;
        }

        const matches = new Set();
        searchTextByFeature.forEach((text, item) => {
            if (item.key_name === '重要日期' && dateGroups.length > 0) {
                return;
            }
            if (text.includes(normalizedQuery)) {
                matches.add(item);
            }
        });
        return matches;
    }, [normalizedQuery, searchTextByFeature, dateGroups.length]);
    const visibleSections = useMemo(
        () => matchedFeatures
            ? functionArr.filter(section => section.fn.some(item => matchedFeatures.has(item)))
            : functionArr,
        [functionArr, matchedFeatures],
    );
    const calendarEvents = useMemo(() => dedupeUMCalendarEvents(UMCalendar), []);
    const coastEvents = useMemo(() => withImportantDates(calendarEvents, dates), [calendarEvents, dates]);
    const matchedCalendarEvents = useMemo(
        () => (normalizedQuery ? searchCalendarEvents(searchQuery, calendarEvents) : []),
        [calendarEvents, normalizedQuery, searchQuery],
    );
    const totalMatchCount = (matchedFeatures?.size ?? 0) + matchedCalendarEvents.length + (dateGroups.length ? 1 : 0);

    const openDateDetail = useCallback(group => {
        trigger('tap');
        searchInputRef.current?.blur();
        datesInputRef.current?.blur();
        // 搜尋可能只命中一個學期，詳情仍列出整個學年的安排。
        setDateDetail(groupDates(dates, '').find(item => item.title.en === group.title.en));
    }, [dates]);

    const openDates = useCallback((query = '') => {
        trigger('tap');
        searchInputRef.current?.blur();
        setDatesQuery(query);
        setTermFilter(null);
        datesListRef.current?.scrollToOffset({ offset: 0, animated: false });
        setDatesOpen(true);
    }, [setDatesOpen]);

    const handleChangeSearchQuery = value => {
        if (isEditingFrequent) {
            setIsEditingFrequent(false);
        }
        if (value && coastExpandedRef.current) {
            coastCalendarRef.current?.collapse();
        }
        setSearchQuery(value);
        listRef.current?.scrollTo({ y: 0, animated: false });
    };

    const handleJumpToCalendarEvent = useCallback(event => {
        trigger('tap');
        searchInputRef.current?.blur();
        datesInputRef.current?.blur();
        const targetDate = getJumpDateForEvent(event, moment().format('YYYY-MM-DD'));
        pendingCalendarJumpRef.current = targetDate;
        setDatesOpen(false);
        setSearchQuery('');
        listRef.current?.scrollTo({ y: 0, animated: !reducedMotion });
        logToFirebase('features_calendar_action', {
            action: 'search_jump',
            via: 'search',
        });
        if (!isSearching) {
            pendingCalendarJumpRef.current = null;
            coastCalendarRef.current?.jumpToDate(targetDate);
        }
    }, [isSearching, reducedMotion, setDatesOpen]);

    useEffect(() => {
        if (!isSearching && pendingCalendarJumpRef.current) {
            const targetDate = pendingCalendarJumpRef.current;
            pendingCalendarJumpRef.current = null;
            requestAnimationFrame(() => {
                coastCalendarRef.current?.jumpToDate(targetDate);
            });
        }
    }, [isSearching]);

    const handleWebSearch = () => {
        const query = searchQuery.trim();
        if (!query) {
            return;
        }

        trigger();
        searchInputRef.current?.blur();
        logToFirebase('funcUse', {
            funcName: 'searchBar_web',
            source: 'features_search',
        });
        openLink({ URL: getUmWebSearchUrl(query), mode: 'fullScreen' });
        addSearchHistory(query);
    };

    const refreshFrequentKeys = useCallback(async () => {
        const state = frequentState.current;
        if (state.pending) return;
        const previous = state.keys;
        try {
            const keys = await getCustomFrequentFeatureKeys();
            if (state.keys !== previous) return;
            state.keys = keys;
            state.saved = keys;
            setFrequentKeys(keys);
        } catch {
            // 背景讀取失敗時保留原有清單，避免用空清單覆蓋。
        }
    }, []);

    useEffect(() => {
        if (isEditingFrequent) {
            searchInputRef.current?.blur();
            setSearchQuery('');
            coastCalendarRef.current?.collapse();
        } else {
            setIsDraggingFrequent(false);
        }
    }, [isEditingFrequent]);

    useFocusEffect(
        useCallback(() => {
            refreshFrequentKeys();
            return () => {
                searchInputRef.current?.blur();
                setIsEditingFrequent(false);
            };
        }, [refreshFrequentKeys, setIsEditingFrequent]),
    );

    const updateFrequent = useCallback(async (change, confirmation) => {
        const state = frequentState.current;
        if (!state.keys) await refreshFrequentKeys();
        const showError = () => {
            trigger('error');
            Toast.show(t('未能儲存常用服務，請再試一次。', { ns: 'features' }));
        };
        if (!state.keys) {
            showError();
            return;
        }

        // 連續操作先更新畫面，再依序寫入。只有最後一次失敗才回退至已儲存的清單。
        const next = change(state.keys);
        state.keys = next;
        setFrequentKeys(next);
        const write = (state.pending ?? Promise.resolve()).then(async () => {
            try {
                await saveCustomFrequentFeatureKeys(next);
                state.saved = next;
            } catch {
                if (state.keys === next) {
                    state.keys = state.saved;
                    setFrequentKeys(state.saved);
                    showError();
                }
                return;
            } finally {
                if (state.pending === write) state.pending = null;
            }
            if (confirmation && state.keys === next) {
                Toast.show(confirmation);
            }
        });
        state.pending = write;
    }, [refreshFrequentKeys, t]);

    const handleAddFrequent = useCallback((item, confirmation) => {
        const key = item.key_name || item.fn_name;
        if (!key) return;
        trigger('tap');
        updateFrequent(current => addCustomFrequentFeatureKey(current, key), confirmation);
    }, [updateFrequent]);

    const handleRemoveFrequent = useCallback((item, confirmation) => {
        const key = item.key_name || item.fn_name;
        if (!key) return;
        trigger('tap');
        updateFrequent(current => removeCustomFrequentFeatureKey(current, key), confirmation);
    }, [updateFrequent]);

    const handleReorderFrequent = useCallback((fromIndex, toIndex) => {
        updateFrequent(current => reorderCustomFrequentFeatureKeys(current, fromIndex, toIndex));
    }, [updateFrequent]);

    const handleFeatureLongPress = useCallback(item => {
        trigger('longPress');
        searchInputRef.current?.blur();
        setBottomSheetInfo(item);
        bottomSheetRef.current?.snapToIndex(0);
    }, []);

    const handleFeaturePress = useCallback(
        item => {
            searchInputRef.current?.blur();

            const { go_where, webview_param, needLogin, loginRoute } = item;
            // web 端只掛了部分頁面（見 Nav.web.js），站內路由未註冊時提示改用 APP；
            // Webview／Linking 走瀏覽器新開分頁，不受影響
            const isInAppRoute =
                go_where !== 'Webview' && go_where !== 'Linking';
            if (
                Platform.OS === 'web' &&
                isInAppRoute &&
                !canNavigateTo(navigation, go_where)
            ) {
                Toast.show(
                    t('此功能網頁版暫未支持，請在 ARK ALL APP 中打開', {
                        ns: 'features',
                    }),
                    Toast.LONG,
                );
                return;
            }
            logToFirebase('funcUse', {
                funcName: item.key_name || item.fn_name,
            });
            if (item.key_name === '重要日期') {
                openDates();
                return;
            }
            if (needLogin) {
                if (harborStatus === 'signedIn' && harborUser) {
                    navigation.navigate(go_where);
                } else if (
                    harborStatus !== 'restoring' &&
                    harborStatus !== 'authorizing'
                ) {
                    const loginIntent = loginRoute
                        ? { routeName: loginRoute }
                        : {
                            routeName: 'Tabbar',
                            params: { screen: go_where },
                        };
                    login(loginIntent).catch(() => {});
                }
                return;
            }

            setTimeout(() => {
                if (go_where === 'Webview' || go_where === 'Linking') {
                    // 有指定 mode（如校園地圖 fullScreen）時傳入；其餘預設 Modal
                    openLink({
                        URL: webview_param.url,
                        mode: webview_param.mode,
                    });
                } else if (go_where === COURSE_TAB_ROUTE) {
                    // 此入口對應「課表模擬」，需落在選課頁的課表段落
                    navigateToCourseTab(navigation, { segment: 'timetable' });
                } else {
                    navigation.navigate(go_where);
                }
            }, 50);
        },
        [harborStatus, harborUser, login, navigation, t, openDates],
    );

    // 繁中標籤按單行高度排版，英文預留兩行讓每列圖標對齊
    const featureLabelLineHeight = fontSize * 1.3;
    const featureLabelHeight = isTc ? undefined : featureLabelLineHeight * 2;
    // FlatGrid 末列會再加 marginBottom: spacing，與 row paddingBottom 重疊，需抵銷
    const gridSpacing = scale(10);
    const gridBottomTrim = -gridSpacing;
    const gridItemDimension = scale(64);
    const cardHorizontalMargin = scale(12);
    const cardHorizontalPadding = scale(6);
    const gridMaxItemsPerRow = isCompact
        ? COMPACT_GRID_MAX_ITEMS_PER_ROW
        : WIDE_GRID_MAX_ITEMS_PER_ROW;
    const cardColumnCount = CARD_COLUMN_COUNT[sizeClass] || 1;

    // 相鄰分類可透過 groupKey 共用卡片，組內以細線分隔
    const sectionBlocks = useMemo(() => {
        const blocks = [];
        visibleSections.forEach(section => {
            const lastBlock = blocks[blocks.length - 1];
            if (section.groupKey && lastBlock?.groupKey === section.groupKey) {
                lastBlock.sections.push(section);
            } else {
                blocks.push({
                    key: section.groupKey || section.title,
                    groupKey: section.groupKey || null,
                    sections: [section],
                });
            }
        });
        return blocks;
    }, [visibleSections]);

    // 分類區塊分欄：用估算的每行圖標數換算行數作平衡權重（標題約 0.4 行），
    // 只決定區塊落在哪一欄；實際每行圖標數仍由 FlatGrid 量測後自行決定
    const sectionColumns = useMemo(() => {
        const columnWidth = Math.min(windowWidth, WIDE_CONTENT_MAX_WIDTH) / cardColumnCount - (cardHorizontalMargin + cardHorizontalPadding) * 2;
        const itemsPerRow = getGridItemsPerRow(columnWidth, gridItemDimension, gridSpacing, gridMaxItemsPerRow);
        return balanceColumns(
            sectionBlocks,
            cardColumnCount,
            block => block.sections.reduce(
                (sum, section) => sum + Math.ceil(section.fn.length / itemsPerRow) + 0.4,
                0,
            ),
        );
    }, [cardColumnCount, cardHorizontalMargin, cardHorizontalPadding, sectionBlocks, gridItemDimension, gridMaxItemsPerRow, gridSpacing, windowWidth]);

    const renderFeatureItem = useCallback(
        (item, index = 0) => {
            const itemKey = item.key_name || item.fn_name;
            const isMatch = isEditingFrequent ? undefined : matchedFeatures?.has(item);
            const isMuted = isMatch === false;
            const isInFrequent = frequentKeySet.has(itemKey);
            const editLabel = isEditingFrequent
                ? t(isInFrequent ? '移除常用服務' : '添加到常用服務', { ns: 'features' })
                : undefined;
            const handlePress = () => {
                if (isEditingFrequent) {
                    return isInFrequent ? handleRemoveFrequent(item) : handleAddFrequent(item);
                }
                trigger('tap');
                handleFeaturePress(item);
            };

            return (
                <WiggleIconWrapper
                    key={itemKey}
                    active={isEditingFrequent && !isInFrequent}
                    viewport={wiggleViewport}
                    phaseIndex={index}
                    reducedMotion={reducedMotion}
                    style={{
                        width: '100%',
                        opacity: isEditingFrequent && isInFrequent ? 0.72 : 1,
                    }}>
                    <TouchableScale
                        accessibilityRole="button"
                        accessibilityLabel={isEditingFrequent ? `${editLabel} ${item.fn_name}` : undefined}
                        style={{
                            width: '100%',
                            justifyContent: 'flex-start',
                            alignItems: 'center',
                            paddingTop: isEditingFrequent ? verticalScale(2) : 0,
                        }}
                        activeOpacity={0.7}
                        onPress={handlePress}
                        onLongPress={isEditingFrequent ? undefined : () => handleFeatureLongPress(item)}>
                        {isMatch ? (
                            <Animated.View
                                pointerEvents="none"
                                style={{
                                    ...(!reducedMotion && SEARCH_HIGHLIGHT_ANIMATION),
                                    position: 'absolute',
                                    top: -verticalScale(3),
                                    right: -scale(2),
                                    bottom: -verticalScale(2),
                                    left: -scale(2),
                                    borderRadius: scale(12),
                                    ...viewShadow,
                                }}
                            />
                        ) : null}
                        <View style={isEditingFrequent ? {
                            width: scale(30),
                            height: scale(30),
                            alignItems: 'center',
                            justifyContent: 'center',
                            position: 'relative',
                        } : undefined}>
                            <FeatureGridIcon
                                item={item}
                                size={scale(26)}
                                muted={isMuted}
                                showBackground={false}
                            />
                            {isEditingFrequent ? (
                                <FeatureCornerBadge
                                    variant={isInFrequent ? 'remove' : 'add'}
                                />
                            ) : null}
                        </View>
                        <Text
                            numberOfLines={isTc ? 1 : 2}
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: fontSize,
                                lineHeight: featureLabelLineHeight,
                                height: featureLabelHeight,
                                color: isMuted ? black.third : black.second,
                                textAlign: 'center',
                                marginTop: verticalScale(6),
                            }}>
                            {!isEditingFrequent && searchQuery ? <SearchMatch text={item.fn_name} query={searchQuery} /> : item.fn_name}
                        </Text>
                    </TouchableScale>
                </WiggleIconWrapper>
            );
        },
        [
            black.second,
            black.third,
            featureLabelHeight,
            featureLabelLineHeight,
            fontSize,
            frequentKeySet,
            handleAddFrequent,
            handleFeatureLongPress,
            handleFeaturePress,
            handleRemoveFrequent,
            isEditingFrequent,
            isTc,
            matchedFeatures,
            searchQuery,
            reducedMotion,
            t,
            viewShadow,
            wiggleViewport,
        ],
    );

    // 圓角白卡分類區塊，標題視覺退後讓彩色雙色圖標成為焦點
    const renderSectionBlock = useCallback(
        (block, blockIndex) => (
            <View
                key={block.key}
                style={{
                    backgroundColor: featuresScreen.cardBg,
                    borderRadius: scale(14),
                    marginTop: blockIndex === 0 ? verticalScale(2) : verticalScale(10),
                    paddingTop: verticalScale(12),
                    paddingBottom: verticalScale(12),
                    paddingHorizontal: cardHorizontalPadding,
                }}>
                {block.sections.map((section, sectionIndex) => (
                    <View
                        key={section.title}
                        style={{
                            marginTop: sectionIndex === 0 ? 0 : verticalScale(10),
                        }}>
                        {sectionIndex > 0 ? (
                            <View
                                style={{
                                    height: StyleSheet.hairlineWidth,
                                    backgroundColor: featuresScreen.divider,
                                    marginHorizontal: scale(10),
                                    marginBottom: verticalScale(10),
                                }}
                            />
                        ) : null}
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: verticalScale(11.5),
                                color: black.third,
                                fontWeight: '500',
                                paddingHorizontal: scale(10),
                                paddingBottom: verticalScale(4),
                            }}>
                            {section.title}
                        </Text>

                        <FeatureSectionGrid
                            maxItemsPerRow={gridMaxItemsPerRow}
                            itemDimension={gridItemDimension}
                            spacing={gridSpacing}
                            style={{ marginBottom: gridBottomTrim }}
                            itemContainerStyle={{
                                alignItems: 'center',
                                justifyContent: 'flex-start',
                            }}
                            data={section.fn}
                            matchedFeatures={matchedFeatures}
                            renderItem={({ item, index }) => renderFeatureItem(item, index)}
                            showsVerticalScrollIndicator={false}
                            scrollEnabled={false}
                        />
                    </View>
                ))}
            </View>
        ),
        [
            black.third,
            cardHorizontalPadding,
            featuresScreen.cardBg,
            featuresScreen.divider,
            gridBottomTrim,
            gridItemDimension,
            gridMaxItemsPerRow,
            gridSpacing,
            matchedFeatures,
            renderFeatureItem,
        ],
    );

    // 外鏈保留並排資訊，為網址和兩個操作留位。
    const renderBottomSheet = () => {
        if (!bottomSheetInfo) {
            return null;
        }
        const { go_where, webview_param, describe, fn_name } = bottomSheetInfo;
        const pinned = frequentKeySet.has(bottomSheetInfo.key_name || fn_name);
        const haveLink = (go_where === 'Webview' || go_where === 'Linking') && Boolean(webview_param?.url);
        const urlHost = haveLink ? getUrlHost(webview_param.url) : '';
        const iconComponent = !reducedMotion && serviceIconAnimations[bottomSheetInfo.phosphorIcon];
        const icon = (
            <FeatureIcon
                item={bottomSheetInfo}
                size={scale(haveLink ? 28 : 40)}
                showBackground={false}
                iconComponent={iconComponent}
            />
        );
        return (
            <View
                key={bottomSheetInfo.key_name || fn_name}
                style={{
                    backgroundColor: white,
                    paddingHorizontal: scale(20),
                    paddingTop: verticalScale(6),
                    paddingBottom: sheetContentBottomPad,
                }}>
                <View
                    style={{
                        flexDirection: haveLink ? 'row' : 'column',
                        alignItems: haveLink ? 'flex-start' : 'center',
                        columnGap: scale(12),
                        rowGap: verticalScale(8),
                    }}>
                    {iconComponent || reducedMotion ? icon : <IconMotion>{icon}</IconMotion>}
                    <View style={[haveLink && { flex: 1, paddingRight: scale(44) }, { paddingTop: verticalScale(1) }]}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: black.main,
                                textAlign: haveLink ? 'left' : 'center',
                                fontSize: verticalScale(15),
                                fontWeight: '600',
                            }}>
                            {fn_name}
                        </Text>
                        {describe ? (
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    color: black.third,
                                    textAlign: haveLink ? 'left' : 'center',
                                    fontSize: verticalScale(12),
                                    lineHeight: verticalScale(17),
                                    marginTop: verticalScale(4),
                                }}
                                selectable>
                                {describe}
                            </Text>
                        ) : null}
                        {urlHost ? (
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    columnGap: scale(4),
                                    marginTop: verticalScale(4),
                                }}>
                                <PhosphorFeatureIcon
                                    weight="regular"
                                    name="link"
                                    size={scale(12)}
                                    color={black.third}
                                />
                                <Text
                                    numberOfLines={1}
                                    style={{
                                        ...uiStyle.defaultText,
                                        flex: 1,
                                        color: black.third,
                                        fontSize: verticalScale(11),
                                    }}>
                                    {urlHost}
                                </Text>
                            </View>
                        ) : null}
                    </View>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t(pinned ? '取消固定常用服務' : '固定到常用服務', { ns: 'features' })}
                        accessibilityState={{ selected: pinned }}
                        hitSlop={6}
                        style={{
                            position: 'absolute',
                            top: 0,
                            right: 0,
                            width: scale(36),
                            height: scale(36),
                            borderRadius: scale(18),
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: pinned ? theme.tonal.primary15 : theme.pressOverlay,
                        }}
                        onPress={() => {
                            if (pinned) {
                                handleRemoveFrequent(bottomSheetInfo, t('已取消固定', { ns: 'features' }));
                            } else {
                                handleAddFrequent(bottomSheetInfo, t('已固定到常用服務', { ns: 'features' }));
                            }
                        }}>
                        <PushPin
                            size={scale(19)}
                            weight={pinned ? 'fill' : 'duotone'}
                            color={pinned ? accentForeground : black.second}
                        />
                    </ScalePressable>
                </View>

                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'stretch',
                        columnGap: scale(10),
                        marginTop: verticalScale(16),
                    }}>
                    {haveLink ? (
                        <CopyServiceLinkButton url={webview_param.url} />
                    ) : null}
                    <SheetActionButton
                        label={t('開啟服務', { ns: 'features' })}
                        style={{ flex: haveLink ? 1.2 : 1 }}
                        trailingIcon={
                            <AnimatedActionIcon
                                name={haveLink ? 'open' : 'forward'}
                                size={scale(17)}
                                color={trueWhite}
                            />
                        }
                        onPress={() => {
                            bottomSheetRef.current?.close();
                            handleFeaturePress(bottomSheetInfo);
                        }}
                    />
                </View>
            </View>
        );
    };

    const getEventAccentColor = useCallback(event => {
        const { kind } = classifyCalendarEvent(event);
        if (kind === 'exam' || kind === 'beacon') {
            return coastCalendar.examBorder;
        }
        if (kind === 'study') {
            return coastCalendar.studyBorder;
        }
        if (kind === 'rec') {
            return coastCalendar.recessBorder;
        }
        return coastCalendar.dayBorder;
    }, [coastCalendar.dayBorder, coastCalendar.examBorder, coastCalendar.recessBorder, coastCalendar.studyBorder]);

    return (
        <View
            style={{
                flex: 1,
                backgroundColor: featuresScreen.bg_color,
            }}>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
                <Animated.View
                    style={[
                        {
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            backgroundColor: coast.sky,
                            transformOrigin: 'center top',
                        },
                        seaBackdropStyle,
                    ]}
                />
            </View>
            <GestureDetector gesture={nativeScrollGesture}>
            <Animated.ScrollView
                ref={listRef}
                onLayout={wiggleViewport.measure}
                onContentSizeChange={wiggleViewport.measure}
                accessibilityElementsHidden={datesOpen}
                importantForAccessibility={datesOpen ? 'no-hide-descendants' : 'auto'}
                scrollsToTop={!datesOpen}
                scrollEnabled={!isDraggingFrequent}
                showsVerticalScrollIndicator={true}
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustKeyboardInsets
                keyboardShouldPersistTaps="handled"
                scrollIndicatorInsets={{
                    top: totalSearchHeaderHeight,
                    bottom: listBottomPad,
                }}
                scrollEventThrottle={16}
                onScrollBeginDrag={handleSearchChromeScrollBeginDrag}
                onScroll={handleSearchChromeScroll}
                onScrollEndDrag={handleSearchChromeScrollEndDrag}
                contentContainerStyle={{
                    paddingTop: isSearching ? skyHeight : totalSearchHeaderHeight,
                    paddingBottom: listBottomPad,
                }}>
                <View style={isSearching ? featuresPageStyles.hiddenCoast : undefined}>
                    <FeaturesCoastCalendar
                        ref={coastCalendarRef}
                        coast={coast}
                        progress={progress}
                        events={coastEvents}
                        onOpenDates={() => openDates()}
                        scrollGesture={nativeScrollGesture}
                        deepExtraHeightSV={deepExtraHeightSV}
                        onExpandedChange={open => {
                            coastExpandedRef.current = open;
                        }}
                    />
                </View>
                {!isSearching && (frequentFeatures.length > 0 || isEditingFrequent) ? (
                    <ServiceBeach color={coast.beach}>
                        <View
                            style={{
                                width: '100%',
                                maxWidth: WIDE_CONTENT_MAX_WIDTH,
                                alignSelf: 'center',
                                paddingHorizontal: cardHorizontalMargin,
                            }}>
                            <View
                                style={{
                                    width: '100%',
                                    backgroundColor: featuresScreen.cardBg,
                                    borderRadius: scale(14),
                                    marginTop: verticalScale(2),
                                    marginBottom: verticalScale(8),
                                    paddingTop: verticalScale(12),
                                    paddingBottom: verticalScale(12),
                                    paddingHorizontal: cardHorizontalPadding,
                                }}>
                                <View
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        paddingHorizontal: scale(10),
                                        paddingBottom: verticalScale(4),
                                    }}>
                                    <Text
                                        style={{
                                            ...uiStyle.defaultText,
                                            fontSize: verticalScale(11.5),
                                            color: black.third,
                                            fontWeight: '500',
                                        }}>
                                        {t('常用服務', { ns: 'features' })}
                                    </Text>
                                    {isEditingFrequent && frequentFeatures.length > 1 ? (
                                        <Text
                                            style={{
                                                ...uiStyle.defaultText,
                                                fontSize: verticalScale(10.5),
                                                color: black.third,
                                            }}>
                                            {t('長按並拖拽調整順序', { ns: 'features' })}
                                        </Text>
                                    ) : null}
                                </View>
                                <FrequentFeaturesGrid
                                    items={frequentFeatures}
                                    isEditing={isEditingFrequent}
                                    wiggleViewport={wiggleViewport}
                                    itemDimension={gridItemDimension}
                                    spacing={gridSpacing}
                                    maxItemsPerRow={gridMaxItemsPerRow}
                                    fontSize={fontSize}
                                    featureLabelLineHeight={featureLabelLineHeight}
                                    featureLabelHeight={featureLabelHeight}
                                    isTc={isTc}
                                    onPressItem={handleFeaturePress}
                                    onLongPressItem={handleFeatureLongPress}
                                    onRemoveItem={handleRemoveFrequent}
                                    onReorder={handleReorderFrequent}
                                    onDragActiveChange={setIsDraggingFrequent}
                                />
                            </View>
                        </View>
                    </ServiceBeach>
                ) : !isSearching ? (
                    <ServiceBeach color={coast.beach} />
                ) : null}

                {/* 超寬屏內容居中封頂，分類區塊再按尺寸等級分成 1／2／3 欄 */}
                <View
                    style={{
                        width: '100%',
                        maxWidth: WIDE_CONTENT_MAX_WIDTH,
                        alignSelf: 'center',
                        paddingHorizontal: cardHorizontalMargin,
                    }}>
                    {isSearching && matchedCalendarEvents.length > 0 ? (
                        <View
                            style={{
                                width: '100%',
                                backgroundColor: featuresScreen.cardBg,
                                borderRadius: scale(14),
                                marginTop: verticalScale(2),
                                marginBottom: verticalScale(10),
                                paddingTop: verticalScale(12),
                                paddingBottom: verticalScale(6),
                                paddingHorizontal: cardHorizontalPadding,
                            }}>
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    fontSize: verticalScale(11.5),
                                    color: black.third,
                                    fontWeight: '500',
                                    paddingHorizontal: scale(10),
                                    paddingBottom: verticalScale(4),
                                }}>
                                {t('校曆直達')}
                            </Text>
                            {matchedCalendarEvents.map((event, index) => {
                                const primaryTitle = isTc
                                    ? (event.summary_cn || event.summary)
                                    : event.summary;
                                const secondaryTitle = isTc
                                    ? event.summary
                                    : event.summary_cn;
                                const dateRangeText = formatEventDateRange(event.startKey, event.endKey, isTc);
                                const subtitleText = secondaryTitle && secondaryTitle !== primaryTitle
                                    ? `${dateRangeText} · ${secondaryTitle}`
                                    : dateRangeText;
                                return (
                                    <View key={event.id}>
                                        {index > 0 ? (
                                            <View
                                                style={{
                                                    height: StyleSheet.hairlineWidth,
                                                    backgroundColor: featuresScreen.divider,
                                                    marginHorizontal: scale(10),
                                                }}
                                            />
                                        ) : null}
                                        <ScalePressable
                                            accessibilityRole="button"
                                            accessibilityLabel={`${primaryTitle} ${subtitleText}`}
                                            onPress={() => handleJumpToCalendarEvent(event)}
                                            style={{
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                gap: scale(10),
                                                paddingHorizontal: scale(10),
                                                paddingVertical: verticalScale(10),
                                            }}>
                                            <View style={{ width: scale(14), alignItems: 'center', justifyContent: 'center' }}>
                                                {event.mark === 'beacon' ? (
                                                    <LighthouseBeaconIcon
                                                        size={scale(12)}
                                                        color={coastCalendar.beacon}
                                                        coreColor={trueWhite}
                                                    />
                                                ) : (
                                                    <View
                                                        style={{
                                                            width: scale(3.5),
                                                            height: verticalScale(20),
                                                            borderRadius: scale(2),
                                                            backgroundColor: getEventAccentColor(event),
                                                        }}
                                                    />
                                                )}
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text
                                                    numberOfLines={1}
                                                    style={{
                                                        ...uiStyle.defaultText,
                                                        fontSize: verticalScale(13),
                                                        fontWeight: '600',
                                                        color: black.main,
                                                    }}>
                                                    <SearchMatch text={primaryTitle} query={searchQuery} />
                                                </Text>
                                                <Text
                                                    numberOfLines={1}
                                                    style={{
                                                        ...uiStyle.defaultText,
                                                        fontSize: verticalScale(11),
                                                        color: black.third,
                                                        marginTop: verticalScale(2),
                                                    }}>
                                                    <SearchMatch text={subtitleText} query={searchQuery} />
                                                </Text>
                                            </View>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: scale(4) }}>
                                                <View
                                                    style={{
                                                        backgroundColor: theme.tonal.primary15,
                                                        borderRadius: scale(8),
                                                        paddingHorizontal: scale(7),
                                                        paddingVertical: verticalScale(2),
                                                    }}>
                                                    <Text
                                                        style={{
                                                            ...uiStyle.defaultText,
                                                            fontSize: verticalScale(10.5),
                                                            fontWeight: '600',
                                                            color: accentForeground,
                                                        }}>
                                                        {t('直達')}
                                                    </Text>
                                                </View>
                                                <CaretRight size={scale(13)} color={black.third} weight="bold" />
                                            </View>
                                        </ScalePressable>
                                    </View>
                                );
                            })}
                        </View>
                    ) : null}

                    {isSearching && totalMatchCount === 0 ? (
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                textAlign: 'center',
                                color: black.third,
                                fontSize: verticalScale(13),
                                paddingVertical: verticalScale(36),
                            }}>
                            {t('沒有找到相關服務或校曆')}
                        </Text>
                    ) : null}

                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'flex-start',
                        columnGap: cardColumnCount > 1 ? scale(12) : 0,
                    }}>
                    {sectionColumns.map((blocks, columnIndex) => (
                        <View key={columnIndex} style={{ flex: 1 }}>
                            {blocks.map((block, index) =>
                                renderSectionBlock(block, index),
                            )}
                        </View>
                    ))}
                </View>
                {dateGroups.length > 0 ? (
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={() => dateGroups.length === 1 ? openDateDetail(dateGroups[0]) : openDates(searchQuery)}
                        style={[featuresPageStyles.dateResult, {
                            backgroundColor: featuresScreen.cardBg,
                            marginTop: sectionBlocks.length > 0 ? verticalScale(10) : 0,
                        }]}>
                        <PhosphorFeatureIcon weight="regular" name="calendar" size={scale(19)} color={accentForeground} />
                        <View style={{ flex: 1 }}>
                            <Text style={[uiStyle.defaultText, { color: black.main, fontSize: scale(14), fontWeight: '600' }]}>
                                {dateGroups.length === 1 ? <SearchMatch text={dateGroups[0].title[isTc ? 'zh' : 'en']} query={searchQuery} title={dateGroups[0].title} />
                                    : t('搜尋到 {{total}} 項重要日期', { ns: 'features', total: dateGroups.length })}
                            </Text>
                            <Text numberOfLines={dateGroups.length === 1 ? undefined : 1} style={[uiStyle.defaultText, { color: black.second, fontSize: scale(12) }]}>
                                {dateGroups.length === 1 ? <SearchMatch text={datePreview(dateGroups[0], isTc)} query={searchQuery} />
                                    : dateGroups.map((group, index) => (
                                        <React.Fragment key={group.title.en}>
                                            {index > 0 ? (isTc ? '、' : ', ') : null}
                                            <SearchMatch text={group.title[isTc ? 'zh' : 'en']} query={searchQuery} title={group.title} />
                                        </React.Fragment>
                                    ))}
                            </Text>
                        </View>
                        <CaretRight size={scale(14)} color={black.third} />
                    </ScalePressable>
                ) : null}
                <View
                    style={{
                        marginHorizontal: scale(20),
                        marginVertical: scale(10),
                    }}
                />
                </View>
            </Animated.ScrollView>
            </GestureDetector>

            <View
                pointerEvents={datesOpen ? 'none' : 'box-none'}
                accessibilityElementsHidden={datesOpen}
                importantForAccessibility={datesOpen ? 'no-hide-descendants' : 'auto'}
                style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                }}>
                {useNativeLiquidGlassHeader ? null : (
                    <TopScrollEdgeBackdrop
                        headerHeight={totalSearchHeaderHeight}
                        fadeHeight={SCROLL_EDGE_FADE_HEIGHT}
                        scrollY={scrollY}
                        backgroundColor={featuresScreen.bg_color}
                    />
                )}
                <View
                    pointerEvents="box-none"
                    style={{ paddingTop: topChromeHeight, zIndex: 2 }}>
                    <View pointerEvents="box-none" onLayout={handleSearchHeaderLayout}>
                        <FeatureSearchBar
                            inputRef={searchInputRef}
                            query={searchQuery}
                            onChangeQuery={handleChangeSearchQuery}
                            onWebSearch={handleWebSearch}
                            hasQuery={isSearching}
                            matchCount={totalMatchCount}
                            liquidGlass={useNativeLiquidGlassHeader}
                            nightSky={!!coast.moon && !isSearching}
                        />
                    </View>
                </View>
            </View>

            {datesOpen ? (
                <InfoSearchOverlay topHeaderHeight={topChromeHeight}>
                    <FeatureSearchBar
                        inputRef={datesInputRef}
                        datesOpen
                        query={datesQuery}
                        onChangeQuery={value => {
                            setDatesQuery(value);
                            datesListRef.current?.scrollToOffset({ offset: 0, animated: false });
                        }}
                        liquidGlass={useNativeLiquidGlassHeader}
                    />
                    <DateTerms data={dates} filter={termFilter} onChange={value => {
                        setTermFilter(value);
                        datesListRef.current?.scrollToOffset({ offset: 0, animated: false });
                    }} />
                    <ImportantDates
                        listRef={datesListRef}
                        bottomInset={listBottomPad}
                        data={dates}
                        groups={overviewGroups}
                        query={datesQuery}
                        termFilter={termFilter}
                        onOpenDetail={openDateDetail}
                    />
                </InfoSearchOverlay>
            ) : null}

            <DateDetailSheet
                group={dateDetail}
                academicYear={dates.academicYear}
                onClose={() => setDateDetail(null)}
                onJump={handleJumpToCalendarEvent}
                onViewAll={!datesOpen || datesQuery || termFilter ? () => openDates() : null}
            />

            <CustomBottomSheet
                ref={bottomSheetRef}
                page={'features'}
                setHasOpenFalse={() => setBottomSheetInfo(null)}
                // 同 courseSim：sheet 延伸至螢幕底部，避免 Tab 上方露出 bg_color
                bottomInset={0}
                topCornerRadius={scale(26)}
                handleIndicatorStyle={{
                    width: scale(34),
                    height: verticalScale(3.5),
                }}
                snapPoints={FEATURE_SHEET_SNAP_POINTS}>
                {renderBottomSheet()}
            </CustomBottomSheet>
        </View>
    );
}

const FeaturesNativeTitle = ({ title, color }) => (
    <Text
        numberOfLines={1}
        style={{
            ...uiStyle.defaultText,
            fontSize: verticalScale(17),
            fontWeight: '600',
            color,
        }}>
        {title}
    </Text>
);

const FeaturesNativeEditButton = ({
    isEditingFrequent,
    label,
    themeColor,
    trueWhite,
    iconColor,
    onPress,
    onPressIn,
}) => (
    <ScalePressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        onPressIn={onPressIn}
        onPress={onPress}>
        <View
            style={[
                featuresNativeHeaderStyles.iconButton,
                isEditingFrequent && {
                    backgroundColor: themeColor,
                },
            ]}>
            {isEditingFrequent ? (
                <Check size={scale(17)} color={trueWhite} weight="bold" />
            ) : (
                <SlidersHorizontal
                    size={scale(17)}
                    color={iconColor}
                    weight="duotone"
                />
            )}
        </View>
    </ScalePressable>
);

export default function Index() {
    const { theme } = useTheme();
    const {
        trueWhite,
        black,
        themeColor,
        featuresScreen,
    } = theme;
    const { coast, progress } = useSummerCoast();
    const { t } = useTranslation(['common', 'features']);
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const useNativeHeader = isLiquidGlassSupported;
    const useNativeLiquidGlassHeader =
        useNativeHeader && isLiquidGlassSupported;
    const nativeHeaderHeight = useContext(HeaderHeightContext) ?? 0;
    const [isEditingFrequent, setIsEditingFrequent] = useState(false);
    const [datesOpen, setDatesOpen] = useState(false);
    const pageTitle = datesOpen ? t('重要日期', { ns: 'features' }) : t('服務');
    const closeDates = useCallback(() => {
        trigger('tap');
        setDatesOpen(false);
        return true;
    }, []);
    useFocusEffect(useCallback(() => {
        if (datesOpen && Platform.OS === 'android') {
            const subscription = BackHandler.addEventListener('hardwareBackPress', closeDates);
            return () => subscription.remove();
        }
    }, [closeDates, datesOpen]));
    const renderDatesBack = useCallback(() => (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={t('返回服務頁', { ns: 'features' })}
            hitSlop={8}
            onPress={closeDates}>
            <View style={featuresNativeHeaderStyles.iconButton}>
                <PhosphorFeatureIcon weight="regular" name="caret-left" size={scale(22)} color={black.main} />
            </View>
        </ScalePressable>
    ), [black.main, closeDates, t]);
    const coastHeaderTint = useSharedValue(1);
    const [skyVisible, setSkyVisible] = useState(true);
    useAnimatedReaction(
        () => coastHeaderTint.get() >= 0.5,
        (visible, previous) => {
            if (visible !== previous) {
                scheduleOnRN(setSkyVisible, visible);
            }
        },
    );
    const nightHeader = !!coast.moon && skyVisible && !datesOpen;
    const titleColor = nightHeader ? trueWhite : black.main;
    const editIconColor = nightHeader && !useNativeHeader ? trueWhite : black.second;
    const lightStatusBar = nightHeader || !theme.isLight;
    // 自訂頂欄的狀態列由外層 Tabbar 所在的 Native Stack 控制。
    useFocusEffect(useCallback(() => {
        if (useNativeHeader || Platform.OS === 'web' || !nightHeader || !theme.isLight) {
            return;
        }
        const stack = navigation.getParent();
        stack?.setOptions({ statusBarStyle: 'light' });
        return () => stack?.setOptions({ statusBarStyle: 'dark' });
    }, [navigation, nightHeader, theme.isLight, useNativeHeader]));
    const [topBarRowHeight, setTopBarRowHeight] = useState(
        SEGMENTED_TOP_TAB_BAR_HEIGHT,
    );
    const handleTopBarLayout = useCallback(event => {
        const nextHeight = event.nativeEvent.layout.height;
        setTopBarRowHeight(current =>
            Math.abs(current - nextHeight) > 0.5 ? nextHeight : current,
        );
    }, []);
    const handleToggleEditFrequentPressIn = useCallback(() => {
        trigger('selection');
    }, []);
    const handleToggleEditFrequent = useCallback(() => {
        setIsEditingFrequent(current => !current);
    }, []);
    const topChromeHeight = useNativeHeader
        ? nativeHeaderHeight || insets.top + SEGMENTED_TOP_TAB_BAR_HEIGHT
        : insets.top + topBarRowHeight;

    const coastTopBg = coast.sky;
    const coastHeaderStyle = useAnimatedStyle(() => ({ opacity: datesOpen ? 0 : coastHeaderTint.get() }));
    const renderCoastHeaderBackground = useCallback(() => (
        <Animated.View
            pointerEvents="none"
            style={[
                StyleSheet.absoluteFill,
                { height: topChromeHeight, backgroundColor: coastTopBg },
                coastHeaderStyle,
            ]}
        />
    ), [coastHeaderStyle, coastTopBg, topChromeHeight]);

    useLayoutEffect(() => {
        if (!useNativeHeader) {
            return;
        }
        const editLabel = isEditingFrequent
            ? t('完成', { ns: 'features' })
            : t('調整', { ns: 'features' });
        navigation.setOptions({
            headerShown: true,
            statusBarStyle: lightStatusBar ? 'light' : 'dark',
            headerTransparent: true,
            headerBackground: renderCoastHeaderBackground,
            headerStyle: {
                backgroundColor: 'transparent',
                elevation: 0,
            },
            contentStyle: { backgroundColor: featuresScreen.bg_color },
            headerTitle: () => (
                <FeaturesNativeTitle title={pageTitle} color={titleColor} />
            ),
            headerLeft: datesOpen ? renderDatesBack : undefined,
            headerRight: () => datesOpen ? null : (
                <FeaturesNativeEditButton
                    isEditingFrequent={isEditingFrequent}
                    label={editLabel}
                    themeColor={themeColor}
                    trueWhite={trueWhite}
                    iconColor={editIconColor}
                    onPressIn={handleToggleEditFrequentPressIn}
                    onPress={handleToggleEditFrequent}
                />
            ),
        });
    }, [
        titleColor,
        editIconColor,
        lightStatusBar,
        featuresScreen.bg_color,
        handleToggleEditFrequent,
        handleToggleEditFrequentPressIn,
        isEditingFrequent,
        navigation,
        renderCoastHeaderBackground,
        datesOpen,
        pageTitle,
        renderDatesBack,
        t,
        themeColor,
        trueWhite,
        useNativeHeader,
    ]);
    // Android 及舊版 iOS 沿用相同的標題及返回操作。
    const renderTopBar = useCallback(
        () => {
            if (useNativeHeader) {
                return null;
            }

            return (
                <View
                    pointerEvents="box-none"
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        zIndex: 10,
                        paddingTop: insets.top,
                    }}>
                    <View
                        pointerEvents="box-none"
                        onLayout={handleTopBarLayout}
                        style={{
                            width: '100%',
                            minHeight: SEGMENTED_TOP_TAB_BAR_HEIGHT,
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: verticalScale(17),
                                fontWeight: '600',
                                color: titleColor,
                            }}>
                            {pageTitle}
                        </Text>
                        {datesOpen ? (
                            <View style={{ position: 'absolute', left: scale(12) }}>{renderDatesBack()}</View>
                        ) : <View
                            pointerEvents="box-none"
                            style={{
                                position: 'absolute',
                                top: 0,
                                right: scale(12),
                                bottom: 0,
                                justifyContent: 'center',
                            }}>
                                <ScalePressable
                                    accessibilityRole="button"
                                    accessibilityLabel={
                                        isEditingFrequent
                                            ? t('完成', { ns: 'features' })
                                            : t('調整', { ns: 'features' })
                                    }
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    onPressIn={handleToggleEditFrequentPressIn}
                                    onPress={handleToggleEditFrequent}>
                                    <View
                                        style={[
                                            {
                                                width: SEGMENTED_TAB_CONTROL_HEIGHT,
                                                height: SEGMENTED_TAB_CONTROL_HEIGHT,
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                            },
                                            isEditingFrequent && {
                                                borderRadius: scale(999),
                                                backgroundColor: themeColor,
                                                overflow: 'hidden',
                                            },
                                        ]}>
                                        {isEditingFrequent ? (
                                            <Check
                                                size={scale(17)}
                                                color={trueWhite}
                                                weight="bold"
                                            />
                                        ) : (
                                            <SlidersHorizontal
                                                size={scale(17)}
                                                color={editIconColor}
                                                weight="duotone"
                                            />
                                        )}
                                    </View>
                                </ScalePressable>
                            </View>}
                    </View>
                </View>
            );
        },
        [
            datesOpen,
            pageTitle,
            renderDatesBack,
            titleColor,
            editIconColor,
            handleToggleEditFrequent,
            handleToggleEditFrequentPressIn,
            handleTopBarLayout,
            insets.top,
            isEditingFrequent,
            t,
            themeColor,
            trueWhite,
            useNativeHeader,
        ],
    );

    return (
        <View style={{ flex: 1, backgroundColor: featuresScreen.bg_color }}>
            <FeaturesChromeProvider
                topChromeHeight={topChromeHeight}
                useNativeLiquidGlassHeader={useNativeLiquidGlassHeader}
                isEditingFrequent={isEditingFrequent}
                setIsEditingFrequent={setIsEditingFrequent}
                coastHeaderTint={coastHeaderTint}>
                <FeatureListPage navigation={navigation} datesOpen={datesOpen} setDatesOpen={setDatesOpen} coast={coast} progress={progress} />
                {renderTopBar()}
            </FeaturesChromeProvider>
        </View>
    );
}

const featuresNativeHeaderStyles = StyleSheet.create({
    iconButton: {
        width: scale(32),
        height: scale(32),
        borderRadius: scale(16),
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
});

const featuresPageStyles = StyleSheet.create({
    dateResult: { flexDirection: 'row', alignItems: 'center', gap: scale(10), padding: scale(14), borderRadius: scale(14) },
    hiddenCoast: {
        display: 'none',
    },
});

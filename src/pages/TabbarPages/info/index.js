import React, {
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Animated,
    BackHandler,
    DeviceEventEmitter,
    StyleSheet,
    View,
} from 'react-native';
import PagerView from 'react-native-pager-view';
import { getDefaultHeaderHeight, HeaderHeightContext } from '@react-navigation/elements';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import { scale, verticalScale } from 'react-native-size-matters';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import NativeHeaderSegmentControl from '../../../components/NativeHeaderSegmentControl';
import ScrollToTopButton from '../../../components/ScrollToTopButton';
import SegmentedTabControl, {
    SEGMENTED_TAB_CONTROL_HEIGHT,
} from '../../../components/SegmentedTabControl';
import { SEARCH_FIELD_MIN_HEIGHT } from '../../../components/searchFieldStyles';
import { useTheme } from '../../../components/ThemeContext';
import { logScreenViewToFirebase, logToFirebase } from '../../../utils/firebaseAnalytics';
import { CAMPUS_DIGEST_EVENT_NAME, hasPendingDigest, isCampusDigestEnabled } from '../../../utils/campusDigest';
import { useForeground } from '../../../utils/useForeground';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { INFO_SUBTAB_SCREEN_NAMES } from '../../../utils/navigationAnalytics';
import { trigger } from '../../../utils/trigger';
import { TOP_TAB_STRIP_MAX_WIDTH } from '../../../utils/windowSizeClass';

import InfoSearchOverlay from './components/InfoSearchOverlay';
import InfoSharedSearchBar from './components/InfoSharedSearchBar';
import ClubPage from './ClubPage';
import SearchScreen from './home/search/SearchScreen';
import HomePage from './home/index';

import { useAppReducedMotion } from '../../../contexts/ReducedMotionContext';
import CampusTimelinePage from './CampusTimelinePage';

const TAB_KEYS = ['club', 'home', 'campus'];
const INITIAL_TAB_INDEX = 1; // 預設進入「推薦」
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

// 原生搜尋列尚未回報高度時，先在導覽列下預留 stacked 搜尋列空間。
const NATIVE_STACKED_SEARCH_FALLBACK_HEIGHT = 60;
const SEGMENT_BAR_PADDING_TOP = verticalScale(6);
const DEFAULT_ANDROID_SEGMENT_BAR_HEIGHT =
    SEGMENTED_TAB_CONTROL_HEIGHT + SEGMENT_BAR_PADDING_TOP;
const DEFAULT_ANDROID_SEARCH_BAR_HEIGHT = SEARCH_FIELD_MIN_HEIGHT + verticalScale(12);

const InfoNativeSegmentTitle = ({
    values,
    options,
    selectedIndex,
    position,
    onSelect,
}) => (
    <NativeHeaderSegmentControl
        values={values}
        options={options}
        selectedIndex={selectedIndex}
        position={position}
        onChange={onSelect}
        compact
    />
);

export default function NewsScreen() {
    const { theme } = useTheme();
    const { bg_color, black, themeColor } = theme;
    const { t } = useTranslation(['common', 'club', 'features']);
    const navigation = useNavigation();
    const isFocused = useIsFocused();
    const foreground = useForeground(isFocused);
    const [digestVersion, setDigestVersion] = useState(0);
    const insets = useSafeAreaInsets();
    const frame = useSafeAreaFrame();

    const useNativeHeader = isLiquidGlassSupported;
    const useNativeLiquidGlassHeader = useNativeHeader && isLiquidGlassSupported;
    const nativeHeaderHeight = useContext(HeaderHeightContext) ?? 0;

    const pagerRef = useRef(null);
    const nativeSearchBarRef = useRef(null);
    const restoreNativeSearchQueryRef = useRef(false);
    const androidSearchBarRef = useRef(null);
    const homePageRef = useRef(null);
    const campusPageRef = useRef(null);

    const pageIndexRef = useRef(INITIAL_TAB_INDEX);
    const activeTabKeyRef = useRef(TAB_KEYS[INITIAL_TAB_INDEX]);
    const homeSubmitRef = useRef(null);
    const homeSearchActiveRef = useRef(false);
    const [homeSearching, setHomeSearching] = useState(false);

    const pageScrollPosition = useRef(new Animated.Value(INITIAL_TAB_INDEX)).current;
    const pageScrollOffset = useRef(new Animated.Value(0)).current;

    const reduced = useAppReducedMotion();
    const [campusCollapsed, setCampusCollapsed] = useState(false);
    const [campusAway, setCampusAway] = useState(false);
    const [resultsAway, setResultsAway] = useState(false);
    const searchVisibility = useRef(new Animated.Value(1)).current;
    const [searchHeight, setSearchHeight] = useState(DEFAULT_ANDROID_SEARCH_BAR_HEIGHT);
    const [campusSearching, setCampusSearching] = useState(false);
    const [pageIndex, setPageIndex] = useState(INITIAL_TAB_INDEX);
    const [viewport, setViewport] = useState(null);
    const [androidChromeHeight, setAndroidChromeHeight] = useState(
        insets.top + DEFAULT_ANDROID_SEGMENT_BAR_HEIGHT + DEFAULT_ANDROID_SEARCH_BAR_HEIGHT,
    );
    // 延遲掛載未造訪分頁，避免進資訊頁就同時發起組織與 Open Data 請求
    const [mountedPages, setMountedPages] = useState({
        0: false,
        1: true,
        2: false,
    });
    // 按分頁各自保存搜尋關鍵字，切分頁不遺失且僅通知對應子頁重渲染
    const [searchQueries, setSearchQueries] = useState({
        home: '',
        club: '',
        campus: '',
    });
    const searchQueriesRef = useRef(searchQueries);

    const activeTabKey = TAB_KEYS[pageIndex] ?? 'home';

    useEffect(() => {
        if (!isFocused) {
            return;
        }
        const screenName = INFO_SUBTAB_SCREEN_NAMES[activeTabKey];
        if (screenName) {
            logScreenViewToFirebase(screenName);
        }
    }, [activeTabKey, isFocused]);
    const searchingCampus = campusSearching || !!searchQueries.campus;
    const hideCampusSearch = activeTabKey === 'campus' && campusCollapsed && !searchingCampus;
    useEffect(() => {
        if (useNativeHeader) {return;}
        const animation = Animated.timing(searchVisibility, {
            toValue: hideCampusSearch ? 0 : 1,
            duration: reduced || activeTabKey !== 'campus' ? 0 : 180,
            useNativeDriver: true,
        });
        animation.start();
        return () => animation.stop();
    }, [activeTabKey, hideCampusSearch, reduced, searchVisibility, useNativeHeader]);
    const chromeTranslateY = useMemo(() => searchVisibility.interpolate({
        inputRange: [0, 1], outputRange: [-searchHeight, 0],
    }), [searchVisibility, searchHeight]);

    const headerTransparent = useNativeLiquidGlassHeader || activeTabKey === 'home';
    const nativeToolbarEstimate = getDefaultHeaderHeight(frame, false, insets.top);
    const nativeStackedHeight = nativeHeaderHeight > nativeToolbarEstimate
        ? nativeHeaderHeight
        : nativeToolbarEstimate + NATIVE_STACKED_SEARCH_FALLBACK_HEIGHT;

    const segmentOptions = useMemo(
        () => [
            { key: 'club', label: t('TOPTAB_CLUB') },
            { key: 'home', label: t('TOPTAB_MAIN') },
            { key: 'campus', label: t('校園') },
        ],
        [t],
    );
    const segmentValues = useMemo(
        () => segmentOptions.map(option => option.label),
        [segmentOptions],
    );

    const activeSearchPlaceholder = useMemo(() => {
        switch (activeTabKey) {
            case 'club':
                return t('club:SEARCH_PLACEHOLDER');
            case 'campus':
                return t('搜索校園資訊');
            case 'home':
            default:
                return `${t('搜索', { ns: 'common' })}: ${t('活動、帖子、校園服務…', { ns: 'features' })}`;
        }
    }, [activeTabKey, t]);

    const tabPosition = useMemo(
        () => Animated.add(pageScrollPosition, pageScrollOffset),
        [pageScrollOffset, pageScrollPosition],
    );

    const onPageScroll = useMemo(
        () =>
            Animated.event(
                [
                    {
                        nativeEvent: {
                            offset: pageScrollOffset,
                            position: pageScrollPosition,
                        },
                    },
                ],
                { useNativeDriver: true },
            ),
        [pageScrollOffset, pageScrollPosition],
    );

    const updateTabQuery = useCallback((tabKey, text) => {
        if (searchQueriesRef.current[tabKey] === text) {
            return;
        }
        searchQueriesRef.current = {
            ...searchQueriesRef.current,
            [tabKey]: text,
        };
        setSearchQueries(prev => (
            prev[tabKey] === text ? prev : { ...prev, [tabKey]: text }
        ));
    }, []);

    // 保持原生搜尋列的回調穩定，避免開關搜尋時重新設定導覽列。
    const handleSearchFocus = useCallback(() => {
        if (activeTabKeyRef.current === 'campus') {setCampusSearching(true);}
        if (activeTabKeyRef.current === 'home' && !homeSearchActiveRef.current) {
            homeSearchActiveRef.current = true;
            setHomeSearching(true);
            logToFirebase('funcUse', { funcName: 'home_search_entry' });
        }
        trigger();
    }, []);

    const handleSearchChangeText = useCallback(text => {
        updateTabQuery(activeTabKeyRef.current, text);
    }, [updateTabQuery]);

    const handleNativeSearchChangeText = useCallback(event => {
        handleSearchChangeText(event?.nativeEvent?.text ?? '');
    }, [handleSearchChangeText]);

    const handleSearchCancel = useCallback(() => {
        const tabKey = activeTabKeyRef.current;
        if (tabKey === 'home') {
            homeSearchActiveRef.current = false;
            setHomeSearching(false);
        }
        if (tabKey === 'campus') {setCampusSearching(false);}
        updateTabQuery(tabKey, '');
    }, [updateTabQuery]);

    const selectSearchQuery = useCallback(text => {
        updateTabQuery(activeTabKeyRef.current, text);
        nativeSearchBarRef.current?.setText(text);
        (nativeSearchBarRef.current ?? androidSearchBarRef.current)?.focus();
    }, [updateTabQuery]);

    const submitSearch = useCallback(() => {
        if (activeTabKeyRef.current === 'campus') {
            campusPageRef.current?.submitSearch(searchQueriesRef.current.campus);
        } else if (activeTabKeyRef.current === 'home') {
            homeSubmitRef.current?.();
        }
    }, []);

    useFocusEffect(useCallback(() => {
        if (!homeSearching) {return;}
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            androidSearchBarRef.current?.blur();
            handleSearchCancel();
            return true;
        });
        return () => subscription.remove();
    }, [handleSearchCancel, homeSearching]));

    const attachNativeSearchBar = useCallback(searchBar => {
        nativeSearchBarRef.current = searchBar;
        if (searchBar && restoreNativeSearchQueryRef.current) {
            restoreNativeSearchQueryRef.current = false;
            searchBar.setText(searchQueriesRef.current[activeTabKeyRef.current] ?? '');
        }
    }, []);

    const syncSearchBarForTab = useCallback(nextKey => {
        if (activeTabKeyRef.current === 'home' && nextKey !== 'home') {
            homeSearchActiveRef.current = false;
            setHomeSearching(false);
            updateTabQuery('home', '');
        }
        if (activeTabKeyRef.current === 'campus' && nextKey !== 'campus') {
            setCampusSearching(false);
            updateTabQuery('campus', '');
        }
        activeTabKeyRef.current = nextKey;
        if (useNativeHeader) {
            const searchBar = nativeSearchBarRef.current;
            restoreNativeSearchQueryRef.current = nextKey !== 'home' && !searchBar;
            if (nextKey === 'home') {
                searchBar?.cancelSearch();
            } else {
                searchBar?.blur();
                searchBar?.setText(searchQueriesRef.current[nextKey] ?? '');
            }
            return;
        }
        androidSearchBarRef.current?.blur();
    }, [updateTabQuery, useNativeHeader]);

    const ensureMounted = useCallback(index => {
        setMountedPages(prev => (
            prev[index] ? prev : { ...prev, [index]: true }
        ));
    }, []);

    const onSegmentPress = useCallback(index => {
        const nextKey = TAB_KEYS[index];
        if (!nextKey) {
            return;
        }
        if (pageIndexRef.current === index) {
            return;
        }
        ensureMounted(index);
        pageIndexRef.current = index;
        syncSearchBarForTab(nextKey);
        setPageIndex(index);
        pagerRef.current?.setPage(index);
    }, [ensureMounted, syncSearchBarForTab]);

    // 推送點擊進資訊頁時選中推薦分頁，待 EventPage 取走暫存 keys
    useEffect(() => {
        if (!foreground || !isCampusDigestEnabled()) {
            return undefined;
        }
        if (hasPendingDigest()) {
            onSegmentPress(1);
        }
        const subscription = DeviceEventEmitter.addListener(
            CAMPUS_DIGEST_EVENT_NAME,
            () => {
                onSegmentPress(1);
                setDigestVersion(version => version + 1);
            },
        );
        return () => {
            subscription.remove();
        };
    }, [foreground, onSegmentPress]);

    useLayoutEffect(() => {
        if (!useNativeHeader) {
            return;
        }
        navigation.setOptions({
            headerShown: true,
            headerTitle: () => (
                <InfoNativeSegmentTitle
                    values={segmentValues}
                    options={segmentOptions}
                    selectedIndex={pageIndex}
                    position={tabPosition}
                    onSelect={onSegmentPress}
                />
            ),
            headerTransparent,
            headerStyle: { backgroundColor: headerTransparent ? 'transparent' : bg_color },
            headerRight: undefined,
            contentStyle: { backgroundColor: bg_color },
            headerSearchBarOptions: hideCampusSearch ? undefined : {
                ref: attachNativeSearchBar,
                placeholder: activeSearchPlaceholder,
                hideWhenScrolling: false,
                hideNavigationBar: false,
                obscureBackground: false,
                placement: 'stacked',
                allowToolbarIntegration: false,
                tintColor: themeColor,
                textColor: black.main,
                hintTextColor: black.third,
                onFocus: handleSearchFocus,
                onChangeText: handleNativeSearchChangeText,
                onCancelButtonPress: handleSearchCancel,
                onSearchButtonPress: submitSearch,
            },
        });
    }, [
        activeSearchPlaceholder,
        activeTabKey,
        attachNativeSearchBar,
        bg_color,
        black.main,
        black.third,
        handleSearchCancel,
        submitSearch,
        handleNativeSearchChangeText,
        handleSearchFocus,
        headerTransparent,
        hideCampusSearch,
        navigation,
        onSegmentPress,
        pageIndex,
        segmentOptions,
        segmentValues,
        tabPosition,
        themeColor,
        useNativeHeader,
    ]);

    const onPageSelected = useCallback(event => {
        const next = event.nativeEvent.position;
        const nextKey = TAB_KEYS[next];
        if (!nextKey) {
            return;
        }
        ensureMounted(next);
        if (pageIndexRef.current !== next) {
            pageIndexRef.current = next;
            syncSearchBarForTab(nextKey);
            setPageIndex(next);
        }
    }, [ensureMounted, syncSearchBarForTab]);

    const handleAndroidChromeLayout = useCallback(event => {
        const nextHeight = Math.ceil(event.nativeEvent.layout.height);
        if (nextHeight <= 0) {
            return;
        }
        setAndroidChromeHeight(current => (current === nextHeight ? current : nextHeight));
    }, []);

    const onScrollToTopPress = useCallback(() => {
        if (activeTabKeyRef.current === 'home') {
            homePageRef.current?.scrollToTop();
        } else if (activeTabKeyRef.current === 'campus') {
            campusPageRef.current?.scrollToTop();
        }
    }, []);

    const listTopChromeHeight = useNativeHeader ? nativeStackedHeight : androidChromeHeight;

    const showSharedScrollTop = activeTabKey === 'campus'
        ? (searchingCampus ? !!searchQueries.campus?.trim() && resultsAway : campusAway)
        : activeTabKey === 'home' && !homeSearching;

    return (
        <View
            onLayout={event => setViewport(event.nativeEvent.layout)}
            style={[styles.container, { backgroundColor: bg_color }]}>
            {useNativeHeader ? null : (
                <View
                    pointerEvents="box-none"
                    onLayout={handleAndroidChromeLayout}
                    style={[
                        styles.androidTopChrome,
                        {
                            paddingTop: insets.top,
                            paddingLeft: Math.max(scale(12), insets.left),
                            paddingRight: Math.max(scale(12), insets.right),
                        },
                    ]}>
                    <View style={styles.androidChromeInner} pointerEvents="box-none">
                        <View style={styles.androidSegmentWrap}>
                            <SegmentedTabControl
                                options={segmentOptions}
                                selectedIndex={pageIndex}
                                position={tabPosition}
                                onChange={onSegmentPress}
                                fullWidth
                            />
                        </View>
                        <Animated.View
                            onLayout={event => setSearchHeight(event.nativeEvent.layout.height)}
                            pointerEvents={hideCampusSearch ? 'none' : 'auto'}
                            accessibilityElementsHidden={hideCampusSearch}
                            importantForAccessibility={hideCampusSearch ? 'no-hide-descendants' : 'auto'}
                            style={{ opacity: searchVisibility, transform: [{ translateY: Animated.multiply(chromeTranslateY, 0.3) }] }}>
                            <InfoSharedSearchBar
                                active={foreground}
                                ref={androidSearchBarRef}
                                rotatePlaceholder={activeTabKey === 'home' && !homeSearching}
                                value={searchQueries[activeTabKey] ?? ''}
                                onSubmitEditing={activeTabKey === 'home' || activeTabKey === 'campus' ? submitSearch : undefined}
                                onChangeText={handleSearchChangeText}
                                onFocus={handleSearchFocus}
                                onCancel={handleSearchCancel}
                                placeholder={activeSearchPlaceholder}
                                cancelLabel={t('取消', { ns: 'common' })}
                                clearAccessibilityLabel={t('清除搜尋', { ns: 'common' })}
                            />
                        </Animated.View>
                    </View>
                </View>
            )}

            <AnimatedPagerView
                ref={pagerRef}
                style={styles.pager}
                initialPage={INITIAL_TAB_INDEX}
                onPageScroll={onPageScroll}
                onPageSelected={onPageSelected}
                overdrag
                offscreenPageLimit={1}>
                <View key="club" style={styles.page} collapsable={false}>
                    {mountedPages[0] ? (
                        <ClubPage
                            active={foreground && activeTabKey === 'club'}
                            topChromeHeight={listTopChromeHeight}
                            useNativeLiquidGlassHeader={useNativeLiquidGlassHeader}
                            searchQuery={searchQueries.club}
                        />
                    ) : null}
                </View>
                <View key="home" style={styles.page} collapsable={false}>
                    {mountedPages[1] ? (
                        <View style={styles.page} collapsable={false} pointerEvents={homeSearching ? 'none' : 'auto'}
                            accessibilityElementsHidden={homeSearching}
                            importantForAccessibility={homeSearching ? 'no-hide-descendants' : 'auto'}>
                            <HomePage
                                active={foreground && activeTabKey === 'home' && !homeSearching}
                                focused={isFocused && activeTabKey === 'home' && !homeSearching}
                                digestVersion={digestVersion}
                                ref={homePageRef}
                                navigation={navigation}
                                topChromeHeight={listTopChromeHeight}
                                useNativeLiquidGlassHeader={useNativeLiquidGlassHeader}
                            />
                        </View>
                    ) : null}
                    {homeSearching ? (
                        <InfoSearchOverlay topHeaderHeight={listTopChromeHeight}>
                            <SearchScreen
                                navigation={navigation}
                                searchQuery={searchQueries.home}
                                onSelectQuery={selectSearchQuery}
                                submitRef={homeSubmitRef}
                            />
                        </InfoSearchOverlay>
                    ) : null}
                </View>
                <View key={TAB_KEYS[2]} style={styles.page} collapsable={false}>
                    {mountedPages[2] ? (
                        <CampusTimelinePage
                            ref={campusPageRef}
                            active={foreground && activeTabKey === 'campus'}
                            topHeaderHeight={listTopChromeHeight}
                            useNativeLiquidGlassHeader={useNativeLiquidGlassHeader}
                            searchQuery={searchQueries.campus}
                            onSelectQuery={selectSearchQuery}
                            searching={searchingCampus}
                            onCollapseSearch={setCampusCollapsed}
                            onShowReturn={setCampusAway}
                            onShowResultsReturn={setResultsAway}
                            chromeTranslateY={chromeTranslateY}
                        />
                    ) : null}
                </View>
            </AnimatedPagerView>

            {viewport ? (
                <ScrollToTopButton
                    viewport={viewport}
                    topInset={listTopChromeHeight}
                    visible={showSharedScrollTop}
                    onScrollToTop={onScrollToTopPress}
                    style={styles.scrollTopButton}
                />
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    androidTopChrome: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 2,
        paddingHorizontal: scale(12),
    },
    androidChromeInner: {
        width: '100%',
        maxWidth: TOP_TAB_STRIP_MAX_WIDTH,
        alignSelf: 'center',
    },
    androidSegmentWrap: {
        width: '100%',
        maxWidth: scale(258),
        alignSelf: 'center',
        paddingTop: SEGMENT_BAR_PADDING_TOP,
    },
    pager: {
        flex: 1,
    },
    page: {
        flex: 1,
    },
    scrollTopButton: {
        zIndex: 30,
        elevation: 30,
    },
});

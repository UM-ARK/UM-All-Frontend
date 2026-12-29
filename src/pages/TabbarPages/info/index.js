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
import { HeaderHeightContext } from '@react-navigation/elements';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import PhosphorFeatureIcon from './home/search/components/PhosphorFeatureIcon';
import { scale, verticalScale } from 'react-native-size-matters';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import NativeHeaderSegmentControl from '../../../components/NativeHeaderSegmentControl';
import { nativeSearchBarOptions } from '../../../components/nativeSearchBarOptions';
import ScrollToTopButton from '../../../components/ScrollToTopButton';
import ScalePressable from '../../../components/ScalePressable';
import { SEARCH_FIELD_MIN_HEIGHT } from '../../../components/searchFieldStyles';
import SegmentedTabControl, {
    SEGMENTED_TAB_CONTROL_HEIGHT,
} from '../../../components/SegmentedTabControl';
import { useTheme } from '../../../components/ThemeContext';
import { logScreenViewToFirebase, logToFirebase } from '../../../utils/firebaseAnalytics';
import { CAMPUS_DIGEST_EVENT_NAME, takePendingDigestNavigation, isCampusDigestEnabled } from '../../../utils/campusDigest';
import { useForeground } from '../../../utils/useForeground';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { INFO_SUBTAB_SCREEN_NAMES } from '../../../utils/navigationAnalytics';
import { TOP_TAB_STRIP_MAX_WIDTH } from '../../../utils/windowSizeClass';

import InfoSearchOverlay from './components/InfoSearchOverlay';
import InfoSharedSearchBar from './components/InfoSharedSearchBar';
import ClubPage from './ClubPage';
import SearchScreen from './home/search/SearchScreen';
import HomePage from './home/index';

import CampusTimelinePage from './CampusTimelinePage';

const TAB_KEYS = ['club', 'home', 'campus'];
const INITIAL_TAB_INDEX = 1; // 預設進入「推薦」
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);


const DEFAULT_ANDROID_SEGMENT_BAR_HEIGHT =
    Math.max(SEGMENTED_TAB_CONTROL_HEIGHT, SEARCH_FIELD_MIN_HEIGHT) + verticalScale(6) * 2;
const SEARCH_BUTTON_SIZE = Math.max(44, SEGMENTED_TAB_CONTROL_HEIGHT);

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
    const { bg_color } = theme;
    const { t } = useTranslation(['common', 'club', 'features']);
    const navigation = useNavigation();
    const isFocused = useIsFocused();
    const foreground = useForeground(isFocused);
    const [digestVersion, setDigestVersion] = useState(0);
    const insets = useSafeAreaInsets();

    const useNativeHeader = isLiquidGlassSupported;
    const useNativeLiquidGlassHeader = useNativeHeader && isLiquidGlassSupported;
    const nativeHeaderHeight = useContext(HeaderHeightContext) ?? 0;

    const pagerRef = useRef(null);
    const nativeSearchBarRef = useRef(null);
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

    const [campusReturnDirection, setCampusReturnDirection] = useState('up');
    const [resultsAway, setResultsAway] = useState(false);
    const [campusSearching, setCampusSearching] = useState(false);
    const [pageIndex, setPageIndex] = useState(INITIAL_TAB_INDEX);
    const [customSearchOpen, setCustomSearchOpen] = useState(false);
    const [viewport, setViewport] = useState(null);
    const [androidChromeHeight, setAndroidChromeHeight] = useState(
        insets.top + DEFAULT_ANDROID_SEGMENT_BAR_HEIGHT,
    );
    // 首次橫滑先顯示相鄰頁的載入畫面，選中分頁才取資料。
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
    const showCampusFavorites = activeTabKey === 'campus' && !searchingCampus;
    const openCampusFavorites = useCallback(() => {
        navigation.navigate('CampusFavorites');
    }, [navigation]);

    const headerTransparent = useNativeLiquidGlassHeader || activeTabKey === 'home';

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
                return t('搜尋組織或 ARK 活動');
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
        setCustomSearchOpen(false);
    }, [updateTabQuery]);

    const selectSearchQuery = useCallback(text => {
        updateTabQuery(activeTabKeyRef.current, text);
        nativeSearchBarRef.current?.setText(text);
        (nativeSearchBarRef.current ?? androidSearchBarRef.current)?.focus();
    }, [updateTabQuery]);

    const handleOpenCustomSearch = useCallback(() => {
        setCustomSearchOpen(true);
    }, []);

    const submitSearch = useCallback(() => {
        if (activeTabKeyRef.current === 'campus') {
            campusPageRef.current?.submitSearch(searchQueriesRef.current.campus);
        } else if (activeTabKeyRef.current === 'home') {
            homeSubmitRef.current?.();
        }
    }, []);

    useFocusEffect(useCallback(() => {
        if (!homeSearching && !customSearchOpen) {return;}
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            androidSearchBarRef.current?.blur();
            handleSearchCancel();
            return true;
        });
        return () => subscription.remove();
    }, [customSearchOpen, handleSearchCancel, homeSearching]));

    const syncSearchBarForTab = useCallback(nextKey => {
        if (activeTabKeyRef.current === nextKey) {return;}
        handleSearchCancel();
        nativeSearchBarRef.current?.cancelSearch();
        androidSearchBarRef.current?.blur();
        activeTabKeyRef.current = nextKey;
    }, [handleSearchCancel]);

    const ensureMounted = useCallback(index => {
        setMountedPages(prev => (
            prev[index] ? prev : { ...prev, [index]: true }
        ));
    }, []);

    const prepareSwipe = useCallback(event => {
        if (event.nativeEvent.pageScrollState !== 'dragging' || pageIndexRef.current !== 1) {return;}
        ensureMounted(0);
        ensureMounted(2);
    }, [ensureMounted]);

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
        const openDigest = () => {
            if (!takePendingDigestNavigation()) {return;}
            onSegmentPress(1);
            setDigestVersion(version => version + 1);
        };
        openDigest();
        const subscription = DeviceEventEmitter.addListener(CAMPUS_DIGEST_EVENT_NAME, openDigest);
        return () => {
            subscription.remove();
        };
    }, [foreground, onSegmentPress]);

    // 搜尋時只收起書籤，保留原生搜尋列的設定和焦點。
    useLayoutEffect(() => {
        if (!useNativeHeader) {return;}
        navigation.setOptions({
            unstable_headerLeftItems: showCampusFavorites ? () => [{
                type: 'button',
                label: t('校園收藏'),
                accessibilityLabel: t('校園收藏'),
                icon: { type: 'sfSymbol', name: 'bookmark' },
                tintColor: theme.black.main,
                onPress: openCampusFavorites,
            }] : undefined,
        });
    }, [navigation, openCampusFavorites, showCampusFavorites, t, theme.black.main, useNativeHeader]);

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
            headerSearchBarOptions: nativeSearchBarOptions(theme, {
                ref: nativeSearchBarRef,
                placeholder: activeSearchPlaceholder,
                onFocus: handleSearchFocus,
                onChangeText: handleNativeSearchChangeText,
                onCancelButtonPress: handleSearchCancel,
                onSearchButtonPress: submitSearch,
            }),
        });
    }, [
        activeSearchPlaceholder,
        activeTabKey,
        bg_color,
        handleSearchCancel,
        submitSearch,
        handleNativeSearchChangeText,
        handleSearchFocus,
        headerTransparent,
        navigation,
        onSegmentPress,
        pageIndex,
        segmentOptions,
        segmentValues,
        tabPosition,
        theme,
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

    const listTopChromeHeight = useNativeHeader ? nativeHeaderHeight : androidChromeHeight;

    const showSharedScrollTop = activeTabKey === 'campus'
        ? (!searchingCampus || (!!searchQueries.campus?.trim() && resultsAway))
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
                        {customSearchOpen ? (
                            <View>
                                <InfoSharedSearchBar
                                    active={foreground}
                                    autoFocusSearch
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
                            </View>
                        ) : (
                            <View style={styles.androidSegmentRow}>
                                <View style={[styles.segmentSpacer, showCampusFavorites && styles.favoritesSide]}>
                                    {showCampusFavorites && (
                                        <ScalePressable
                                            onPress={openCampusFavorites}
                                            accessibilityRole="button"
                                            accessibilityLabel={t('校園收藏')}
                                            style={styles.searchButton}>
                                            <View style={[styles.searchCircle, { backgroundColor: theme.white }, theme.viewShadow]}>
                                                <PhosphorFeatureIcon
                                                    weight="regular"
                                                    name="bookmark"
                                                    size={scale(20)}
                                                    color={theme.black.main}
                                                />
                                            </View>
                                        </ScalePressable>
                                    )}
                                </View>
                                <View style={styles.androidSegmentWrap}>
                                    <SegmentedTabControl
                                        options={segmentOptions}
                                        selectedIndex={pageIndex}
                                        position={tabPosition}
                                        onChange={onSegmentPress}
                                        fullWidth
                                    />
                                </View>
                                <View style={styles.customSearchSide}>
                                    <ScalePressable
                                        onPress={handleOpenCustomSearch}
                                        accessibilityRole="button"
                                        accessibilityLabel={t('搜索', { ns: 'common' })}
                                        style={styles.searchButton}>
                                        <View style={[styles.searchCircle, { backgroundColor: theme.white }, theme.viewShadow]}>
                                            <PhosphorFeatureIcon
                                                weight="regular"
                                                name="search"
                                                size={scale(20)}
                                                color={theme.black.main}
                                            />
                                        </View>
                                    </ScalePressable>
                                </View>
                            </View>
                        )}
                    </View>
                </View>
            )}

            <AnimatedPagerView
                ref={pagerRef}
                style={styles.pager}
                initialPage={INITIAL_TAB_INDEX}
                onPageScroll={onPageScroll}
                onPageScrollStateChanged={prepareSwipe}
                onPageSelected={onPageSelected}
                overdrag
                offscreenPageLimit={1}>
                <View key="club" style={styles.page} collapsable={false}>
                    {mountedPages[0] ? (
                        <ClubPage
                            active={foreground && activeTabKey === 'club'}
                            topChromeHeight={listTopChromeHeight}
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
                            />
                        </View>
                    ) : null}
                    {homeSearching ? (
                        <InfoSearchOverlay topHeaderHeight={listTopChromeHeight}>
                            <SearchScreen
                                active={foreground && activeTabKey === 'home'}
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
                            searchQuery={searchQueries.campus}
                            onSelectQuery={selectSearchQuery}
                            searching={searchingCampus}
                            onReturnDirectionChange={setCampusReturnDirection}
                            onShowResultsReturn={setResultsAway}
                        />
                    ) : null}
                </View>
            </AnimatedPagerView>

            {viewport ? (
                <ScrollToTopButton
                    viewport={viewport}
                    topInset={listTopChromeHeight}
                    visible={showSharedScrollTop}
                    direction={activeTabKey === 'campus' && !searchingCampus ? campusReturnDirection : 'up'}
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
    androidSegmentRow: {
        minHeight: DEFAULT_ANDROID_SEGMENT_BAR_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        width: '100%',
    },
    segmentSpacer: {
        flex: 1,
    },
    favoritesSide: {
        minWidth: SEARCH_BUTTON_SIZE + scale(6),
    },
    customSearchSide: {
        flex: 1,
        minWidth: SEARCH_BUTTON_SIZE + scale(6),
        alignItems: 'flex-end',
    },
    searchButton: {
        width: SEARCH_BUTTON_SIZE,
        height: SEARCH_BUTTON_SIZE,
        alignItems: 'center',
        justifyContent: 'center',
    },
    searchCircle: {
        width: SEGMENTED_TAB_CONTROL_HEIGHT,
        height: SEGMENTED_TAB_CONTROL_HEIGHT,
        borderRadius: SEGMENTED_TAB_CONTROL_HEIGHT / 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    androidSegmentWrap: {
        width: scale(258),
        flexShrink: 1,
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

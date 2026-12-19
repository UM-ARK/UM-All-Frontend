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
    Alert,
    Animated,
    AppState,
    BackHandler,
    StyleSheet,
    View,
} from 'react-native';

import { createDrawerNavigator } from '@react-navigation/drawer';
import { HeaderHeightContext } from '@react-navigation/elements';
import { useIsFocused } from '@react-navigation/native';
import PagerView from 'react-native-pager-view';
import { scale, verticalScale } from 'react-native-size-matters';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import Text from '../../../components/AppText';
import NativeHeaderSegmentControl from '../../../components/NativeHeaderSegmentControl';
import ScalePressable from '../../../components/ScalePressable';
import InfoSharedSearchBar from '../info/components/InfoSharedSearchBar';
import TopScrollEdgeBackdrop, {
    SCROLL_EDGE_FADE_HEIGHT,
} from '../../../components/TopScrollEdgeBackdrop';
import { uiStyle, useTheme } from '../../../components/ThemeContext';
import { GlassView, isLiquidGlassSupported } from '../../../utils/glassEffect';
import { useHarborSession } from '../../../contexts/HarborSessionContext';
import { logToFirebase } from '../../../utils/firebaseAnalytics';
import { useWindowSizeClass } from '../../../utils/windowSizeClass';
import {
    fetchHarborSiteCapabilities,
    getHarborTopicViews,
} from '../../../utils/harbor/harborApi';
import { trigger } from '../../../utils/trigger';
import HarborLoginConsentModal from '../my/components/HarborLoginConsentModal';
import InfoSearchOverlay from '../info/components/InfoSearchOverlay';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import HarborDrawerContent from './components/HarborDrawerContent';
import { harborTopicRowInsets } from './components/HarborTopicCard';
import HarborTopicList from './components/HarborTopicList';
import { createHarborNativeStack } from './HarborNativeStack';
import HarborTopicDetail from './HarborTopicDetail';
import { showBubbleSkeleton } from './topicDetail/harborBubbleLayout';
import HarborSearchPage from './HarborSearchPage';
import useHarborSearchBar from './search/useHarborSearchBar';
import {
    SEARCH_FIELD_MIN_HEIGHT,
    TOP_SEGMENT_SEARCH_GAP,
} from '../../../components/searchFieldStyles';

const VIEW_CONFIG = {
    latest: { label: '最新', analytics: 'latest' },
    top: { label: '熱門', analytics: 'top' },
};
const STICKY_TOOLBAR_HEIGHT = verticalScale(38);
// 非原生頂欄只在搜尋時預留輸入列高度。
const SEARCH_BAR_ROW_HEIGHT = SEARCH_FIELD_MIN_HEIGHT + TOP_SEGMENT_SEARCH_GAP;
const Drawer = createDrawerNavigator();
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

const HEADER_ACTION_SIZE = Math.min(scale(38), 44);
const HEADER_ICON_SIZE = Math.min(scale(20), 24);

const HarborHeaderAction = ({ label, icon, onPress, disabled, badge, primary = false }) => {
    const { theme } = useTheme();
    const Surface = isLiquidGlassSupported ? GlassView : View;
    const surfaceProps = isLiquidGlassSupported
        ? { isInteractive: true, tintColor: primary ? theme.sheetAction : undefined }
        : {};
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityValue={badge ? { text: String(badge) } : undefined}
            hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
            disabled={disabled}
            onPress={() => {
                trigger();
                onPress();
            }}>
            <Surface
                {...surfaceProps}
                style={[
                    styles.headerAction,
                    !isLiquidGlassSupported && theme.viewShadow,
                    !isLiquidGlassSupported && { backgroundColor: primary ? theme.sheetAction : theme.white },
                ]}>
                {icon ? (
                    <PhosphorFeatureIcon
                        name={icon}
                        size={HEADER_ICON_SIZE}
                        color={primary ? theme.trueWhite : theme.black.second}
                        weight={primary ? 'bold' : 'duotone'}
                    />
                ) : (
                    <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[styles.sessionText, { color: theme.black.second }]}>
                        {label}
                    </Text>
                )}
            </Surface>
            {badge != null ? (
                <View
                    pointerEvents="none"
                    style={[
                        badge ? styles.chatUnreadBadge : styles.loginPromptBadge,
                        { backgroundColor: theme.unread },
                    ]}>
                    {badge ? (
                        <Text style={[styles.chatUnreadText, { color: theme.trueWhite }]}>
                            {badge}
                        </Text>
                    ) : null}
                </View>
            ) : null}
        </ScalePressable>
    );
};

const HarborStickyToolbar = ({
    segmentOptions,
    currentIndex,
    tabPosition,
    onChange,
    renderHeaderLeft,
    renderHeaderRight,
    searching,
    searchBar,
    onToolbarLayout,
    toolbarHeight,
    topInset,
    scrollY,
    backgroundColor,
    isCompact,
    useNativeHeader = false,
}) => {
    const insets = useSafeAreaInsets();
    if (useNativeHeader) {
        return null;
    }

    const searchBarHorizontalPadding = isCompact
        ? harborTopicRowInsets.paddingHorizontal
        : scale(6);
    const searchBarContent = searching ? (
        <View
            style={[
                styles.searchBarRow,
                isCompact && styles.compactSearchBarRow,
                {
                    paddingLeft: Math.max(
                        insets.left,
                        searchBarHorizontalPadding,
                    ),
                    paddingRight: isCompact
                        ? Math.max(insets.right, searchBarHorizontalPadding)
                        : searchBarHorizontalPadding,
                },
            ]}>
            <InfoSharedSearchBar
                ref={searchBar.fallbackRef}
                autoFocusSearch
                {...searchBar.fallbackProps}
                containerStyle={styles.searchField}
                liquidGlass={isLiquidGlassSupported}
            />
        </View>
    ) : null;

    return (
        <View pointerEvents="box-none" style={styles.stickyHeader}>
            <TopScrollEdgeBackdrop
                headerHeight={toolbarHeight + (searching ? SEARCH_BAR_ROW_HEIGHT : 0)}
                fadeHeight={SCROLL_EDGE_FADE_HEIGHT}
                scrollY={scrollY}
                backgroundColor={backgroundColor}
                zIndex={1}
            />
            <View
                pointerEvents="box-none"
                onLayout={onToolbarLayout}
                style={[
                    styles.stickyToolbar,
                    {
                        paddingTop: topInset,
                        paddingLeft: Math.max(insets.left, scale(10)),
                        paddingRight: isCompact
                            ? Math.max(insets.right, scale(10))
                            : scale(10),
                        minHeight: topInset + STICKY_TOOLBAR_HEIGHT,
                    },
                ]}>
                <View style={styles.toolbarSide}>
                    {renderHeaderLeft()}
                </View>

                <NativeHeaderSegmentControl
                    compact
                    options={segmentOptions}
                    selectedIndex={currentIndex}
                    position={tabPosition}
                    onChange={index => {
                        trigger(currentIndex === index ? 'tap' : 'selection');
                        onChange(index);
                    }}
                />

                <View style={[styles.toolbarSide, styles.toolbarRight]}>
                    {renderHeaderRight()}
                </View>
            </View>
            {searchBarContent}
        </View>
    );
};

const HarborFeedPane = ({
    view,
    navigation,
    onCapabilities,
    isTopicPressAllowed,
    contentContainerStyle,
    scrollIndicatorInsets,
    refreshProgressViewOffset,
    onTopicPress,
    isActive,
    onScrollOffset,
}) => {
    const source = useMemo(() => ({view}), [view]);
    const handleScroll = useCallback(
        event => {
            onScrollOffset(view, event.nativeEvent.contentOffset.y);
        },
        [onScrollOffset, view],
    );

    return (
        <View style={styles.feedPage}>
            <HarborTopicList
                source={source}
                navigation={navigation}
                preserveItemsUntilRefresh
                onCapabilities={onCapabilities}
                isTopicPressAllowed={isTopicPressAllowed}
                topicPressDelay={80}
                contentContainerStyle={contentContainerStyle}
                scrollIndicatorInsets={scrollIndicatorInsets}
                refreshProgressViewOffset={refreshProgressViewOffset}
                onTopicPress={onTopicPress}
                onScroll={handleScroll}
                isActive={isActive}
            />
        </View>
    );
};

/**
 * Harbor 原生首頁：多視圖話題列表（分類／標籤入口在側邊抽屜）。
 */
const ForumPage = ({ navigation }) => {
    const { theme } = useTheme();
    const { isCompact, isExpanded } = useWindowSizeClass();
    const useNativeHeader = isLiquidGlassSupported && !isExpanded;
    const useNativeLiquidGlassHeader =
        useNativeHeader && isLiquidGlassSupported;
    const nativeHeaderHeight = useContext(HeaderHeightContext) ?? 0;
    const insets = useSafeAreaInsets();
    const backgroundColor = isCompact ? theme.harbor_bg_color : theme.bg_color;
    const { t } = useTranslation('harbor');
    const {
        status,
        login,
        chatUnreadCount,
        refreshChatUnreadCount,
    } = useHarborSession();
    const isFocused = useIsFocused();
    const pagerRef = useRef(null);
    const pageScrollOffset = useRef(new Animated.Value(0)).current;
    const pageScrollPosition = useRef(new Animated.Value(0)).current;
    const scrollY = useRef(new Animated.Value(0)).current;
    const scrollOffsetsRef = useRef({});
    const currentViewRef = useRef('latest');
    const blockTopicPressUntilRef = useRef(0);
    const capabilitiesRef = useRef(null);
    const capabilitiesControllerRef = useRef(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedTopic, setSelectedTopic] = useState(null);
    const [searching, setSearching] = useState(false);
    const handleSearchCancel = useCallback(() => setSearching(false), []);
    const searchBar = useHarborSearchBar({
        navigation,
        native: useNativeHeader,
        inlineActive: searching,
        onCancel: handleSearchCancel,
    });
    const closeSearch = searchBar.close;
    const [detailPaneWidth, setDetailPaneWidth] = useState(0);
    const [toolbarHeight, setToolbarHeight] = useState(
        insets.top + STICKY_TOOLBAR_HEIGHT,
    );
    const [capabilities, setCapabilities] = useState(null);
    const [capabilitiesUnavailable, setCapabilitiesUnavailable] = useState(false);
    const [mountedViews, setMountedViews] = useState({
        latest: true,
        top: false,
    });
    const [consentVisible, setConsentVisible] = useState(false);

    const loadCapabilities = useCallback(() => {
        capabilitiesControllerRef.current?.abort();
        const controller = new AbortController();
        capabilitiesControllerRef.current = controller;
        fetchHarborSiteCapabilities({ signal: controller.signal })
            .then(nextCapabilities => {
                if (!controller.signal.aborted) {
                    capabilitiesRef.current = nextCapabilities;
                    setCapabilities(nextCapabilities);
                    setCapabilitiesUnavailable(false);
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    capabilitiesRef.current = null;
                    setCapabilitiesUnavailable(true);
                }
            })
            .finally(() => {
                if (capabilitiesControllerRef.current === controller) {
                    capabilitiesControllerRef.current = null;
                }
            });
    }, []);

    useEffect(() => {
        if (isFocused) {
            loadCapabilities();
            refreshChatUnreadCount().catch(() => {});
        }
    }, [isFocused, loadCapabilities, refreshChatUnreadCount, status]);

    useEffect(() => {
        if (!isFocused) {
            return undefined;
        }
        const subscription = AppState.addEventListener('change', nextState => {
            if (nextState === 'active') {
                loadCapabilities();
                refreshChatUnreadCount().catch(() => {});
            }
        });
        return () => subscription.remove();
    }, [isFocused, loadCapabilities, refreshChatUnreadCount]);

    useEffect(() => {
        return () => capabilitiesControllerRef.current?.abort();
    }, []);

    const enabledViews = useMemo(() => {
        const availableViews = getHarborTopicViews(capabilities, {
            signedIn: status === 'signedIn',
            unavailable: capabilitiesUnavailable,
        });
        return availableViews.filter(view => VIEW_CONFIG[view]);
    }, [capabilities, capabilitiesUnavailable, status]);

    const segmentOptions = useMemo(
        () =>
            enabledViews.map(view => ({
                key: view,
                label: t(VIEW_CONFIG[view].label),
            })),
        [enabledViews, t],
    );
    const tabPosition = useMemo(
        () => Animated.add(pageScrollPosition, pageScrollOffset),
        [pageScrollOffset, pageScrollPosition],
    );
    const handlePageScroll = useMemo(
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
                {
                    useNativeDriver: true,
                },
            ),
        [pageScrollOffset, pageScrollPosition],
    );
    const ensureMounted = useCallback(view => {
        setMountedViews(current =>
            current[view] ? current : { ...current, [view]: true },
        );
    }, []);
    // 各分頁各自記住滾動位置；切頁時同步 scrollY 給頂部 Scroll Edge
    const syncSearchScroll = useCallback(
        view => {
            const offset = scrollOffsetsRef.current[view] ?? 0;
            scrollY.setValue(Math.max(0, offset));
        },
        [scrollY],
    );
    const handleScrollOffset = useCallback((view, offset) => {
        scrollOffsetsRef.current[view] = offset;
        if (view !== currentViewRef.current) {
            return;
        }
        scrollY.setValue(Math.max(0, offset));
    }, [scrollY]);

    const handleCapabilities = useCallback(
        nextCapabilities => {
            if (Array.isArray(nextCapabilities?.topicViews)) {
                capabilitiesRef.current = nextCapabilities;
                setCapabilities(nextCapabilities);
                setCapabilitiesUnavailable(false);
            } else if (!capabilitiesRef.current) {
                loadCapabilities();
            }
        },
        [loadCapabilities],
    );

    const selectView = useCallback(
        index => {
            const view = enabledViews[index];
            if (!view) {
                return;
            }
            closeSearch();
            ensureMounted(view);
            currentViewRef.current = view;
            syncSearchScroll(view);
            setCurrentIndex(index);
            pagerRef.current?.setPage(index);
            logToFirebase('harbor_feed_view', {
                view: VIEW_CONFIG[view].analytics,
            });
        },
        [closeSearch, enabledViews, ensureMounted, syncSearchScroll],
    );

    const handlePageSelected = useCallback(
        event => {
            const index = event.nativeEvent.position;
            const view = enabledViews[index];
            if (!view) {
                return;
            }
            ensureMounted(view);
            currentViewRef.current = view;
            syncSearchScroll(view);
            setCurrentIndex(index);
            logToFirebase('harbor_feed_view', {
                view: VIEW_CONFIG[view].analytics,
            });
        },
        [enabledViews, ensureMounted, syncSearchScroll],
    );

    useEffect(() => {
        const nextIndex = enabledViews.indexOf(currentViewRef.current);
        if (nextIndex >= 0) {
            if (nextIndex !== currentIndex) {
                setCurrentIndex(nextIndex);
                pageScrollPosition.setValue(nextIndex);
                pageScrollOffset.setValue(0);
                pagerRef.current?.setPageWithoutAnimation(nextIndex);
            }
            return;
        }

        currentViewRef.current = enabledViews[0] || 'latest';
        setCurrentIndex(0);
        pageScrollPosition.setValue(0);
        pageScrollOffset.setValue(0);
        pagerRef.current?.setPageWithoutAnimation(0);
    }, [
        currentIndex,
        enabledViews,
        pageScrollOffset,
        pageScrollPosition,
    ]);

    const handleSessionPress = useCallback(() => {
        if (status === 'restoring' || status === 'authorizing') {
            return;
        }
        setConsentVisible(true);
    }, [status]);

    const handleLoginConfirm = useCallback(async () => {
        setConsentVisible(false);
        if (status === 'restoring' || status === 'authorizing') {
            return;
        }
        try {
            await login({
                routeName: 'Tabbar',
                params: {screen: 'ForumTabbar'},
            });
        } catch (error) {
            Alert.alert(
                t('Harbor 登入失敗'),
                t('暫時無法登入 Harbor，請稍後再試。'),
                [{ text: t('確定'), onPress: () => trigger() }],
            );
        }
    }, [login, status, t]);

    const sessionLabel =
        status === 'restoring'
            ? t('正在同步…')
            : status === 'authorizing'
                ? t('登入中…')
                : t('登入');

    const effectiveToolbarHeight = useNativeHeader
        ? nativeHeaderHeight || insets.top + STICKY_TOOLBAR_HEIGHT
        : toolbarHeight;
    const stickyHeaderHeight = effectiveToolbarHeight +
        (searching && !useNativeHeader ? SEARCH_BAR_ROW_HEIGHT : 0);
    const contentContainerStyle = useMemo(
        () => ({
            paddingTop: stickyHeaderHeight + verticalScale(4),
        }),
        [stickyHeaderHeight],
    );
    const scrollIndicatorInsets = useMemo(
        () =>
            useNativeLiquidGlassHeader
                ? { top: stickyHeaderHeight }
                : undefined,
        [stickyHeaderHeight, useNativeLiquidGlassHeader],
    );
    const refreshProgressViewOffset = stickyHeaderHeight + verticalScale(8);

    const handleToolbarLayout = useCallback(event => {
        const nextHeight = Math.ceil(event.nativeEvent.layout.height);
        setToolbarHeight(currentHeight =>
            currentHeight === nextHeight ? currentHeight : nextHeight,
        );
    }, []);

    const drawerNavigation = useNativeHeader
        ? navigation.getParent()
        : navigation;
    const handleMenuPress = useCallback(() => {
        (drawerNavigation?.openDrawer ?? navigation.openDrawer)?.();
    }, [drawerNavigation, navigation]);
    const handleChatPress = useCallback(() => {
        navigation.navigate('HarborChatList');
    }, [navigation]);
    const handleComposePress = useCallback(() => {
        navigation.navigate('HarborComposer', {
            mode: 'newTopic',
        });
    }, [navigation]);
    useEffect(() => {
        if (!isFocused || !searching) {
            return;
        }
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            closeSearch();
            return true;
        });
        return () => subscription.remove();
    }, [closeSearch, isFocused, searching]);

    const renderHeaderLeft = useCallback(() => (
        <View style={[
            styles.headerLeft,
            !useNativeHeader && { backgroundColor: theme.white },
            !useNativeHeader && theme.viewShadow,
        ]}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={t('開啟選單')}
                onPress={() => {
                    trigger();
                    handleMenuPress();
                }}
                style={styles.headerIconButton}>
                <PhosphorFeatureIcon
                    name="list"
                    size={HEADER_ICON_SIZE}
                    color={theme.black.second}
                    weight="regular"
                />
            </ScalePressable>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={searching ? t('關閉') : t('搜尋 Harbor')}
                accessibilityState={{ expanded: searching }}
                onPress={() => {
                    trigger();
                    if (searching) {
                        closeSearch();
                    } else {
                        setSearching(true);
                    }
                }}
                style={styles.headerIconButton}>
                <PhosphorFeatureIcon
                    name={searching ? 'x' : 'search'}
                    size={HEADER_ICON_SIZE}
                    color={theme.black.second}
                    weight="regular"
                />
            </ScalePressable>
        </View>
    ), [closeSearch, handleMenuPress, searching, t, theme, useNativeHeader]);

    const renderHeaderRight = useCallback(() => (
        <View style={styles.headerRight}>
            {status !== 'signedIn' ? (
                <HarborHeaderAction
                    label={sessionLabel}
                    disabled={status === 'restoring' || status === 'authorizing'}
                    badge={status === 'signedOut' || status === 'expired' ? '' : null}
                    onPress={handleSessionPress}
                />
            ) : capabilities?.chat !== false ? (
                <HarborHeaderAction
                    label={t('Chat')}
                    icon="message-circle"
                    badge={chatUnreadCount > 99 ? '99+' : chatUnreadCount > 0 ? chatUnreadCount : null}
                    onPress={handleChatPress}
                />
            ) : null}
            <HarborHeaderAction
                label={t('建立話題')}
                icon="plus"
                primary
                onPress={handleComposePress}
            />
        </View>
    ), [
        capabilities?.chat,
        chatUnreadCount,
        handleChatPress,
        handleComposePress,
        handleSessionPress,
        sessionLabel,
        status,
        t,
    ]);

    useLayoutEffect(() => {
        if (!useNativeHeader) {
            return;
        }
        navigation.setOptions({
            headerShown: true,
            contentStyle: { backgroundColor },
            headerLeft: renderHeaderLeft,
            headerRight: renderHeaderRight,
            headerRightBackgroundVisible: false,
            headerTitle: () => (
                <NativeHeaderSegmentControl
                    compact
                    options={segmentOptions}
                    selectedIndex={currentIndex}
                    position={tabPosition}
                    onChange={index => {
                        trigger(currentIndex === index ? 'tap' : 'selection');
                        selectView(index);
                    }}
                />
            ),
        });
    }, [
        backgroundColor,
        currentIndex,
        navigation,
        renderHeaderLeft,
        renderHeaderRight,
        segmentOptions,
        selectView,
        tabPosition,
        useNativeHeader,
    ]);

    // Drawer 側滑開合時攔截貼文點擊，避免誤進詳情後返回造成主頁刷新感
    useEffect(() => {
        if (!drawerNavigation?.addListener) {
            return undefined;
        }
        const blockTopicPress = () => {
            blockTopicPressUntilRef.current = Number.POSITIVE_INFINITY;
        };
        const releaseTopicPress = () => {
            blockTopicPressUntilRef.current = Date.now() + 180;
        };
        const unsubscribeGestureStart = drawerNavigation.addListener(
            'gestureStart',
            blockTopicPress,
        );
        const unsubscribeGestureEnd = drawerNavigation.addListener(
            'gestureEnd',
            releaseTopicPress,
        );
        const unsubscribeGestureCancel = drawerNavigation.addListener(
            'gestureCancel',
            releaseTopicPress,
        );

        return () => {
            unsubscribeGestureStart();
            unsubscribeGestureEnd();
            unsubscribeGestureCancel();
        };
    }, [drawerNavigation]);

    const handlePageScrollStateChanged = useCallback(event => {
        const pageScrollState = event.nativeEvent.pageScrollState;
        const guardDuration = pageScrollState === 'idle' ? 180 : 320;
        blockTopicPressUntilRef.current = Date.now() + guardDuration;
    }, []);

    const isTopicPressAllowed = useCallback(
        () => Date.now() >= blockTopicPressUntilRef.current,
        [],
    );
    const handleSplitTopicPress = useCallback(topic => {
        setSelectedTopic(topic);
    }, []);
    const detailNavigation =
        navigation.getParent()?.getParent() ||
        navigation.getParent() ||
        navigation;

    return (
        <View style={[styles.page, { backgroundColor }]}>
            <View
                style={[
                    styles.contentClip,
                    isExpanded ? styles.splitContentClip : null,
                ]}>
                <AnimatedPagerView
                    ref={pagerRef}
                    scrollEnabled={!searching}
                    pointerEvents={searching ? 'none' : 'auto'}
                    accessibilityElementsHidden={searching}
                    importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'}
                    style={[
                        styles.pager,
                        isExpanded ? styles.splitPager : null,
                    ]}
                    initialPage={0}
                    onPageScroll={handlePageScroll}
                    onPageSelected={handlePageSelected}
                    onPageScrollStateChanged={handlePageScrollStateChanged}>
                    {enabledViews.map(view => (
                        <View
                            key={view}
                            style={styles.feedPage}
                            collapsable={false}>
                            {mountedViews[view] ? (
                                <HarborFeedPane
                                    view={view}
                                    navigation={navigation}
                                    onCapabilities={handleCapabilities}
                                    isTopicPressAllowed={isTopicPressAllowed}
                                    contentContainerStyle={contentContainerStyle}
                                    scrollIndicatorInsets={scrollIndicatorInsets}
                                    refreshProgressViewOffset={
                                        refreshProgressViewOffset
                                    }
                                    onTopicPress={
                                        isExpanded
                                            ? handleSplitTopicPress
                                            : undefined
                                    }
                                    isActive={
                                        !searching && enabledViews[currentIndex] === view
                                    }
                                    onScrollOffset={handleScrollOffset}
                                />
                            ) : null}
                        </View>
                    ))}
                </AnimatedPagerView>
                <View
                    pointerEvents="box-none"
                    style={[
                        styles.sharedHeader,
                        isExpanded ? styles.splitSharedHeader : null,
                    ]}>
                    <HarborStickyToolbar
                        segmentOptions={segmentOptions}
                        currentIndex={currentIndex}
                        tabPosition={tabPosition}
                        onChange={selectView}
                        renderHeaderLeft={renderHeaderLeft}
                        renderHeaderRight={renderHeaderRight}
                        searching={searching}
                        searchBar={searchBar}
                        onToolbarLayout={handleToolbarLayout}
                        toolbarHeight={effectiveToolbarHeight}
                        topInset={insets.top}
                        scrollY={scrollY}
                        backgroundColor={backgroundColor}
                        isCompact={isCompact}
                        useNativeHeader={useNativeHeader}
                    />
                </View>
                {searching ? (
                    <View style={[
                        StyleSheet.absoluteFill,
                        styles.searchOverlay,
                        isExpanded && styles.splitSharedHeader,
                        { top: stickyHeaderHeight },
                    ]}>
                        <InfoSearchOverlay topHeaderHeight={0}>
                            <HarborSearchPage
                                navigation={navigation}
                                searchBar={searchBar}
                                onTopicPress={isExpanded ? handleSplitTopicPress : undefined}
                            />
                        </InfoSearchOverlay>
                    </View>
                ) : null}
                {isExpanded ? (
                    <View
                        style={[styles.detailPane, { paddingTop: insets.top }]}
                        onLayout={event =>
                            setDetailPaneWidth(event.nativeEvent.layout.width)
                        }>
                        {selectedTopic ? (
                            <HarborTopicDetail
                                route={{
                                    params: {
                                        topicId: selectedTopic.id,
                                        topicTitle: selectedTopic.title,
                                        postNumber: selectedTopic.postNumber,
                                        searchHighlight: selectedTopic.searchHighlight,
                                        bubbleSkeleton: showBubbleSkeleton(selectedTopic),
                                    },
                                }}
                                navigation={detailNavigation}
                                isSplitPane
                                availableWidth={detailPaneWidth}
                            />
                        ) : null}
                    </View>
                ) : null}
            </View>
            <HarborLoginConsentModal
                visible={consentVisible}
                onCancel={() => setConsentVisible(false)}
                onConfirm={handleLoginConfirm}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    page: {
        flex: 1,
    },
    contentClip: {
        flex: 1,
        overflow: 'hidden',
    },
    splitContentClip: {
        flexDirection: 'row',
    },
    splitPager: {
        width: '40%',
        flex: 0,
    },
    detailPane: {
        flex: 1,
        borderLeftWidth: StyleSheet.hairlineWidth,
    },
    stickyHeader: {
        zIndex: 2,
    },
    stickyToolbar: {
        // 蓋在 TopScrollEdgeBackdrop 之上，避免毛玻璃遮罩把工具列洗白
        zIndex: 2,
        minHeight: STICKY_TOOLBAR_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(10),
        paddingVertical: 0,
    },
    toolbarSide: {
        flex: 1,
        minWidth: 0,
        alignItems: 'flex-start',
    },
    toolbarRight: {
        alignItems: 'flex-end',
    },
    headerLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: HEADER_ACTION_SIZE / 2,
    },
    headerIconButton: {
        width: Math.min(scale(34), 40),
        height: HEADER_ACTION_SIZE,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
    },
    headerAction: {
        width: HEADER_ACTION_SIZE,
        height: HEADER_ACTION_SIZE,
        borderRadius: HEADER_ACTION_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    searchField: {
        paddingVertical: 0,
    },
    chatUnreadBadge: {
        position: 'absolute',
        top: scale(1),
        right: scale(0),
        minWidth: scale(13),
        height: scale(13),
        borderRadius: scale(7),
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(3),
    },
    chatUnreadText: {
        ...uiStyle.defaultText,
        fontSize: scale(8),
        fontWeight: '700',
    },
    sessionText: {
        ...uiStyle.defaultText,
        maxWidth: '90%',
        fontSize: scale(10),
        fontWeight: '700',
    },
    loginPromptBadge: {
        position: 'absolute',
        top: scale(2),
        right: scale(1),
        width: scale(6),
        height: scale(6),
        borderRadius: scale(3),
    },
    searchBarRow: {
        // 避免 Scroll Edge 遮罩蓋住搜尋列
        zIndex: 2,
        height: SEARCH_BAR_ROW_HEIGHT,
        paddingTop: TOP_SEGMENT_SEARCH_GAP,
        justifyContent: 'center',
        paddingHorizontal: scale(6),
    },
    compactSearchBarRow: {
        paddingHorizontal: harborTopicRowInsets.paddingHorizontal,
    },
    sharedHeader: {
        position: 'absolute',
        top: 0,
        right: 0,
        left: 0,
        zIndex: 10,
    },
    searchOverlay: {
        zIndex: 11,
    },
    splitSharedHeader: {
        right: '60%',
    },
    pager: {
        flex: 1,
    },
    feedPage: {
        flex: 1,
    },
});

const HarborNativeStack = createHarborNativeStack(ForumPage);

const HarborDrawerNavigator = () => {
    const { theme } = useTheme();
    const { width, isCompact } = useWindowSizeClass();

    const renderDrawerContent = useCallback(
        props => <HarborDrawerContent {...props} />,
        [],
    );

    return (
        <Drawer.Navigator
            drawerContent={renderDrawerContent}
            screenOptions={{
                headerShown: false,
                drawerType: 'front',
                drawerStyle: {
                    width: Math.min(width * (isCompact ? 0.75 : 0.88), scale(360)),
                    backgroundColor: theme.bg_color,
                },
                sceneStyle: {
                    backgroundColor: isCompact ? theme.harbor_bg_color : theme.bg_color,
                },
                swipeEdgeWidth: scale(38),
                swipeMinDistance: scale(18),
                drawerHideStatusBarOnOpen: false,
            }}>
            <Drawer.Screen
                name="HarborHome"
                component={isLiquidGlassSupported ? HarborNativeStack : ForumPage}
                options={{ title: 'Harbor' }}
            />
        </Drawer.Navigator>
    );
};

export default HarborDrawerNavigator;

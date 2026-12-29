import React, {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Alert,
    Animated,
    AppState,
    Platform,
    StyleSheet,
    View,
} from 'react-native';

import { createDrawerNavigator } from '@react-navigation/drawer';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import PagerView from 'react-native-pager-view';
import { scale, verticalScale } from 'react-native-size-matters';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import NativeHeaderSegmentControl from '../../../components/NativeHeaderSegmentControl';
import { useTheme } from '../../../components/ThemeContext';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { useHarborSession } from '../../../contexts/HarborSessionContext';
import { HarborForumBadgeContext } from '../../../contexts/HarborForumBadgeContext';
import { logToFirebase } from '../../../utils/firebaseAnalytics';
import { useWindowSizeClass } from '../../../utils/windowSizeClass';
import {
    fetchHarborSiteCapabilities,
    getHarborTopicViews,
} from '../../../utils/harbor/harborApi';
import HarborHeaderAction from './components/HarborHeaderAction';
import HarborDrawerContent from './components/HarborDrawerContent';
import { useAndroidScrollIndicator } from '../../../components/AndroidScrollIndicator';
import HarborScrollEdgeBackdrop, { HarborBlurTarget } from './components/HarborScrollEdgeBackdrop';
import HarborTopicList from './components/HarborTopicList';
import { createHarborNativeStack } from './HarborNativeStack';
import HarborTopicDetail from './HarborTopicDetail';
import { isHarborWikiTopic } from '../../../utils/harbor/harborWiki';
import HarborFeedSearch, { HarborSearchEntry } from './search/HarborFeedSearch';
import { SEARCH_FIELD_MIN_HEIGHT } from '../../../components/searchFieldStyles';

const VIEW_CONFIG = {
    latest: { label: '最新', analytics: 'latest' },
    top: { label: '熱門', analytics: 'top' },
};
const STICKY_TOOLBAR_HEIGHT = Math.max(SEARCH_FIELD_MIN_HEIGHT, verticalScale(38));
const Drawer = createDrawerNavigator();
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

const HarborStickyToolbar = ({
    segmentOptions,
    currentIndex,
    tabPosition,
    onChange,
    renderHeaderLeft,
    renderHeaderRight,
    onToolbarLayout,
    headerHeight,
    topInset,
    scrollY,
    blurTarget,
    backgroundColor,
    isCompact,
}) => {
    const insets = useSafeAreaInsets();

    return (
        <View pointerEvents="box-none" style={styles.stickyHeader}>
            <HarborScrollEdgeBackdrop
                headerHeight={headerHeight}
                scrollY={scrollY}
                blurTarget={blurTarget}
                backgroundColor={backgroundColor}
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
                        onChange(index);
                    }}
                />

                <View style={[styles.toolbarSide, styles.toolbarRight]}>
                    {renderHeaderRight()}
                </View>
            </View>
        </View>
    );
};

const HarborFeedPane = ({
    view,
    deferLoad,
    forumBadge,
    navigation,
    onCapabilities,
    isTopicPressAllowed,
    contentContainerStyle,
    scrollIndicatorInsets,
    refreshProgressViewOffset,
    onTopicPress,
    isActive,
    onScrollOffset,
    onSearchPress,
    searching,
}) => {
    const source = useMemo(() => ({view}), [view]);
    const searchEntry = useMemo(() => (
        <HarborSearchEntry onPress={onSearchPress} hidden={searching} />
    ), [onSearchPress, searching]);
    const { indicator, updateIndicator } = useAndroidScrollIndicator(scrollIndicatorInsets.top);
    const handleScroll = useCallback(
        event => {
            onScrollOffset(view, event.nativeEvent.contentOffset.y);
            updateIndicator(event.nativeEvent);
        },
        [onScrollOffset, updateIndicator, view],
    );

    return (
        <View style={styles.feedPage}>
            <HarborTopicList
                source={source}
                deferLoad={deferLoad}
                forumBadge={forumBadge}
                navigation={navigation}
                preserveItemsUntilRefresh
                onCapabilities={onCapabilities}
                isTopicPressAllowed={isTopicPressAllowed}
                topicPressDelay={80}
                ListHeaderComponent={searchEntry}
                contentContainerStyle={contentContainerStyle}
                automaticallyAdjustsScrollIndicatorInsets={false}
                scrollIndicatorInsets={scrollIndicatorInsets}
                showsVerticalScrollIndicator={Platform.OS !== 'android'}
                refreshProgressViewOffset={refreshProgressViewOffset}
                onTopicPress={onTopicPress}
                onScroll={handleScroll}
                isActive={isActive}
            />
            {indicator}
        </View>
    );
};

/**
 * Harbor 原生首頁：多視圖話題列表（分類／標籤入口在側邊抽屜）。
 */
const ForumPage = ({ navigation: drawerNavigation }) => {
    const navigation = drawerNavigation.getParent();
    const { theme } = useTheme();
    const { isCompact, isExpanded } = useWindowSizeClass();
    const insets = useSafeAreaInsets();
    const tabBarHeight = useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    const backgroundColor = theme.harbor_bg_color;
    const { t } = useTranslation('harbor');
    const {
        status,
        policies,
        login,
        chatUnreadCount,
        refreshChatUnreadCount,
    } = useHarborSession();
    const isFocused = useIsFocused();
    const forumBadge = useContext(HarborForumBadgeContext);
    const pagerRef = useRef(null);
    const blurTarget = useRef(null);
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
    const [searchOrigin, setSearchOrigin] = useState(null);
    const searching = searchOrigin !== null;
    const closeSearch = useCallback(() => setSearchOrigin(null), []);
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
    const [swipeStarted, setSwipeStarted] = useState(false);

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

    const showNewTopics = isFocused && !searching && forumBadge?.pending;
    useEffect(() => {
        if (!showNewTopics || currentViewRef.current === 'latest') {
            return;
        }
        const index = enabledViews.indexOf('latest');
        if (index >= 0) {
            currentViewRef.current = 'latest';
            syncSearchScroll('latest');
            setCurrentIndex(index);
            pagerRef.current?.setPageWithoutAnimation(index);
        }
    }, [enabledViews, forumBadge?.press, showNewTopics, syncSearchScroll]);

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
            ensureMounted(view);
            currentViewRef.current = view;
            syncSearchScroll(view);
            setCurrentIndex(index);
            pagerRef.current?.setPage(index);
            logToFirebase('harbor_feed_view', {
                view: VIEW_CONFIG[view].analytics,
            });
        },
        [enabledViews, ensureMounted, syncSearchScroll],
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

    const handleSessionPress = useCallback(async () => {
        if (policies.blocked) return policies.open();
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
                [{ text: t('確定') }],
            );
        }
    }, [login, policies.blocked, policies.open, status, t]);

    const sessionLabel = policies.blocked ? policies.reviewLabel :
        status === 'restoring'
            ? t('正在同步…')
            : status === 'authorizing'
                ? t('登入中…')
                : t('登入');

    const contentContainerStyle = useMemo(
        () => ({
            paddingTop: toolbarHeight + verticalScale(4),
        }),
        [toolbarHeight],
    );
    // 搜尋入口隨列表捲動，指示器只需避開固定工具列和浮動底欄。
    const scrollIndicatorInsets = useMemo(
        () => ({
            top: contentContainerStyle.paddingTop,
            bottom: isLiquidGlassSupported ? tabBarHeight : 0,
            right: 1,
        }),
        [contentContainerStyle, tabBarHeight],
    );
    const refreshProgressViewOffset = toolbarHeight + verticalScale(8);

    const handleToolbarLayout = useCallback(event => {
        const nextHeight = Math.ceil(event.nativeEvent.layout.height);
        setToolbarHeight(currentHeight =>
            currentHeight === nextHeight ? currentHeight : nextHeight,
        );
    }, []);

    const handleMenuPress = useCallback(() => {
        drawerNavigation.openDrawer();
    }, [drawerNavigation]);
    const handleSearchPress = useCallback(labelX => {
        const offset = scrollOffsetsRef.current[currentViewRef.current] ?? 0;
        setSearchOrigin({ labelX, top: contentContainerStyle.paddingTop - offset });
    }, [contentContainerStyle]);
    const handleChatPress = useCallback(() => {
        navigation.navigate('HarborChatList');
    }, [navigation]);
    const handleComposePress = useCallback(() => {
        if (policies.blocked) return policies.open();
        navigation.navigate('HarborComposer', {
            mode: 'newTopic',
        });
    }, [navigation, policies.blocked, policies.open]);

    const renderHeaderLeft = useCallback(() => (
        <HarborHeaderAction label={t('開啟選單')} icon="list" onPress={handleMenuPress} />
    ), [handleMenuPress, t]);

    const rightActions = useMemo(() => {
        const actions = [];
        if (status !== 'signedIn') {
            actions.push({
                label: sessionLabel,
                disabled: (status === 'restoring' && !policies.blocked) || status === 'authorizing',
                badge: status === 'signedOut' || status === 'expired' ? '' : null,
                onPress: handleSessionPress,
            });
        } else if (capabilities?.chat !== false) {
            actions.push({
                label: t('私聊'),
                icon: 'message-circle',
                badge: chatUnreadCount > 99 ? '99+' : chatUnreadCount > 0 ? chatUnreadCount : null,
                onPress: handleChatPress,
            });
        }
        actions.push({
            label: t('建立話題'),
            icon: 'plus',
            primary: true,
            onPress: handleComposePress,
        });
        return actions;
    }, [
        capabilities?.chat,
        chatUnreadCount,
        handleChatPress,
        handleComposePress,
        handleSessionPress,
        policies.blocked,
        sessionLabel,
        status,
        t,
    ]);
    const renderHeaderRight = useCallback(() => (
        <View style={styles.headerRight}>
            {rightActions.map(action => (
                <HarborHeaderAction key={action.icon || 'session'} {...action} />
            ))}
        </View>
    ), [rightActions]);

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
        // 首次橫滑先掛載骨架，放手選中後才請求該頁。
        if (pageScrollState === 'dragging') {setSwipeStarted(true);}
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

    return (
        <View style={[styles.page, { backgroundColor }]}>
            <View
                style={[
                    styles.contentClip,
                    isExpanded ? styles.splitContentClip : null,
                ]}>
                <HarborBlurTarget target={blurTarget} style={isExpanded ? styles.splitPager : styles.pager}>
                <AnimatedPagerView
                    ref={pagerRef}
                    scrollEnabled={!searching}
                    pointerEvents={searching ? 'none' : 'auto'}
                    accessibilityElementsHidden={searching}
                    importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'}
                    style={[
                        styles.pager,
                        isExpanded && Platform.OS !== 'android' ? styles.splitPager : null,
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
                            {mountedViews[view] || swipeStarted ? (
                                <HarborFeedPane
                                    view={view}
                                    deferLoad={!mountedViews[view]}
                                    forumBadge={view === 'latest' ? forumBadge : null}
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
                                    onSearchPress={handleSearchPress}
                                    searching={searching}
                                />
                            ) : null}
                        </View>
                    ))}
                </AnimatedPagerView>
                </HarborBlurTarget>
                <View
                    pointerEvents={searching ? 'none' : 'box-none'}
                    accessibilityElementsHidden={searching}
                    importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'}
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
                        onToolbarLayout={handleToolbarLayout}
                        headerHeight={toolbarHeight}
                        topInset={insets.top}
                        scrollY={scrollY}
                        blurTarget={blurTarget}
                        backgroundColor={backgroundColor}
                        isCompact={isCompact}
                    />
                </View>
                {searching ? (
                    <HarborFeedSearch
                        navigation={navigation}
                        origin={searchOrigin}
                        toolbarHeight={toolbarHeight}
                        onClose={closeSearch}
                        onTopicPress={isExpanded ? handleSplitTopicPress : undefined}
                        style={isExpanded && styles.splitSharedHeader}
                    />
                ) : null}
                {isExpanded ? (
                    <View
                        style={[styles.detailPane, { paddingTop: insets.top, backgroundColor: theme.bg_color }]}
                        onLayout={event =>
                            setDetailPaneWidth(event.nativeEvent.layout.width)
                        }>
                        {selectedTopic ? (
                            <HarborTopicDetail
                                key={selectedTopic.id}
                                route={{
                                    params: {
                                        topicId: selectedTopic.id,
                                        topicTitle: selectedTopic.title,
                                        initialPost: selectedTopic.initialPost,
                                        initialReplyCount: selectedTopic.replyCount,
                                        postNumber: selectedTopic.postNumber,
                                        searchHighlight: selectedTopic.searchHighlight,
                                        isWiki: isHarborWikiTopic(selectedTopic),
                                    },
                                }}
                                navigation={navigation}
                                isSplitPane
                                availableWidth={detailPaneWidth}
                            />
                        ) : null}
                    </View>
                ) : null}
            </View>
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
    headerRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
    },
    sharedHeader: {
        position: 'absolute',
        top: 0,
        right: 0,
        left: 0,
        zIndex: 10,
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
                    backgroundColor: theme.harbor_bg_color,
                },
                swipeEdgeWidth: scale(38),
                swipeMinDistance: scale(18),
                drawerHideStatusBarOnOpen: false,
            }}>
            <Drawer.Screen
                name="HarborHome"
                component={ForumPage}
                options={{ title: 'Harbor' }}
            />
        </Drawer.Navigator>
    );
};

export default createHarborNativeStack(HarborDrawerNavigator);

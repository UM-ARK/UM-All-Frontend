import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, useWindowDimensions, View } from 'react-native';

import { useTheme } from './components/ThemeContext';

import { scale, verticalScale } from 'react-native-size-matters';
import { SafeAreaInsetsContext, SafeAreaListener, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SafeAreaView } from 'react-native-screens/experimental';

import { useTranslation } from 'react-i18next';

// 原生 Tab Bar 元件，iOS 使用下方實作，Android 使用上方實作
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';

import FeaturesScreen from './pages/TabbarPages/features';
import NewsScreen from './pages/TabbarPages/info';
import ForumPage from './pages/TabbarPages/arkHarbor';
import CourseTab from './pages/TabbarPages/course';
import MyScreen from './pages/TabbarPages/my';

import { BookBookmark } from 'phosphor-react-native/src/icons/BookBookmark';
import { ChatCircleDots } from 'phosphor-react-native/src/icons/ChatCircleDots';
import { Newspaper } from 'phosphor-react-native/src/icons/Newspaper';
import { SquaresFour } from 'phosphor-react-native/src/icons/SquaresFour';
import { UserCircle } from 'phosphor-react-native/src/icons/UserCircle';
import { uiStyle } from './components/ThemeContext';
import { isLiquidGlassSupported } from './utils/glassEffect';
import { useWindowSizeClass } from './utils/windowSizeClass';
import { createTabNativeStack } from './navigation/createTabNativeStack';
import { TAB_HOME } from './navigation/tabRoutes';
import { useAppReducedMotion } from './contexts/ReducedMotionContext';
import { useHarborSession } from './contexts/HarborSessionContext';
import { useAppUpdate } from './contexts/AppUpdateContext';
import { fetchHarborForumBadgeSnapshot } from './utils/harbor/harborApi';
import {
    acknowledgeHarborForumBadgeState,
    calculateHarborMyTabBadgeTotal,
    createHarborForumBadgeState,
    formatHarborTabBadge,
    getHarborForumBadgeCount,
    HARBOR_FORUM_BADGE_GUEST_SCOPE,
    loadHarborForumBadgeState,
    saveHarborForumBadgeState,
    updateHarborForumBadgeState,
} from './utils/harbor/harborBadge';

// 圖示說明
const tabIconDescription = {
    NewsTabbar: '資訊',
    ForumTabbar: '論壇',
    CourseTab: '選課',
    FeaturesTabbar: '服務',
    MyTabbar: '我的',
};

// 在元件外建立各分頁的導覽棧，更新角標或切換主題時保留返回歷史。
const NewsNativeStack = createTabNativeStack({
    tab: 'NewsTabbar',
    HomeComponent: NewsScreen,
});
const CourseNativeStack = createTabNativeStack({
    tab: 'CourseTab',
    HomeComponent: CourseTab,
    getHomeOptions: ({ isLarge }) => ({ headerShown: !isLarge }),
});
const FeaturesNativeStack = createTabNativeStack({
    tab: 'FeaturesTabbar',
    HomeComponent: FeaturesScreen,
});
const MyNativeStack = createTabNativeStack({
    tab: 'MyTabbar',
    HomeComponent: MyScreen,
    getHomeOptions: () => ({ headerShown: false }),
});

const tabScreen = {
    NewsTabbar: NewsNativeStack,
    ForumTabbar: ForumPage,
    CourseTab: CourseNativeStack,
    FeaturesTabbar: FeaturesNativeStack,
    MyTabbar: MyNativeStack,
};

const IPAD_FLOATING_TAB_BAR_FALLBACK_HEIGHT = 50;

const IOSNativeTabScreen = props => {
    const Screen = tabScreen[props.route.name];
    const parentInsets = useSafeAreaInsets();
    const [tabTopInset, setTabTopInset] = useState(parentInsets.top);
    const { isLarge } = useWindowSizeClass();
    const needsFloatingTabInset =
        props.route.name === 'CourseTab' &&
        isLarge &&
        Platform.isPad &&
        Number.parseInt(Platform.Version, 10) >= 26;

    // iPadOS 原生浮動頂部 Tab Bar（tabSidebar）只反映在 Tab 子視圖的
    // safeAreaInsets.top；只合併頂部安全區，保留外層 bottom 與水平 inset 避免與底欄高度疊加
    const handleSafeAreaChange = useCallback(({ insets: nextInsets }) => {
        const nextTop = nextInsets?.top ?? 0;
        setTabTopInset(currentTop =>
            Math.abs(currentTop - nextTop) > 0.5 ? nextTop : currentTop,
        );
    }, []);

    const mergedInsets = useMemo(() => {
        const measuredTop = Math.max(parentInsets.top, tabTopInset);
        // 選課分屏沒有原生導覽列；若子視圖只回報狀態列，先預留浮動 Tab Bar 的高度。
        const top = needsFloatingTabInset && measuredTop === parentInsets.top
            ? parentInsets.top + IPAD_FLOATING_TAB_BAR_FALLBACK_HEIGHT
            : measuredTop;
        if (top === parentInsets.top) {
            return parentInsets;
        }
        return {
            ...parentInsets,
            top,
        };
    }, [needsFloatingTabInset, parentInsets, tabTopInset]);

    return (
        <SafeAreaView style={{ flex: 1 }} edges={{ left: true, right: true }}>
            <SafeAreaListener
                style={{ flex: 1 }}
                onChange={handleSafeAreaChange}>
                <SafeAreaInsetsContext.Provider value={mergedInsets}>
                    <Screen {...props} />
                </SafeAreaInsetsContext.Provider>
            </SafeAreaListener>
        </SafeAreaView>
    );
};

// iOS 原生 Tab Bar 使用 Phosphor 模板圖（未選中 regular / 選中 duotone），保留原生液態玻璃與系統著色
const iosTabIconConfig = {
    NewsTabbar: {
        regular: require('./static/img/tabbar/news-regular.png'),
        duotone: require('./static/img/tabbar/news-duotone.png'),
    },
    ForumTabbar: {
        regular: require('./static/img/tabbar/forum-regular.png'),
        duotone: require('./static/img/tabbar/forum-duotone.png'),
    },
    CourseTab: {
        regular: require('./static/img/tabbar/course-regular.png'),
        duotone: require('./static/img/tabbar/course-duotone.png'),
    },
    FeaturesTabbar: {
        regular: require('./static/img/tabbar/features-regular.png'),
        duotone: require('./static/img/tabbar/features-duotone.png'),
    },
    MyTabbar: {
        regular: require('./static/img/tabbar/my-regular.png'),
        duotone: require('./static/img/tabbar/my-duotone.png'),
    },
};

// Android Phosphor 圖標映射（未選中 regular / 選中 duotone）
const androidTabIconConfig = {
    NewsTabbar: Newspaper,
    ForumTabbar: ChatCircleDots,
    CourseTab: BookBookmark,
    FeaturesTabbar: SquaresFour,
    MyTabbar: UserCircle,
};

// 論壇更新角標一般刷新間隔
const FORUM_BADGE_STALE_MS = 5 * 60 * 1000;

// 保持 Navigator 元件穩定，避免視窗縮放時重設目前分頁
const IOSNativeTabs = createNativeBottomTabNavigator();
const AndroidBottomTabs = createBottomTabNavigator();

// Android 內容區沿用 React Navigation 預設高度；底部為系統 inset（保底避免貼手勢條）
const ANDROID_TAB_BAR_CONTENT_HEIGHT = 49;
const ANDROID_TAB_BAR_MIN_BOTTOM_INSET = 8;
const ANDROID_TAB_ICON_SIZE = 24;

/**
 * 取得 Tab Bar 樣式（iOS 勿硬編碼純白，深色模式下會與主題脫節）
 */
const getTabBarStyle = (theme, insets, route) => {
    // 只看分頁棧的直接子頁，抽屜和選課段落仍屬首頁。
    const screen = getFocusedRouteNameFromRoute(route);
    // 卡片浮在推薦頁上方，拖動時仍看見原來的底欄。
    const hidden = screen && screen !== TAB_HOME[route.name] && screen !== 'HomeCardDetail';
    if (Platform.OS === 'ios') {
        return {
            // 顯隱時保留同一套外觀，避免轉場途中切回系統預設底色。
            ...(hidden && { display: 'none' }),
            backgroundColor: isLiquidGlassSupported
                ? 'transparent'
                : theme.bg_color,
            borderTopWidth: 0,
        };
    }
    if (hidden) {
        return { display: 'none' };
    }
    // 部分機型 insets.bottom 偏小甚至為 0，但仍有手勢白條，需保底
    const bottomInset = Math.max(
        insets?.bottom ?? 0,
        verticalScale(ANDROID_TAB_BAR_MIN_BOTTOM_INSET),
    );
    return {
        backgroundColor: theme.bg_color,
        borderTopColor: theme.isLight
            ? 'rgba(0,0,0,0.1)'
            : 'rgba(255,255,255,0.1)',
        borderTopWidth: 0.5,
        elevation: 0,
        zIndex: 1,
        ...theme.tabBarShadow,
        // 高度只加一次 bottomInset；icon/文字緊湊靠 item 樣式，不靠加高內容區
        height: ANDROID_TAB_BAR_CONTENT_HEIGHT + bottomInset,
        paddingBottom: bottomInset,
        paddingTop: 0,
    };
};

// iOS Tab Bar 類別
class IOSTabbar {
    constructor(
        t,
        insets,
        theme,
        isLandscape,
        labelFontSize,
        useSidebar,
        badges,
        badgeListeners,
        reducedMotion,
    ) {
        this.Tabs = IOSNativeTabs;
        this.theme = theme;
        this.badges = badges || {};
        this.badgeListeners = badgeListeners || {};
        this.getTabbarIcon = (routeName, focused) => {
            const iconSet = iosTabIconConfig[routeName];
            if (!iconSet) {
                return {
                    type: 'sfSymbol',
                    name: 'questionmark.circle',
                };
            }
            return {
                type: 'image',
                source: focused ? iconSet.duotone : iconSet.regular,
                tinted: true,
            };
        };
        this.createTabScreen = name => {
            const tabBarBadge = this.badges[name];
            const listeners = this.badgeListeners[name];
            return (
                <this.Tabs.Screen
                    name={name}
                    component={IOSNativeTabScreen}
                    options={{
                        title: t(tabIconDescription[name]),
                        tabBarBadge,
                        tabBarBadgeStyle: {
                            backgroundColor: this.theme.unread,
                        },
                    }}
                    listeners={
                        listeners ? () => listeners : undefined
                    }
                />
            );
        };
        this.createTabbar = () => {
            return (
                <this.Tabs.Navigator
                    screenOptions={({ route }) => ({
                        tabBarLabelStyle: {
                            ...uiStyle.defaultText,
                            fontSize: labelFontSize,
                            fontWeight: '600',
                        },
                        tabBarActiveTintColor: theme.themeColor,
                        tabBarInactiveTintColor: theme.black.main,
                        tabBarStyle: getTabBarStyle(theme, insets, route),
                        // 傳統底欄的垂直動畫會與頁面推入重疊，返回後才滑回畫面。
                        tabBarVisibilityAnimationEnabled: isLiquidGlassSupported && !reducedMotion,
                        translucent: isLiquidGlassSupported ? true : false,
                        tabBarIcon: ({ focused }) =>
                            this.getTabbarIcon(route.name, focused),
                        tabBarShowLabel: useSidebar || !isLandscape,
                        tabBarControllerMode: useSidebar
                            ? 'tabSidebar'
                            : 'tabBar',
                        tabBarMinimizeBehavior: 'none',
                    })}>
                    {Object.keys(tabScreen).map(name =>
                        this.createTabScreen(name),
                    )}
                </this.Tabs.Navigator>
            );
        };
    }
}

// Android Tab Bar 類別
class AndroidTabbar {
    constructor(
        t,
        insets,
        theme,
        isLandscape,
        labelFontSize,
        useSidebar,
        badges,
        badgeListeners,
    ) {
        this.Tabs = AndroidBottomTabs;
        this.theme = theme;
        this.badges = badges || {};
        this.badgeListeners = badgeListeners || {};

        this.getTabbarIcon = (routeName, focused, color) => {
            const IconComponent = androidTabIconConfig[routeName] || SquaresFour;
            return (
                <IconComponent
                    size={ANDROID_TAB_ICON_SIZE}
                    color={color}
                    weight={focused ? 'duotone' : 'regular'}
                />
            );
        };

        this.createTabScreen = name => {
            const tabBarBadge = this.badges[name];
            const listeners = this.badgeListeners[name];
            return (
                <this.Tabs.Screen
                    name={name}
                    component={tabScreen[name]}
                    options={{
                        tabBarIcon: ({ focused, color }) =>
                            this.getTabbarIcon(name, focused, color),
                        title: t(tabIconDescription[name]),
                        tabBarBadge,
                        tabBarBadgeStyle: {
                            backgroundColor: this.theme.unread,
                        },
                    }}
                    listeners={() => ({
                        tabPress: event => {
                            listeners?.tabPress?.(event);
                        },
                        ...(listeners?.focus ? { focus: listeners.focus } : {}),
                    })}
                />
            );
        };

        this.createTabbar = () => {
            // 勿在此包 SafeAreaView（edges top）：各分頁已自行處理頂部 insets，否則與
            // NewsScreen / CourseSim 等重疊會導致 Android 頂部留白過大或佈局異常
            return (
                <View style={{ flex: 1, backgroundColor: theme.bg_color }}>
                    <this.Tabs.Navigator
                        screenOptions={({ route }) => ({
                            headerShown: false,
                            // 對齊 iOS：icon 與文字貼緊；底部空隙只留給系統手勢條
                            tabBarLabelStyle: {
                                ...uiStyle.defaultText,
                                fontSize: labelFontSize,
                                fontWeight: '600',
                                lineHeight: labelFontSize + 2,
                                includeFontPadding: false,
                                // 略為上拉，對齊 iOS icon/文字貼緊感
                                marginTop: -2,
                                paddingTop: 0,
                                paddingBottom: 0,
                            },
                            tabBarIconStyle: {
                                // 覆寫 uikit 預設 28 高容器，避免 icon 下方留白把文字撐開
                                width: ANDROID_TAB_ICON_SIZE,
                                height: ANDROID_TAB_ICON_SIZE,
                                marginTop: 0,
                                marginBottom: 0,
                            },
                            tabBarActiveTintColor: theme.themeColor,
                            tabBarInactiveTintColor: theme.black.main,
                            tabBarStyle: getTabBarStyle(theme, insets, route),
                        })}
                        initialRouteName={'NewsTabbar'}>
                        {Object.keys(tabScreen).map(name =>
                            this.createTabScreen(name),
                        )}
                    </this.Tabs.Navigator>
                </View>
            );
        };
    }
}

// 工廠函式
export const tabbarFactory = (
    platform,
    t,
    insets,
    theme,
    isLandscape,
    labelFontSize,
    useSidebar,
    badges,
    badgeListeners,
    reducedMotion,
) => {
    let tabbarClass = null;
    if (platform === 'ios') {
        tabbarClass = IOSTabbar;
    } else {
        tabbarClass = AndroidTabbar;
    }

    return new tabbarClass(
        t,
        insets,
        theme,
        isLandscape,
        labelFontSize,
        useSidebar,
        badges,
        badgeListeners,
        reducedMotion,
    ).createTabbar();
};

const Tabbar = () => {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const { hasUpdate } = useAppUpdate();
    const { t } = useTranslation(['common', 'home']);
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const {
        status,
        user,
        inboxUnreadCount,
        chatUnreadCount,
        reviewCount,
        refresh,
        refreshInboxUnreadCount,
        refreshChatUnreadCount,
    } = useHarborSession();
    const [forumBadgeState, setForumBadgeState] = useState(() =>
        createHarborForumBadgeState(),
    );
    const forumBadgeRequestRef = useRef(0);
    const forumBadgeLastRefreshAtRef = useRef(0);
    const forumBadgeStateRef = useRef(forumBadgeState);
    const forumBadgeStorageReadyRef = useRef(false);
    const forumBadgeAcknowledgePendingRef = useRef(false);
    const forumBadgeAcknowledgeScopeRef = useRef('');
    const [forumBadgeStorageReady, setForumBadgeStorageReady] =
        useState(false);
    const isSignedIn = status === 'signedIn' && !!user;
    const signedInUsername = isSignedIn ? user.username : '';
    const forumBadgeScope = signedInUsername ||
        (status === 'signedOut' || status === 'expired'
            ? HARBOR_FORUM_BADGE_GUEST_SCOPE
            : '');
    const isGuestForumBadge =
        forumBadgeScope === HARBOR_FORUM_BADGE_GUEST_SCOPE;

    // 跟隨 iPad Stage Manager 與 Mac 視窗大小即時切換導覽模式
    const isLandscape = width > height;
    const interfaceIdiom = Platform.constants?.interfaceIdiom;
    const useSidebar =
        Platform.OS === 'ios' &&
        width >= 768 &&
        (Platform.isPad || Platform.isMacCatalyst || interfaceIdiom === 'mac');

    // 字體大小
    const labelFontSize = isLandscape ? verticalScale(10) : scale(10);

    const myTabBadgeTotal = isSignedIn
        ? calculateHarborMyTabBadgeTotal(
            inboxUnreadCount,
            chatUnreadCount,
            reviewCount,
        )
        : 0;

    const refreshForumBadge = useCallback(
        async ({ acknowledge = false } = {}) => {
            if (!forumBadgeScope || !forumBadgeStorageReadyRef.current) {
                if (acknowledge) {
                    forumBadgeAcknowledgePendingRef.current = true;
                    forumBadgeAcknowledgeScopeRef.current = forumBadgeScope;
                }
                return;
            }

            const shouldAcknowledge =
                acknowledge ||
                (forumBadgeAcknowledgePendingRef.current &&
                    forumBadgeAcknowledgeScopeRef.current ===
                        forumBadgeScope);
            if (
                !shouldAcknowledge &&
                Date.now() - forumBadgeLastRefreshAtRef.current <
                    FORUM_BADGE_STALE_MS
            ) {
                return;
            }
            const currentState = forumBadgeStateRef.current;
            const requestId = forumBadgeRequestRef.current + 1;
            forumBadgeRequestRef.current = requestId;
            try {
                const snapshot = await fetchHarborForumBadgeSnapshot({
                    publicOnly: isGuestForumBadge,
                    since: shouldAcknowledge
                        ? undefined
                        : currentState.acknowledgedAt,
                });
                if (forumBadgeRequestRef.current === requestId) {
                    forumBadgeLastRefreshAtRef.current = Date.now();
                    setForumBadgeState(previousState => {
                        const nextState = updateHarborForumBadgeState(
                            previousState,
                            forumBadgeScope,
                            snapshot,
                            { acknowledge: shouldAcknowledge },
                        );
                        forumBadgeStateRef.current = nextState;
                        return nextState;
                    });
                    forumBadgeAcknowledgePendingRef.current = false;
                    forumBadgeAcknowledgeScopeRef.current = '';
                }
            } catch {
                // 角標失敗時保留上次數值，避免閃爍消失
            }
        },
        [forumBadgeScope, isGuestForumBadge],
    );

    useEffect(() => {
        let active = true;
        forumBadgeRequestRef.current += 1;
        forumBadgeLastRefreshAtRef.current = 0;
        forumBadgeStorageReadyRef.current = false;
        if (
            forumBadgeAcknowledgeScopeRef.current !== forumBadgeScope
        ) {
            forumBadgeAcknowledgePendingRef.current = false;
            forumBadgeAcknowledgeScopeRef.current = '';
        }
        setForumBadgeStorageReady(false);

        if (!forumBadgeScope) {
            const nextState = createHarborForumBadgeState();
            forumBadgeStateRef.current = nextState;
            setForumBadgeState(nextState);
            return () => {
                active = false;
            };
        }

        loadHarborForumBadgeState(forumBadgeScope).then(restoredState => {
            if (!active) {
                return;
            }
            const nextState =
                forumBadgeAcknowledgePendingRef.current &&
                forumBadgeAcknowledgeScopeRef.current === forumBadgeScope
                ? acknowledgeHarborForumBadgeState(
                      restoredState,
                      forumBadgeScope,
                  )
                : restoredState;
            forumBadgeStateRef.current = nextState;
            setForumBadgeState(nextState);
            forumBadgeStorageReadyRef.current = true;
            setForumBadgeStorageReady(true);
        });

        return () => {
            active = false;
        };
    }, [forumBadgeScope]);

    useEffect(() => {
        if (!forumBadgeStorageReady || !forumBadgeScope) {
            return undefined;
        }

        refreshForumBadge();
        const subscription = AppState.addEventListener('change', nextState => {
            if (nextState === 'active') {
                refreshForumBadge();
            }
        });

        return () => {
            forumBadgeRequestRef.current += 1;
            subscription.remove();
        };
    }, [
        forumBadgeStorageReady,
        forumBadgeScope,
        refreshForumBadge,
    ]);

    useEffect(() => {
        forumBadgeStateRef.current = forumBadgeState;
        if (
            forumBadgeStorageReady &&
            forumBadgeState.username === forumBadgeScope
        ) {
            saveHarborForumBadgeState(forumBadgeState).catch(() => {});
        }
    }, [
        forumBadgeState,
        forumBadgeStorageReady,
        forumBadgeScope,
    ]);

    const acknowledgeForumBadge = useCallback(() => {
        if (!forumBadgeScope) {
            return;
        }
        forumBadgeRequestRef.current += 1;
        forumBadgeAcknowledgePendingRef.current = true;
        forumBadgeAcknowledgeScopeRef.current = forumBadgeScope;
        setForumBadgeState(currentState => {
            const nextState = acknowledgeHarborForumBadgeState(
                currentState,
                forumBadgeScope,
            );
            forumBadgeStateRef.current = nextState;
            return nextState;
        });
    }, [forumBadgeScope]);

    const forumNewTopicsSinceEntry = getHarborForumBadgeCount(
        forumBadgeState,
        forumBadgeScope,
    );

    const badges = useMemo(
        () => ({
            NewsTabbar: hasUpdate ? '•' : undefined,
            ForumTabbar: formatHarborTabBadge(
                forumNewTopicsSinceEntry,
            ),
            MyTabbar: formatHarborTabBadge(myTabBadgeTotal),
        }),
        [
            forumNewTopicsSinceEntry,
            myTabBadgeTotal,
            hasUpdate,
        ],
    );

    const badgeListeners = useMemo(
        () => ({
            NewsTabbar: {
                focus: refreshForumBadge,
            },
            ForumTabbar: {
                tabPress: acknowledgeForumBadge,
                focus: () => {
                    acknowledgeForumBadge();
                    refreshForumBadge({ acknowledge: true });
                },
            },
            CourseTab: {
                focus: refreshForumBadge,
            },
            FeaturesTabbar: {
                focus: refreshForumBadge,
            },
            MyTabbar: {
                focus: () => {
                    refreshForumBadge();
                    if (isSignedIn) {
                        Promise.allSettled([
                            refresh(),
                            refreshInboxUnreadCount(),
                            refreshChatUnreadCount(),
                        ]);
                    }
                },
            },
        }),
        [
            acknowledgeForumBadge,
            isSignedIn,
            refresh,
            refreshChatUnreadCount,
            refreshInboxUnreadCount,
            refreshForumBadge,
        ],
    );

    const TabbarComponent = tabbarFactory(
        Platform.OS,
        t,
        insets,
        theme,
        isLandscape,
        labelFontSize,
        useSidebar,
        badges,
        badgeListeners,
        reducedMotion,
    );

    return TabbarComponent;
};

export default Tabbar;

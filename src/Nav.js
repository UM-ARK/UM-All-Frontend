// 專門存放路由，其他頁面可使用this.props.navigation.navigate("對應下方創建棧的路由名")進行跳轉
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import {
    NavigationContainer,
    StackActions,
    useNavigationContainerRef,
    DefaultTheme,
    DarkTheme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as QuickActions from 'expo-quick-actions';
import { useTranslation } from 'react-i18next';

// 本地頁面，首字母需大寫
import Tabbar from './Tabbar';
import HomeCardDetail, { homeCardDetailOptions } from './pages/TabbarPages/info/home/HomeCardDetail';
import { getNativeStackScreenOptions } from './navigation/nativeStackOptions';
import { dismissModalsAndRun, navigateAfterDismissingModals } from './navigation/modalNavigation';
import { getEntryTab, navigateToTabHome, navigateToTabScreen } from './navigation/tabRoutes';
import { LocalCourseSheetScreen } from './pages/TabbarPages/course/pages/what2Reg/components/LocalCourseSheet';
import { useTheme } from './components/ThemeContext';
import { appShareScreenLayout } from './contexts/AppShareContext';
import { useHarborSession } from './contexts/HarborSessionContext';
import { invalidateHarborInboxFirstPages } from './utils/harbor/harborInboxQueries';
import { useCampusPresence } from './utils/campusSubscription';
import { useContentStatsSession } from './utils/contentStats';
import { usePushRegistration } from './contexts/PushRegistrationContext';
import { useAppReducedMotion } from './contexts/ReducedMotionContext';
import { APP_LINKING } from './utils/appLinks';
import { createNavigationScreenTracker } from './utils/navigationAnalytics';
import { logPushEvent } from './utils/pushLogger';
import { getCampusPushNavigationTarget, getHarborPushNavigationTarget } from './utils/pushNavigation';
import { isCampusDigestEnabled, setPendingCampusDigest } from './utils/campusDigest';
import { useWindowSizeClass } from './utils/windowSizeClass';
import { setReviewOverlay, startStoreReview } from './utils/storeReview';

const Stack = createNativeStackNavigator();

function openPushTarget(navigation, target) {
    const { routeName, params } = target;
    dismissModalsAndRun(navigation, () => {
        const tabs = navigation.getRootState().routes.find(route => route.name === 'Tabbar')?.state;
        const activeTab = tabs?.routes[tabs.index];
        if (params && activeTab?.name === getEntryTab(routeName) && navigation.getCurrentRoute()?.name === routeName) {
            // 連續點開同類通知時，讓新詳情頁獨立載入，避免沿用上一則的狀態。
            navigation.dispatch(StackActions.push(routeName, params));
        } else {
            navigateToTabScreen(navigation, routeName, params);
        }
    }, { targetRouteName: routeName, targetParams: params });
}

const Nav = () => {
    const { theme } = useTheme();
    const { isLarge } = useWindowSizeClass();
    const reducedMotion = useAppReducedMotion();
    const { t } = useTranslation(['common', 'features', 'event', 'home', 'my']);
    const {
        authorizationPhase,
        consumeLoginIntent,
        loginReview,
        pendingLoginIntent,
        policies,
        refreshChatUnreadCount,
        refreshInboxUnreadCount,
        refreshReviewCount,
        sessionGeneration,
        status: harborStatus,
        user: harborUser,
    } = useHarborSession();
    useCampusPresence(harborStatus, harborUser?.id);
    useContentStatsSession(harborStatus);
    const {
        consumePendingNotificationResponse,
        pendingNotificationResponse,
    } = usePushRegistration();
    const navigationRef = useNavigationContainerRef();
    useEffect(() => startStoreReview(navigationRef), [navigationRef]);
    const blocksReview = Boolean(authorizationPhase || loginReview || policies?.visible || pendingNotificationResponse);
    useEffect(() => {
        if (!blocksReview) return;
        setReviewOverlay(navigationRef, true);
        return () => setReviewOverlay(navigationRef, false);
    }, [blocksReview, navigationRef]);
    const screenTrackerRef = useRef(null);
    if (!screenTrackerRef.current) {
        screenTrackerRef.current = createNavigationScreenTracker();
    }
    // 冷啟動：首 render 就暫存 initial，避免 onReady 早於 useEffect 而漏導航
    const pendingQuickActionRef = useRef(QuickActions.initial ?? null);
    const handledLoginIntentRef = useRef(null);

    // 與 ThemeContext 對齊，否則透明標題列下會透出 Navigation 預設淺色底（深色模式頂部出現白條）
    const navigationTheme = useMemo(() => {
        const base = theme.isLight ? DefaultTheme : DarkTheme;
        return {
            ...base,
            colors: {
                ...base.colors,
                primary: theme.themeColor,
                background: theme.bg_color,
                card: theme.white,
                text: theme.black.main,
                notification: theme.unread,
            },
        };
    }, [theme]);

    // 深層連結：若目前有 Modal 頁，先退掉 Modal 再處理 APP_LINKING
    const linking = useMemo(() => ({
        ...APP_LINKING,
        subscribe(listener) {
            const subscription = Linking.addEventListener('url', ({ url }) => {
                if (
                    navigationRef.isReady() &&
                    typeof url === 'string' &&
                    APP_LINKING.prefixes.some(prefix => url.startsWith(prefix))
                ) {
                    dismissModalsAndRun(navigationRef, () => listener(url));
                    return;
                }
                listener(url);
            });
            return () => subscription.remove();
        },
    }), [navigationRef]);

    const handleQuickAction = useCallback(
        action => {
            if (!action) {
                return;
            }

            if (!navigationRef.isReady()) {
                pendingQuickActionRef.current = action;
                return;
            }

            switch (action.id) {
                case 'bus':
                    dismissModalsAndRun(navigationRef, () => navigateToTabScreen(navigationRef, 'Bus'));
                    break;
                case 'search':
                    dismissModalsAndRun(navigationRef, () => navigateToTabScreen(navigationRef, 'Search'));
                    break;
                default:
                    break;
            }
        },
        [navigationRef],
    );

    // 消費暫存的快捷操作（onReady / useEffect 雙邊兜底）
    const flushPendingQuickAction = useCallback(() => {
        const pendingAction = pendingQuickActionRef.current;
        if (!pendingAction || !navigationRef.isReady()) {
            return;
        }
        pendingQuickActionRef.current = null;
        // 延一幀，確保 Stack 子導覽已掛載
        requestAnimationFrame(() => {
            handleQuickAction(pendingAction);
        });
    }, [handleQuickAction, navigationRef]);

    const flushPendingLoginIntent = useCallback(() => {
        if (!pendingLoginIntent || !navigationRef.isReady()) {
            return;
        }

        const intentId = `${pendingLoginIntent.createdAt}:${pendingLoginIntent.routeName}`;
        if (handledLoginIntentRef.current === intentId) {
            return;
        }
        handledLoginIntentRef.current = intentId;
        requestAnimationFrame(() => {
            const { routeName, params } = pendingLoginIntent;
            if (routeName === 'Tabbar') {
                dismissModalsAndRun(navigationRef, () => navigateToTabHome(navigationRef, params?.screen, params?.params));
            } else {
                // 登入後留在原來的分頁，保留待回覆的帖子及編輯器。
                navigateAfterDismissingModals(navigationRef, routeName, params);
            }
            consumeLoginIntent().catch(() => { });
        });
    }, [consumeLoginIntent, navigationRef, pendingLoginIntent]);

    const flushPendingNotificationResponse = useCallback(() => {
        if (!pendingNotificationResponse || !navigationRef.isReady()) {
            return;
        }

        const data = pendingNotificationResponse.notification?.request?.content
            ?.data;
        if (data?.source === 'activity' && data.type === 'campus_event') {
            const target = getCampusPushNavigationTarget(
                data, pendingNotificationResponse.notification.request.content.body,
            );
            consumePendingNotificationResponse();
            logPushEvent('notification.response.handled', {
                result: target?.kind || 'invalid_campus_event',
            });
            if (!target) {
                Alert.alert(t('暫時無法開啟此通知的內容。'));
                return;
            }
            requestAnimationFrame(() => {
                openPushTarget(navigationRef, target);
            });
            return;
        }
        // 舊版摘要仍開啟推薦分頁。
        if (
            isCampusDigestEnabled() &&
            data?.source === 'activity' &&
            data?.type === 'campus_digest' &&
            typeof data?.keys === 'string' &&
            data.keys.trim()
        ) {
            const keys = setPendingCampusDigest(data.keys, 'push');
            if (!keys) {
                consumePendingNotificationResponse();
                return;
            }
            logPushEvent('notification.response.handled', {
                result: 'campus_digest',
            });
            requestAnimationFrame(() => {
                dismissModalsAndRun(navigationRef, () => navigateToTabHome(navigationRef, 'NewsTabbar'));
                consumePendingNotificationResponse();
            });
            return;
        }

        if (data?.source !== 'harbor') {
            consumePendingNotificationResponse();
            logPushEvent('notification.response.handled', {result: 'unsupported_source'});
            return;
        }

        if (
            harborStatus === 'restoring' ||
            harborStatus === 'authorizing'
        ) {
            return;
        }

        const notificationHarborUserId = Number(data?.harborUserId);
        const currentHarborUserId = Number(harborUser?.id);
        const hasNotificationHarborUserId =
            Number.isSafeInteger(notificationHarborUserId) &&
            notificationHarborUserId > 0;
        const hasCurrentHarborUserId =
            Number.isSafeInteger(currentHarborUserId) &&
            currentHarborUserId > 0;

        if (
            harborStatus === 'signedIn' &&
            hasNotificationHarborUserId &&
            !hasCurrentHarborUserId
        ) {
            return;
        }

        if (
            harborStatus !== 'signedIn' ||
            (hasNotificationHarborUserId &&
                notificationHarborUserId !== currentHarborUserId)
        ) {
            logPushEvent('notification.response.handled', {
                result:
                    harborStatus === 'signedIn'
                        ? 'account_mismatch'
                        : 'sign_in_required',
            });
            requestAnimationFrame(() => {
                dismissModalsAndRun(navigationRef, () => {
                    navigateToTabHome(navigationRef, 'MyTabbar');
                    Alert.alert(
                        t('需要 Harbor 登入'),
                        t('請登入接收此通知的 Harbor 帳號。'),
                        [{text: t('確定')}],
                    );
                });
                consumePendingNotificationResponse();
            });
            return;
        }

        const target = hasNotificationHarborUserId
            ? getHarborPushNavigationTarget(data, {
                sessionGeneration,
                receivedAt: pendingNotificationResponse.notification.date,
            })
            : {
                routeName: 'HarborInbox',
                params: undefined,
            };
        if (!target) {
            consumePendingNotificationResponse();
            logPushEvent('notification.response.handled', {
                result: 'unsupported_source',
            });
            return;
        }
        logPushEvent('notification.response.handled', {
            result: target.kind || 'inbox_account_unverified',
        });
        if (!target.params) {
            invalidateHarborInboxFirstPages(harborUser?.username);
        }
        Promise.allSettled([
            refreshInboxUnreadCount(),
            refreshChatUnreadCount(),
            ...(data.type === 'harbor_review' ? [refreshReviewCount()] : []),
        ]);
        requestAnimationFrame(() => {
            openPushTarget(navigationRef, target);
            consumePendingNotificationResponse();
        });
    }, [
        consumePendingNotificationResponse,
        harborStatus,
        harborUser?.id,
        harborUser?.username,
        navigationRef,
        pendingNotificationResponse,
        refreshChatUnreadCount,
        refreshInboxUnreadCount,
        refreshReviewCount,
        sessionGeneration,
        t,
    ]);

    const trackCurrentRoute = useCallback(() => {
        if (!navigationRef.isReady()) {
            return;
        }
        screenTrackerRef.current.trackRoute(navigationRef.getCurrentRoute(), {
            isLarge,
        });
    }, [isLarge, navigationRef]);

    const handleNavigationReady = useCallback(() => {
        trackCurrentRoute();
        flushPendingQuickAction();
        flushPendingLoginIntent();
        flushPendingNotificationResponse();
    }, [
        flushPendingLoginIntent,
        flushPendingNotificationResponse,
        flushPendingQuickAction,
        trackCurrentRoute,
    ]);

    useEffect(() => {
        const configureQuickActions = async () => {
            const supported = await QuickActions.isSupported();
            if (!supported) {
                return;
            }

            // 僅配置巴士、搜索；Android 不設 icon（系統會用 App 圖示）
            await QuickActions.setItems([
                {
                    id: 'bus',
                    title: t('校園巴士'),
                    subtitle: t('查看校巴到站情況'),
                    ...(Platform.OS === 'ios' ? { icon: 'symbol:bus' } : {}),
                },
                {
                    id: 'search',
                    title: t('搜索'),
                    subtitle: t('搜索關於澳大的一切'),
                    ...(Platform.OS === 'ios' ? { icon: 'search' } : {}),
                },
            ]);
        };

        configureQuickActions().catch(error => {
            console.warn('Quick Actions setup failed:', error);
        });

        // App 已開啟或位於背景時觸發
        const subscription = QuickActions.addListener(handleQuickAction);

        // 若 onReady 已先執行，這裡補導一次
        flushPendingQuickAction();

        return () => {
            subscription.remove();
        };
    }, [flushPendingQuickAction, handleQuickAction, t]);

    useEffect(() => {
        flushPendingLoginIntent();
    }, [flushPendingLoginIntent]);

    useEffect(() => {
        flushPendingNotificationResponse();
    }, [flushPendingNotificationResponse]);

    // 窗口寬度切換（如 iPad 分屏）時重新檢查當前路由是否需要上報
    useEffect(() => {
        trackCurrentRoute();
    }, [trackCurrentRoute]);

    return (
        <NavigationContainer
            ref={navigationRef}
            theme={navigationTheme}
            linking={linking}
            onReady={handleNavigationReady}
            onStateChange={trackCurrentRoute}>
            <Stack.Navigator
                initialRouteName="Tabbar"
                screenLayout={appShareScreenLayout}
                screenOptions={getNativeStackScreenOptions({
                    theme,
                    reducedMotion,
                })}>
                <Stack.Screen
                    name="Tabbar"
                    component={Tabbar}
                    options={{ headerShown: false }}
                />

                {/* Android 底欄在分頁棧外，卡片從最外層展開才能覆蓋整個畫面。 */}
                {Platform.OS === 'android' ? (
                    <Stack.Screen
                        name="HomeCardDetail"
                        component={HomeCardDetail}
                        options={homeCardDetailOptions}
                    />
                ) : null}
                <Stack.Screen
                    name="LocalCourseSheet"
                    component={LocalCourseSheetScreen}
                    options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        headerShown: false,
                        gestureEnabled: false,
                        contentStyle: { backgroundColor: 'transparent' },
                    }}
                />
            </Stack.Navigator>
        </NavigationContainer>
    );
};

export default Nav;

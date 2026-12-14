import React, { forwardRef, memo, useState, useRef, useEffect, useCallback, useImperativeHandle } from 'react';
import {
    Animated,
    ScrollView,
    View,
    TouchableOpacity,
    RefreshControl,
    Platform,
    AppState,
} from 'react-native';
import Reanimated, { useAnimatedRef } from 'react-native-reanimated';

// 本地工具
import Text from '../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import {
    BASE_URI,
    GET,
} from '../../../../utils/pathMap.js';
import EventPage from './EventPage.js';
import ModalBottom from '../../../../components/ModalBottom.js';
import { setAPPInfo, handleLogout } from '../../../../utils/storageKits.js';
import { useAppUpdate } from '../../../../contexts/AppUpdateContext';
import { trigger } from '../../../../utils/trigger.js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';
import TopScrollEdgeBackdrop from '../../../../components/TopScrollEdgeBackdrop';
import ScalePressable from '../../../../components/ScalePressable';
import Ionicons from '@react-native-vector-icons/ionicons';

const MIN_REFRESH_DURATION = 800;
const wait = duration => new Promise(resolve => setTimeout(resolve, duration));

const HomeScreen = forwardRef(function HomeScreen({
    navigation,
    topChromeHeight,
    useNativeLiquidGlassHeader = false,
}, ref) {
    const { theme } = useTheme();
    const { white, bg_color, black, themeColor, viewShadow } = theme;
    const { t } = useTranslation(['common', 'home']);
    const { hasUpdate, isPreviewMode, serverInfo, summaryLine, syncServerInfo, openUpdateSheet } = useAppUpdate();
    const [scrollY] = useState(() => new Animated.Value(0));

    // 狀態
    const [isShowModal, setIsShowModal] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [networkError, setNetworkError] = useState(false);
    const [isLoadMore, setIsLoadMore] = useState(false);

    // ref
    const eventPage = useRef(null);
    const scrollView = useAnimatedRef();
    const refreshingRef = useRef(false);

    useImperativeHandle(
        ref,
        () => ({
            scrollToTop: () => {
                scrollView.current?.scrollTo({ x: 0, y: 0, animated: true });
            },
        }),
        [],
    );

    // 生命週期
    useEffect(() => {
        getAppData(false);

        const subscription = AppState.addEventListener('change', handleAppStateChange);

        return () => {
            // componentWillUnmount
            subscription?.remove();
        };
    }, []);

    // 其餘方法轉為函式
    // App 從背景回到前景時：更新 App 資訊，但不自動重打活動 API，
    // 否則每次從多工或鎖定回來都會讓活動列表閃爍/重載，體感不佳。活動列表請用下拉重新整理。
    const handleAppStateChange = (nextAppState) => {
        if (nextAppState === 'active') {
            if (navigation?.isFocused()) {
                setIsLoading(true);
                getAppData(false);
            }
        }
    };

    const getAppData = async (isLogin) => {
        let URL = BASE_URI + GET.APP_INFO;
        setIsLoading(true);
        await axios
            .get(URL)
            .then(res => {
                let json = res.data;
                if (json.message == 'success') {
                    checkInfo(json.content, isLogin);
                }
            })
            .catch(err => {
                if (err.code == 'ERR_NETWORK' || err.code == 'ECONNABORTED') {
                    setNetworkError(true);
                }
            }).finally(() => {
                setIsLoading(false);
            });
    };

    const checkInfo = async (serverInfo, isLogin) => {
        try {
            const strAppInfo = await AsyncStorage.getItem('appInfo');
            if (strAppInfo == null) {
                setAPPInfo(serverInfo);
            } else {
                const appInfo = strAppInfo ? JSON.parse(strAppInfo) : {};
                // 服務器API更新，需要重新登錄
                if (
                    appInfo.API_version &&
                    appInfo.API_version != serverInfo.API_version
                ) {
                    if (isLogin) {
                        alert('服務器API更新，需要重新登錄');
                        handleLogout();
                    } else {
                        setAPPInfo(serverInfo);
                    }
                } else {
                    setAPPInfo(serverInfo);
                }
            }

            await syncServerInfo(serverInfo);
        } catch (e) {
            // console.error(e);
        }
        finally {
            setIsLoading(false);
            setNetworkError(false);
        }
    };

    // 下拉刷新：重打活動 API
    const onRefresh = useCallback(() => {
        return eventPage.current?.onRefresh?.();
    }, []);

    const handleRefresh = async () => {
        if (refreshingRef.current) {
            return;
        }

        refreshingRef.current = true;
        setIsRefreshing(true);

        try {
            await Promise.allSettled([
                onRefresh(),
                getAppData(),
                wait(MIN_REFRESH_DURATION),
            ]);
        } finally {
            refreshingRef.current = false;
            setIsRefreshing(false);
        }
    };

    // 打開/關閉底部Modal
    const tiggerModalBottom = () => setIsShowModal(!isShowModal);

    // 處理 Scroll：觸底加載更多數據
    const handleScroll = (event) => {
        const {layoutMeasurement, contentOffset, contentSize} = event.nativeEvent;
        scrollY.setValue(contentOffset.y);

        if (isLoading || isLoadMore || refreshingRef.current) {return;}
        // 僅 ARK 活動時瀑布流較短，提前約一屏觸發預載，避免滑到底才開始請求
        const bottomThreshold = Math.max(layoutMeasurement.height, verticalScale(400));
        const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - bottomThreshold;

        // 接近底部時，獲取更多數據
        if (isCloseToBottom && !isLoadMore && !isLoading) {
            const thisFunc = eventPage?.current;
            // 如果當前頁面有更多數據，則加載更多
            if (thisFunc && !thisFunc.getNoMoreData()) {
                setIsLoadMore(true);
                thisFunc.loadMoreData();
                // 延時鎖，避免到底觸發過多次
                setTimeout(() => {
                    setIsLoadMore(false);
                }, 1000);
            }
        }
    };

    const updateTitle = hasUpdate && serverInfo
        ? t('ARK v{{version}} 現已推出', { ns: 'common', version: serverInfo.app_version })
        : '';

    // 主渲染
    return (
        <View
            style={{ flex: 1, backgroundColor: bg_color, alignItems: 'center', justifyContent: 'center' }}>
            <Reanimated.ScrollView
                style={{ width: '100%' }}
                contentInsetAdjustmentBehavior="never"
                scrollIndicatorInsets={{ top: topChromeHeight }}
                refreshControl={
                    <RefreshControl
                        colors={[themeColor]}
                        tintColor={themeColor}
                        refreshing={isRefreshing}
                        progressViewOffset={topChromeHeight}
                        onRefresh={handleRefresh}
                    />
                }
                alwaysBounceHorizontal={false}
                ref={scrollView}
                showsVerticalScrollIndicator={true}
                onScroll={handleScroll}
                scrollEventThrottle={16}
                keyboardDismissMode={Platform.OS === 'android' ? 'none' : 'on-drag'}
                keyboardShouldPersistTaps={Platform.OS === 'android' ? 'always' : 'handled'}
                contentContainerStyle={{ width: '100%', alignItems: 'center', paddingTop: topChromeHeight + verticalScale(6) }}
            >

                {/* 更新提示 */}
                {hasUpdate && serverInfo ? (
                    <View style={{
                        width: '100%',
                        backgroundColor: bg_color,
                        paddingTop: verticalScale(8),
                        paddingBottom: verticalScale(10),
                        alignItems: 'center',
                    }}>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={updateTitle}
                            accessibilityHint={t('查看', { ns: 'common' })}
                            onPress={() => {
                                trigger();
                                openUpdateSheet();
                            }}
                            style={{
                                ...viewShadow,
                                width: '95%',
                                borderRadius: scale(14),
                                backgroundColor: white,
                                flexDirection: 'row',
                                alignItems: 'center',
                                minHeight: scale(48),
                                paddingHorizontal: scale(10),
                                paddingVertical: verticalScale(8),
                                gap: scale(8),
                            }}>
                            <View style={{
                                width: scale(36),
                                height: scale(36),
                                borderRadius: scale(10),
                                backgroundColor: theme.tonal.primary15,
                                justifyContent: 'center',
                                alignItems: 'center',
                            }}>
                                <Ionicons name="sparkles" size={scale(19)} color={themeColor} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scale(5) }}>
                                    <Text numberOfLines={1} style={{ ...uiStyle.defaultText, flexShrink: 1, color: black.main, fontSize: scale(13), fontWeight: 'bold' }}>
                                        {updateTitle}
                                    </Text>
                                    {isPreviewMode ? (
                                        <Text numberOfLines={1} style={{
                                            ...uiStyle.defaultText,
                                            backgroundColor: bg_color,
                                            borderRadius: scale(10),
                                            paddingHorizontal: scale(5),
                                            color: theme.warning,
                                            fontSize: scale(10),
                                            fontWeight: 'bold',
                                        }}>
                                            {t('測試預覽', { ns: 'common' })}
                                        </Text>
                                    ) : null}
                                </View>
                                <Text numberOfLines={1} style={{ ...uiStyle.defaultText, color: black.third, fontSize: scale(11), marginTop: verticalScale(2) }}>
                                    {summaryLine}
                                </Text>
                            </View>
                            <Ionicons name="chevron-forward" size={scale(16)} color={themeColor} />
                        </ScalePressable>
                    </View>
                ) : null}

                {/* 活動頁 */}
                {networkError ? (
                    <Text style={{ alignSelf: 'center', marginTop: verticalScale(3), ...uiStyle.defaultText, color: black.third }}>網絡錯誤，請手動刷新！</Text>
                ) : null}
                <EventPage ref={eventPage} />
            </Reanimated.ScrollView>
            {useNativeLiquidGlassHeader ? null : (
                <TopScrollEdgeBackdrop headerHeight={topChromeHeight} scrollY={scrollY} />
            )}

            {/* Modal */}
            {isShowModal && (
                <ModalBottom cancel={tiggerModalBottom}>
                    <View style={{
                        padding: scale(20),
                        backgroundColor: theme.white,
                    }}>
                        <ScrollView contentContainerStyle={{
                            alignItems: 'center',
                            marginBottom: scale(30),
                        }}>
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    fontSize: scale(18),
                                    color: theme.black.third,
                                }}>
                                歡迎來到ARK ALL~
                            </Text>
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    fontSize: scale(15),
                                    color: theme.black.third,
                                }}>
                                登錄後體驗完整功能，現在去嗎？
                            </Text>
                            {/* 登錄按鈕 */}
                            <TouchableOpacity
                                activeOpacity={0.8}
                                style={{
                                    marginTop: scale(10),
                                    backgroundColor: theme.themeColor,
                                    padding: scale(10),
                                    borderRadius: scale(10),
                                    justifyContent: 'center',
                                    alignSelf: 'center',
                                }}
                                onPress={() => {
                                    trigger();
                                    setIsShowModal(false);
                                    navigation.jumpTo(
                                        'MeTabbar',
                                    );
                                }}>
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        fontSize: scale(15),
                                        color: 'white',
                                        fontWeight: '500',
                                    }}>
                                    現在登錄
                                </Text>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </ModalBottom>
            )}
        </View>
    );
});

export default memo(HomeScreen);

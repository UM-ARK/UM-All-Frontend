import React, { forwardRef, memo, useState, useRef, useEffect, useEffectEvent, useCallback, useImperativeHandle } from 'react';
import {
    Animated,
    ScrollView,
    View,
    TouchableOpacity,
    RefreshControl,
    Platform,
} from 'react-native';

// 本地工具
import Text from '../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import {
    BASE_URI,
    CAMPUS_SANDBOX,
    GET,
} from '../../../../utils/pathMap.js';
import EventPage from './EventPage.js';
import ModalBottom from '../../../../components/ModalBottom.js';
import { setAPPInfo, handleLogout } from '../../../../utils/storageKits.js';
import { useAppUpdate } from '../../../../contexts/AppUpdateContext';
import { useHarborSession } from '../../../../contexts/HarborSessionContext';
import { trigger } from '../../../../utils/trigger.js';
import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';
import TopScrollEdgeBackdrop from '../../../../components/TopScrollEdgeBackdrop';
import ScalePressable from '../../../../components/ScalePressable';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import Ionicons from '@react-native-vector-icons/ionicons';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const MIN_REFRESH_DURATION = 800;
const wait = duration => new Promise(resolve => setTimeout(resolve, duration));

const HomeScreen = forwardRef(function HomeScreen({
    active,
    focused,
    digestVersion,
    navigation,
    topChromeHeight,
    useNativeLiquidGlassHeader = false,
}, ref) {
    const { theme } = useTheme();
    const { status, user } = useHarborSession();
    const feedOwner = Platform.OS === 'web' ? 'web' : status === 'signedIn' ? user?.id : status;
    const { white, bg_color, black, themeColor, viewShadow } = theme;
    const { t } = useTranslation(['common', 'home']);
    const { hasUpdate, isPreviewMode, serverInfo, summaryLine, syncServerInfo, openUpdateSheet } = useAppUpdate();
    const [scrollY] = useState(() => new Animated.Value(0));

    // 狀態
    const [isShowModal, setIsShowModal] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [networkError, setNetworkError] = useState(false);

    // ref
    const eventPage = useRef(null);
    const listRef = useRef(null);
    const refreshingRef = useRef(false);
    const reducedMotion = useAppReducedMotion();
    const insets = useSafeAreaInsets();
    const tabBarHeight = React.useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;

    useImperativeHandle(
        ref,
        () => ({
            scrollToTop: () => {
                listRef.current?.scrollToOffset({ offset: 0, animated: !reducedMotion });
            },
        }),
        [reducedMotion],
    );

    // App 從背景回到前景時：更新 App 資訊，但不自動重打活動 API，
    // 否則每次從多工或鎖定回來都會讓活動列表閃爍/重載，體感不佳。活動列表請用下拉重新整理。
    const refreshAppInfo = useEffectEvent(() => getAppData(false));
    const needsAppInfo = useRef(true);
    useEffect(() => {
        if (!focused) {return;}
        if (!active) {
            needsAppInfo.current = true;
        } else if (needsAppInfo.current) {
            needsAppInfo.current = false;
            refreshAppInfo();
        }
    }, [active, focused]);

    const getAppData = async (isLogin) => {
        if (CAMPUS_SANDBOX) {return;}
        let URL = BASE_URI + GET.APP_INFO;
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

    // 捲動偏移只供頂部遮罩使用，分頁交由列表的 onEndReached 處理。
    const handleScroll = React.useMemo(() => Animated.event(
        [{ nativeEvent: { contentOffset: { y: scrollY } } }],
        { useNativeDriver: Platform.OS !== 'web' },
    ), [scrollY]);

    const updateTitle = hasUpdate && serverInfo
        ? t('ARK v{{version}} 現已推出', { ns: 'common', version: serverInfo.app_version })
        : '';

    // 主渲染
    return (
        <View
            style={{ flex: 1, backgroundColor: bg_color, alignItems: 'center', justifyContent: 'center' }}>
            <EventPage
                key={feedOwner}
                active={active && feedOwner !== 'restoring' && feedOwner !== 'authorizing'}
                digestVersion={digestVersion}
                ref={eventPage}
                listRef={listRef}
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustsScrollIndicatorInsets={false}
                scrollIndicatorInsets={{ top: topChromeHeight, bottom: tabBarHeight, right: 1 }}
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
                showsVerticalScrollIndicator={true}
                onScroll={useNativeLiquidGlassHeader ? undefined : handleScroll}
                scrollEventThrottle={16}
                keyboardDismissMode={Platform.OS === 'android' ? 'none' : 'on-drag'}
                keyboardShouldPersistTaps={Platform.OS === 'android' ? 'always' : 'handled'}
                topPadding={topChromeHeight + verticalScale(6)}
                bottomPadding={isLiquidGlassSupported ? tabBarHeight : 0}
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
            </EventPage>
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

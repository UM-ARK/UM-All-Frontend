import React, { useCallback, useRef, useState } from 'react';
import {
    View,
    ActivityIndicator,
    StyleSheet,
    Linking,
    Alert,
    Platform,
    Switch,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, uiStyle } from '../../components/ThemeContext';
import AppText from '../../components/AppText';
import ScalePressable from '../../components/ScalePressable';
import InfoSharedSearchBar from '../TabbarPages/info/components/InfoSharedSearchBar';
import { saveLanguagePreference } from '../../i18n/i18n';
import { isLiquidGlassSupported } from '../../utils/glassEffect';
import { useHarborSession } from '../../contexts/HarborSessionContext';
import { useAppUpdate } from '../../contexts/AppUpdateContext';
import { useSupportUs } from '../../contexts/SupportUsContext';
import { openLink } from '../../utils/browser';
import { logToFirebase } from '../../utils/firebaseAnalytics';
// @expo/ui MenuView 用 SwiftUI Host + matchContents 反向量測，無明確寬度會塌陷。
import { MenuView } from '@expo/ui/community/menu';
import {
    USUAL_Q,
    APPSTORE_URL,
    BASE_HOST,
    MAIL,
    GITHUB_PAGE,
    GITHUB_UPDATE_PLAN,
    ARK_WIKI_ABOUT_ARK,
    GITHUB_ACTIVITY,
    ARK_HARBOR_FEEDBACK_CATEGORY_ID,
    ARK_HARBOR_FEEDBACK_CATEGORY_SLUG,
} from '../../utils/pathMap';
import { scale, verticalScale } from 'react-native-size-matters';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { reloadAppAsync } from 'expo';
import { useTranslation } from 'react-i18next';
import { useProgrammeLevel } from '../../contexts/ProgrammeLevelContext';
import { PROGRAMME_LEVELS } from '../../utils/courseProgramme';
import {
    SettingSection,
    SettingSectionCard,
    SettingGroupRow,
    SettingItem,
} from './components/SettingPrimitives';
import SettingReduceMotionItem from './components/SettingReduceMotionItem';
import useSettingSearch from './useSettingSearch';

const openSettingLink = (funcName, url) => {
    logToFirebase('funcUse', { funcName, source: 'settings' });
    openLink(url);
};

const SettingRow = ({ item }) => {
    const { theme } = useTheme();
    const { first, last, actions, onPressAction, id, ...props } = item;
    const row = id === 'motion' ? (
        <SettingReduceMotionItem compact />
    ) : (
        <SettingItem grouped compact menu={!!actions} {...props} />
    );

    return (
        <SettingGroupRow first={first} last={last}>
            {actions ? (
                <MenuView
                    actions={actions}
                    onPressAction={onPressAction}
                    shouldOpenOnLongPress={false}
                    colorScheme={theme.isLight ? 'light' : 'dark'}
                    style={{ width: '100%' }}>
                    {row}
                </MenuView>
            ) : row}
        </SettingGroupRow>
    );
};

/**
 * 設置頁面主元件
 * @param {Object} navigation - 導航對象
 */
const SettingPage = ({ navigation }) => {
    const { theme, themeMode, setThemeMode } = useTheme();
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const { bg_color, black, themeColor, featureIconTones } = theme;
    const { t, i18n } = useTranslation(['setting', 'about', 'common', 'my']);
    const { status, user, login, policies } = useHarborSession();
    const showNotifications = Platform.OS !== 'web';
    const { openSupportUs } = useSupportUs();
    const { programmeLevel, setProgrammeLevel } = useProgrammeLevel();
    const {
        hasUpdate, isPreviewMode, serverInfo, localVersion, checkForUpdate,
        openUpdateSheet, enablePreviewMode, togglePreviewMode,
        schedulePreviewAutoPrompt, resetUpdateCooldown,
    } = useAppUpdate();
    const [showUpdateTester, setShowUpdateTester] = useState(__DEV__ && Platform.OS !== 'web');
    const versionTaps = useRef({ startedAt: 0, count: 0 });

    const [query, setQuery] = useState('');
    const { keyword, label, rowsFor, notifications } = useSettingSearch({
        query, t, language: i18n.language, username: user?.username,
        canLoadNotifications: showNotifications && status === 'signedIn',
    });
    const listRef = useRef(null);
    const saving = useRef(false);

    const search = useCallback(text => {
        setQuery(text);
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }, []);

    /**
     * 顯示 Harbor 操作錯誤
     * @param {Object} sessionError - Harbor session 錯誤
     */
    const presentHarborError = useCallback(
        sessionError => {
            if (!sessionError) {
                return;
            }

            const message =
                sessionError.code === 'HARBOR_SESSION_EXPIRED'
                    ? t('Harbor 登入已失效，請重新登入。', { ns: 'my' })
                    : t('無法完成 Harbor 操作，請稍後再試。', { ns: 'my' });
            Alert.alert(
                t('Harbor 操作失敗', { ns: 'my' }),
                message,
                [
                    {
                        text: t('確定', { ns: 'my' }),
                    },
                ],
                { cancelable: false },
            );
        },
        [t],
    );

    /**
     * 開啟 Harbor 論壇反饋發帖頁
     */
    const openHarborFeedbackComposer = useCallback(() => {
        navigation.navigate('HarborComposer', {
            mode: 'newTopic',
            categoryId: ARK_HARBOR_FEEDBACK_CATEGORY_ID,
            categorySlug: ARK_HARBOR_FEEDBACK_CATEGORY_SLUG,
        });
    }, [navigation]);

    /**
     * 問題反饋 Menu：論壇反饋 / GitHub Issues
     * @param {Object} event - MenuView onPressAction 事件
     */
    const handleFeedbackAction = event => {
        switch (event.nativeEvent.event) {
            case 'harbor':
                if (status === 'signedIn') {
                    openHarborFeedbackComposer();
                    break;
                }
                Alert.alert(
                    t('需要登入 Harbor', { ns: 'my' }),
                    t('登入後即可在論壇提交反饋。', { ns: 'my' }),
                    [
                        {
                            text: t('取消'),
                            style: 'cancel',
                        },
                        {
                            text: t('登入 Harbor', { ns: 'my' }),
                            onPress: async () => {
                                try {
                                    const signedIn = await login({
                                        routeName: 'HarborComposer',
                                        params: {
                                            mode: 'newTopic',
                                            categoryId:
                                                ARK_HARBOR_FEEDBACK_CATEGORY_ID,
                                            categorySlug:
                                                ARK_HARBOR_FEEDBACK_CATEGORY_SLUG,
                                        },
                                    });
                                    if (signedIn) {
                                        openHarborFeedbackComposer();
                                    }
                                } catch (sessionError) {
                                    presentHarborError(sessionError);
                                }
                            },
                        },
                    ],
                    { cancelable: true },
                );
                break;
            case 'github':
                openSettingLink('settings_github_issues', GITHUB_UPDATE_PLAN);
                break;
            default:
                break;
        }
    };

    const choiceMenu = (options, selectedIndex, onSelect) => {
        return {
            value: options[selectedIndex].label,
            actions: options.map(({ key, label }, index) => ({
                id: key,
                title: label,
                state: index === selectedIndex ? 'on' : 'off',
            })),
            onPressAction: async event => {
                const index = options.findIndex(option => option.key === event.nativeEvent.event);
                if (saving.current || index < 0 || index === selectedIndex) {
                    return;
                }
                saving.current = true;
                try {
                    await onSelect(options[index].key, index);
                } catch {
                    Alert.alert(t('無法儲存設定，請再試一次。'));
                } finally {
                    saving.current = false;
                }
            },
        };
    };

    /**
     * 處理清除緩存操作
     * 顯示確認對話框，確認後清除所有本地數據並重啟應用
     */
    const handleClearCache = () => {
        Alert.alert(
            t('setting:Clear Cache Confirm'),
            t('setting:Clear Cache Message'),
            [
                {
                    text: t('setting:Cancel'),
                    style: 'cancel',
                },
                {
                    text: t('setting:Confirm'),
                    style: 'destructive',
                    onPress: async () => {
                        await AsyncStorage.clear();
                        reloadAppAsync();
                    },
                },
            ],
        );
    };

    /**
     * 顯示目前平台的系統瀏覽器快取清除方法
     */
    const handleBrowserCacheHelp = () => {
        Alert.alert(
            t('setting:Browser Cache Help'),
            t(
                Platform.OS === 'android'
                    ? 'setting:Android Browser Cache Message'
                    : 'setting:iOS Browser Cache Message',
            ),
        );
    };

    const handleCheckUpdate = async () => {
        if (isPreviewMode) {
            openUpdateSheet();
            return;
        }
        const result = await checkForUpdate({ force: true, openIfAvailable: true });
        if (!result.ok) {
            Alert.alert(
                t('setting:Check Update'),
                t('setting:Check Update Error'),
            );
            return;
        }
        if (!result.hasUpdate) {
            Alert.alert(t('setting:Check Update'), t('setting:Latest Version'));
        }
    };

    const handleVersionPress = () => {
        const now = Date.now();
        if (now - versionTaps.current.startedAt > 5000) {
            versionTaps.current = { startedAt: now, count: 0 };
        }
        versionTaps.current.count += 1;
        if (versionTaps.current.count === 5) {
            setShowUpdateTester(true);
            Alert.alert(t('已開啟更新測試工具', { ns: 'common' }));
        }
    };

    // 主題選項配置
    const themeOptions = [
        { key: 'system', label: t('setting:System') },
        { key: 'light', label: t('setting:Light') },
        { key: 'dark', label: t('setting:Dark') },
    ];

    // 語言選項
    const languageOptions = [
        { key: 'tc', label: '繁體中文' },
        { key: 'en', label: 'English' },
    ];
    const languageIndex = i18n.language === 'en' ? 1 : 0;
    const programmeLevelOptions = [
        {
            key: PROGRAMME_LEVELS.undergraduate,
            label: t('setting:Undergraduate'),
        },
        {
            key: PROGRAMME_LEVELS.postgraduate,
            label: t('setting:Postgraduate'),
        },
    ];
    const programmeLevelIndex = programmeLevel === PROGRAMME_LEVELS.postgraduate
        ? 1
        : 0;

    const updateBadge = hasUpdate ? (
        <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: scale(4),
            borderRadius: scale(12),
            paddingHorizontal: scale(7),
            paddingVertical: verticalScale(3),
            backgroundColor: theme.tonal.unread15,
        }}>
            <View style={{ width: scale(5), height: scale(5), borderRadius: scale(3), backgroundColor: theme.unread }} />
            <AppText style={{ ...uiStyle.defaultText, color: theme.unreadForeground, fontSize: scale(10), fontWeight: '600' }}>
                {t('有新版本', { ns: 'common' })}
            </AppText>
        </View>
    ) : null;

    const { green, pink, orange } = featureIconTones;
    const groups = [
        [{ title: 'Harbor' }, [
            status === 'signedIn' && user && {
                id: 'account',
                icon: 'user-circle',
                iconColor: themeColor,
                ...label('setting:Harbor 帳戶', '賬戶 account', 'my:帳戶設定'),
                value: `@${user.username}`,
                onPress: () => navigation.navigate('HarborAccountSettings'),
            },
        ]],
        [label('setting:Appearance'), [
            {
                id: 'theme',
                icon: 'sun',
                iconColor: orange.foreground,
                ...label('setting:Theme', '外觀 深色模式 淺色模式 夜間模式 dark mode light mode', 'setting:System', 'setting:Light', 'setting:Dark'),
                ...choiceMenu(themeOptions, themeMode, async (_, index) => {
                    const result = await setThemeMode(index);
                    if (result !== 'ok') {
                        throw result;
                    }
                }),
            },
            {
                id: 'language',
                icon: 'translate',
                iconColor: themeColor,
                ...label('setting:Language', '中文 英文 繁體中文 English Traditional Chinese'),
                ...choiceMenu(languageOptions, languageIndex, async language => {
                    const result = await saveLanguagePreference(language);
                    if (result !== 'ok') {
                        throw result;
                    }
                    await i18n.changeLanguage(language);
                }),
            },
            {
                id: 'motion',
                ...label('setting:減少動態效果', '動畫 動效 animation', 'setting:簡化粒子、縮放和轉場效果。關閉時跟隨系統設定。'),
            },
        ]],
        [label('setting:Courses'), [
            {
                id: 'programme',
                icon: 'graduation-cap',
                iconColor: themeColor,
                ...label('setting:Programme Level', '課程模式 programme level', 'setting:Undergraduate', 'setting:Postgraduate'),
                ...choiceMenu(programmeLevelOptions, programmeLevelIndex, setProgrammeLevel),
            },
        ]],
        [label(showNotifications ? 'common:內容與通知' : 'common:內容偏好'), [
            {
                id: 'content',
                icon: 'funnel',
                iconColor: green.foreground,
                ...label('common:內容偏好'),
                onPress: () => navigation.navigate('ContentPreferences'),
            },
            showNotifications && {
                id: 'notifications',
                icon: 'bell',
                iconColor: pink.foreground,
                ...label('common:通知設定', '推送 推播 push'),
                onPress: () => navigation.navigate('NotificationSettings'),
            },
        ]],
        [label('setting:Application'), [
            {
                id: 'update',
                icon: 'cloud-arrow-down',
                iconColor: green.foreground,
                ...label('setting:Check Update', '升級 upgrade'),
                subtitle: hasUpdate && serverInfo?.app_version
                    ? `v${localVersion} → v${serverInfo.app_version}`
                    : undefined,
                rightElement: updateBadge,
                onPress: handleCheckUpdate,
            },
            {
                id: 'system',
                icon: 'gear',
                iconColor: black.third,
                ...label('setting:App Settings', '', 'setting:App Settings Hint'),
                onPress: () => Linking.openSettings(),
            },
            {
                id: 'browser',
                icon: 'globe',
                iconColor: themeColor,
                ...label('setting:Browser Cache Help', Platform.OS === 'android' ? 'Chrome 瀏覽器緩存' : 'Safari 瀏覽器緩存', 'setting:Browser Cache Help Hint'),
                onPress: handleBrowserCacheHelp,
            },
            {
                id: 'clear',
                icon: 'trash',
                iconColor: pink.foreground,
                ...label('setting:Clear Cache', '清除本地數據 清除數據'),
                onPress: handleClearCache,
            },
        ]],
        [label('setting:About'), [
            {
                id: 'support',
                icon: 'heart',
                iconColor: pink.foreground,
                ...label('common:支持我們'),
                onPress: () => openSupportUs('setting'),
            },
            Platform.OS === 'ios' && {
                id: 'storeReview',
                icon: 'star',
                iconColor: orange.foreground,
                ...label('setting:為 ARK ALL 評分', 'App Store 評價 評論 review'),
                onPress: () => openSettingLink('settings_store_review', {
                    URL: `${APPSTORE_URL}?action=write-review`,
                    mode: 'external',
                }),
            },
            {
                id: 'faq',
                icon: 'help-circle',
                iconColor: orange.foreground,
                ...label('setting:Common Issues', 'FAQ'),
                onPress: () => openSettingLink('settings_faq', USUAL_Q),
            },
            {
                id: 'about',
                icon: 'info',
                iconColor: themeColor,
                ...label('common:ABOUT'),
                title: `${t('common:ABOUT')} ARK ALL`,
                onPress: () => openSettingLink('settings_about', ARK_WIKI_ABOUT_ARK),
            },
            {
                id: 'version',
                icon: Platform.OS === 'android' ? 'android-logo' : 'apple-logo',
                iconColor: black.main,
                ...label('setting:Version'),
                value: `v${localVersion}`,
                showArrow: false,
                onPress: showUpdateTester ? undefined : handleVersionPress,
            },
            {
                id: 'activity',
                icon: 'pulse',
                iconColor: green.foreground,
                ...label('setting:Activity'),
                onPress: () => openSettingLink('settings_activity', GITHUB_ACTIVITY),
            },
            {
                id: 'source',
                icon: 'github-logo',
                iconColor: black.second,
                ...label('setting:原始碼', '開源 GitHub open source'),
                onPress: () => openSettingLink('settings_source', GITHUB_PAGE),
            },
            {
                id: 'licences',
                icon: 'file-text',
                iconColor: themeColor,
                ...label('setting:第三方授權', 'license licence', 'setting:圖示與字體', 'setting:直接依賴', 'setting:間接依賴'),
                onPress: () => navigation.navigate('ThirdPartyNotices'),
            },
            {
                id: 'privacy',
                icon: 'shield',
                iconColor: green.foreground,
                ...label('common:協議及確認紀錄',
                    '私隱 隱私 privacy', 'setting:User Agreement'),
                subtitle: policies.notice ? t('common:條款與政策有更新') : undefined,
                onPress: policies.open,
            },
        ]],
        [label('setting:Contact'), [
            {
                id: 'feedback',
                icon: 'message-circle',
                iconColor: themeColor,
                ...label('setting:Feedback', '', 'setting:Forum Feedback', 'setting:GitHub Issues'),
                actions: [
                    {
                        id: 'harbor',
                        title: t('setting:Forum Feedback'),
                        image: Platform.OS === 'android'
                            ? require('../../static/img/tabbar/forum-regular.png')
                            : 'bubble.left.and.bubble.right',
                        imageColor: themeColor,
                        titleColor: themeColor,
                    },
                    {
                        id: 'github',
                        title: t('setting:GitHub Issues'),
                        image: Platform.OS === 'android'
                            ? require('../../static/img/feedback-code.png')
                            : 'chevron.left.forwardslash.chevron.right',
                        imageColor: themeColor,
                        titleColor: themeColor,
                    },
                ],
                onPressAction: handleFeedbackAction,
            },
            {
                id: 'website',
                icon: 'globe',
                iconColor: themeColor,
                ...label('setting:Official Website'),
                value: BASE_HOST,
                onPress: () => openSettingLink('settings_website', BASE_HOST),
            },
            {
                id: 'email',
                icon: 'envelope',
                iconColor: orange.foreground,
                ...label('setting:Email', '電郵 email'),
                value: MAIL,
                onPress: () => openSettingLink('settings_email', 'mailto:' + MAIL),
            },
        ]],
    ];

    const rows = rowsFor(groups);

    return (
        <View style={{ flex: 1, backgroundColor: bg_color }}>
            <FlashList
                ref={listRef}
                data={rows}
                keyExtractor={item => item.id}
                getItemType={item => item.heading ? 'heading' : item.actions ? item.id : 'setting'}
                renderItem={({ item }) => item.heading
                    ? <SettingSection title={item.heading} />
                    : <SettingRow item={item} />}
                renderScrollComponent={KeyboardAwareScrollView}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                maintainVisibleContentPosition={{ disabled: true }}
                contentInsetAdjustmentBehavior="never"
                contentContainerStyle={{
                    paddingTop: isLiquidGlassSupported ? headerHeight : 0,
                    paddingBottom: Math.max(insets.bottom, verticalScale(16)) + verticalScale(14),
                }}
                ListHeaderComponent={(
                    <InfoSharedSearchBar
                        placeholder={t('搜尋設置')}
                        value={query}
                        onChangeText={search}
                        containerStyle={styles.search}
                    />
                )}
                ListEmptyComponent={notifications.loading || notifications.failed ? null : (
                    <AppText style={[styles.empty, { color: black.third }]}>
                        {t('沒有符合的項目')}
                    </AppText>
                )}
                ListFooterComponent={notifications.loading ? (
                    <ActivityIndicator style={{ marginTop: scale(18) }} color={themeColor} />
                ) : notifications.failed ? (
                    <ScalePressable accessibilityRole="button" onPress={notifications.retry}>
                        <AppText style={[styles.empty, { color: themeColor }]}>
                            {t('未能搜尋通知選項，輕觸重試')}
                        </AppText>
                    </ScalePressable>
                ) : showUpdateTester && !keyword ? (
                    <>
                        <SettingSection title={t('更新測試工具', { ns: 'common' })} />

                        <SettingSectionCard>
                            <SettingItem
                                grouped
                                icon="sparkles"
                                iconColor={themeColor}
                                title={t('模擬有新版本', { ns: 'common' })}
                                subtitle={t('開啟後將顯示首頁膠囊、資訊紅點與設定標記', { ns: 'common' })}
                                showArrow={false}
                                rightElement={
                                    <Switch
                                        accessibilityLabel={t('模擬有新版本', { ns: 'common' })}
                                        value={isPreviewMode}
                                        trackColor={{ false: theme.themeColorUltraLight, true: themeColor }}
                                        ios_backgroundColor={theme.themeColorUltraLight}
                                        onValueChange={() => togglePreviewMode()}
                                    />
                                }
                            />
                            <SettingItem
                                grouped
                                icon="eye"
                                iconColor={themeColor}
                                title={t('立即預覽更新彈窗', { ns: 'common' })}
                                subtitle={t('檢視新版更新底部卡片樣式', { ns: 'common' })}
                                onPress={() => {
                                    if (isPreviewMode) {
                                        openUpdateSheet();
                                    } else {
                                        enablePreviewMode({ openSheetNow: true });
                                    }
                                }}
                            />
                            <SettingItem
                                grouped
                                icon="bell"
                                iconColor={themeColor}
                                title={t('3 秒後模擬自動彈出', { ns: 'common' })}
                                subtitle={t('點擊後切回首頁，3 秒自動彈出更新卡片', { ns: 'common' })}
                                onPress={() => {
                                    schedulePreviewAutoPrompt(3000);
                                }}
                            />
                            <SettingItem
                                grouped
                                icon="clock-counter-clockwise"
                                iconColor={themeColor}
                                title={t('重置自動彈窗冷卻', { ns: 'common' })}
                                subtitle={t('清除 5 天冷卻紀錄以便測試自動提醒', { ns: 'common' })}
                                onPress={async () => {
                                    await resetUpdateCooldown();
                                    Alert.alert(t('已清除自動彈窗冷卻紀錄', { ns: 'common' }));
                                }}
                            />
                        </SettingSectionCard>
                    </>
                ) : null}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    search: {
        paddingHorizontal: scale(13),
        paddingTop: verticalScale(12),
        paddingBottom: 0,
    },
    empty: {
        ...uiStyle.defaultText,
        textAlign: 'center',
        marginTop: scale(36),
        fontSize: scale(14),
    },
});

export default SettingPage;

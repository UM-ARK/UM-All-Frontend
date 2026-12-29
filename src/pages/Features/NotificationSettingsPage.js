import React, { useCallback, useRef, useState } from 'react';
import {
    Alert,
    ScrollView,
    Switch,
    View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Bell } from 'phosphor-react-native/src/icons/Bell';
import { useHeaderHeight } from '@react-navigation/elements';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../components/AppText';
import PageState, { PageLoadError } from '../../components/PageState';
import { uiStyle, useTheme } from '../../components/ThemeContext';
import { useHarborSession } from '../../contexts/HarborSessionContext';
import { usePushRegistration } from '../../contexts/PushRegistrationContext';
import { isLiquidGlassSupported } from '../../utils/glassEffect';
import {
    canEditNotification,
    getNotificationPreferences,
    needsNotificationTransfer,
    preferenceTitle,
    setNotificationPreference,
} from '../../utils/notificationPreferences';
import { CAMPUS_SANDBOX } from '../../utils/pathMap';
import { campusRequest } from '../../utils/campusSubscription';
import {
    WIDE_CONTENT_MAX_WIDTH,
    useWindowSizeClass,
} from '../../utils/windowSizeClass';
import {
    SettingGroupRow,
    SettingItem,
    SettingSection,
    SettingSectionCard,
} from './components/SettingPrimitives';
import DeviceNotificationSettings from './components/DeviceNotificationSettings';

const notificationIcons = new Map([
    ['um', ['calendar', 'blue']],
    ['ark', ['users', 'green']],
    ['bulletin_student', ['graduation-cap', 'blue']],
    ['bulletin_staff', ['briefcase', 'orange']],
    ['harbor', ['anchor', 'blue']],
    ['forum_replies', ['messages-square', 'blue']],
    ['forum_messages', ['message-circle', 'green']],
    ['forum_reactions', ['heart', 'pink']],
    ['forum_following', ['star', 'orange']],
    ['forum_review', ['shield', 'blue']],
]);

// 帳戶未就緒或載入失敗時，仍可前往系統設定。
const DeviceSettingsView = ({ contentInsets, children }) => {
    const { theme } = useTheme();
    const { isExpanded } = useWindowSizeClass();
    return (
        <ScrollView
            style={{ flex: 1, backgroundColor: theme.bg_color }}
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={contentInsets}>
            <View style={isExpanded && { width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center' }}>
                <DeviceNotificationSettings />
                {children}
            </View>
        </ScrollView>
    );
};

const NotificationSettingsPage = () => {
    const { status, user, login, policies } = useHarborSession();
    const { t } = useTranslation('common');
    const { theme } = useTheme();
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const contentInsets = {
        paddingTop: isLiquidGlassSupported ? headerHeight : 0,
        paddingBottom: Math.max(insets.bottom, verticalScale(16)) + verticalScale(14),
    };

    if (status === 'signedIn') {
        return <NotificationPreferences key={user?.username} contentInsets={contentInsets} />;
    }
    const restoring = status === 'restoring' && (!policies.blocked || policies.loading);
    const busy = restoring || status === 'authorizing';
    let accountHint = t('未登入 Harbor 時，不會接收校園及論壇推送。');
    if (policies.blocked) {
        if (!policies.snapshot) {
            accountHint = policies.failureMessage || t('未能確認協議狀態，請重試。');
        } else {
            accountHint = policies.snapshot.pushPaused
                ? t('協議待確認，校園及論壇推送已暫停。')
                : t('請先確認協議，再管理校園及論壇通知。');
        }
    }

    const handleLogin = async () => {
        try {
            await login({ routeName: 'NotificationSettings' });
        } catch {
            Alert.alert(t('harbor:Harbor 登入失敗'), t('harbor:暫時無法登入 Harbor，請稍後再試。'));
        }
    };

    return (
        <DeviceSettingsView contentInsets={contentInsets}>
            <SettingSection title={t('帳戶訂閱')} />
            {busy ? <PageState loading /> : (
                <SettingSectionCard>
                    <SettingItem
                        grouped
                        icon="user-circle"
                        iconColor={theme.themeColor}
                        title={policies.blocked ? policies.reviewLabel : t('my:登入 Harbor')}
                        subtitle={accountHint}
                        onPress={policies.blocked ? policies.open : handleLogin}
                    />
                </SettingSectionCard>
            )}
        </DeviceSettingsView>
    );
};

const NotificationPreferences = ({ contentInsets }) => {
    const { theme } = useTheme();
    const { bg_color, black, themeColor } = theme;
    const { t, i18n } = useTranslation('common');
    const { isExpanded } = useWindowSizeClass();
    const { harborDisplayStatus, harborState } = usePushRegistration();
    const pushStatus = CAMPUS_SANDBOX ? null : harborDisplayStatus;

    const [preferences, setPreferences] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [savingId, setSavingId] = useState(null);
    const savingRef = useRef(false);
    const generation = useRef(0);

    const loadPreferences = useCallback(async () => {
        if (savingRef.current) {return;}
        const request = ++generation.current;
        setIsLoading(true);
        setLoadFailed(false);
        try {
            const data = await getNotificationPreferences();
            if (request === generation.current) {setPreferences(data);}
        } catch {
            if (request === generation.current) {setLoadFailed(true);}
        } finally {
            if (request === generation.current) {setIsLoading(false);}
        }
    }, []);

    // 登入後可能在推送登記完成前已進入本頁，狀態變更時重新取得本機綁定。
    useFocusEffect(
        useCallback(() => {
            loadPreferences();
            return () => {generation.current++;};
        }, [loadPreferences, pushStatus]),
    );

    const handleToggle = useCallback(
        async (itemId, enabled) => {
            // 防重入：儲存期間忽略所有開關操作
            if (savingRef.current) {
                return;
            }
            savingRef.current = true;
            setSavingId(itemId);
            try {
                const data = await setNotificationPreference(itemId, enabled);
                // 保存成功才採用回傳的完整設定更新畫面（失敗時開關維持原狀）
                if (!data.groups.some(group => group.items.some(item =>
                    item.id === itemId && item.enabled === enabled))) {
                    throw new Error('通知設定尚未生效');
                }
                setPreferences(data);
            } catch {
                Alert.alert(
                    t('通知設定儲存失敗'),
                    t('無法儲存通知設定，請稍後再試。'),
                    [
                        {
                            text: t('確定'),
                        },
                    ],
                    { cancelable: false },
                );
            } finally {
                savingRef.current = false;
                setSavingId(null);
            }
        },
        [t],
    );

    // 只供仍限制單一接收裝置的舊版伺服器使用。
    const needsLegacyTransfer = needsNotificationTransfer(preferences, pushStatus);
    const transferNotifications = async () => {
        if (savingRef.current) {return;}
        savingRef.current = true;
        setSavingId('transfer');
        try {
            const result = await campusRequest('transfer');
            if (!result.current) {throw new Error('通知設定尚未生效');}
            setPreferences(previous => ({...previous, current: true}));
        } catch {
            Alert.alert(t('通知設定儲存失敗'), t('無法儲存通知設定，請稍後再試。'));
        } finally {
            savingRef.current = false;
            setSavingId(null);
        }
    };

    const language = i18n.language;
    let pushNotice = null;
    if (CAMPUS_SANDBOX && !preferences?.current) {
        pushNotice = t('尚未連接沙盒測試帳戶，暫時只能查看通知類型。');
    } else if (pushStatus === 'needs_permission') {
        pushNotice = t('請在系統設定允許 ARK ALL 發送通知。');
    } else if (needsLegacyTransfer) {
        pushNotice = t('目前的伺服器只支援一部裝置接收校園通知。');
    } else if (!preferences?.current) {
        pushNotice = pushStatus === 'syncing' && !harborState.errorCode
            ? t('正在設定此裝置的推送通知…')
            : t('請在 Harbor 帳戶查看此裝置的推送設定。');
    }
    if (isLoading || loadFailed) {
        return (
            <DeviceSettingsView contentInsets={contentInsets}>
                {isLoading ? <PageState loading /> : (
                    <PageLoadError title={t('未能載入通知設定')} onAction={loadPreferences} />
                )}
            </DeviceSettingsView>
        );
    }

    const rows = (preferences?.groups || []).flatMap(group =>
        group.items.map((item, index) => ({
            ...item,
            heading: index === 0 ? preferenceTitle(group.title, language) : null,
            last: index === group.items.length - 1,
        })),
    );

    const renderPreference = ({ item }) => {
        const title = preferenceTitle(item.title, language);
        const [icon, tone] = notificationIcons.get(item.id) || ['bell', 'blue'];
        return (
            <View>
                {item.heading && <SettingSection title={item.heading} />}
                <SettingGroupRow first={!!item.heading} last={item.last}>
                    <SettingItem
                        grouped
                        icon={icon}
                        iconColor={theme.featureIconTones[tone].foreground}
                        title={title}
                        showArrow={false}
                        rightElement={
                            <Switch
                                accessibilityLabel={title}
                                disabled={savingId !== null || !canEditNotification(item, preferences)}
                                hitSlop={8}
                                style={{ alignSelf: 'center', transform: [{ scale: 0.82 }] }}
                                ios_backgroundColor={theme.disabled}
                                trackColor={{ false: theme.disabled, true: themeColor }}
                                value={item.enabled}
                                onValueChange={enabled => handleToggle(item.id, enabled)}
                            />
                        }
                    />
                </SettingGroupRow>
            </View>
        );
    };

    return (
        <View style={{ flex: 1, backgroundColor: bg_color }}>
            <View style={[
                { flex: 1, width: '100%' },
                isExpanded && { maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center' },
            ]}>
                <FlashList
                    data={rows}
                    keyExtractor={item => item.id}
                    renderItem={renderPreference}
                    extraData={savingId}
                    contentInsetAdjustmentBehavior="never"
                    contentContainerStyle={contentInsets}
                    ListHeaderComponent={(
                        <>
                            <DeviceNotificationSettings />
                            {pushNotice && <Text style={[uiStyle.defaultText, {
                                marginHorizontal: scale(28), marginTop: scale(18),
                                fontSize: scale(12), lineHeight: scale(18), color: black.third,
                            }]}>
                                {pushNotice}
                            </Text>}
                            {needsLegacyTransfer ? (
                                <SettingSectionCard style={{ marginTop: scale(7) }}>
                                    <SettingItem
                                        grouped
                                        icon="bell"
                                        iconColor={themeColor}
                                        title={t('改用此裝置接收校園通知')}
                                        onPress={transferNotifications}
                                    />
                                </SettingSectionCard>
                            ) : null}
                        </>
                    )}
                    ListEmptyComponent={(
                        <PageState icon={Bell} title={t('暫時沒有可設定的通知')} />
                    )}
                    ListFooterComponent={(
                        <Text style={[uiStyle.defaultText, {
                            marginHorizontal: scale(28), marginTop: scale(7),
                            fontSize: scale(12), lineHeight: scale(18), color: black.third,
                        }]}>
                            {preferences?.multiDevice && !CAMPUS_SANDBOX
                                ? t('同一 Harbor 帳號共用通知設定。每部已開啟推送的裝置都可接收校園通知。') + '\n'
                                : null}
                            {t('每日最多兩則校園通知。關閉通知不影響已讀狀態。')}
                            {CAMPUS_SANDBOX ? '\n' + t('本機沙盒使用測試帳戶，不會發送真實推送。') : null}
                        </Text>
                    )}
                />
            </View>
        </View>
    );
};

export default NotificationSettingsPage;

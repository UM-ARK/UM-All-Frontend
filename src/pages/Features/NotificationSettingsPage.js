import React, { useCallback, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    Switch,
    View,
} from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../components/AppText';
import { uiStyle, useTheme } from '../../components/ThemeContext';
import { isLiquidGlassSupported } from '../../utils/glassEffect';
import {
    getNotificationPreferences,
    preferenceTitle,
    setNotificationPreference,
} from '../../utils/notificationPreferences';
import { trigger } from '../../utils/trigger';
import { CAMPUS_SANDBOX } from '../../utils/pathMap';
import { campusRequest } from '../../utils/campusSubscription';
import {
    WIDE_CONTENT_MAX_WIDTH,
    useWindowSizeClass,
} from '../../utils/windowSizeClass';
import {
    SettingItem,
    SettingSection,
    SettingSectionCard,
} from './components/SettingPrimitives';

const NotificationSettingsPage = () => {
    const { theme } = useTheme();
    const { bg_color, black, themeColor } = theme;
    const { t, i18n } = useTranslation('common');
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const { isExpanded } = useWindowSizeClass();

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

    // 每次返回本頁都重新拉取，反映伺服器最新設定
    useFocusEffect(
        useCallback(() => {
            loadPreferences();
            return () => {generation.current++;};
        }, [loadPreferences]),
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
                trigger(enabled ? 'toggleOn' : 'toggleOff');
            } catch {
                Alert.alert(
                    t('通知設定儲存失敗'),
                    t('無法儲存通知設定，請稍後再試。'),
                    [
                        {
                            text: t('確定'),
                            onPress: () => trigger(),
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

    const transferNotifications = async () => {
        if (savingRef.current) {return;}
        savingRef.current = true;
        setSavingId('transfer');
        try {
            const result = await campusRequest('transfer');
            if (!result.current) {throw new Error('通知設定尚未生效');}
            setPreferences(previous => ({...previous, current: true}));
            trigger('success');
        } catch {
            Alert.alert(t('通知設定儲存失敗'), t('無法儲存通知設定，請稍後再試。'));
        } finally {
            savingRef.current = false;
            setSavingId(null);
        }
    };

    const language = i18n.language;

    return (
        <View style={{ flex: 1, backgroundColor: bg_color }}>
            <ScrollView
                contentInsetAdjustmentBehavior="never"
                contentContainerStyle={{
                    paddingTop: isLiquidGlassSupported ? headerHeight : 0,
                    paddingBottom: Math.max(insets.bottom, verticalScale(16)) + verticalScale(14),
                }}>
                <View
                    style={
                        isExpanded
                            ? {
                                width: '100%',
                                maxWidth: WIDE_CONTENT_MAX_WIDTH,
                                alignSelf: 'center',
                            }
                            : null
                    }>
                    {!isLoading && !loadFailed && !preferences?.current && (
                        <Text style={[uiStyle.defaultText, { margin: scale(16), color: black.third }]}>
                            {CAMPUS_SANDBOX ? t('尚未連接沙盒測試帳戶，暫時只能查看通知類型。')
                                : preferences?.bound ? t('校園通知目前由其他裝置接收。')
                                    : t('請先在 Harbor 帳號開啟推送通知。')}
                        </Text>
                    )}
                    {!isLoading && !loadFailed && !CAMPUS_SANDBOX && preferences?.bound && !preferences.current ? (
                        <SettingSectionCard>
                            <SettingItem grouped icon="bell" iconColor={themeColor}
                                title={t('在此裝置接收', {ns: 'my'})}
                                onPress={transferNotifications} />
                        </SettingSectionCard>
                    ) : null}
                    {isLoading ? (
                        <View
                            style={{
                                alignItems: 'center',
                                paddingVertical: verticalScale(40),
                            }}>
                            <ActivityIndicator color={themeColor} />
                        </View>
                    ) : loadFailed ? (
                        <>
                            <SettingSection
                                title={t('通知設定')}
                                icon="bell"
                            />
                            <SettingSectionCard>
                                <SettingItem
                                    grouped
                                    icon="clock-counter-clockwise"
                                    iconColor={themeColor}
                                    title={t('重試')}
                                    subtitle={t('無法載入通知設定，請稍後再試。')}
                                    onPress={loadPreferences}
                                />
                            </SettingSectionCard>
                        </>
                    ) : (
                        (preferences?.groups || []).map(group => (
                            <React.Fragment key={group.id}>
                                <SettingSection
                                    title={preferenceTitle(group.title, language)}
                                    icon="bell"
                                />
                                <SettingSectionCard>
                                    {group.items.map(item => {
                                        const title = preferenceTitle(
                                            item.title,
                                            language,
                                        );
                                        return (
                                            <SettingItem
                                                key={item.id}
                                                grouped
                                                title={title}
                                                showArrow={false}
                                                rightElement={
                                                    <Switch
                                                        accessibilityLabel={title}
                                                        disabled={savingId !== null || (item.requiresLogin && !preferences.current)}
                                                        hitSlop={8}
                                                        style={{
                                                            alignSelf: 'center',
                                                            transform: [{ scale: 0.82 }],
                                                        }}
                                                        ios_backgroundColor={theme.disabled}
                                                        trackColor={{
                                                            false: theme.disabled,
                                                            true: themeColor,
                                                        }}
                                                        value={item.enabled}
                                                        onValueChange={enabled =>
                                                            handleToggle(item.id, enabled)
                                                        }
                                                    />
                                                }
                                            />
                                        );
                                    })}
                                </SettingSectionCard>
                            </React.Fragment>
                        ))
                    )}

                    <Text style={[uiStyle.defaultText, {
                        marginHorizontal: scale(20), marginVertical: verticalScale(12),
                        fontSize: scale(12), lineHeight: scale(18), color: black.third,
                    }]}>
                        {t('每日最多兩則校園通知。關閉通知不影響已讀狀態。')}
                        {CAMPUS_SANDBOX ? '\n' + t('本機沙盒使用測試帳戶，不會發送真實推送。') : null}
                    </Text>
                </View>
            </ScrollView>
        </View>
    );
};

export default NotificationSettingsPage;

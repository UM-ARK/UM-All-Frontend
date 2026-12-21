import React from 'react';
import { Alert, Linking, Platform } from 'react-native';
import { applicationId } from 'expo-application';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../../../components/ThemeContext';
import { usePushRegistration } from '../../../contexts/PushRegistrationContext';
import { SettingItem, SettingSection, SettingSectionCard } from './SettingPrimitives';

const DeviceNotificationSettings = () => {
    const { t } = useTranslation('common');
    const { theme } = useTheme();
    const { permission } = usePushRegistration();
    const permissionLabel = permission?.status === 'undetermined'
        ? t('my:未設定')
        : permission?.usable ? t('已允許') : t('未允許');

    const openSettings = async () => {
        try {
            if (Platform.OS === 'android' && applicationId) {
                await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
                    { key: 'android.provider.extra.APP_PACKAGE', value: applicationId },
                ]).catch(() => Linking.openSettings());
            } else {
                await Linking.openSettings();
            }
        } catch {
            Alert.alert(t('請在系統設定中選擇 ARK ALL，再開啟「通知」。'));
        }
    };

    return (
        <>
            <SettingSection title={t('此裝置')} />
            <SettingSectionCard>
                <SettingItem
                    grouped
                    icon="bell"
                    iconColor={theme.featureIconTones.pink.foreground}
                    title={t('系統通知設定')}
                    subtitle={t('關閉所有通知或調整提示方式')}
                    value={permission ? permissionLabel : undefined}
                    onPress={openSettings}
                />
            </SettingSectionCard>
        </>
    );
};

export default DeviceNotificationSettings;

import React from 'react';
import {
    ActivityIndicator,
    ScrollView,
    Switch,
    View,
} from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../components/AppText';
import { uiStyle, useTheme } from '../../components/ThemeContext';
import { trigger } from '../../utils/trigger';
import { isLiquidGlassSupported } from '../../utils/glassEffect';
import {
    WIDE_CONTENT_MAX_WIDTH,
    useWindowSizeClass,
} from '../../utils/windowSizeClass';
import { useBulletinAudience } from '../TabbarPages/info/utils/bulletinAudience';
import {
    SettingItem,
    SettingSection,
    SettingSectionCard,
} from './components/SettingPrimitives';

/**
 * 由學生／教職員顯示狀態推導下一個受眾偏好
 * @param {boolean} showStudent - 是否顯示學生公告
 * @param {boolean} showStaff - 是否顯示教職員公告
 */
const nextAudience = (showStudent, showStaff) => {
    if (showStudent && showStaff) {
        return 'all';
    }
    if (showStudent) {
        return 'student';
    }
    if (showStaff) {
        return 'staff';
    }
    return 'none';
};

/**
 * 內容偏好頁（校園沙盒）：控制澳大公告顯示對象，只影響首頁推薦及校園資訊，不影響通知訂閱。
 */
const ContentPreferencesPage = () => {
    const { theme } = useTheme();
    const { bg_color, black, themeColor } = theme;
    const { t } = useTranslation('common');
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const { isExpanded } = useWindowSizeClass();
    const [audience, selectAudience, saving] = useBulletinAudience();

    const isLoading = audience === null;
    const showStudent = audience === 'all' || audience === 'student';
    const showStaff = audience === 'all' || audience === 'staff';

    const renderToggle = (title, icon, value, next) => (
        <SettingItem
            grouped
            icon={icon}
            iconColor={themeColor}
            title={title}
            showArrow={false}
            rightElement={
                <Switch
                    accessibilityLabel={title}
                    disabled={saving}
                    hitSlop={8}
                    style={{ alignSelf: 'center', transform: [{ scale: 0.82 }] }}
                    ios_backgroundColor={theme.disabled}
                    trackColor={{ false: theme.disabled, true: themeColor }}
                    value={value}
                    onValueChange={enabled => {
                        trigger(enabled ? 'toggleOn' : 'toggleOff');
                        selectAudience(next(enabled));
                    }}
                />
            }
        />
    );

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
                    <SettingSection
                        title={t('澳大公告')}
                        icon="megaphone"
                    />
                    {isLoading ? (
                        <View
                            style={{
                                alignItems: 'center',
                                paddingVertical: verticalScale(40),
                            }}>
                            <ActivityIndicator color={themeColor} />
                        </View>
                    ) : (
                        <SettingSectionCard>
                            {renderToggle(t('顯示學生公告'), 'graduation-cap', showStudent,
                                enabled => nextAudience(enabled, showStaff))}
                            {renderToggle(t('顯示教職員公告'), 'briefcase', showStaff,
                                enabled => nextAudience(showStudent, enabled))}
                        </SettingSectionCard>
                    )}

                    <Text style={[uiStyle.defaultText, {
                        marginHorizontal: scale(20), marginVertical: verticalScale(12),
                        fontSize: scale(12), lineHeight: scale(18), color: black.third,
                    }]}>
                        {t('只影響首頁推薦及校園資訊，不影響通知訂閱。')}
                    </Text>
                </View>
            </ScrollView>
        </View>
    );
};

export default ContentPreferencesPage;

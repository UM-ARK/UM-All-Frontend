import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { CloudSlash } from 'phosphor-react-native/src/icons/CloudSlash';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from './AppText';
import SheetActionButton from './SheetActionButton';
import { uiStyle, useTheme } from './ThemeContext';

export function PageLoadError({ description, ...props }) {
    const { t } = useTranslation('common');
    return (
        <PageState
            icon={CloudSlash}
            tone="orange"
            description={description ?? t('請檢查網絡後再試')}
            actionLabel={t('重試')}
            {...props}
        />
    );
}

// 列表及面板沿用外層捲動，獨立頁面才自行處理短屏和頂欄留白。
export default function PageState({
    icon: Icon, tone = 'blue', title, description, loading, fullPage, minHeight, contentInsets,
    actionLabel, onAction, actionDisabled, actionIcon,
    secondaryLabel, onSecondaryAction, secondaryDisabled, secondaryIcon,
}) {
    const { theme } = useTheme();
    const { foreground, background } = theme.featureIconTones[tone];
    const content = (
        <View style={[styles.state, minHeight != null && { minHeight: Math.max(0, minHeight) }]}>
            {loading ? (
                <ActivityIndicator color={foreground} />
            ) : Icon ? (
                <View style={[styles.icon, { backgroundColor: background }]}>
                    <Icon weight="duotone" size={scale(42)} color={foreground} />
                </View>
            ) : null}
            {title ? (
                <Text style={[styles.title, { color: theme.black.main }]}>
                    {title}
                </Text>
            ) : null}
            {description ? (
                <Text style={[styles.description, { color: theme.black.second }]}>
                    {description}
                </Text>
            ) : null}
            {!loading && actionLabel && onAction ? (
                <View style={styles.actions}>
                    <SheetActionButton
                        label={actionLabel}
                        onPress={onAction}
                        disabled={actionDisabled}
                        trailingIcon={actionIcon}
                    />
                    {secondaryLabel && onSecondaryAction ? (
                        <SheetActionButton
                            variant="tonal"
                            label={secondaryLabel}
                            onPress={onSecondaryAction}
                            disabled={secondaryDisabled}
                            trailingIcon={secondaryIcon}
                        />
                    ) : null}
                </View>
            ) : null}
        </View>
    );
    if (!fullPage) return content;
    return (
        <ScrollView
            style={{ backgroundColor: theme.bg_color }}
            contentContainerStyle={[styles.page, contentInsets]}
            contentInsetAdjustmentBehavior={contentInsets ? 'never' : 'automatic'}>
            {content}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    page: { flexGrow: 1, justifyContent: 'center' },
    state: {
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        maxWidth: scale(360),
        paddingHorizontal: scale(24),
        paddingVertical: verticalScale(36),
    },
    icon: {
        width: scale(80),
        height: scale(80),
        borderRadius: scale(40),
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(17),
        fontWeight: '700',
        textAlign: 'center',
        marginTop: verticalScale(14),
    },
    description: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: scale(19),
        textAlign: 'center',
        marginTop: verticalScale(6),
    },
    actions: {
        width: '100%',
        maxWidth: scale(192),
        gap: scale(8),
        marginTop: verticalScale(18),
    },
});

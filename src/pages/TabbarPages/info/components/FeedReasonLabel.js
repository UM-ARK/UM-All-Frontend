import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';

const FEED_REASON_KEYS = {
    reply: '有新回覆',
    hot: '討論升溫',
    deadline: '報名即將截止',
    tomorrow: '明天舉行',
    today: '今日舉行',
    changed: '活動資料有更新',
    recent: '近期回顧',
};

export const getFeedReasonKey = reason => {
    if (typeof reason !== 'string') {
        return null;
    }
    return FEED_REASON_KEYS[reason.trim().toLowerCase()] || null;
};

const FeedReasonLabel = ({ reason, style }) => {
    const { t } = useTranslation('common');
    const { theme } = useTheme();
    const reasonKey = getFeedReasonKey(reason);

    if (!reasonKey) {
        return null;
    }

    return (
        <View style={[styles.wrap, { backgroundColor: theme.tonal.primary15 }, style]}>
            <Text numberOfLines={1} style={[styles.text, { color: theme.accentForeground }]}>
                {t(reasonKey)}
            </Text>
        </View>
    );
};

const styles = StyleSheet.create({
    wrap: {
        alignSelf: 'flex-start',
        paddingHorizontal: scale(5),
        paddingVertical: verticalScale(1),
        borderRadius: scale(8),
        flexShrink: 0,
    },
    text: {
        ...uiStyle.defaultText,
        fontSize: verticalScale(8),
        fontWeight: '600',
    },
});

export default memo(FeedReasonLabel);

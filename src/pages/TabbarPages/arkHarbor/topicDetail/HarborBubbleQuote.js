import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { scale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';

export const getBubbleAuthorColor = (username, theme) => {
    const colors = [
        theme.accentForeground,
        theme.achievement.bronze,
        theme.featureIconTones.pink.foreground,
        theme.themeColor,
        theme.featureIconTones.green.foreground,
    ];
    let index = 0;
    for (const char of String(username || '').toLowerCase()) {
        index = (index + char.codePointAt(0)) % colors.length;
    }
    return colors[index];
};

const HarborBubbleQuote = memo(({ quote, own, onPress }) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    if (!quote) {
        return null;
    }
    const { username, postNumber, text, hidden, deleted } = quote;
    const name = own && username ? t('我') : username;
    const color = own && name ? theme.themeColor : getBubbleAuthorColor(username, theme);
    const author = name ? name + '　#' + postNumber : '#' + postNumber;
    const body = hidden ? t('此帖子已被隱藏')
        : deleted ? t('此帖子已被刪除') : text || t('查看原文');

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={author + ' ' + body}
            disabled={!onPress || hidden || deleted}
            onPress={event => {
                event.stopPropagation?.();
                trigger('tap');
                onPress(postNumber, text);
            }}
            style={[
                styles.quote,
                { borderLeftColor: color, backgroundColor: theme.white },
            ]}>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color + '15' }]} />
            <Text numberOfLines={1} style={[styles.line, styles.author, { color }]}>
                {author}
            </Text>
            <Text numberOfLines={2} style={[styles.line, { color: theme.black.third }]}>
                {body}
            </Text>
        </ScalePressable>
    );
});

const styles = StyleSheet.create({
    quote: {
        alignSelf: 'stretch',
        overflow: 'hidden',
        borderLeftWidth: scale(2.5),
        borderRadius: scale(8),
        borderTopLeftRadius: scale(3),
        borderBottomLeftRadius: scale(3),
        paddingHorizontal: scale(8),
        paddingVertical: scale(4),
        marginVertical: scale(4),
    },
    line: {
        ...uiStyle.defaultText,
        fontSize: scale(11.5),
        lineHeight: scale(15),
    },
    author: {
        fontWeight: '600',
    },
});

export default HarborBubbleQuote;

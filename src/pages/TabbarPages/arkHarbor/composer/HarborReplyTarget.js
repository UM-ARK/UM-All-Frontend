import React from 'react';
import {StyleSheet, View} from 'react-native';

import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {getBubbleAuthorColor} from '../topicDetail/HarborBubbleQuote';

const HarborReplyTarget = ({username, postNumber, preview, onClear, disabled}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const accent = getBubbleAuthorColor(username, theme);

    return (
        <View
            style={[
                styles.preview,
                {backgroundColor: theme.white},
            ]}>
            <View style={[styles.previewText, {borderLeftColor: accent}]}>
                <Text numberOfLines={1} style={[styles.author, {color: accent}]}>
                    {username ? t('回覆 @{{username}}', {username}) : t('回覆樓層', {postNumber})}
                </Text>
                {preview ? (
                    <Text numberOfLines={2} style={[styles.excerpt, {color: theme.black.second}]}>
                        {preview}
                    </Text>
                ) : null}
            </View>
            {onClear ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('取消回覆')}
                    disabled={disabled}
                    onPress={onClear}
                    style={styles.action}>
                    <PhosphorFeatureIcon
                        name="x"
                        size={scale(16)}
                        color={theme.black.third}
                        weight="regular"
                    />
                </ScalePressable>
            ) : null}
        </View>
    );
};

const styles = StyleSheet.create({
    preview: {
        alignItems: 'center',
        borderRadius: scale(15),
        flexDirection: 'row',
        marginBottom: verticalScale(7),
        paddingLeft: scale(9),
        paddingRight: scale(4),
    },
    previewText: {
        flex: 1,
        minWidth: 0,
        marginVertical: verticalScale(6),
        borderLeftWidth: scale(2.5),
        paddingLeft: scale(8),
    },
    author: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '600',
    },
    excerpt: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        lineHeight: scale(16),
        marginTop: scale(2),
    },
    action: {
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: scale(38),
        minWidth: scale(34),
        paddingHorizontal: scale(6),
    },
});

export default HarborReplyTarget;

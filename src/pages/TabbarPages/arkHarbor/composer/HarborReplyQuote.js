import React, {useMemo} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {FlashList} from '@shopify/flash-list';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {trigger} from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {getBubbleAuthorColor} from '../topicDetail/HarborBubbleQuote';
import {splitHarborQuoteSentences} from '../topicDetail/harborBubbleQuotes';

export const HarborQuotePicker = ({
    onClose,
    onSelect,
    selectedQuote,
    text,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const insets = useSafeAreaInsets();
    const sentences = useMemo(() => splitHarborQuoteSentences(text), [text]);

    return (
        <View style={styles.page}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('取消')}
                onPress={onClose}
                style={[
                    StyleSheet.absoluteFill,
                    {backgroundColor: theme.trueBlack, opacity: 0.32},
                ]}
            />
            <View
                style={[
                    styles.picker,
                    {backgroundColor: theme.white, paddingBottom: insets.bottom},
                ]}>
                <View style={styles.heading}>
                    <Text style={[styles.title, {color: theme.black.main}]}>
                        {t('選擇引用的句子')}
                    </Text>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('取消')}
                        onPress={onClose}
                        style={styles.action}>
                        <PhosphorFeatureIcon
                            name="x"
                            size={scale(18)}
                            color={theme.black.third}
                            weight="regular"
                        />
                    </ScalePressable>
                </View>
                <FlashList
                    data={sentences}
                    keyExtractor={(_, index) => String(index)}
                    renderItem={({item}) => (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityState={{selected: selectedQuote === item}}
                            onPress={() => {
                                trigger('selection');
                                onSelect(item);
                            }}
                            style={[styles.sentence, {borderTopColor: theme.disabled}]}>
                            <Text
                                style={[
                                    styles.sentenceText,
                                    {color: selectedQuote === item ? theme.themeColor : theme.black.main},
                                ]}>
                                {item}
                            </Text>
                            {selectedQuote === item ? (
                                <PhosphorFeatureIcon
                                    name="check"
                                    size={scale(18)}
                                    color={theme.themeColor}
                                    weight="regular"
                                />
                            ) : null}
                        </ScalePressable>
                    )}
                />
            </View>
        </View>
    );
};

const HarborReplyQuote = ({onClear, onOpen, selectedQuote, target}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const accent = getBubbleAuthorColor(target.username, theme);

    return (
        <View
            style={[
                styles.preview,
                {backgroundColor: theme.tonal.primary15, borderLeftColor: accent},
            ]}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityHint={t('選擇引用的句子')}
                onPress={onOpen}
                style={styles.previewText}>
                <Text numberOfLines={1} style={[styles.author, {color: accent}]}>
                    {selectedQuote ? t('已引用') : t('回覆')} {target.username} · #{target.postNumber}
                </Text>
                <Text numberOfLines={2} style={[styles.excerpt, {color: theme.black.second}]}>
                    {selectedQuote || target.text}
                </Text>
            </ScalePressable>
            <ScalePressable
                accessibilityRole="button"
                onPress={onOpen}
                style={styles.action}>
                <Text style={[styles.author, {color: theme.themeColor}]}>
                    {t('選句')}
                </Text>
            </ScalePressable>
            {selectedQuote ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('取消引用')}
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
    page: {
        flex: 1,
        justifyContent: 'flex-end',
    },
    picker: {
        height: '60%',
        borderTopLeftRadius: scale(24),
        borderTopRightRadius: scale(24),
    },
    heading: {
        alignItems: 'center',
        flexDirection: 'row',
        paddingLeft: scale(16),
        paddingRight: scale(8),
        paddingVertical: verticalScale(5),
    },
    title: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(15),
        fontWeight: '600',
    },
    sentence: {
        alignItems: 'center',
        borderTopWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: scale(10),
        minHeight: scale(44),
        marginHorizontal: scale(16),
        paddingVertical: verticalScale(10),
    },
    sentenceText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(14),
        lineHeight: scale(21),
    },
    preview: {
        alignItems: 'center',
        borderLeftWidth: scale(3),
        borderRadius: scale(9),
        flexDirection: 'row',
        marginBottom: verticalScale(7),
        paddingLeft: scale(9),
        paddingRight: scale(4),
    },
    previewText: {
        flex: 1,
        minWidth: 0,
        paddingVertical: verticalScale(6),
    },
    author: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '600',
    },
    excerpt: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        lineHeight: scale(17),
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

export default HarborReplyQuote;

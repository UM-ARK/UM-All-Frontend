import React, { memo, useContext, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import { pickDisplayedTitles } from '../utils/umOpenDataSearch';

import { NavigationContext } from '@react-navigation/native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import moment from 'moment-timezone';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

const HERO_BODY_HEIGHT = verticalScale(158);
const HERO_FADE_HEIGHT = verticalScale(52);

const CampusHero = ({ news }) => {
    const navigation = useContext(NavigationContext);
    const { theme } = useTheme();
    const { bg_color, black, accentForeground, imagePlaceholder } = theme;
    const { t, i18n } = useTranslation('common');
    const currentLanguage = i18n.resolvedLanguage || i18n.language;

    const { title, alternateTitle } = useMemo(
        () => pickDisplayedTitles(news?.details, currentLanguage, '', 'en_US'),
        [news?.details, currentLanguage],
    );

    const heroImage = useMemo(() => {
        const firstUrl = news?.common?.imageUrls?.[0];
        return typeof firstUrl === 'string'
            ? firstUrl.replace('http:', 'https:')
            : null;
    }, [news?.common?.imageUrls]);

    const dateLabel = useMemo(() => {
        const publishDate = news?.common?.publishDate;
        if (!publishDate) {
            return '';
        }
        const publishMoment = moment(publishDate);
        if (!publishMoment.isValid()) {
            return '';
        }
        return currentLanguage === 'tc'
            ? publishMoment.format('M月D日')
            : publishMoment.format('MMM D');
    }, [news?.common?.publishDate, currentLanguage]);

    const styles = useMemo(() => StyleSheet.create({
        container: {
            overflow: 'hidden',
            backgroundColor: bg_color,
        },
        photo: { height: HERO_BODY_HEIGHT },
        overlay: {
            marginTop: -verticalScale(16),
            paddingHorizontal: scale(16),
            paddingBottom: verticalScale(2),
        },
        chromeFade: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
        },
        fade: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: HERO_FADE_HEIGHT,
        },
        title: {
            ...uiStyle.defaultText,
            color: black.main,
            fontWeight: 'bold',
            fontSize: verticalScale(17),
            lineHeight: verticalScale(23),
        },
        eyebrow: {
            ...uiStyle.defaultText,
            color: accentForeground,
            fontWeight: '600',
            fontSize: verticalScale(12),
            lineHeight: verticalScale(16),
            marginBottom: verticalScale(2),
        },
    }), [accentForeground, bg_color, black.main]);

    if (!news?._id) {
        return null;
    }

    return (
        <View style={styles.container}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={[t('澳大焦點'), title].filter(Boolean).join(' ')}
                onPress={() => {
                    trigger();
                    navigation.navigate('NewsDetail', { data: news });
                }}>
                <View pointerEvents="none" style={styles.photo}>
                    <Image
                        source={heroImage ? { uri: heroImage } : null}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        contentPosition="center"
                        cachePolicy="memory-disk"
                        recyclingKey={news._id}
                        placeholder={imagePlaceholder}
                        placeholderContentFit="cover"
                        transition={200}
                        priority="high"
                    />
                    <LinearGradient
                        colors={[bg_color, `${bg_color}F5`, `${bg_color}C2`, `${bg_color}73`, `${bg_color}29`, `${bg_color}00`]}
                        locations={[0, 0.07, 0.23, 0.45, 0.72, 1]}
                        style={[styles.chromeFade, { height: verticalScale(23) }]}
                    />
                    <LinearGradient
                        colors={[
                            `${bg_color}00`,
                            `${bg_color}1A`,
                            `${bg_color}59`,
                            `${bg_color}B8`,
                            `${bg_color}EB`,
                            `${bg_color}FA`,
                            bg_color,
                        ]}
                        locations={[0, 0.2, 0.4, 0.58, 0.74, 0.88, 1]}
                        style={styles.fade}
                    />
                </View>
                <View style={styles.overlay}>
                    <Text style={styles.eyebrow}>
                        {[t('澳大焦點'), dateLabel].filter(Boolean).join(' · ')}
                    </Text>
                    <View>
                        {title.length > 0 ? (
                            <Text
                                numberOfLines={2}
                                style={styles.title}>
                                {title}
                            </Text>
                        ) : null}
                        {alternateTitle.length > 0 ? (
                            <Text
                                numberOfLines={1}
                                style={{
                                    ...uiStyle.defaultText,
                                    color: black.third,
                                    fontSize: verticalScale(13),
                                    lineHeight: verticalScale(18),
                                    marginTop: verticalScale(4),
                                }}>
                                {alternateTitle}
                            </Text>
                        ) : null}
                    </View>
                </View>
            </ScalePressable>
        </View>
    );
};

export default memo(CampusHero);

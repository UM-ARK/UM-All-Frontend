import React, { memo, useContext, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { pickDisplayedTitles } from '../utils/umOpenDataSearch';
import useFeedImageRatio from './useFeedImageRatio';

import { NavigationContext } from '@react-navigation/native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import moment from 'moment-timezone';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';
import Svg, { Defs, FeGaussianBlur, Filter, Image as SvgImage, LinearGradient as SvgGradient, Mask, Rect, Stop } from 'react-native-svg';

const HERO_BODY_HEIGHT = verticalScale(118);
const HERO_FADE_HEIGHT = verticalScale(38);
const needsFullImage = ratio => ratio > 0 && (ratio < 1.2 || ratio > 2.25);

// 只在原圖上疊加漸變模糊，快取未就緒時仍可看到清晰照片。
const PhotoBlur = memo(({ uri, color }) => (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
            <Filter id="campusBlur">
                <FeGaussianBlur stdDeviation={12} />
            </Filter>
            <SvgGradient id="campusFade" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="42%" stopColor={color} stopOpacity={0} />
                <Stop offset="65%" stopColor={color} stopOpacity={1} />
            </SvgGradient>
            <Mask id="campusMask" maskType="alpha">
                <Rect width="100%" height="100%" fill="url(#campusFade)" />
            </Mask>
        </Defs>
        <SvgImage
            href={{ uri }}
            x="-5%" y="-5%" width="110%" height="110%"
            preserveAspectRatio="xMidYMid slice"
            filter="url(#campusBlur)"
            mask="url(#campusMask)"
        />
    </Svg>
));

const CampusHero = ({ news }) => {
    const navigation = useContext(NavigationContext);
    const { theme } = useTheme();
    const { trueBlack, trueWhite, imagePlaceholder } = theme;
    const reducedMotion = useAppReducedMotion();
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

    const { originalRatio, onLoad } = useFeedImageRatio(heroImage);
    const showFullImage = needsFullImage(originalRatio);
    const [blurSource, setBlurSource] = useState(null);
    const handleLoad = async event => {
        onLoad?.(event);
        const { width, height } = event.source;
        const ratio = width / height;
        if (!heroImage || needsFullImage(ratio)) {return;}
        const path = Platform.OS === 'web' ? heroImage : await Image.getCachePathAsync(heroImage).catch(() => null);
        if (path) {
            setBlurSource({ image: heroImage, uri: path.startsWith('/') ? `file://${path}` : path });
        }
    };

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
            backgroundColor: trueBlack,
            marginHorizontal: scale(10),
            marginTop: verticalScale(6),
            marginBottom: verticalScale(8),
            borderRadius: scale(18),
        },
        fullImage: {
            position: 'absolute',
            left: 0,
            right: 0,
            top: verticalScale(6),
            height: HERO_BODY_HEIGHT - verticalScale(6),
            zIndex: 1,
        },
        overlay: {
            marginTop: HERO_BODY_HEIGHT,
            paddingTop: verticalScale(6),
            paddingHorizontal: scale(12),
            paddingBottom: verticalScale(10),
        },
        // 同一層漸變延伸到卡片底部，避免與標題底色拼接時出現亮線。
        fade: {
            position: 'absolute',
            left: 0,
            right: 0,
            top: HERO_BODY_HEIGHT - HERO_FADE_HEIGHT,
            bottom: 0,
        },
        title: {
            ...uiStyle.defaultText,
            color: trueWhite,
            fontWeight: '600',
            fontSize: scale(15.5),
            lineHeight: scale(20),
        },
        eyebrow: {
            ...uiStyle.defaultText,
            color: trueWhite,
            fontWeight: '600',
            fontSize: scale(11),
            lineHeight: scale(15),
            marginBottom: verticalScale(2),
        },
    }), [trueBlack, trueWhite]);

    if (!news?._id) {
        return null;
    }

    return (
        <View>
            <ScalePressable
                style={styles.container}
                accessibilityRole="button"
                accessibilityLabel={[t('澳大焦點'), title].filter(Boolean).join(' ')}
                onPress={() => {
                    navigation.navigate('NewsDetail', { data: news });
                }}>
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    {showFullImage ? (
                        <Image
                            source={heroImage}
                            style={StyleSheet.absoluteFill}
                            contentFit="cover"
                            blurRadius={32}
                            recyclingKey={news._id}
                        />
                    ) : null}
                    <Image
                        source={heroImage ? { uri: heroImage } : null}
                        style={showFullImage ? styles.fullImage : StyleSheet.absoluteFill}
                        contentFit={showFullImage ? 'contain' : 'cover'}
                        contentPosition="center"
                        cachePolicy="memory-disk"
                        recyclingKey={news._id}
                        placeholder={imagePlaceholder}
                        placeholderContentFit="cover"
                        transition={reducedMotion ? 0 : 200}
                        onLoad={handleLoad}
                        priority="high"
                    />
                    {!showFullImage && blurSource?.image === heroImage ? (
                        <PhotoBlur uri={blurSource.uri} color={trueWhite} />
                    ) : null}
                    <LinearGradient
                        colors={[`${trueBlack}00`, `${trueBlack}32`, `${trueBlack}A3`, `${trueBlack}A3`]}
                        locations={[0, 0.16, 0.4, 1]}
                        style={styles.fade}
                    />
                </View>
                <View style={styles.overlay}>
                    <Text style={styles.eyebrow}>
                        {t('澳大焦點')}
                        {dateLabel ? <Text style={{ fontWeight: '400', opacity: 0.85 }}>{` · ${dateLabel}`}</Text> : null}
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
                                    color: trueWhite,
                                    opacity: 0.85,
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

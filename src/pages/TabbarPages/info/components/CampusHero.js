import React, { memo, useContext, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import Text from '../../../../components/AppText';
import ContentListPressable from './ContentListPressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { pickDisplayedTitles } from '../utils/umOpenDataSearch';
import useFeedImageRatio from './useFeedImageRatio';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

import { NavigationContext } from '@react-navigation/native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import moment from 'moment-timezone';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

const HERO_BODY_HEIGHT = verticalScale(118);
const HERO_FADE_HEIGHT = verticalScale(20);
const needsFullImage = ratio => ratio > 0 && (ratio < 1.2 || ratio > 2.25);

const CampusHero = ({ news, active, saved, onShowMenu }) => {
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
        eyebrowRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: scale(5),
            marginBottom: verticalScale(2),
        },
        eyebrow: {
            ...uiStyle.defaultText,
            color: trueWhite,
            fontWeight: '600',
            fontSize: scale(11),
            lineHeight: scale(15),
        },
    }), [trueBlack, trueWhite]);

    if (!news?._id) {
        return null;
    }

    return (
        <View>
            <ContentListPressable
                kind="news"
                contentId={news._id}
                content={news}
                entry="campus_hero"
                index={0}
                active={active}
                style={styles.container}
                accessibilityRole="button"
                accessibilityLabel={[t('澳大焦點'), title, saved && t('已收藏')].filter(Boolean).join(' ')}
                accessibilityHint={t('長按顯示更多操作')}
                onLongPress={() => onShowMenu({ kind: 'news', item: news })}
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
                        onLoad={onLoad}
                        priority="high"
                    />
                    <LinearGradient
                        colors={[`${trueBlack}00`, `${trueBlack}28`, `${trueBlack}91`, `${trueBlack}A3`]}
                        locations={[0, 0.1, 0.25, 1]}
                        style={styles.fade}
                    />
                </View>
                <View style={styles.overlay}>
                    <View style={styles.eyebrowRow}>
                        <Text style={styles.eyebrow}>
                            {t('澳大焦點')}
                            {dateLabel ? <Text style={{ fontWeight: '400', opacity: 0.85 }}>{` · ${dateLabel}`}</Text> : null}
                        </Text>
                        {saved && <PhosphorFeatureIcon name="bookmark" weight="fill" color={trueWhite} size={scale(13)} />}
                    </View>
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
            </ContentListPressable>
        </View>
    );
};

export default memo(CampusHero);

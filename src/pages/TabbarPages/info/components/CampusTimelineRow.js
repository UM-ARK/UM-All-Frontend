import React, { memo, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import Text from '../../../../components/AppText';
import ContentListPressable from './ContentListPressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useCampusCardRead } from '../../../../utils/campusSubscription';
import { bulletinTitle, openBulletin } from '../utils/bulletinDisplay';
import { pickDisplayedTitles } from '../utils/umOpenDataSearch';
import { agendaRowStyles } from './EventAgendaRow';
import SearchHighlightText from './SearchHighlightText';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

import { NavigationContext } from '@react-navigation/native';
import { Image } from 'expo-image';
import moment from 'moment-timezone';
import { useTranslation } from 'react-i18next';
import { moderateScale } from 'react-native-size-matters';

const styles = StyleSheet.create({
    typeLabel: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(13),
        lineHeight: moderateScale(16),
        fontWeight: '700',
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(15),
        lineHeight: moderateScale(21),
        fontWeight: '600',
    },
    imageError: { opacity: 0.3 },
    image: {
        width: '100%',
        height: '100%',
    },
});

const CampusTimelineRow = ({
    kind,
    item,
    index,
    active,
    searchQuery = '',
    onSearchResultPress,
    onShowMenu,
    saved = false,
    language = 'tc',
}) => {
    const navigation = useContext(NavigationContext);
    const { theme } = useTheme();
    const { black, themeColor, accentForeground, imagePlaceholder, bg_color } = theme;
    const { t } = useTranslation('common');
    const [imageError, setImageError] = useState(false);

    const isBulletin = kind === 'bulletin';
    const isNews = kind === 'news';

    const isRead = useCampusCardRead(
        isBulletin && item?.id != null
            ? { _id: `um_bulletin:${item.id}`, bulletin: item }
            : isNews && item?._id
                ? { _id: `news:${item._id}` }
                : null,
    );

    const newsTitles = useMemo(
        () => (isNews
            ? pickDisplayedTitles(item?.details, language, searchQuery, 'en_US')
            : { title: '', alternateTitle: '' }),
        [isNews, item?.details, language, searchQuery],
    );

    const bulletinTitleText = useMemo(
        () => (isBulletin ? bulletinTitle(item, language) : ''),
        [isBulletin, item, language],
    );
    const bulletinAlternateTitle = useMemo(() => {
        if (!isBulletin || !item || !searchQuery.trim()) {
            return '';
        }
        const primary = language?.startsWith('en') ? item.titleEn : item.titleZh;
        const alternate = language?.startsWith('en') ? item.titleZh : item.titleEn;
        return primary && alternate && primary !== alternate ? alternate : '';
    }, [isBulletin, item, language, searchQuery]);

    const title = isBulletin ? bulletinTitleText : newsTitles.title;
    const alternateTitle = isBulletin ? bulletinAlternateTitle : newsTitles.alternateTitle;

    const meta = useMemo(() => {
        if (isBulletin) {
            if (item?.department) {
                return item.department;
            }
            const categories = String(item?.category || '').split(' / ').filter(Boolean);
            return (language?.startsWith('en') ? categories[0] : categories[categories.length - 1]) || '';
        }
        if (isNews) {
            const category = item?.common?.category || item?.common?.categoryName || item?.category || item?.categoryName;
            if (typeof category === 'string' && category.trim()) {
                return category;
            }
            if (Array.isArray(category) && category.length > 0) {
                return category.join(' · ');
            }
            const publishDate = item?.common?.publishDate;
            if (!publishDate) {
                return '';
            }
            const publishMoment = moment(publishDate);
            if (!publishMoment.isValid()) {
                return '';
            }
            return language === 'tc'
                ? publishMoment.format('M月D日')
                : publishMoment.format('MMM D');
        }
        return '';
    }, [isBulletin, isNews, item, language]);

    const thumbnailUrl = isNews ? item?.common?.imageUrls?.[0] : null;
    const thumbnailUri = typeof thumbnailUrl === 'string'
        ? thumbnailUrl.replace('http:', 'https:')
        : '';

    useEffect(() => {
        setImageError(false);
    }, [thumbnailUri]);

    const highlightStyle = useMemo(
        () => ({ color: themeColor, fontWeight: '700' }),
        [themeColor],
    );

    const titleColor = isRead ? black.third : black.second;
    const typeLabel = isBulletin ? t('公告') : t('新聞');

    const handlePress = useCallback(() => {
        onSearchResultPress?.(searchQuery);
        if (isBulletin) {
            openBulletin(navigation, item, 'campus_timeline');
            return;
        }
        if (isNews) {
            setTimeout(() => {
                navigation.navigate('NewsDetail', { data: item });
            }, 50);
        }
    }, [isBulletin, isNews, item, navigation, onSearchResultPress, searchQuery]);

    if (!isBulletin && !isNews) {
        return null;
    }

    return (
        <ContentListPressable
            kind={isBulletin ? 'um_bulletin' : 'news'}
            contentId={isBulletin ? item.id : item._id}
            content={item}
            entry={onSearchResultPress ? 'campus_search' : 'campus_timeline'}
            index={index}
            active={active}
            accessibilityRole={isBulletin ? 'link' : 'button'}
            accessibilityLabel={[typeLabel, title, meta, saved && t('已收藏')].filter(Boolean).join(' ')}
            accessibilityHint={t('長按顯示更多操作')}
            style={agendaRowStyles.row}
            onLongPress={() => onShowMenu({ kind, item })}
            onPress={handlePress}>
            <View style={agendaRowStyles.timeColumn}>
                <Text style={[styles.typeLabel, { color: isRead ? black.third : accentForeground }]}>
                    {typeLabel}
                </Text>
            </View>
            <View style={agendaRowStyles.textColumn}>
                {title.length > 0 ? (
                    <SearchHighlightText
                        text={title}
                        query={searchQuery}
                        highlightStyle={highlightStyle}
                        numberOfLines={2}
                        style={[styles.title, { color: titleColor }]}
                    />
                ) : null}
                {alternateTitle.length > 0 ? (
                    <SearchHighlightText
                        text={alternateTitle}
                        query={searchQuery}
                        highlightStyle={highlightStyle}
                        numberOfLines={1}
                        style={{
                            ...uiStyle.defaultText,
                            color: black.third,
                            fontSize: moderateScale(13),
                            lineHeight: moderateScale(18),
                        }}
                    />
                ) : null}
                {meta.length > 0 ? (
                    <Text
                        numberOfLines={1}
                        style={{
                            ...uiStyle.defaultText,
                            color: black.third,
                            fontSize: moderateScale(12),
                            lineHeight: moderateScale(16),
                        }}>
                        {meta}
                    </Text>
                ) : null}
            </View>
            {saved && (
                <PhosphorFeatureIcon name="bookmark" weight="fill" color={accentForeground} size={moderateScale(15)} />
            )}
            {thumbnailUri ? (
                <View style={[agendaRowStyles.thumbnail, { backgroundColor: bg_color }]}>
                    <Image
                        source={{ uri: thumbnailUri }}
                        style={[styles.image, imageError && styles.imageError]}
                        contentFit="cover"
                        recyclingKey={thumbnailUri}
                        placeholder={imagePlaceholder}
                        placeholderContentFit="cover"
                        transition={200}
                        onError={() => setImageError(true)}
                    />
                </View>
            ) : null}
        </ContentListPressable>
    );
};

export default memo(CampusTimelineRow);

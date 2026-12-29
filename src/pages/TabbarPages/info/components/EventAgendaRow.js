import React, { memo, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import Text from '../../../../components/AppText';
import ContentListPressable from './ContentListPressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useCampusCardRead } from '../../../../utils/campusSubscription';
import {
    formatAgendaDateRange,
    readEventDetailText,
} from '../utils/umEventAgenda';
import { pickDisplayedTitles } from '../utils/umOpenDataSearch';
import { navigateAfterDismissingModals } from '../../../../navigation/modalNavigation';
import SearchHighlightText from './SearchHighlightText';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

import { NavigationContext } from '@react-navigation/native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { moderateScale, scale } from 'react-native-size-matters';

const TIME_COLUMN_WIDTH = scale(48);
const THUMBNAIL_SIZE = scale(60);
const COMPACT_THUMBNAIL_SIZE = scale(52);

export const agendaRowStyles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'stretch',
        paddingHorizontal: scale(16),
        paddingVertical: scale(10),
        columnGap: scale(10),
    },
    timeColumn: {
        width: TIME_COLUMN_WIDTH,
        flexShrink: 0,
    },
    textColumn: {
        flex: 1,
        minWidth: 0,
        justifyContent: 'center',
        rowGap: scale(3),
    },
    thumbnail: {
        width: THUMBNAIL_SIZE,
        height: THUMBNAIL_SIZE,
        borderRadius: scale(6),
        overflow: 'hidden',
        flexShrink: 0,
    },
});

const styles = StyleSheet.create({
    timeStart: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(13),
        lineHeight: moderateScale(16),
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
    },
    timeEnd: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(12),
        lineHeight: moderateScale(16),
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
    timePlaceholder: {
        opacity: 0,
    },
    image: {
        width: '100%',
        height: '100%',
    },
    compactRow: {
        paddingVertical: scale(8),
    },
    compactTextColumn: {
        rowGap: scale(2),
    },
    compactThumbnail: {
        width: COMPACT_THUMBNAIL_SIZE,
        height: COMPACT_THUMBNAIL_SIZE,
    },
});

const EventAgendaRow = ({
    event,
    index,
    active,
    timeStart = null,
    timeEnd = null,
    dateFrom = '',
    dateTo = '',
    dimmed = false,
    compact = false,
    language = 'tc',
    searchQuery = '',
    onSearchResultPress,
    onShowMenu,
    saved = false,
    arkEventId = null,
    discussion = null,
}) => {
    const navigation = useContext(NavigationContext);
    const { theme } = useTheme();
    const { t } = useTranslation('common');
    const { black, themeColor, accentForeground, imagePlaceholder, bg_color } = theme;
    const [imageError, setImageError] = useState(false);

    const posterUrl = event?.common?.posterUrl;
    const thumbnailUri = typeof posterUrl === 'string'
        ? posterUrl.replace('http:', 'https:')
        : '';

    useEffect(() => {
        setImageError(false);
    }, [thumbnailUri]);

    const { title, alternateTitle } = useMemo(
        () => pickDisplayedTitles(event?.details, language, searchQuery),
        [event?.details, language, searchQuery],
    );
    const highlightStyle = useMemo(
        () => ({ color: themeColor, fontWeight: '700' }),
        [themeColor],
    );
    const meta = useMemo(() => {
        const range = formatAgendaDateRange(dateFrom, dateTo, language);
        const venue = readEventDetailText(event?.details, language, 'venues');
        const organiser = readEventDetailText(event?.details, language, 'organizedBys');
        return [range, venue, organiser].filter(Boolean).join(' · ');
    }, [dateFrom, dateTo, event?.details, language]);

    const isRead = useCampusCardRead(arkEventId ? { _id: `um:${arkEventId}` } : null);
    const titleColor = dimmed || isRead ? black.third : black.second;
    const timeColor = dimmed ? black.third : accentForeground;
    const endColor = timeStart || dimmed ? black.third : accentForeground;

    const handlePress = useCallback(() => {
        onSearchResultPress?.(searchQuery);
        setTimeout(() => {
            navigateAfterDismissingModals(navigation, 'UMEventDetail', {
                data: event,
                ...(arkEventId ? { arkEventId } : null),
                ...(discussion ? { discussion } : null),
            });
        }, 50);
    }, [arkEventId, discussion, event, navigation, onSearchResultPress, searchQuery]);

    return (
        <ContentListPressable
            kind="um"
            contentId={arkEventId || event?.itemId}
            content={event}
            entry={onSearchResultPress ? 'campus_search' : 'campus_timeline'}
            index={index}
            active={active}
            accessibilityRole="button"
            accessibilityLabel={[timeStart, timeEnd, title, meta, saved && t('已收藏')].filter(Boolean).join(' ')}
            accessibilityHint={onShowMenu ? t('長按顯示更多操作') : undefined}
            style={[agendaRowStyles.row, compact && styles.compactRow]}
            onLongPress={onShowMenu ? () => onShowMenu({ kind: 'event', item: event, arkEventId }) : undefined}
            onPress={handlePress}>
            <View style={agendaRowStyles.timeColumn}>
                {timeEnd && !timeStart ? (
                    <Text style={[styles.timeStart, styles.timePlaceholder]}>{timeEnd}</Text>
                ) : null}
                {timeStart ? (
                    <Text style={[styles.timeStart, { color: timeColor }]}>{timeStart}</Text>
                ) : null}
                {timeEnd ? (
                    <Text style={[styles.timeEnd, { color: endColor }]}>{timeEnd}</Text>
                ) : null}
            </View>
            <View style={[agendaRowStyles.textColumn, compact && styles.compactTextColumn]}>
                {title.length > 0 && (
                    <SearchHighlightText
                        text={title}
                        query={searchQuery}
                        highlightStyle={highlightStyle}
                        numberOfLines={2}
                        style={{
                            ...uiStyle.defaultText,
                            color: titleColor,
                            fontSize: moderateScale(15),
                            lineHeight: moderateScale(21),
                            fontWeight: '600',
                        }}
                    />
                )}
                {alternateTitle.length > 0 && (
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
                )}
                {meta.length > 0 && (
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
                )}
            </View>
            {saved && (
                <PhosphorFeatureIcon name="bookmark" weight="fill" color={accentForeground} size={moderateScale(15)} />
            )}
            {thumbnailUri ? (
                <View style={[agendaRowStyles.thumbnail, compact && styles.compactThumbnail, { backgroundColor: bg_color }]}>
                    <Image
                        source={{ uri: thumbnailUri }}
                        style={[styles.image, imageError && { opacity: 0.3 }]}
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

export default memo(EventAgendaRow);

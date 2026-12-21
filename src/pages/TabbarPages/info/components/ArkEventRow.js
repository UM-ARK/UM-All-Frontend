import React, { memo, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import Text from '../../../../components/AppText';
import ContentListPressable from './ContentListPressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { openLink } from '../../../../utils/browser';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { BASE_HOST } from '../../../../utils/pathMap';
import { navigateAfterDismissingModals } from '../../../../navigation/modalNavigation';
import useHomeCardTransition from '../home/useHomeCardTransition';
import { arkEventPrefetch } from '../utils/arkEventDetail';

import { NavigationContext } from '@react-navigation/native';
import { Image } from 'expo-image';
import moment from 'moment-timezone';
import { useTranslation } from 'react-i18next';
import { moderateScale, scale } from 'react-native-size-matters';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

const THUMBNAIL_SIZE = scale(60);

const staticStyles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'stretch',
        paddingHorizontal: scale(16),
        paddingVertical: scale(10),
        columnGap: scale(10),
    },
    textColumn: {
        flex: 1,
        minWidth: 0,
        justifyContent: 'center',
        rowGap: scale(3),
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: scale(6),
    },
    statusBadge: {
        paddingHorizontal: scale(6),
        paddingVertical: scale(1),
        borderRadius: scale(10),
        borderWidth: scale(1),
    },
    thumbnail: {
        width: THUMBNAIL_SIZE,
        height: THUMBNAIL_SIZE,
        borderRadius: scale(6),
        overflow: 'hidden',
        flexShrink: 0,
    },
    image: {
        width: '100%',
        height: '100%',
    },
});

const resolveCoverUri = uri => {
    if (typeof uri !== 'string' || uri.length === 0) {
        return '';
    }
    if (/^https?:\/\//i.test(uri)) {
        return uri.replace('http:', 'https:');
    }
    return uri.startsWith('/') ? BASE_HOST + uri : `${BASE_HOST}/${uri}`;
};

const ArkEventRow = ({ event, inPreview = false, transitionCopy = false, active = true, index, searching }) => {
    const navigation = useContext(NavigationContext);
    const { theme } = useTheme();
    const { t } = useTranslation('common');
    const { black, themeColor, secondThemeColor, bg_color, imagePlaceholder } = theme;
    const [imageError, setImageError] = useState(false);

    const phase = event?.phase;
    const type = event?.type;
    const link = event?.link;
    const reducedMotion = useAppReducedMotion();
    const { cardRef, openDetail } = useHomeCardTransition(
        navigation, event, !transitionCopy && !reducedMotion && !(type === 'WEBSITE' && link),
        inPreview ? 'arkPreview' : 'arkRow',
    );
    const title = event?.title || '';
    const clubName = event?.club_name || '';
    const coverUri = useMemo(
        () => resolveCoverUri(event?.cover_image_url),
        [event?.cover_image_url],
    );

    useEffect(() => {
        setImageError(false);
    }, [coverUri]);

    const isEnded = phase === 'ended';

    const status = useMemo(() => {
        if (phase === 'ongoing') {
            return { text: t('進行中'), color: secondThemeColor };
        }
        if (phase === 'upcoming') {
            return { text: t('即將開始'), color: themeColor };
        }
        return { text: t('已結束'), color: black.third };
    }, [black.third, phase, secondThemeColor, t, themeColor]);

    const dateText = useMemo(() => {
        const start = event?.startdatetime ? moment(event.startdatetime).utcOffset(8) : null;
        const end = event?.enddatetime ? moment(event.enddatetime).utcOffset(8) : null;
        if (!start || !start.isValid()) {
            return '';
        }
        if (!end || !end.isValid()) {
            return start.format('M/D HH:mm');
        }
        if (start.year() !== moment().utcOffset(8).year() || start.year() !== end.year()) {
            return start.isSame(end, 'day')
                ? `${start.format('YYYY/M/D HH:mm')}–${end.format('HH:mm')}`
                : `${start.format('YYYY/M/D')} – ${end.format('YYYY/M/D')}`;
        }
        if (start.isSame(end, 'day')) {
            return `${start.format('M/D HH:mm')}–${end.format('HH:mm')}`;
        }
        return `${start.format('M/D HH:mm')} – ${end.format('M/D HH:mm')}`;
    }, [event?.enddatetime, event?.startdatetime]);

    const titleColor = isEnded ? black.third : black.second;

    const handlePress = useCallback(() => {
        if (type === 'WEBSITE' && link) {
            logToFirebase('funcUse', { funcName: 'ark_event_website' });
            openLink(link);
            return;
        }
        if (openDetail) {
            openDetail('EventDetail', { data: event });
        } else {
            navigateAfterDismissingModals(navigation, 'EventDetail', { data: event });
        }
    }, [event, link, navigation, openDetail, type]);

    if (!event) {
        return null;
    }

    const row = (
        <ContentListPressable
            kind={type === 'WEBSITE' ? 'website' : 'ark'}
            contentId={event._id}
            content={event}
            entry={searching ? 'ark_search' : inPreview ? 'ark_preview' : 'ark_list'}
            index={index}
            active={active && !transitionCopy}
            accessibilityRole="button"
            accessibilityLabel={[status.text, dateText, title, clubName].filter(Boolean).join(' ')}
            style={staticStyles.row}
            {...arkEventPrefetch.handlers(transitionCopy || (type === 'WEBSITE' && link) ? null : event._id, handlePress)}>
            <View style={staticStyles.textColumn}>
                <View style={staticStyles.metaRow}>
                    <View style={[staticStyles.statusBadge, { borderColor: status.color }]}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: status.color,
                                fontSize: moderateScale(11),
                                lineHeight: moderateScale(15),
                                fontWeight: '600',
                            }}>
                            {status.text}
                        </Text>
                    </View>
                    {dateText.length > 0 && (
                        <Text
                            numberOfLines={2}
                            style={{
                                ...uiStyle.defaultText,
                                flexShrink: 1,
                                color: black.third,
                                fontSize: moderateScale(12),
                                lineHeight: moderateScale(16),
                                fontVariant: ['tabular-nums'],
                            }}>
                            {dateText}
                        </Text>
                    )}
                </View>
                {title.length > 0 && (
                    <Text
                        numberOfLines={2}
                        style={{
                            ...uiStyle.defaultText,
                            color: titleColor,
                            fontSize: moderateScale(15),
                            lineHeight: moderateScale(21),
                            fontWeight: '600',
                        }}>
                        {title}
                    </Text>
                )}
                {clubName.length > 0 && (
                    <View style={staticStyles.metaRow}>
                        <Text
                            numberOfLines={2}
                            style={{
                                ...uiStyle.defaultText,
                                flexShrink: 1,
                                color: black.third,
                                fontSize: moderateScale(12),
                                lineHeight: moderateScale(16),
                                flexShrink: 1,
                            }}>
                            {clubName}
                        </Text>
                        {type === 'WEBSITE' && link ? (
                            <PhosphorFeatureIcon weight="regular" name="link" size={scale(12)} color={black.third} />
                        ) : null}
                    </View>
                )}
            </View>
            {coverUri && !imageError ? (
                <View style={[staticStyles.thumbnail, { backgroundColor: bg_color }]}>
                    <Image
                        source={{ uri: coverUri }}
                        style={[staticStyles.image, isEnded && { opacity: 0.5 }]}
                        contentFit="cover"
                        recyclingKey={coverUri}
                        placeholder={imagePlaceholder}
                        placeholderContentFit="cover"
                        transition={transitionCopy ? 0 : 200}
                        onError={() => setImageError(true)}
                    />
                </View>
            ) : null}
        </ContentListPressable>
    );
    return openDetail ? (
        <View ref={cardRef} collapsable={false}>{row}</View>
    ) : row;
};

export default memo(ArkEventRow);

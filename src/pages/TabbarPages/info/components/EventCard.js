import React, { useContext, useCallback, useMemo, memo } from 'react';
import { View, StyleSheet, Platform } from 'react-native';

import Text from '../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { openLink } from '../../../../utils/browser';
import { useCampusCardRead } from '../../../../utils/campusSubscription';
import { useContentStats } from '../../../../utils/contentStats';
import { extractArkEventId } from '../../../../utils/umEventDiscussion';
import { readEventDetailText } from '../utils/umEventAgenda';
import { getUMEventCardBadge } from '../utils/umEventCardBadge';
import { arkEventPrefetch } from '../utils/arkEventDetail';
import FeedReasonLabel, { getFeedReasonKey } from './FeedReasonLabel';
import { useTranslation } from 'react-i18next';

import { NavigationContext } from '@react-navigation/native';
import { SharedImage } from '../../../../components/SharedImageTransition';
import useFeedImageRatio from './useFeedImageRatio';
import moment from 'moment-timezone';
import { scale, verticalScale } from 'react-native-size-matters';
import TouchableScale from '../../../../components/TouchableScale';
import ScalePressable from '../../../../components/ScalePressable';
import { navigateAfterDismissingModals } from '../../../../navigation/modalNavigation';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

const DEFAULT_IMAGE_SIZE = scale(160);
const BORDER_RADIUS = scale(8);

const staticStyles = StyleSheet.create({
    coverWrap: {
        borderRadius: BORDER_RADIUS,
        overflow: 'hidden',
    },
    websiteBadge: {
        position: 'absolute',
        zIndex: 2,
        top: scale(8),
        right: scale(8),
        width: scale(28),
        height: scale(28),
        borderRadius: scale(14),
        justifyContent: 'center',
        alignItems: 'center',
    },
    linkIcon: {
        transform: [{ rotate: '-45deg' }],
    },
    fullWidth: {
        width: '100%',
    },
    metaRow: {
        marginTop: scale(5),
        flexDirection: 'row',
        alignItems: 'center',
        width: '100%',
    },
    unFinishBase: {
        paddingHorizontal: scale(2),
        paddingVertical: scale(1),
        borderRadius: scale(20),
        borderWidth: scale(1),
        zIndex: 9,
    },
    finishedBadge: {
        paddingHorizontal: scale(1),
        borderWidth: scale(1),
        borderRadius: scale(4),
    },
    clubNameFeed: {
        marginLeft: scale(3),
        flex: 1,
    },
    discussionPill: {
        flexDirection: 'row',
        alignItems: 'center',
        marginLeft: scale(4),
        paddingHorizontal: scale(6),
        paddingVertical: scale(1),
        borderRadius: scale(10),
        flexShrink: 0,
    },
    feedReason: {
        marginTop: scale(3),
    },
    arkOutline: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        borderWidth: scale(1),
        borderRadius: BORDER_RADIUS,
    },
    arkGlow: {
        borderWidth: scale(3),
    },
});

const EventCard = ({ data, cardWidth, inFeed = false, allowCoverTransition = false, openDetail, onCardClick, index }) => {
    // NavigationContext組件可以在非基頁面拿到路由信息
    // this.context === this.props.navigation 等同效果
    const navigation = useContext(NavigationContext);
    const { t, i18n } = useTranslation('common');
    const language = i18n.resolvedLanguage || i18n.language;

    const { theme } = useTheme();
    const { white, black, imagePlaceholder } = theme;
    const reducedMotion = useAppReducedMotion();

    const imageSize = cardWidth || DEFAULT_IMAGE_SIZE;
    const umEvent = data?.um_event;
    const isRead = useCampusCardRead(inFeed ? data : null);
    const isArk = inFeed && !umEvent;
    const isAnnouncement = isArk && (data?.feed_category === 'announcement' || String(data?.created_by) === '0');

    // 直接依 data 和 language 計算，不經 useState 暫存，避免 FlashList recycling 用到舊資料
    const coverImgUrl = useMemo(() => {
        const url = data?.cover_image_url;
        return typeof url === 'string' && url.length > 0 ? url.replace('http:', 'https:') : '';
    }, [data]);
    const { aspectRatio, originalRatio, onLoad } = useFeedImageRatio(inFeed ? coverImgUrl : null);
    const title = useMemo(
        () => (umEvent ? readEventDetailText(umEvent.details, language, 'title') : data?.title),
        [umEvent, data, language],
    );
    const clubName = useMemo(
        () => (umEvent ? readEventDetailText(umEvent.details, language, 'organizedBys') : data?.club_name),
        [umEvent, data, language],
    );
    const finishTimeStamp = data?.enddatetime;
    const type = data?.type;
    const link = data?.link;
    // 同一張海報可用於多場活動，配對跟隨卡片 ID，列表回收時一併更新。
    const coverTransitionTag = allowCoverTransition && data?._id && coverImgUrl
        && (umEvent ? umEvent.common?.posterUrl?.replace('http:', 'https:') === coverImgUrl : type !== 'WEBSITE')
        ? `home-event-cover-${data._id}`
        : undefined;
    // 推薦卡或攢入 ark_event_id／discussion 時透傳，詳情頁可直接顯示討論入口。
    const arkEventId = useMemo(() => extractArkEventId(data, null), [data]);
    const { ref: statsRef, onLayout: measureCard, onClick: trackListClick } = useContentStats(
        umEvent ? 'um' : type === 'WEBSITE' ? 'website' : 'ark',
        umEvent ? arkEventId : data?._id || data?.event_id,
        !inFeed && Boolean(coverImgUrl),
        data, 'club_events', index,
    );
    const discussion = data?.discussion || null;
    const discussionReplyCount = Number(discussion?.reply_count) || 0;
    const umEventBadge = umEvent
        ? getUMEventCardBadge({
            startdatetime: data?.startdatetime,
            enddatetime: data?.enddatetime,
            umEvent,
            t,
        })
        : null;
    const feedReasonKey = getFeedReasonKey(data?.feed_reason);
    const hasFeedReason = Boolean(feedReasonKey);
    const feedReasonDuplicatesBadge = Boolean(
        umEventBadge?.state === 'upcoming' && (
            (feedReasonKey === 'today' && umEventBadge.label.includes(t('今天'))) ||
            (feedReasonKey === 'tomorrow' && umEventBadge.label.includes(t('明天')))
        )
    );
    const showFeedReason = hasFeedReason && !feedReasonDuplicatesBadge;

    // 主題相關 style 只依賴有限 key，避免每次 render 重建
    const dynamic = useMemo(() => ({
        card: {
            backgroundColor: white,
            borderRadius: BORDER_RADIUS,
            margin: inFeed ? 0 : scale(5),
        },
        arkOutline: {
            borderColor: theme.tonal.primary50,
        },
        arkGlow: {
            borderColor: theme.tonal.primary15,
        },
        unFinish: {
            borderColor: theme.secondThemeColor,
        },
        stateNoticeText: {
            ...uiStyle.defaultText,
            fontSize: verticalScale(7),
        },
        titleContainer: {
            backgroundColor: white,
            width: imageSize,
            padding: scale(8),
        },
        titleText: {
            ...uiStyle.defaultText,
            color: black.main,
            fontWeight: '500',
            fontSize: verticalScale(inFeed ? 10 : 11),
        },
        disabledText: {
            ...uiStyle.defaultText,
            color: black.third,
            fontWeight: '500',
            fontSize: verticalScale(inFeed ? 10 : 11),
        },
        coverImage: {
            width: imageSize,
            aspectRatio,
            backgroundColor: inFeed ? theme.pressOverlay : white,
        },
    }), [white, black, theme, imageSize, inFeed, aspectRatio]);

    const handleJumpToDetail = useCallback(() => {
        const eventData = data;
        if (inFeed) {onCardClick?.();} else {trackListClick();}
        // 封面未載入時保留載入提示，ARK 活動仍可從整張卡片展開。
        const transitionParams = coverTransitionTag && originalRatio ? { coverTransitionTag } : null;
        const openEvent = openDetail && (!eventData?.um_event || transitionParams)
            ? openDetail
            : (screen, params) => navigateAfterDismissingModals(navigation, screen, params);
        const open = () => {
            if (eventData?.um_event) {
                openEvent('UMEventDetail', {
                    data: eventData.um_event,
                    ...transitionParams,
                    ...(arkEventId ? { arkEventId } : null),
                    ...(discussion ? { discussion } : null),
                });
            } else if (type === 'WEBSITE') {
                openLink(link);
            } else {
                openEvent('EventDetail', {
                    data: eventData,
                    ...transitionParams,
                });
            }
        };
        if (inFeed && type !== 'WEBSITE') {
            open();
        } else {
            setTimeout(open, 50);
        }
    }, [arkEventId, data, discussion, navigation, type, link, inFeed, coverTransitionTag, originalRatio, openDetail, onCardClick, trackListClick]);

    // 當前時刻時間戳
    const nowTimeStamp = moment(new Date()).valueOf();
    // 活動進行中標誌
    const isFinish = nowTimeStamp > moment(finishTimeStamp).valueOf();
    // 活動即將結束標誌
    const isAlmost =
        moment(finishTimeStamp).diff(moment(nowTimeStamp), 'days') <= 3 &&
        moment(finishTimeStamp).isSameOrAfter(nowTimeStamp);

    if (!coverImgUrl && !inFeed) {
        return null;
    }

    const CardPressable = inFeed ? ScalePressable : TouchableScale;

    return (
        <CardPressable
            style={dynamic.card}
            {...(!inFeed && { activeOpacity: 0.9 })}
            {...arkEventPrefetch.handlers(isArk && type !== 'WEBSITE' ? data?._id : null, handleJumpToDetail)}>
            {coverImgUrl || inFeed ? (
                <View
                    {...(!inFeed && { ref: statsRef, onLayout: measureCard, collapsable: false })}
                    style={staticStyles.coverWrap}>
                    {coverImgUrl ? <SharedImage
                        sharedTransitionTag={openDetail ? undefined : coverTransitionTag}
                        source={{ uri: coverImgUrl }}
                        style={[
                            dynamic.coverImage,
                            { opacity: isFinish ? 0.5 : 1 },
                            coverTransitionTag && { borderRadius: BORDER_RADIUS },
                        ]}
                        contentFit="cover"
                        recyclingKey={coverImgUrl}
                        onLoad={onLoad}
                        enforceEarlyResizing
                        placeholder={inFeed ? undefined : imagePlaceholder}
                        placeholderContentFit="cover"
                        transition={inFeed ? (Platform.OS === 'android' || reducedMotion || originalRatio ? 0 : 140) : 200}
                    /> : null}

                    {/* website類型活動展示link圖標 */}
                    {!inFeed && type === 'WEBSITE' && (
                        <View style={[
                            staticStyles.websiteBadge,
                            { backgroundColor: theme.websiteBadgeBg },
                        ]}>
                            <PhosphorFeatureIcon
                                weight="regular"
                                name={'link'}
                                size={verticalScale(16)}
                                color={white}
                                style={staticStyles.linkIcon}
                            />
                        </View>
                    )}

                    {/* 活動簡單描述 */}
                    <View style={dynamic.titleContainer}>
                        <View style={staticStyles.fullWidth}>
                            {/* 活動標題 */}
                            <Text
                                style={isFinish ? dynamic.disabledText : [dynamic.titleText, isRead && { color: black.third }]}
                                numberOfLines={inFeed && coverImgUrl ? 2 : 3}>
                                {title}
                            </Text>
                            {showFeedReason ? (
                                <FeedReasonLabel reason={data?.feed_reason} style={staticStyles.feedReason} />
                            ) : null}
                            {/* 標識 & 組織名 */}
                            <View style={staticStyles.metaRow}>
                                {/* 即將結束標識 */}
                                {umEvent ? (
                                    umEventBadge?.state === 'ended' ? (
                                        <View style={[staticStyles.finishedBadge, { borderColor: black.third, flexShrink: 0 }]}>
                                            <Text style={{ ...dynamic.stateNoticeText, color: black.third }} numberOfLines={1}>
                                                {umEventBadge.label}
                                            </Text>
                                        </View>
                                    ) : umEventBadge?.state === 'upcoming' ? (
                                        <View style={[staticStyles.unFinishBase, { borderColor: theme.themeColor, flexShrink: 0 }]}>
                                            <Text style={{ ...dynamic.stateNoticeText, color: theme.accentForeground }} numberOfLines={1}>
                                                {umEventBadge.label}
                                            </Text>
                                        </View>
                                    ) : (
                                        <View style={[staticStyles.unFinishBase, dynamic.unFinish, { flexShrink: 0 }]}>
                                            <Text style={{ ...dynamic.stateNoticeText, color: theme.secondThemeColor }} numberOfLines={1}>
                                                {umEventBadge?.label}
                                            </Text>
                                        </View>
                                    )
                                ) : isAlmost ? (
                                    <View
                                        style={[
                                            staticStyles.unFinishBase,
                                            dynamic.unFinish,
                                            { borderColor: theme.unread },
                                        ]}>
                                        <Text style={{
                                            ...dynamic.stateNoticeText,
                                            color: theme.unread,
                                        }}>
                                            將結束
                                        </Text>
                                    </View>
                                ) : (
                                    isFinish ? (
                                        <View style={[staticStyles.finishedBadge, { borderColor: black.third }]}>
                                            <Text style={{
                                                ...dynamic.stateNoticeText,
                                                color: black.third,
                                            }}>
                                                UP
                                            </Text>
                                        </View>
                                    ) : (
                                        <View style={[staticStyles.unFinishBase, dynamic.unFinish]}>
                                            <Text style={{
                                                ...dynamic.stateNoticeText,
                                                color: theme.secondThemeColor,
                                            }}>
                                                進行中
                                            </Text>
                                        </View>
                                    )
                                )}
                                {/* 組織名 */}
                                <View style={
                                    inFeed || umEvent
                                        ? staticStyles.clubNameFeed
                                        : [staticStyles.clubNameFeed, { flex: undefined, width: isFinish ? '100%' : '80%' }]
                                }>
                                    <Text
                                        numberOfLines={1}
                                        style={{
                                            ...uiStyle.defaultText,
                                            color: black.third,
                                            fontSize: verticalScale(9),
                                        }}>
                                        {isArk ? <Text style={{ color: theme.accentForeground, fontWeight: '600' }}>{isAnnouncement ? 'ARK ALL' : 'ARK'}</Text> : null}
                                        {!isAnnouncement && clubName ? (isArk ? ` · ${clubName}` : clubName) : null}
                                    </Text>
                                </View>
                                {inFeed && type === 'WEBSITE' ? (
                                    <PhosphorFeatureIcon weight="regular" name="link" size={scale(12)} color={black.third} />
                                ) : null}
                                {/* 有同學回覆時顯示輕量討論數，不喧賓奪主 */}
                                {discussionReplyCount > 0 ? (
                                    <View style={[
                                        staticStyles.discussionPill,
                                        { backgroundColor: theme.tonal.primary15 },
                                    ]}>
                                        <PhosphorFeatureIcon
                                            name="message-circle"
                                            size={scale(10)}
                                            color={theme.themeColor}
                                            weight="regular"
                                        />
                                        <Text
                                            numberOfLines={1}
                                            style={{
                                                ...uiStyle.defaultText,
                                                color: theme.themeColor,
                                                fontSize: verticalScale(9),
                                                fontWeight: '600',
                                                marginLeft: scale(2),
                                            }}>
                                            {discussionReplyCount}
                                        </Text>
                                    </View>
                                ) : null}
                            </View>
                        </View>
                    </View>
                </View>
            ) : null
            }
            {isArk ? (
                <>
                    <View pointerEvents="none" style={[staticStyles.arkOutline, staticStyles.arkGlow, dynamic.arkGlow]} />
                    <View pointerEvents="none" style={[staticStyles.arkOutline, dynamic.arkOutline]} />
                </>
            ) : null}
        </CardPressable>
    );
};

export default memo(EventCard);

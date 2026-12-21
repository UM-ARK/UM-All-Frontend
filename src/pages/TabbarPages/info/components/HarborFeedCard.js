import React, { memo } from 'react';
import { View, StyleSheet, Platform } from 'react-native';

import { useCampusCardRead } from '../../../../utils/campusSubscription';
import { useHarborSession } from '../../../../contexts/HarborSessionContext';
import { harborTopicPrefetch } from '../../../../utils/harbor/harborApi';
import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import {
    ARK_HARBOR_UPLOAD_URL,
    ARK_HARBOR_AVATAR_TEMPLATE,
} from '../../../../utils/pathMap';

import FeedReasonLabel, { getFeedReasonKey } from './FeedReasonLabel';

import { Image } from 'expo-image';
import useFeedImageRatio from './useFeedImageRatio';
import { useRecyclingState } from '@shopify/flash-list';
import { scale, verticalScale } from 'react-native-size-matters';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

const BORDER_RADIUS = scale(8);
const DEFAULT_CARD_WIDTH = scale(160);
const AVATAR_SIZE = scale(18);
// 無圖淡色底：按 topic_id 穩定輪選既有 tonal 淺色
const FALLBACK_BG_KEYS = [
    'primary30',
    'secondary30',
    'success30',
    'unread30',
];

const normalizeText = text =>
    typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';

const HarborFeedCard = ({ data, cardWidth, onPress }) => {
    const { theme } = useTheme();
    const { status, sessionGeneration } = useHarborSession();
    const sessionReady = status !== 'restoring' && status !== 'authorizing';
    const { black, imagePlaceholder } = theme;
    const reducedMotion = useAppReducedMotion();

    const width = cardWidth || DEFAULT_CARD_WIDTH;

    const isRead = useCampusCardRead(data);
    const hasFeedReason = Boolean(getFeedReasonKey(data?.feed_reason));
    const titleColor = isRead && !hasFeedReason ? black.third : black.main;
    const title = normalizeText(data?.title);
    const rawExcerpt = normalizeText(data?.excerpt);
    const excerpt = title && rawExcerpt.startsWith(title)
        ? rawExcerpt.slice(title.length).trim()
        : rawExcerpt;
    const topicId = Number(data?.topic_id) || 0;
    const author = normalizeText(data?.author);
    const likeCount = Number(data?.like_count) || 0;
    const replyCount = Number(data?.reply_count) || 0;

    const coverUri = ARK_HARBOR_UPLOAD_URL(data?.image_url);
    const { aspectRatio, originalRatio, onLoad } = useFeedImageRatio(coverUri, 4 / 3);
    const avatarUri = ARK_HARBOR_AVATAR_TEMPLATE(data?.avatar_template);
    // FlashList 回收時同步重設：按 URI 記錄失敗，避免舊圖 onError / 舊 useEffect 重設污染新 item
    const [failedCoverUri, setFailedCoverUri] =
        useRecyclingState(null, [coverUri]);
    const hasCover = Boolean(coverUri) && failedCoverUri !== coverUri;
    // 摘要與標題重複時不另行顯示
    const showExcerpt =
        excerpt.length > 0 &&
        (!title || !title.includes(excerpt));
    const fallbackBg =
        theme.tonal[
            FALLBACK_BG_KEYS[
                Math.abs(topicId) % FALLBACK_BG_KEYS.length
            ]
        ];

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={title}
            style={[
                styles.card,
                { backgroundColor: theme.white, width },
            ]}
            {...harborTopicPrefetch.handlers(sessionReady ? topicId : null, () => onPress?.(data, {
                topic_id: topicId,
                post_number: 1,
                username: author,
                avatar_template: data.avatar_template,
                excerpt: showExcerpt ? excerpt : '',
                sessionGeneration,
            }))}>
            <View style={styles.rounded}>
                {hasCover ? (
                    <Image
                        source={{ uri: coverUri }}
                        style={{ width, aspectRatio, backgroundColor: theme.pressOverlay }}
                        onLoad={onLoad}
                        contentFit="cover"
                        recyclingKey={coverUri}
                        cachePolicy="disk"
                        enforceEarlyResizing
                        transition={Platform.OS === 'android' || reducedMotion || originalRatio ? 0 : 140}
                        onError={() => setFailedCoverUri(coverUri)}
                    />
                ) : (
                    <View
                        style={[
                            styles.fallbackCover,
                            {
                                width,
                                backgroundColor: fallbackBg,
                            },
                        ]}>
                        <Text
                            style={[
                                styles.quote,
                                { color: black.main },
                            ]}>
                            {'“'}
                        </Text>
                        <Text
                            numberOfLines={5}
                            style={[
                                styles.fallbackTitle,
                                { color: titleColor },
                            ]}>
                            {title}
                        </Text>
                    </View>
                )}

                <View style={hasCover || showExcerpt || hasFeedReason ? styles.body : null}>
                    {hasCover ? (
                        <Text
                            numberOfLines={2}
                            style={[styles.title, { color: titleColor }]}>
                            {title}
                        </Text>
                    ) : null}
                    {showExcerpt ? (
                        <Text
                            numberOfLines={hasCover ? 2 : 3}
                            style={[
                                styles.excerpt,
                                hasCover && { marginTop: verticalScale(3) },
                                { color: black.third },
                            ]}>
                            {excerpt}
                        </Text>
                    ) : null}
                    {hasFeedReason ? (
                        <FeedReasonLabel reason={data?.feed_reason} style={styles.feedReason} />
                    ) : null}
                </View>

                <View style={styles.footer}>
                    {avatarUri ? (
                        <Image
                            source={{ uri: avatarUri }}
                            style={styles.avatar}
                            contentFit="cover"
                            recyclingKey={avatarUri}
                            cachePolicy="memory-disk"
                            enforceEarlyResizing
                            placeholder={imagePlaceholder}
                            placeholderContentFit="cover"
                        />
                    ) : (
                        <View
                            style={[
                                styles.avatar,
                                styles.avatarFallback,
                                {
                                    backgroundColor:
                                        theme.tonal.primary15,
                                },
                            ]}>
                            <PhosphorFeatureIcon
                                weight="regular"
                                name="user-circle"
                                size={scale(14)}
                                color={theme.themeColor}
                            />
                        </View>
                    )}
                    <Text
                        numberOfLines={1}
                        style={[styles.author, { color: black.third }]}>
                        {author}
                    </Text>
                    {likeCount > 0 ? (
                        <View style={styles.metric}>
                            <PhosphorFeatureIcon weight="regular" name="heart" size={scale(12)} color={black.third} />
                            <Text style={[styles.metricText, { color: black.third }]}>{likeCount}</Text>
                        </View>
                    ) : null}
                    {replyCount > 0 ? (
                        <View style={styles.metric}>
                            <PhosphorFeatureIcon weight="regular" name="chat-circle" size={scale(12)} color={black.third} />
                            <Text style={[styles.metricText, { color: black.third }]}>{replyCount}</Text>
                        </View>
                    ) : null}
                </View>
            </View>
        </ScalePressable>
    );
};

const styles = StyleSheet.create({
    card: {
        borderRadius: BORDER_RADIUS,
        overflow: 'hidden',
    },
    rounded: {
        borderRadius: BORDER_RADIUS,
        overflow: 'hidden',
    },
    fallbackCover: {
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(12),
        paddingBottom: verticalScale(18),
    },
    quote: {
        ...uiStyle.defaultText,
        opacity: 0.22,
        fontSize: scale(36),
        fontWeight: '700',
        lineHeight: scale(36),
    },
    fallbackTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(16),
        lineHeight: scale(22),
        fontWeight: '600',
        marginTop: -verticalScale(6),
    },
    body: {
        paddingHorizontal: scale(8),
        paddingTop: verticalScale(8),
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: verticalScale(10),
        lineHeight: verticalScale(15),
        fontWeight: '500',
    },
    feedReason: {
        marginTop: verticalScale(4),
    },
    excerpt: {
        ...uiStyle.defaultText,
        fontSize: verticalScale(10),
        lineHeight: verticalScale(15),
    },
    footer: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(8),
        paddingVertical: verticalScale(8),
        columnGap: scale(5),
    },
    avatar: {
        width: AVATAR_SIZE,
        height: AVATAR_SIZE,
        borderRadius: AVATAR_SIZE / 2,
    },
    avatarFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    author: {
        ...uiStyle.defaultText,
        flex: 1,
        minWidth: 0,
        fontSize: verticalScale(9),
    },
    metric: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: scale(2),
        flexShrink: 0,
    },
    metricText: {
        ...uiStyle.defaultText,
        fontSize: verticalScale(9),
    },
});

export default memo(HarborFeedCard);

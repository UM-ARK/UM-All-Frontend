import React, {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    StyleSheet,
    View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import moment from 'moment-timezone';
import {
    moderateScale,
    scale,
    verticalScale,
} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {
    uiStyle,
    useTheme,
} from '../../../../components/ThemeContext';
import {
    harborApi,
    stripHtml,
} from '../../../../utils/harbor/harborApi';
import {
    discussionAfterTopicLoadError,
    fetchUmEventMeta,
    isArkEventId,
    subscribeUmEventReplies,
} from '../../../../utils/umEventDiscussion';
import Toast from 'react-native-simple-toast';
import { useHarborSession } from '../../../../contexts/HarborSessionContext';
import { openHarborComposer } from '../../../../utils/harbor/harborNavigation';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { UM_EVENT_DISCUSSION_ENV_MISMATCH } from '../../../../utils/pathMap';
import { useTranslation } from 'react-i18next';
import { isClubEventId } from '../../../../utils/eventDiscussionId';
import { trigger } from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

// 24 小時內顯示相對時間，其餘顯示日期。
const formatReplyTime = iso => {
    if (!iso) {
        return '';
    }
    const created = moment.tz(iso, 'Asia/Macau');
    if (!created.isValid()) {
        return '';
    }
    const diffMinutes = moment.tz('Asia/Macau').diff(created, 'minutes');
    if (diffMinutes < 1) {
        return '剛剛';
    }
    if (diffMinutes < 60) {
        return `${diffMinutes} 分鐘前`;
    }
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) {
        return `${diffHours} 小時前`;
    }
    return created.format('YYYY/MM/DD');
};

/**
 * 活動討論狀態：掛載及每次聚焦時刷新關聯，
 * 有話題時再以訪客身份讀取回覆預覽。
 */
export function useUmEventDiscussion({
    eventData,
    initialArkEventId,
    initialDiscussion,
}) {
    const [arkEventId, setArkEventId] = useState(initialArkEventId);
    const [discussion, setDiscussion] = useState(initialDiscussion || null);
    const [preview, setPreview] = useState(null);
    const [isPreviewLoading, setIsPreviewLoading] = useState(false);
    const [published, setPublished] = useState(null);
    const metaGeneration = useRef(0);
    const unavailableTopic = useRef(null);

    const refreshMeta = useCallback(async () => {
        const generation = ++metaGeneration.current;
        const meta = await fetchUmEventMeta({
            arkEventId: initialArkEventId,
            itemId: eventData?.itemId,
        });
        if (!meta || generation !== metaGeneration.current) {
            return null;
        }
        if (isArkEventId(meta.id)) {
            setArkEventId(meta.id);
        }
        if (meta.discussion !== undefined) {
            const next = meta.discussion;
            setDiscussion(next && Number(next.topic_id) !== unavailableTopic.current ? next : null);
        }
        return meta;
    }, [eventData?.itemId, initialArkEventId]);

    // 從 Composer 返回時自動刷新，例如剛發完首則討論。
    useFocusEffect(useCallback(() => {
        refreshMeta();
    }, [refreshMeta]));

    const topicId = UM_EVENT_DISCUSSION_ENV_MISMATCH ? 0 : Number(discussion?.topic_id) || 0;

    useEffect(() => subscribeUmEventReplies(reply => {
        if (UM_EVENT_DISCUSSION_ENV_MISMATCH ||
            (reply.topicId !== topicId && (!arkEventId || reply.arkEventId !== arkEventId))) {
            return;
        }
        metaGeneration.current += 1;
        unavailableTopic.current = null;
        setDiscussion(current => ({...current, topic_id: reply.topicId}));
        setPublished(reply);
        setPreview(current => ({
            topicId: reply.topicId,
            replyCount: (current?.topicId === reply.topicId ? current.replyCount : 0) + 1,
            replies: [...(current?.topicId === reply.topicId ? current.replies : []), {
                username: reply.post?.username || reply.post?.display_username || '',
                createdAt: reply.post?.created_at || '',
                text: stripHtml(reply.post?.cooked || reply.post?.raw || '').trim(),
            }].slice(-2),
        }));
    }), [arkEventId, topicId]);

    useFocusEffect(useCallback(() => {
        if (!topicId) {
            setPreview(null);
            setIsPreviewLoading(false);
            return undefined;
        }
        let cancelled = false;
        setIsPreviewLoading(true);
        const postNumber = published?.topicId === topicId ? published.postNumber : undefined;
        const clearUnavailable = () => {
            unavailableTopic.current = topicId;
            setDiscussion(current => discussionAfterTopicLoadError(current, topicId, 404));
            setPublished(current => current?.topicId === topicId ? null : current);
            setPreview(current => current?.topicId === topicId ? null : current);
        };
        // 活動頁只展示公開內容，管理員憑證會令已刪話題仍回傳 200。
        const path = postNumber ? `/t/${topicId}/${postNumber}.json` : `/t/${topicId}.json`;
        harborApi.get(path, { skipHarborCredentials: true, params: { forceLoad: true } })
            .then(({ data: topic }) => {
                if (cancelled) {
                    return;
                }
                if (topic?.deleted || topic?.deleted_at) {
                    clearUnavailable();
                    return;
                }
                const posts = Array.isArray(topic?.post_stream?.posts)
                    ? topic.post_stream.posts
                    : [];
                const replies = posts.filter(
                    post => Number(post?.post_number) >= 2 && !post.deleted && !post.deleted_at,
                );
                setPreview({
                    topicId,
                    replyCount: Math.max(replies.length, (Number(topic?.posts_count) || 1) - 1),
                    replies: replies.slice(-2).map(post => ({
                        username:
                            post?.username ||
                            post?.display_username ||
                            post?.name ||
                            '',
                        createdAt: post?.created_at || '',
                        text: stripHtml(post?.cooked || '')
                            .replace(/\s+/g, ' ')
                            .trim(),
                    })),
                });
            })
            .catch(error => {
                if (!cancelled && [403, 404, 410].includes(error?.response?.status)) {
                    clearUnavailable();
                }
                return null;
            })
            .finally(() => {
                if (!cancelled) {
                    setIsPreviewLoading(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [published, topicId]));

    return {
        arkEventId,
        discussion,
        isPreviewLoading,
        preview: preview?.topicId === topicId ? preview : null,
        refreshMeta,
        topicId,
    };
}

export function useEventDiscussionActions({
    arkEventId, eventTopicTitle, navigation, preview, refreshMeta, topicId,
    scrollViewRef, reducedMotion,
}) {
    const { t } = useTranslation('harbor');
    const actionEvent = isClubEventId(arkEventId)
        ? 'ark_event_discussion_action'
        : 'um_event_discussion_action';
    const { login: harborLogin, status: harborStatus } = useHarborSession();
    const [discussionBarHeight, setDiscussionBarHeight] = useState(0);
    const hasReplies = topicId > 0 && (preview?.replyCount ?? 0) > 0;

    const handleDiscussionCompose = useCallback(async (entry = 'unknown') => {
        const discussionStateParams = {
            entry,
            has_topic: topicId > 0 ? 1 : 0,
            has_replies: hasReplies ? 1 : 0,
            has_ark_event_id: arkEventId ? 1 : 0,
            is_first_discussion: !hasReplies ? 1 : 0,
        };
        const logComposeOpen = () => {
            logToFirebase(actionEvent, {
                action: 'compose_open',
                ...discussionStateParams,
            });
        };
        if (UM_EVENT_DISCUSSION_ENV_MISMATCH) {
            logToFirebase(actionEvent, {
                action: 'compose_blocked',
                outcome: 'env_mismatch',
                ...discussionStateParams,
            });
            Toast.show(t('活動與 Harbor 環境不同，請切換至同一環境。'));
            return;
        }
        if (harborStatus !== 'signedIn') {
            try {
                const loggedIn = await harborLogin();
                if (loggedIn !== true) {
                    logToFirebase(actionEvent, {
                        action: 'compose_blocked',
                        outcome: 'sign_in_required',
                        ...discussionStateParams,
                    });
                    return;
                }
            } catch {
                logToFirebase(actionEvent, {
                    action: 'compose_blocked',
                    outcome: 'login_failed',
                    ...discussionStateParams,
                });
                Toast.show(t('Harbor 登入失敗，請稍後再試。'));
                return;
            }
        }
        if (topicId > 0) {
            logComposeOpen();
            openHarborComposer(navigation, {
                mode: 'reply',
                topicId,
                topicTitle: eventTopicTitle,
                isFirstDiscussion: !hasReplies,
                ...(arkEventId ? { arkEventId } : null),
            });
            return;
        }
        let targetArkEventId = arkEventId;
        if (!targetArkEventId) {
            const refreshed = await refreshMeta();
            if (refreshed?.discussion?.topic_id > 0) {
                const refreshedArkEventId = refreshed?.id || null;
                logComposeOpen();
                openHarborComposer(navigation, {
                    mode: 'reply',
                    topicId: Number(refreshed.discussion.topic_id),
                    topicTitle: eventTopicTitle,
                    isFirstDiscussion: !hasReplies,
                    ...(refreshedArkEventId
                        ? { arkEventId: refreshedArkEventId }
                        : null),
                });
                return;
            }
            targetArkEventId = refreshed?.id || null;
        }
        if (targetArkEventId) {
            logComposeOpen();
            openHarborComposer(navigation, {
                mode: 'reply',
                topicTitle: eventTopicTitle,
                arkEventId: targetArkEventId,
                isFirstDiscussion: !hasReplies,
            });
        } else {
            logToFirebase(actionEvent, {
                action: 'compose_blocked',
                outcome: 'no_target',
                ...discussionStateParams,
            });
            trigger('warning');
            Toast.show('此活動暫時無法建立討論，請稍後再試');
        }
    }, [actionEvent, arkEventId, eventTopicTitle, harborLogin, harborStatus, hasReplies, navigation, refreshMeta, t, topicId]);

    const handleOpenDiscussionTopic = useCallback((entry = 'unknown') => {
        if (!topicId) {
            return;
        }
        logToFirebase(actionEvent, {
            action: 'open_topic',
            entry,
            has_topic: 1,
            has_replies: hasReplies ? 1 : 0,
            has_ark_event_id: arkEventId ? 1 : 0,
        });
        navigation.navigate('HarborTopicDetail', {
            topicId,
            topicTitle: eventTopicTitle,
            fromUmEvent: true,
            ...(arkEventId ? { arkEventId } : null),
        });
    }, [actionEvent, arkEventId, eventTopicTitle, hasReplies, navigation, topicId]);

    const handleScrollToDiscussion = useCallback(() => {
        scrollViewRef.current?.scrollToEnd({
            animated: !reducedMotion,
        });
    }, [reducedMotion]);

    return {
        discussionBarHeight, setDiscussionBarHeight,
        handleDiscussionCompose, handleOpenDiscussionTopic, handleScrollToDiscussion,
    };
}

const staticStyles = StyleSheet.create({
    card: {
        overflow: 'hidden',
        borderRadius: scale(18),
        marginTop: verticalScale(12),
        paddingHorizontal: scale(16),
        paddingTop: verticalScale(16),
        paddingBottom: verticalScale(16),
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingBottom: verticalScale(12),
    },
    headerIcon: {
        marginRight: scale(8),
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(17),
        fontWeight: '700',
    },
    countBadge: {
        marginLeft: scale(8),
        paddingHorizontal: scale(8),
        paddingVertical: verticalScale(2),
        borderRadius: scale(10),
    },
    countBadgeText: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(11),
        fontWeight: '700',
    },
    openAll: {
        marginLeft: 'auto',
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: verticalScale(4),
        paddingLeft: scale(8),
    },
    openAllText: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(13),
        fontWeight: '600',
    },
    replyRow: {
        paddingVertical: verticalScale(8),
    },
    replyMeta: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: verticalScale(3),
    },
    replyUser: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(13),
        fontWeight: '600',
    },
    replyTime: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(11),
        marginLeft: scale(6),
    },
    replyText: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(14),
        lineHeight: moderateScale(20),
    },
    separator: {
        height: StyleSheet.hairlineWidth,
    },
    ctaButton: {
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: verticalScale(12),
        paddingVertical: verticalScale(11),
        borderRadius: scale(12),
    },
    ctaText: {
        ...uiStyle.defaultText,
        fontSize: moderateScale(14),
        fontWeight: '700',
    },
    emptyTitle: {
        ...uiStyle.defaultText,
        textAlign: 'center',
        fontSize: moderateScale(15),
        fontWeight: '700',
        lineHeight: moderateScale(22),
    },
    emptySubtitle: {
        ...uiStyle.defaultText,
        textAlign: 'center',
        fontSize: moderateScale(13),
        lineHeight: moderateScale(19),
        marginTop: verticalScale(4),
    },
    loadingWrap: {
        alignItems: 'center',
        paddingVertical: verticalScale(16),
    },
});

const UMEventDiscussionSection = ({
    discussion,
    isPreviewLoading,
    onOpenTopic,
    onPrimaryAction,
    preview,
    topicId,
}) => {
    const { theme } = useTheme();
    const replyCount = preview?.replyCount ?? 0;
    const replies = preview?.replies || [];
    const hasTopic = topicId > 0;

    return (
        <View
            style={[
                staticStyles.card,
                {
                    backgroundColor: theme.white,
                    ...theme.viewShadow,
                },
            ]}>
            <View style={staticStyles.header}>
                <View style={staticStyles.headerIcon}>
                    <PhosphorFeatureIcon
                        color={theme.themeColor}
                        name="message-circle"
                        size={scale(20)}
                    />
                </View>
                <Text
                    style={[
                        staticStyles.headerTitle,
                        { color: theme.black.main },
                    ]}>
                    同學討論
                </Text>
                {replyCount > 0 ? (
                    <View
                        style={[
                            staticStyles.countBadge,
                            { backgroundColor: theme.tonal.primary15 },
                        ]}>
                        <Text
                            style={[
                                staticStyles.countBadgeText,
                                { color: theme.themeColor },
                            ]}>
                            {replyCount}
                        </Text>
                    </View>
                ) : null}
                {hasTopic && replyCount > 0 ? (
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel="查看全部討論"
                        hitSlop={scale(8)}
                        onPress={() => {
                            trigger();
                            onOpenTopic?.('section_open_all');
                        }}
                        style={staticStyles.openAll}>
                        <Text
                            style={[
                                staticStyles.openAllText,
                                { color: theme.themeColor },
                            ]}>
                            全部討論 ›
                        </Text>
                    </ScalePressable>
                ) : null}
            </View>

            {isPreviewLoading && !replies.length ? (
                <View style={staticStyles.loadingWrap}>
                    <ActivityIndicator
                        size="small"
                        color={theme.themeColor}
                    />
                </View>
            ) : replies.length > 0 ? (
                <View>
                    {replies.map((reply, index) => (
                        <View key={`${reply.username}-${index}`}>
                            {index > 0 ? (
                                <View
                                    style={[
                                        staticStyles.separator,
                                        {
                                            backgroundColor:
                                                theme.themeColorUltraLight,
                                        },
                                    ]}
                                />
                            ) : null}
                            <View style={staticStyles.replyRow}>
                                <View style={staticStyles.replyMeta}>
                                    <Text
                                        numberOfLines={1}
                                        style={[
                                            staticStyles.replyUser,
                                            { color: theme.black.main },
                                        ]}>
                                        {reply.username}
                                    </Text>
                                    {reply.createdAt ? (
                                        <Text
                                            style={[
                                                staticStyles.replyTime,
                                                { color: theme.black.third },
                                            ]}>
                                            {formatReplyTime(reply.createdAt)}
                                        </Text>
                                    ) : null}
                                </View>
                                <Text
                                    numberOfLines={2}
                                    style={[
                                        staticStyles.replyText,
                                        { color: theme.black.second },
                                    ]}>
                                    {reply.text}
                                </Text>
                            </View>
                        </View>
                    ))}
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel="進入 Harbor 查看全部討論"
                        onPress={() => {
                            trigger();
                            onOpenTopic?.('section_cta_all');
                        }}
                        style={[
                            staticStyles.ctaButton,
                            { backgroundColor: theme.tonal.primary15 },
                        ]}>
                        <Text
                            style={[
                                staticStyles.ctaText,
                                { color: theme.themeColor },
                            ]}>
                            進入 Harbor 查看全部討論
                        </Text>
                    </ScalePressable>
                </View>
            ) : (
                <View>
                    <Text
                        style={[
                            staticStyles.emptyTitle,
                            { color: theme.black.main },
                        ]}>
                        {hasTopic || discussion
                            ? '暫時未有同學討論，快來發起討論'
                            : '暫時未有同學討論呢個活動'}
                    </Text>
                    <Text
                        style={[
                            staticStyles.emptySubtitle,
                            { color: theme.black.third },
                        ]}>
                        約同學一齊去、問下細節，或者活動後分享筆記
                    </Text>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel="發起首則討論"
                        onPress={() => {
                            trigger();
                            onPrimaryAction?.('section_cta');
                        }}
                        style={[
                            staticStyles.ctaButton,
                            { backgroundColor: theme.tonal.primary15 },
                        ]}>
                        <Text
                            style={[
                                staticStyles.ctaText,
                                { color: theme.themeColor },
                            ]}>
                            {hasTopic || discussion ? '發起討論' : '發起首則討論'}
                        </Text>
                    </ScalePressable>
                </View>
            )}
        </View>
    );
};

const barStyles = StyleSheet.create({
    bar: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 30,
        flexDirection: 'row',
        alignItems: 'center',
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: scale(10),
        paddingTop: verticalScale(6),
    },
    inputPill: {
        flex: 1,
        minWidth: 0,
        minHeight: verticalScale(32),
        borderRadius: scale(16),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(12),
        marginRight: scale(6),
    },
    inputText: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(12),
        marginLeft: scale(6),
    },
    countPill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(7),
        borderRadius: scale(14),
        flexShrink: 0,
    },
    countText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '700',
        marginLeft: scale(4),
    },
});

/** 頁底輕量討論欄：輸入框直達 Composer，計數 pill 跳轉話題。 */
export const UMEventDiscussionBar = ({
    hasTopic,
    onCompose,
    onLayoutHeight,
    onOpenTopic,
    onScrollToDiscussion,
    replyCount,
}) => {
    const { theme } = useTheme();
    const insets = useSafeAreaInsets();
    const hasReplies = hasTopic && replyCount > 0;

    return (
        <View
            onLayout={event => {
                onLayoutHeight?.(event.nativeEvent.layout.height);
            }}
            style={[
                barStyles.bar,
                {
                    backgroundColor: theme.white,
                    borderTopColor: theme.disabled,
                    paddingBottom: Math.max(
                        insets.bottom,
                        verticalScale(6),
                    ),
                },
            ]}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel="參與活動討論"
                onPress={() => {
                    trigger();
                    onCompose?.('bar_input');
                }}
                style={[
                    barStyles.inputPill,
                    { backgroundColor: theme.bg_color },
                ]}>
                <PhosphorFeatureIcon
                    name="pencil-simple"
                    size={scale(14)}
                    color={theme.black.third}
                    weight="regular"
                />
                <Text
                    numberOfLines={1}
                    style={[
                        barStyles.inputText,
                        { color: theme.black.third },
                    ]}>
                    {hasReplies
                        ? '說點什麼，或約同學一齊去…'
                        : '成為第一個討論呢個活動嘅同學…'}
                </Text>
            </ScalePressable>
            {hasReplies ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel="查看全部討論"
                    onPress={() => {
                        trigger();
                        onOpenTopic?.('bar_count');
                    }}
                    style={[
                        barStyles.countPill,
                        { backgroundColor: theme.tonal.primary15 },
                    ]}>
                    <PhosphorFeatureIcon
                        name="message-circle"
                        size={scale(16)}
                        color={theme.themeColor}
                        weight="regular"
                    />
                    <Text
                        style={[
                            barStyles.countText,
                            { color: theme.themeColor },
                        ]}>
                        {replyCount}
                    </Text>
                </ScalePressable>
            ) : (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel="查看同學討論"
                    onPress={() => {
                        trigger();
                        onScrollToDiscussion?.();
                    }}
                    style={[
                        barStyles.countPill,
                        { backgroundColor: theme.tonal.primary15 },
                    ]}>
                    <PhosphorFeatureIcon
                        name="message-circle"
                        size={scale(16)}
                        color={theme.themeColor}
                        weight="regular"
                    />
                </ScalePressable>
            )}
        </View>
    );
};

export default UMEventDiscussionSection;

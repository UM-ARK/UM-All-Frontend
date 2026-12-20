import React, {
    memo,
    useMemo,
    useRef,
} from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    View,
} from 'react-native';

import { Image } from 'expo-image';
import moment from 'moment-timezone';
import { scale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme } from '../../../../components/ThemeContext';
import { parseHarborPostEvent } from '../../../../utils/harbor/harborPostEvent';
import { isHarborSystemUsername } from '../../../../utils/harbor/harborUsers';
import {
    formatHarborWikiTime,
    getHarborWikiContributors,
    getHarborWikiLastEditorUsername,
    getHarborWikiSource,
    getHarborWikiUpdatedAt,
    isHarborEncyclopediaFirstPost,
} from '../../../../utils/harbor/harborWiki';
import {
    ARK_HARBOR_AVATAR_TEMPLATE,
    ARK_HARBOR_TOPIC_URL,
} from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborCategoryIcon from '../components/HarborCategoryIcon';
import HarborLikeFeedback, {
    useHarborLikeFeedback,
} from './HarborLikeFeedback';
import HarborPostContent from './HarborPostContent';
import HarborPostCourseCards from './HarborPostCourseCards';
import HarborPostEventCard from './HarborPostEventCard';
import HarborReplyBubble, { HarborUnavailableBubble } from './HarborReplyBubble';
import { HarborBubbleActions } from './HarborBubbleChrome';
import { bubbleLikeCount } from './harborBubbleLayout';
import HarborWikiCredits from './HarborWikiCredits';
import HarborReactionControl, {
    getHarborReactionLabel,
    HarborReactionIcon,
} from './HarborReactionControl';
import {
    buildHarborPostMoreActions,
    dispatchHarborPostMoreAction,
    getHarborTopicStatuses,
    getLikeAction,
    getReactionCount,
    getTagLabel,
    isHarborPostDeleted,
    NESTED_REPLY_BATCH_SIZE,
} from './harborTopicModels';
import styles from './styles';

// 24 小時內顯示相對時間（分鐘／小時前）
const RECENT_POST_HOURS = 24;

const formatHarborPostTime = (iso, language) => {
    if (!iso) {
        return '';
    }
    const created = moment.tz(iso, 'Asia/Macau');
    if (!created.isValid()) {
        return '';
    }
    const now = moment.tz('Asia/Macau');
    const diffMinutes = now.diff(created, 'minutes');
    if (diffMinutes >= 0 && diffMinutes < RECENT_POST_HOURS * 60) {
        if (diffMinutes < 1) {
            return language === 'en' ? 'just now' : '剛剛';
        }
        if (diffMinutes < 60) {
            return language === 'en'
                ? `${diffMinutes}m ago`
                : `${diffMinutes} 分鐘前`;
        }
        const hours = Math.max(1, Math.floor(diffMinutes / 60));
        return language === 'en'
            ? `${hours}h ago`
            : `${hours} 小時前`;
    }
    return created.format('YYYY/MM/DD HH:mm');
};

const logHarborPostCardAction = (event, details) => {
    if (typeof __DEV__ !== 'undefined' && !__DEV__) {
        return;
    }
    console.warn(`[HarborPostAction] ${event}`, details);
};

const MetaItem = ({ icon, value, color, style }) => {
    if (!value) {
        return null;
    }
    return (
        <View style={[styles.metaItem, style]}>
            <PhosphorFeatureIcon
                name={icon}
                size={scale(15)}
                color={color}
                weight="regular"
            />
            <Text style={[styles.metaText, { color }]}>{value}</Text>
        </View>
    );
};

const HarborPostCard = memo(
    ({
        post,
        bubble,
        bubbleActions,
        highlightText,
        onHighlightLayout,
        wikiRegistry,
        wikiIndexSection,
        wikiIndexTopicId,
        topic,
        contentWidth,
        imageUrls,
        onOpenImage,
        onOpenMoreMenu,
        onPressAuthor,
        onPressBookmark,
        onPressCategory,
        onPressComposeReply,
        onPressMentionedCourse,
        onPressCopyContent,
        onPressCopy,
        onPressDelete,
        onPressDisabledReaction,
        onPressEdit,
        onPressFlag,
        onPressLike,
        onPressLink,
        onPressOpenNotifications,
        onPressOpenOriginal,
        onPostBodyLayout,
        onTogglePost,
        onPressReply,
        onPressShare,
        onPressTag,
        onPressWikiIndex,
        onSelectReaction,
        onToggleNestedReplies,
        canReply,
        canShowFlag,
        nestedDepth,
        nestedRepliesAllVisible,
        nestedRepliesExpanded,
        nestedRepliesLoading,
        nestedReplyCount,
        nestedReplyPreviewCount = 0,
        nestedVisibleReplyCount,
        pendingBookmark,
        pendingDelete,
        pendingFlag,
        pendingLike,
        pendingNotification,
        pendingReaction,
        reactionDisabled,
        reactions,
        reactionsEnabled,
        isPostCollapsed,
        isPostLong,
        expandPostLabel,
        mentionedCourses,
        showFirstPostMore = false,
    }) => {
        const { theme } = useTheme();
        const { t, i18n } = useTranslation('harbor');
        const contentLongPressRef = useRef(false);
        const {
            black,
            bg_color,
            disabled,
            themeColor,
            tonal,
            trueWhite,
            white,
        } = theme;
        // 分割線／邊框統一用淺灰
        const dividerColor = disabled;
        // 展開回覆一律對齊頂層時間列，不再依深度往裡縮
        const isNestedReply = Number(nestedDepth || 0) > 0;
        const nestedContainerStyle = isNestedReply
            ? styles.nestedReplyCard
            : null;
        const nestedReplyBatchCount = Math.min(
            NESTED_REPLY_BATCH_SIZE,
            Math.max(
                Number(nestedReplyCount || 0) -
                    Number(nestedVisibleReplyCount || 0),
                0,
            ),
        );
        const likeAction = getLikeAction(post);
        const isLiked = Boolean(likeAction?.acted);
        const currentReaction = bubble ? null : post?.current_user_reaction?.id;
        // 已獲 reaction／讚摘要（1 樓操作在底部欄，卡片改展示已獲計數）
        const isHeartActive = reactionsEnabled ? currentReaction === 'heart' : isLiked;
        const likeFeedback = useHarborLikeFeedback(post.id, isHeartActive);
        const reactionCount = bubble ? bubbleLikeCount(post) : getReactionCount(post);
        const reactionSummary = (
            Array.isArray(post?.reactions) ? post.reactions : []
        ).filter(reaction => reaction?.id && Number(reaction?.count) > 0);
        const displayedReactions =
            reactionSummary.length > 0
                ? reactionSummary
                : !reactionsEnabled && reactionCount > 0
                    ? [{ id: 'heart', count: reactionCount }]
                    : [];
        const reactionCountLabel =
            Number.isFinite(reactionCount) && reactionCount > 0
                ? String(reactionCount)
                : '';
        // 1 樓操作由底部欄與頂欄「更多」承接；標題併入本卡
        const isFirstPost = Number(post.post_number) === 1;
        const topicTags = useMemo(() => {
            if (!isFirstPost || !topic) {
                return [];
            }
            return Array.isArray(topic.tags)
                ? topic.tags.map(getTagLabel).filter(Boolean)
                : [];
        }, [isFirstPost, topic]);
        const topicCategoryId = Number(topic?.category_id);
        const topicCategorySlug =
            topic?.category_slug || topic?.category?.slug;
        const topicCategoryName =
            topic?.category_name || topic?.category?.name;
        const hasTopicTags =
            isFirstPost &&
            ((Number.isInteger(topicCategoryId) && topicCategoryId > 0) ||
                topicTags.length > 0);
        const topicStatuses = useMemo(
            () => (isFirstPost ? getHarborTopicStatuses(topic) : []),
            [isFirstPost, topic],
        );
        const isWikiFirstPost = isHarborEncyclopediaFirstPost(post, topic);
        const hideFirstPostAuthor =
            isWikiFirstPost || isHarborSystemUsername(post.username);
        // 目錄頁本身不顯示返回列，避免自己跳自己。
        const isWikiIndexTopic =
            wikiIndexTopicId != null &&
            Number(topic?.id) === Number(wikiIndexTopicId);
        const wikiContributors = useMemo(
            () => getHarborWikiContributors(post?.ark_wiki_contributors),
            [post],
        );
        const wikiSource = useMemo(
            () => isWikiFirstPost
                ? getHarborWikiSource(post?.ark_wiki_contributors, post?.cooked)
                : null,
            [isWikiFirstPost, post?.ark_wiki_contributors, post?.cooked],
        );
        const wikiLastEditorUsername = isWikiFirstPost
            ? getHarborWikiLastEditorUsername(topic, post)
            : null;
        const wikiUpdatedTime = isWikiFirstPost
            ? formatHarborWikiTime(
                getHarborWikiUpdatedAt(topic, post),
                i18n.language,
            )
            : '';
        // 舊站的匿名修改合併為一行，不能當作一位貢獻者。
        const namedContributorCount = wikiContributors.filter(
            person => !person.anonymous,
        ).length;
        const wikiHeaderMeta = [
            wikiUpdatedTime
                ? t('{{time}} 更新', { time: wikiUpdatedTime })
                : '',
            namedContributorCount > 0
                ? t('{{count}} 位貢獻者', {
                    count: namedContributorCount,
                })
                : '',
        ]
            .filter(Boolean)
            .join(' · ');
        const postEvent = useMemo(() => parseHarborPostEvent(post), [post]);
        const postUrl = ARK_HARBOR_TOPIC_URL(
            post.topic_id,
            post.post_number,
        );
        const avatarUrl = ARK_HARBOR_AVATAR_TEMPLATE(post.avatar_template);
        const displayName =
            post.username || post.display_username || t('Harbor 會員');
        const authorAccessibilityLabel = post.staff
            ? `${displayName}, Staff`
            : displayName;
        const staffAvatarBadge = post.staff ? (
            <View
                style={[
                    styles.staffAvatarBadge,
                    isFirstPost
                        ? styles.firstPostStaffAvatarBadge
                        : styles.replyStaffAvatarBadge,
                    {
                        backgroundColor: themeColor,
                        borderColor: white,
                    },
                ]}>
                <Text
                    style={[
                        styles.staffAvatarBadgeText,
                        { color: trueWhite },
                    ]}>
                    S
                </Text>
            </View>
        ) : null;
        const replyTargetUsername =
            post.reply_to_user?.username ||
            post.__harborReplyToUsername;
        const replyTargetLabel =
            replyTargetUsername || `#${post.reply_to_post_number}`;
        const wasEdited =
            post.updated_at &&
            post.created_at &&
            moment(post.updated_at).diff(moment(post.created_at), 'seconds') >
            60;
        const isDeleted = isHarborPostDeleted(post);
        const isHidden = Boolean(post.hidden);
        const isNotice = Boolean(
            post.action_code ||
            post.small_action ||
            post.post_type === 3,
        );
        const moreMenuActions = useMemo(
            () =>
                buildHarborPostMoreActions({
                    post,
                    topic,
                    isFirstPost,
                    canReply,
                    canShowFlag,
                    pendingNotification,
                    pendingDelete,
                    pendingBookmark,
                    pendingFlag,
                    t,
                }),
            [
                canReply,
                canShowFlag,
                isFirstPost,
                pendingBookmark,
                pendingDelete,
                pendingFlag,
                pendingNotification,
                post,
                t,
                topic,
            ],
        );
        const nestedRepliesButton =
            nestedReplyCount > 0 &&
            (nestedReplyCount > nestedReplyPreviewCount ||
                nestedVisibleReplyCount < nestedReplyCount) ? (
                <Pressable
                    accessibilityRole="button"
                    accessibilityState={{
                        expanded: nestedRepliesExpanded,
                    }}
                    disabled={nestedRepliesLoading}
                    onLongPress={event => {
                        event?.stopPropagation?.();
                    }}
                    onPress={event => {
                        event?.stopPropagation?.();
                        trigger();
                        onToggleNestedReplies(
                            post.__harborNestedTogglePost || post,
                        );
                    }}
                    onPressIn={event => {
                        event?.stopPropagation?.();
                    }}
                    style={({ pressed }) => [
                        styles.nestedRepliesButton,
                        pressed ? styles.pressedLink : null,
                    ]}>
                    <View
                        style={[
                            styles.nestedRepliesLine,
                            { backgroundColor: dividerColor },
                        ]}
                    />
                    {nestedRepliesLoading ? (
                        <ActivityIndicator
                            size="small"
                            color={black.third}
                            style={styles.nestedRepliesText}
                        />
                    ) : (
                        <Text
                            style={[
                                styles.nestedRepliesText,
                                { color: black.third },
                            ]}>
                            {nestedRepliesAllVisible
                                ? t('收合回覆')
                                : nestedRepliesExpanded
                                    ? t('再展開 {{count}} 則回覆', {
                                        count: nestedReplyBatchCount,
                                    })
                                    : t('展開 {{count}} 則回覆', {
                                        count: nestedReplyBatchCount,
                                    })}
                        </Text>
                    )}
                    <View
                        style={[
                            styles.nestedRepliesLine,
                            { backgroundColor: dividerColor },
                        ]}
                    />
                </Pressable>
            ) : null;

        const handleMoreMenuAction = actionId => {
            dispatchHarborPostMoreAction({
                actionId,
                post,
                onPressOpenOriginal,
                onPressOpenNotifications,
                onPressComposeReply,
                onPressEdit,
                onPressDelete,
                onPressBookmark,
                onPressCopyContent,
                onPressCopy,
                onPressShare,
                onPressFlag,
            });
        };

        const openMoreMenu = () => {
            trigger();
            onOpenMoreMenu({
                actions: moreMenuActions,
                onPressAction: handleMoreMenuAction,
            });
        };

        const moreMenu =
            isFirstPost && showFirstPostMore ? (
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('更多')}
                hitSlop={scale(8)}
                onLongPress={event => {
                    event?.stopPropagation?.();
                }}
                onPress={event => {
                    event?.stopPropagation?.();
                    openMoreMenu();
                }}
                onPressIn={event => {
                    event?.stopPropagation?.();
                }}
                style={({ pressed }) => [
                    styles.firstPostMoreButton,
                    pressed ? styles.pressedLink : null,
                ]}>
                <PhosphorFeatureIcon
                    name="dots-three"
                    size={scale(20)}
                    color={black.main}
                    weight="bold"
                />
            </Pressable>
            ) : null;

        const reactionSummaryView =
            displayedReactions.length > 0 ? (
                <View style={styles.reactionSummary}>
                    {displayedReactions.map(reaction => (
                        <View
                            key={reaction.id}
                            accessible
                            accessibilityLabel={`${t(
                                getHarborReactionLabel(reaction.id),
                            )} ${reaction.count}`}
                            style={styles.reactionSummaryItem}>
                            {reaction.id === 'heart' ? (
                                <PhosphorFeatureIcon
                                    name="heart"
                                    size={scale(14)}
                                    color={isHeartActive ? themeColor : black.third}
                                    weight={isHeartActive ? 'fill' : 'regular'}
                                />
                            ) : (
                                <HarborReactionIcon
                                    name={reaction.id}
                                    size={scale(14)}
                                />
                            )}
                            <Text
                                style={[
                                    styles.reactionSummaryText,
                                    { color: themeColor },
                                ]}>
                                {reaction.count}
                            </Text>
                        </View>
                    ))}
                </View>
            ) : null;

        // 右側操作圖示統一尺寸，搭配固定按鈕框對齊
        const metaIconSize = scale(bubble ? (isNestedReply ? 12 : 14) : 16);
        const showLikeCount = bubble && !isNestedReply && reactionCount > 0;
        const showCurrentReaction =
            reactionsEnabled &&
            currentReaction &&
            currentReaction !== 'heart';
        const reactionIcon = pendingReaction && showCurrentReaction ? (
            <ActivityIndicator size="small" color={themeColor} />
        ) : showCurrentReaction ? (
            <HarborReactionIcon name={currentReaction} size={metaIconSize} />
        ) : reactionsEnabled ? (
            <PhosphorFeatureIcon
                name="heart"
                size={metaIconSize}
                color={currentReaction ? themeColor : black.third}
                weight={currentReaction ? 'fill' : 'regular'}
            />
        ) : (
            <PhosphorFeatureIcon
                name="heart"
                size={metaIconSize}
                color={bubble && (isLiked || showLikeCount)
                    ? theme.featureIconTones.pink.foreground
                    : isLiked ? themeColor : black.third}
                weight={isLiked || showLikeCount ? 'fill' : 'regular'}
            />
        );

        const reactionActive = Boolean(currentReaction || isLiked);
        const reactionButtonContent = (
            <View
                style={[
                    styles.postMetaIconButton,
                    reactionCountLabel
                        ? styles.postMetaIconButtonWithCount
                        : null,
                    showLikeCount && [
                        bubbleStyles.like,
                        { backgroundColor: isLiked ? themeColor : theme.homeCoast.shallow },
                    ],
                ]}>
                <HarborLikeFeedback
                    color={themeColor}
                    hearted={isHeartActive}
                    motion={likeFeedback}>
                    {reactionIcon}
                </HarborLikeFeedback>
                {reactionCountLabel ? (
                    <Text
                        style={[
                            styles.postMetaCount,
                            {
                                color: showLikeCount
                                    ? (isLiked ? trueWhite : themeColor)
                                    : reactionActive
                                    ? themeColor
                                    : black.third,
                            },
                        ]}>
                        {reactionCountLabel}
                    </Text>
                ) : null}
            </View>
        );
        const reactionControlStyle = [
            styles.postMetaIconMenu,
            reactionCountLabel || bubble ? styles.postMetaIconMenuWithCount : null,
            bubble?.nested && { width: bubble.likeWidth },
        ];
        const reactionControl = reactionsEnabled ? (
            <HarborReactionControl
                allowPicker={false}
                currentReaction={currentReaction}
                disabled={reactionDisabled}
                hitSlop={8}
                onPressDisabled={() => {
                    logHarborPostCardAction('card.reaction_disabled', {
                        postId: post.id,
                        postNumber: post.post_number,
                        nestedDepth: Number(nestedDepth || 0),
                        reactionDisabled,
                        canAct: likeAction?.can_act ?? null,
                        currentReaction: currentReaction || null,
                    });
                    onPressDisabledReaction(post.id);
                }}
                onPressIn={
                    showCurrentReaction ? undefined : likeFeedback.pressIn
                }
                onPressOut={likeFeedback.release}
                onSelectReaction={reaction => {
                    likeFeedback.release();
                    logHarborPostCardAction('card.reaction_select', {
                        postId: post.id,
                        postNumber: post.post_number,
                        nestedDepth: Number(nestedDepth || 0),
                        reaction,
                        reactionDisabled,
                        pendingLike: Boolean(pendingLike),
                        pendingReaction: Boolean(pendingReaction),
                    });
                    onSelectReaction(post.id, reaction, likeFeedback.playBurst);
                }}
                pending={Boolean(pendingLike || pendingReaction)}
                reactions={reactions}
                stopPropagation={!isFirstPost}
                style={reactionControlStyle}>
                {reactionButtonContent}
            </HarborReactionControl>
        ) : (
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                    isLiked ? t('取消讚好') : t('讚好')
                }
                disabled={pendingLike}
                hitSlop={8}
                onLongPress={event => {
                    event?.stopPropagation?.();
                }}
                onPress={event => {
                    event?.stopPropagation?.();
                    likeFeedback.release();
                    trigger();
                    logHarborPostCardAction('card.like_press', {
                        postId: post.id,
                        postNumber: post.post_number,
                        nestedDepth: Number(nestedDepth || 0),
                        reactionDisabled,
                        isLiked,
                    });
                    if (reactionDisabled) {
                        onPressDisabledReaction(post.id);
                        return;
                    }
                    onPressLike(post, likeFeedback.playBurst);
                }}
                onPressIn={event => {
                    event?.stopPropagation?.();
                    likeFeedback.pressIn();
                }}
                onPressOut={likeFeedback.release}
                style={reactionControlStyle}>
                {reactionButtonContent}
            </Pressable>
        );

        const openReplyComposer = () => {
            if (!canReply) {
                return;
            }
            trigger();
            onPressComposeReply(post);
        };

        const handleReplyAreaPress = () => {
            if (contentLongPressRef.current) {
                contentLongPressRef.current = false;
                return;
            }
            openReplyComposer();
        };

        const handleReplyAreaLongPress = () => {
            contentLongPressRef.current = true;
            openMoreMenu();
        };

        const handleReplyAreaPressIn = () => {
            contentLongPressRef.current = false;
        };

        const postContentToggle = isPostLong && (!bubble || !isFirstPost || isPostCollapsed || expandPostLabel) ? (
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                    isPostCollapsed
                        ? expandPostLabel || t('展開正文')
                        : t('收起正文')
                }
                onLongPress={event => {
                    event?.stopPropagation?.();
                }}
                onPress={event => {
                    event?.stopPropagation?.();
                    trigger();
                    onTogglePost?.();
                }}
                onPressIn={event => {
                    event?.stopPropagation?.();
                }}
                style={({ pressed }) => [
                    styles.postContentToggle,
                    pressed ? styles.pressedLink : null,
                ]}>
                <PhosphorFeatureIcon
                    name={isPostCollapsed ? 'caret-down' : 'caret-up'}
                    size={scale(18)}
                    color={themeColor}
                    weight="regular"
                />
                <Text
                    style={[
                        styles.postContentToggleText,
                        { color: themeColor },
                    ]}>
                    {isPostCollapsed
                        ? expandPostLabel || t('展開正文')
                        : t('收起正文')}
                </Text>
            </Pressable>
        ) : null;

        if (isDeleted || isHidden) {
            if (bubble) {
                return (
                    <HarborUnavailableBubble
                        bubble={bubble}
                        onToggle={onToggleNestedReplies}
                        label={isHidden
                            ? t('#{{postNumber}} 帖子已被隱藏', { postNumber: post.post_number })
                            : t('#{{postNumber}} 帖子已被刪除', { postNumber: post.post_number })}
                    />
                );
            }
            return (
                <View style={nestedContainerStyle}>
                    <View
                        style={[
                            styles.postStateCard,
                            {
                                backgroundColor: tonal.primary08,
                                borderColor: dividerColor,
                            },
                        ]}>
                        <PhosphorFeatureIcon
                            name={
                                isHidden
                                    ? 'eye-slash'
                                    : 'trash'
                            }
                            size={scale(18)}
                            color={black.third}
                        />
                        <Text
                            style={[
                                styles.postStateText,
                                { color: black.third },
                            ]}>
                            {isHidden
                                ? t('#{{postNumber}} 帖子已被隱藏', {
                                    postNumber: post.post_number,
                                })
                                : t('#{{postNumber}} 帖子已被刪除', {
                                    postNumber: post.post_number,
                                })}
                        </Text>
                    </View>
                    {nestedRepliesButton}
                </View>
            );
        }

        if (isNotice) {
            return (
                <View
                    style={[
                        styles.postStateCard,
                        {
                            backgroundColor: tonal.primary08,
                            borderColor: dividerColor,
                        },
                    ]}>
                    <PhosphorFeatureIcon
                        name="info"
                        size={scale(18)}
                        color={themeColor}
                    />
                    <View style={styles.noticeContent}>
                        <Text
                            style={[
                                styles.noticeTitle,
                                { color: themeColor },
                            ]}>
                            {t('系統提示')}
                            {post.action_code ? ` · ${post.action_code}` : ''}
                        </Text>
                        {typeof post.cooked === 'string' &&
                            post.cooked.trim().length > 0 ? (
                            <HarborPostContent
                                cooked={post.cooked}
                                contentWidth={contentWidth - scale(38)}
                                imageUrls={imageUrls}
                                onOpenImage={onOpenImage}
                                onPressLink={onPressLink}
                                postUrl={postUrl}
                                forceInteractiveFallback={Boolean(postEvent)}>
                                {postEvent ? (
                                    <HarborPostEventCard
                                        event={postEvent}
                                        postUrl={postUrl}
                                    />
                                ) : null}
                            </HarborPostContent>
                        ) : postEvent ? (
                            <HarborPostEventCard
                                event={postEvent}
                                postUrl={postUrl}
                            />
                        ) : null}
                    </View>
                    <Text
                        style={[styles.postStateNumber, { color: black.third }]}>
                        #{post.post_number}
                    </Text>
                </View>
            );
        }

        if (bubble && !isFirstPost) {
            return (
                <HarborReplyBubble
                    post={post}
                    bubble={bubble}
                    displayName={displayName}
                    avatarUrl={avatarUrl}
                    staffAvatarBadge={staffAvatarBadge}
                    authorAccessibilityLabel={authorAccessibilityLabel}
                    onPressAuthor={onPressAuthor}
                    onMore={openMoreMenu}
                    menuActions={moreMenuActions}
                    onMenuAction={handleMoreMenuAction}
                    onReply={openReplyComposer}
                    canReply={canReply}
                    postUrl={postUrl}
                    postEvent={postEvent}
                    imageUrls={imageUrls}
                    contentWidth={contentWidth}
                    onOpenImage={onOpenImage}
                    onPressLink={onPressLink}
                    onPostBodyLayout={onPostBodyLayout}
                    onPressReply={onPressReply}
                    onToggleNestedReplies={onToggleNestedReplies}
                    isPostCollapsed={isPostCollapsed}
                    postContentToggle={postContentToggle}
                    highlightText={highlightText}
                    onHighlightLayout={onHighlightLayout}
                    time={bubble.time + (wasEdited ? ' · ' + t('已編輯') : '')}
                    likeButton={bubble.own && !isNestedReply && !reactionCountLabel ? null : reactionControl}
                    onDoubleTap={() => {
                        if (pendingLike || isLiked) {
                            return;
                        }
                        trigger();
                        if (reactionDisabled) {
                            onPressDisabledReaction(post.id);
                            return;
                        }
                        onPressLike(post, likeFeedback.playBurst);
                    }}
                />
            );
        }

        return (
            <View
                style={[
                    styles.postCard,
                    isFirstPost ? styles.firstPostCard : null,
                    nestedContainerStyle,
                    { backgroundColor: white },
                    bubble && bubbleStyles.first,
                    bubble && isPostLong && bubbleStyles.article,
                ]}>
                {isFirstPost ? (
                    <>
                        {isWikiFirstPost && !isWikiIndexTopic ? (
                            <View style={styles.wikiIndexPanel}>
                                <View style={styles.wikiIndexRow}>
                                    <ScalePressable
                                        accessibilityRole="link"
                                        accessibilityLabel={t('返回百科目錄')}
                                        hitSlop={scale(8)}
                                        onPress={() => {
                                            trigger();
                                            onPressWikiIndex?.();
                                        }}
                                        style={styles.wikiIndexLink}>
                                        <PhosphorFeatureIcon
                                            name="caret-left"
                                            size={scale(13)}
                                            color={black.second}
                                            weight="bold"
                                        />
                                        <Text
                                            style={[
                                                styles.wikiIndexLinkText,
                                                { color: black.second },
                                            ]}>
                                            {t('百科目錄')}
                                        </Text>
                                    </ScalePressable>
                                    {wikiIndexSection ? (
                                        <ScalePressable
                                            accessibilityRole="link"
                                            accessibilityLabel={t(
                                                '前往百科目錄分區：{{section}}',
                                                { section: wikiIndexSection },
                                            )}
                                            hitSlop={scale(8)}
                                            onPress={() => {
                                                trigger();
                                                onPressWikiIndex?.(
                                                    wikiIndexSection,
                                                );
                                            }}
                                            style={styles.wikiIndexSectionLink}>
                                            <Text
                                                numberOfLines={1}
                                                style={[
                                                    styles.wikiIndexSectionText,
                                                    { color: black.second },
                                                ]}>
                                                {`/ ${wikiIndexSection}`}
                                            </Text>
                                        </ScalePressable>
                                    ) : null}
                                    {topic?.title ? (
                                        <View style={styles.wikiIndexTrail}>
                                            <Text
                                                style={[
                                                    styles.wikiIndexSeparatorText,
                                                    { color: black.third },
                                                ]}>
                                                {'/ '}
                                            </Text>
                                            <Text
                                                numberOfLines={1}
                                                style={[
                                                    styles.wikiIndexCurrentText,
                                                    { color: themeColor },
                                                ]}>
                                                {topic.title}
                                            </Text>
                                        </View>
                                    ) : null}
                                </View>
                                <View
                                    style={[
                                        styles.wikiIndexDivider,
                                        { backgroundColor: dividerColor },
                                    ]}
                                />
                            </View>
                        ) : null}
                        <View style={styles.firstPostHeader}>
                            {hideFirstPostAuthor ? (
                                hasTopicTags ? (
                            <View
                                style={[
                                    styles.plainTagRow,
                                    styles.wikiTagRow,
                                ]}>
                                {Number.isInteger(topicCategoryId) &&
                                topicCategoryId > 0 ? (
                                    <Pressable
                                        accessibilityRole="link"
                                        onPress={() => {
                                            trigger();
                                            onPressCategory?.({
                                                categoryId: topicCategoryId,
                                                categorySlug: topicCategorySlug,
                                                categoryName: topicCategoryName,
                                            });
                                        }}
                                        style={({ pressed }) => [
                                            styles.plainTag,
                                            pressed ? styles.pressedLink : null,
                                        ]}>
                                        <HarborCategoryIcon
                                            category={
                                                topic.category || {
                                                    id: topicCategoryId,
                                                    name: topicCategoryName,
                                                    slug: topicCategorySlug,
                                                }
                                            }
                                            color={themeColor}
                                            fallbackIcon="book-open"
                                            size={scale(12)}
                                        />
                                        <Text
                                            style={[
                                                styles.plainTagText,
                                                { color: themeColor },
                                            ]}>
                                            {topicCategoryName ||
                                                `分類 #${topicCategoryId}`}
                                        </Text>
                                    </Pressable>
                                ) : null}
                                {topicTags.map(tag => (
                                    <Pressable
                                        key={tag}
                                        accessibilityRole="link"
                                        onPress={() => {
                                            trigger();
                                            onPressTag?.(tag);
                                        }}
                                        style={({ pressed }) => [
                                            styles.plainTag,
                                            pressed ? styles.pressedLink : null,
                                        ]}>
                                        <Text
                                            style={[
                                                styles.plainTagText,
                                                { color: themeColor },
                                            ]}>
                                            #{tag}
                                        </Text>
                                    </Pressable>
                                ))}
                            </View>
                                ) : null
                            ) : (
                            <Pressable
                                accessibilityRole="link"
                                accessibilityLabel={authorAccessibilityLabel}
                                onPress={() => {
                                    trigger();
                                    onPressAuthor(post.username);
                                }}
                                style={({ pressed }) => [
                                    styles.authorLink,
                                    pressed ? styles.pressedLink : null,
                                ]}>
                                <Image
                                    source={{ uri: avatarUrl }}
                                    style={[
                                        styles.avatar,
                                        { backgroundColor: tonal.primary15 },
                                    ]}
                                    contentFit="cover"
                                    placeholder={theme.imagePlaceholder}
                                    placeholderContentFit="cover"
                                    transition={200}
                                />
                                {staffAvatarBadge}
                                <View style={styles.authorArea}>
                                    <View style={styles.authorNameRow}>
                                        <Text
                                            style={[
                                                styles.authorName,
                                                { color: black.third },
                                            ]}
                                            numberOfLines={1}>
                                            {displayName}
                                        </Text>
                                        {post.user_title ? (
                                            <Text
                                                style={[
                                                    styles.userTitle,
                                                    { color: themeColor },
                                                ]}
                                                numberOfLines={1}>
                                                {post.user_title}
                                            </Text>
                                        ) : null}
                                    </View>
                                </View>
                            </Pressable>
                            )}
                            <Text
                                selectable
                                style={[
                                    styles.firstPostTitle,
                                    { color: black.main },
                                ]}>
                                {topic?.title || ''}
                            </Text>
                            {topicStatuses.length > 0 ? (
                                <View style={styles.topicStatusRow}>
                                    {topicStatuses.map(status => (
                                        <View
                                            key={status.key}
                                            accessible
                                            accessibilityLabel={t(status.label)}
                                            style={[
                                                styles.topicStatusChip,
                                                {
                                                    backgroundColor:
                                                        tonal.primary15,
                                                },
                                            ]}>
                                            <PhosphorFeatureIcon
                                                name={status.icon}
                                                size={scale(12)}
                                                color={themeColor}
                                                weight="regular"
                                            />
                                            <Text
                                                style={[
                                                    styles.topicStatusText,
                                                    { color: themeColor },
                                                ]}>
                                                {t(status.label)}
                                            </Text>
                                        </View>
                                    ))}
                                </View>
                            ) : null}
                            {isWikiFirstPost && wikiHeaderMeta ? (
                                <Text
                                    style={[
                                        styles.wikiHeaderMeta,
                                        { color: black.third },
                                    ]}>
                                    {wikiHeaderMeta}
                                </Text>
                            ) : null}
                        </View>

                        <View
                            style={[
                                styles.postBody,
                                styles.firstPostBody,
                                isPostCollapsed
                                    ? styles.postBodyCollapsed
                                    : null,
                            ]}>
                            <View onLayout={onPostBodyLayout}>
                                <HarborPostContent
                                    wikiRegistry={wikiRegistry}
                                    cooked={post.cooked}
                                    highlightText={highlightText}
                                    onHighlightLayout={onHighlightLayout}
                                    contentWidth={contentWidth}
                                    imageUrls={imageUrls}
                                    onOpenImage={onOpenImage}
                                    onPressLink={onPressLink}
                                    postUrl={postUrl}
                                    forceInteractiveFallback={Boolean(postEvent)}>
                                    {postEvent ? (
                                        <HarborPostEventCard
                                            event={postEvent}
                                            postUrl={postUrl}
                                        />
                                    ) : null}
                                </HarborPostContent>
                            </View>
                        </View>

                        {postContentToggle}

                        {Array.isArray(mentionedCourses) &&
                        mentionedCourses.length > 0 ? (
                            <HarborPostCourseCards
                                courses={mentionedCourses}
                                contentWidth={contentWidth}
                                onPressCourse={onPressMentionedCourse}
                            />
                        ) : null}

                        {isWikiFirstPost ? (
                            <HarborWikiCredits
                                people={wikiContributors}
                                source={wikiSource}
                                updatedTime={wikiUpdatedTime}
                                lastEditorUsername={wikiLastEditorUsername}
                                onPressAuthor={onPressAuthor}
                                historyPostId={
                                    post.can_view_edit_history && post.version > 1
                                        ? post.id
                                        : null
                                }
                                historyVersion={Number(post.version)}
                            />
                        ) : hasTopicTags ? (
                            <View
                                style={[
                                    styles.plainTagRow,
                                    styles.firstPostPlainTagRow,
                                ]}>
                                {Number.isInteger(topicCategoryId) &&
                                topicCategoryId > 0 ? (
                                    <Pressable
                                        accessibilityRole="link"
                                        onPress={() => {
                                            trigger();
                                            onPressCategory?.({
                                                categoryId: topicCategoryId,
                                                categorySlug: topicCategorySlug,
                                                categoryName: topicCategoryName,
                                            });
                                        }}
                                        style={({ pressed }) => [
                                            styles.plainTag,
                                            pressed ? styles.pressedLink : null,
                                        ]}>
                                        <HarborCategoryIcon
                                            category={
                                                topic.category || {
                                                    id: topicCategoryId,
                                                    name: topicCategoryName,
                                                    slug: topicCategorySlug,
                                                }
                                            }
                                            color={themeColor}
                                            size={scale(12)}
                                        />
                                        <Text
                                            style={[
                                                styles.plainTagText,
                                                { color: themeColor },
                                            ]}>
                                            {topicCategoryName ||
                                                `分類 #${topicCategoryId}`}
                                        </Text>
                                    </Pressable>
                                ) : null}
                                {topicTags.map(tag => (
                                    <Pressable
                                        key={tag}
                                        accessibilityRole="link"
                                        onPress={() => {
                                            trigger();
                                            onPressTag?.(tag);
                                        }}
                                        style={({ pressed }) => [
                                            styles.plainTag,
                                            pressed ? styles.pressedLink : null,
                                        ]}>
                                        <Text
                                            style={[
                                                styles.plainTagText,
                                                { color: themeColor },
                                            ]}>
                                            #{tag}
                                        </Text>
                                    </Pressable>
                                ))}
                            </View>
                        ) : null}

                        {!isWikiFirstPost || reactionSummaryView || moreMenu ? (
                        <View
                            style={[
                                styles.postMetaRow,
                                styles.firstPostMetaRow,
                                bubble && bubbleStyles.metaRow,
                            ]}>
                            {isWikiFirstPost ? (
                                <View />
                            ) : (
                            <Text
                                style={[styles.postTime, { color: black.third }]}
                                numberOfLines={1}>
                                {formatHarborPostTime(
                                    post.created_at,
                                    i18n.language,
                                )}
                                {wasEdited ? ` · ${t('已編輯')}` : ''}
                            </Text>
                            )}
                            <View style={styles.postMetaActions}>
                                {bubble ? null : reactionSummaryView}
                                {moreMenu}
                            </View>
                        </View>
                        ) : null}
                        {nestedRepliesButton}
                        {bubble ? (
                            <HarborBubbleActions {...bubbleActions} />
                        ) : (
                            <View
                                style={[
                                    styles.firstPostDivider,
                                    { backgroundColor: dividerColor },
                                ]}
                            />
                        )}
                    </>
                ) : (
                    <Pressable
                        accessibilityRole={
                            canReply ? 'button' : undefined
                        }
                        accessibilityLabel={
                            canReply ? t('回覆') : undefined
                        }
                        onLongPress={handleReplyAreaLongPress}
                        onPress={handleReplyAreaPress}
                        onPressIn={handleReplyAreaPressIn}
                        style={({ pressed }) => [
                            styles.replyLayout,
                            styles.replyPressable,
                            pressed
                                ? {
                                      backgroundColor: bg_color,
                                  }
                                : null,
                        ]}>
                        <Pressable
                            accessibilityRole="link"
                            accessibilityLabel={authorAccessibilityLabel}
                            onLongPress={event => {
                                event?.stopPropagation?.();
                            }}
                            onPress={event => {
                                event?.stopPropagation?.();
                                trigger();
                                onPressAuthor(post.username);
                            }}
                            onPressIn={event => {
                                event?.stopPropagation?.();
                            }}
                            style={({ pressed }) => [
                                styles.replyAvatarPressable,
                                pressed ? styles.pressedLink : null,
                            ]}>
                            <Image
                                source={{ uri: avatarUrl }}
                                style={[
                                    isNestedReply
                                        ? styles.nestedAvatar
                                        : styles.avatar,
                                    { backgroundColor: tonal.primary15 },
                                ]}
                                contentFit="cover"
                                placeholder={theme.imagePlaceholder}
                                placeholderContentFit="cover"
                                transition={200}
                            />
                            {staffAvatarBadge}
                        </Pressable>
                        <View style={styles.replyMain}>
                            <View>
                                <View style={styles.replyHeader}>
                                    <View style={styles.replyAuthorArea}>
                                        <View style={styles.authorNameRow}>
                                            <Text
                                                style={[
                                                    styles.authorName,
                                                    styles.replyAuthorName,
                                                    {
                                                        color: black.third,
                                                        opacity: 0.72,
                                                    },
                                                ]}
                                                numberOfLines={1}>
                                                {displayName}
                                            </Text>
                                            {post.user_title ? (
                                                <Text
                                                    style={[
                                                        styles.userTitle,
                                                        { color: themeColor },
                                                    ]}
                                                    numberOfLines={1}>
                                                    {post.user_title}
                                                </Text>
                                            ) : null}
                                        </View>
                                    </View>
                                    {isNestedReply &&
                                    post.reply_to_post_number ? (
                                        <Pressable
                                            accessibilityRole="link"
                                            onLongPress={event => {
                                                event?.stopPropagation?.();
                                            }}
                                            onPress={event => {
                                                event?.stopPropagation?.();
                                                trigger();
                                                onPressReply(
                                                    post.reply_to_post_number,
                                                );
                                            }}
                                            onPressIn={event => {
                                                event?.stopPropagation?.();
                                            }}
                                            style={({ pressed }) => [
                                                styles.replyTarget,
                                                pressed
                                                    ? styles.pressedLink
                                                    : null,
                                            ]}>
                                            <PhosphorFeatureIcon
                                                name="arrow-bend-up-left"
                                                size={scale(12)}
                                                color={themeColor}
                                                weight="regular"
                                            />
                                            <Text
                                                style={[
                                                    styles.replyTargetText,
                                                    { color: themeColor },
                                                ]}
                                                numberOfLines={1}>
                                                {replyTargetLabel}
                                            </Text>
                                        </Pressable>
                                    ) : null}
                                </View>

                                <View
                                    style={[
                                        styles.replyBody,
                                        isPostCollapsed
                                            ? styles.postBodyCollapsed
                                            : null,
                                    ]}>
                                    <View onLayout={onPostBodyLayout}>
                                        <HarborPostContent
                                            cooked={post.cooked}
                                            contentWidth={
                                                contentWidth -
                                                (isNestedReply
                                                    ? scale(28)
                                                    : scale(38))
                                            }
                                            imageUrls={imageUrls}
                                            onOpenImage={onOpenImage}
                                            onPressLink={onPressLink}
                                            postUrl={postUrl}
                                            compact
                                            forceInteractiveFallback={Boolean(
                                                postEvent,
                                            )}>
                                            {postEvent ? (
                                                <HarborPostEventCard
                                                    event={postEvent}
                                                    postUrl={postUrl}
                                                />
                                            ) : null}
                                        </HarborPostContent>
                                    </View>
                                </View>

                                {postContentToggle}

                                <View style={styles.postMetaRow}>
                                    <Text
                                        style={[
                                            styles.postTime,
                                            { color: black.third },
                                        ]}
                                        numberOfLines={1}>
                                        {formatHarborPostTime(
                                            post.created_at,
                                            i18n.language,
                                        )}
                                        {wasEdited
                                            ? ` · ${t('已編輯')}`
                                            : ''}
                                        {` · #${post.post_number}`}
                                    </Text>
                                    <View style={styles.postMetaActions}>
                                        {reactionControl}
                                        {/* 長按回覆卡片可開啟同一操作 Sheet，暫不顯示更多按鈕。 */}
                                    </View>
                                </View>
                            </View>
                            {nestedRepliesButton}
                        </View>
                    </Pressable>
                )}
            </View>
        );
    },
);


const bubbleStyles = StyleSheet.create({
    first: {
        marginHorizontal: scale(9),
        paddingHorizontal: scale(10),
        paddingBottom: scale(6),
        marginVertical: scale(5),
        borderRadius: scale(17),
        borderBottomLeftRadius: scale(5),
    },
    metaRow: {
        marginBottom: scale(6),
    },
    article: {
        marginHorizontal: scale(5),
        paddingHorizontal: scale(14),
    },
    like: {
        width: 'auto',
        paddingHorizontal: scale(6),
        borderRadius: scale(12),
    },
});

export { MetaItem };
export default HarborPostCard;

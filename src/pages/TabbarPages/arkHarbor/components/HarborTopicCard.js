import React, { memo, useEffect, useState } from 'react';
import {
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';

import { Image } from 'expo-image';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import {
    ARK_HARBOR_ABSOLUTE_URL,
    ARK_HARBOR_AVATAR_TEMPLATE,
} from '../../../../utils/pathMap';
import { isHarborTopicUnseen } from '../../../../utils/harbor/harborTopicUpdates';
import { formatHarborChatListTime } from '../../../../utils/harbor/harborChat';
import {isHarborSystemUsername} from '../../../../utils/harbor/harborUsers';
import {
    formatHarborWikiTime,
    getHarborWikiUpdatedAt,
    isHarborEncyclopediaTopic,
} from '../../../../utils/harbor/harborWiki';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborCategoryIcon from './HarborCategoryIcon';

const CARD_MARGIN_HORIZONTAL = scale(6);
const CARD_PADDING_HORIZONTAL = scale(12);
export const harborTopicRowAvatarSize = scale(36);
export const harborTopicRowInsets = {
    paddingHorizontal: scale(12),
    paddingVertical: verticalScale(10),
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: scale(10),
};
// 豎圖預覽比例（相對螢幕）
const COVER_PORTRAIT_WIDTH_RATIO = 1 / 2.3;
const COVER_PORTRAIT_HEIGHT_RATIO = 1 / 3.6;
// 橫圖：更寬、更矮
const COVER_LANDSCAPE_HEIGHT_RATIO = 1 / 4;

const STATUS_CONFIG = {
    pinned: { icon: 'push-pin', label: '置頂' },
    closed: { icon: 'lock', label: '已關閉' },
    archived: { icon: 'archive', label: '已封存' },
    muted: { icon: 'speaker-slash', label: '已靜音' },
    solved: { icon: 'badge-verified', label: '已解決' },
};

// ID、分類併成一行，頭像略高於文字行
const AUTHOR_NAME_LINE_HEIGHT = scale(14);
const AVATAR_SIZE = scale(20);

const resolveUserId = (user, fallback) => user?.username || fallback || '';

const Metric = ({ icon, value, color, iconColor = color, weight = 'regular' }) => (
    <View style={styles.metric}>
        <PhosphorFeatureIcon
            name={icon}
            size={scale(14)}
            color={iconColor}
            weight={weight}
        />
        <Text style={[styles.metricText, { color }]}>{value}</Text>
    </View>
);

const StatusChip = ({ status, compact = false }) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const config = STATUS_CONFIG[status];
    if (!config) {
        return null;
    }

    if (compact) {
        return (
            <View accessible accessibilityLabel={t(config.label)}>
                <PhosphorFeatureIcon
                    name={config.icon}
                    size={scale(14)}
                    color={theme.themeColor}
                    weight="regular"
                />
            </View>
        );
    }

    return (
        <View
            style={[
                styles.statusChip,
                { backgroundColor: theme.tonal.primary15 },
            ]}>
            <PhosphorFeatureIcon
                name={config.icon}
                size={scale(12)}
                color={theme.themeColor}
                weight="regular"
            />
            <Text style={[styles.statusText, { color: theme.themeColor }]}>
                {t(config.label)}
            </Text>
        </View>
    );
};

const HarborTopicCard = ({
    topic,
    manualUnread,
    menuRef,
    prefetch,
    onPress,
    onAuthorPress,
    isPressAllowed,
    pressDelay,
    isRowLayout = true,
    preserveAuthorIdentity = false,
    renderSearchText,
    matchedPostNumber,
}) => {
    const { theme } = useTheme();
    const { t, i18n } = useTranslation('harbor');
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    const author = topic.author || {};
    const authorId = resolveUserId(author, t('Harbor 會員'));
    const avatarTemplate = author.avatarTemplate || author.avatar_template;
    const avatarUrl =
        author.avatarUrl ||
        (avatarTemplate
            ? ARK_HARBOR_AVATAR_TEMPLATE(avatarTemplate)
            : null);
    const coverUrl = topic.imageUrl
        ? ARK_HARBOR_ABSOLUTE_URL(topic.imageUrl)
        : '';
    const [cardWidth, setCardWidth] = useState(0);
    const [coverFailed, setCoverFailed] = useState(false);
    // null：尚未得知比例，先用豎圖尺寸佔位
    const [isLandscape, setIsLandscape] = useState(null);
    const category = topic.category?.name ? topic.category : null;
    const isWikiEntry =
        isHarborEncyclopediaTopic(topic) && !preserveAuthorIdentity;
    const isWikiRow = isRowLayout && isWikiEntry;
    const cardPressDelay = isRowLayout ? 0 : pressDelay;
    const hideAuthor =
        isWikiEntry || isHarborSystemUsername(author.username);
    const wikiUpdatedAt = isWikiEntry
        ? getHarborWikiUpdatedAt(topic)
        : null;
    const wikiUpdatedTime = isWikiRow && wikiUpdatedAt
        ? formatHarborChatListTime(wikiUpdatedAt, i18n.language)
        : formatHarborWikiTime(wikiUpdatedAt, i18n.language);
    const wikiUpdatedLabel = wikiUpdatedTime
        ? t('{{time}} 更新', { time: wikiUpdatedTime })
        : '';
    const statuses = Object.keys(STATUS_CONFIG).filter(status => {
        if (status === 'pinned') {
            return topic.pinned || topic.pinnedGlobally;
        }
        return Boolean(topic[status]);
    });
    const unreadCount = Number(topic.unreadCount || 0);
    const lastReadPostNumber = Number(topic.lastReadPostNumber || 0);
    const replyCount = Number(topic.replyCount || 0);
    const isNewReply =
        unreadCount > 0 &&
        (topic.newContentType === 'reply' || !topic.newContentType);
    const isNewTopic = manualUnread || isHarborTopicUnseen(topic);
    const newTopicLabel = manualUnread ? t('未讀') : t('新話題');
    const avatarSize = isRowLayout ? harborTopicRowAvatarSize : AVATAR_SIZE;
    const avatarStyle = {
        width: avatarSize,
        height: avatarSize,
        borderRadius: avatarSize / 2,
        backgroundColor: theme.tonal.primary15,
    };
    const cardContentWidth = Math.max(
        (cardWidth || windowWidth) -
            CARD_MARGIN_HORIZONTAL * 2 -
            CARD_PADDING_HORIZONTAL * 2 -
            StyleSheet.hairlineWidth * 2,
        0,
    );
    // 圖片寬度依卡片內容區計算，避免雙欄時仍按整個窗口放大
    const coverWidth = isLandscape
        ? cardContentWidth / 1.5
        : cardContentWidth * COVER_PORTRAIT_WIDTH_RATIO;
    const coverHeight = isLandscape
        ? windowHeight * COVER_LANDSCAPE_HEIGHT_RATIO
        : windowHeight * COVER_PORTRAIT_HEIGHT_RATIO;

    useEffect(() => {
        setCoverFailed(false);
        setIsLandscape(null);
    }, [coverUrl]);

    const activityTime = isRowLayout && !wikiUpdatedLabel
        ? formatHarborChatListTime(
            topic.activityAt || topic.lastPostedAt || topic.createdAt,
            i18n.language,
        )
        : '';
    const readPosition = lastReadPostNumber > 0
        ? t('已讀至 #{{postNumber}}', { postNumber: lastReadPostNumber })
        : '';
    const unreadLabel = isNewReply
        ? t('{{count}} 新回覆', { count: unreadCount })
        : '';
    const rowHint = [
        isWikiRow && wikiUpdatedLabel,
        isNewTopic && !isNewReply ? newTopicLabel : unreadLabel,
        readPosition,
    ].filter(Boolean).join(', ');

    const avatar = hideAuthor ? null : (
        <ScalePressable
            accessibilityRole="link"
            accessibilityLabel={authorId}
            unstable_pressDelay={pressDelay}
            disabled={!onAuthorPress || !author.username}
            onPress={event => {
                event.stopPropagation?.();
                if (!isPressAllowed || isPressAllowed()) {
                    onAuthorPress(author.username);
                }
            }}>
            {avatarUrl ? (
                <Image
                    source={{ uri: avatarUrl }}
                    style={avatarStyle}
                    contentFit="cover"
                    placeholder={theme.imagePlaceholder}
                    placeholderContentFit="cover"
                    transition={180}
                />
            ) : (
                <View style={[styles.avatarFallback, avatarStyle]}>
                    <PhosphorFeatureIcon
                        name="user-circle"
                        size={isRowLayout ? scale(24) : scale(14)}
                        color={theme.themeColor}
                        weight="regular"
                    />
                </View>
            )}
        </ScalePressable>
    );
    const categoryLabel = category ? (
        <View style={styles.categoryChip}>
            {!isRowLayout ? (
                <HarborCategoryIcon
                    category={category}
                    color={theme.black.third}
                    fallbackIcon={isWikiEntry ? 'book-open' : 'folder'}
                    size={scale(12)}
                />
            ) : null}
            <Text
                numberOfLines={1}
                style={[
                    styles.categoryText,
                    isRowLayout && styles.rowMetaText,
                    { color: theme.black.third },
                ]}>
                {category.name}
            </Text>
        </View>
    ) : null;
    const separator = (
        <Text style={[styles.metaSeparator, { color: theme.black.third }]}>
            ·
        </Text>
    );
    const byline = (
        <View
            style={[
                hideAuthor || isRowLayout ? styles.inlineAuthor : styles.authorText,
                isRowLayout && styles.rowByline,
            ]}>
            {!hideAuthor ? (
                <Text
                    numberOfLines={1}
                    style={[
                        styles.authorName,
                        isRowLayout && styles.rowMetaText,
                        { color: theme.black.third },
                    ]}>
                    {authorId}
                </Text>
            ) : null}
            {!hideAuthor && matchedPostNumber > 1 ? separator : null}
            {matchedPostNumber > 1 ? (
                <Text numberOfLines={1} style={[styles.rowMetaText, { color: theme.accentForeground }]}>
                    {t('回覆 #{{number}}', { number: matchedPostNumber })}
                </Text>
            ) : null}
            {(!hideAuthor || matchedPostNumber > 1) && category ? separator : null}
            {categoryLabel}
            {wikiUpdatedLabel ? (
                <>
                    {category ? separator : null}
                    <Text
                        numberOfLines={1}
                        style={[
                            styles.wikiUpdatedText,
                            { color: isWikiRow ? theme.themeColor : theme.black.third },
                        ]}>
                        {wikiUpdatedLabel}
                    </Text>
                </>
            ) : null}
        </View>
    );
    const unreadChip = isNewReply ? (
        <View
            accessible
            accessibilityLabel={unreadLabel}
            style={isRowLayout
                ? [styles.rowUnreadChip, { backgroundColor: theme.themeColor }]
                : [styles.unreadChip, { backgroundColor: theme.tonal.unread15 }]
            }>
            <Text
                style={[
                    styles.unreadText,
                    { color: isRowLayout ? theme.trueWhite : theme.unread },
                ]}>
                {isRowLayout ? unreadCount : unreadLabel}
            </Text>
        </View>
    ) : null;
    const newTopicDot = isNewTopic && !isNewReply ? (
        <View
            accessible
            accessibilityLabel={newTopicLabel}
            style={[
                styles.newTopicDot,
                !isRowLayout && styles.cardDotPosition,
                { backgroundColor: theme.unread },
            ]}
        />
    ) : null;
    const title = (
        <Text
            numberOfLines={isRowLayout ? 2 : 3}
            style={[
                styles.title,
                isRowLayout && styles.rowTitle,
                isWikiRow && styles.wikiRowTitle,
                { color: theme.black.main },
            ]}>
            {renderSearchText ? renderSearchText(topic.title) : topic.title}
        </Text>
    );
    const excerpt = topic.excerpt ? (
        <Text
            numberOfLines={2}
            style={[
                styles.excerpt,
                isRowLayout && styles.rowExcerpt,
                { color: theme.black.third },
            ]}>
            {renderSearchText ? renderSearchText(topic.excerpt) : topic.excerpt}
        </Text>
    ) : null;
    const cover = coverUrl && !coverFailed ? (
        <View
            style={[
                styles.coverWrap,
                isRowLayout
                    ? styles.thumbnail
                    : { width: coverWidth, height: coverHeight },
                { backgroundColor: theme.tonal.primary08 },
            ]}>
            <Image
                source={{ uri: coverUrl }}
                style={styles.coverImage}
                contentFit="cover"
                placeholder={theme.imagePlaceholder}
                placeholderContentFit="cover"
                transition={180}
                recyclingKey={coverUrl}
                onLoad={isRowLayout ? undefined : event => {
                    const width = Number(event?.source?.width);
                    const height = Number(event?.source?.height);
                    if (width > 0 && height > 0) {
                        setIsLandscape(width > height);
                    }
                }}
                onError={() => setCoverFailed(true)}
            />
        </View>
    ) : null;
    const activityColor = isRowLayout ? `${theme.black.third}E6` : theme.black.third;
    const metrics = (
        <View style={[styles.metrics, isRowLayout && styles.rowMetrics]}>
            <Metric
                icon="message-circle"
                value={replyCount}
                color={activityColor}
            />
            <Metric
                icon="eye"
                value={topic.viewCount || 0}
                color={activityColor}
            />
            <Metric
                icon="heart"
                weight={topic.liked ? 'fill' : 'regular'}
                value={topic.likeCount || 0}
                color={activityColor}
                iconColor={topic.liked ? theme.featureIconTones.pink.foreground : activityColor}
            />
        </View>
    );
    const statusChips = statuses.map(status => (
        <StatusChip key={status} status={status} compact={isRowLayout} />
    ));

    const openTopic = () => onPress(topic);

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={[isWikiRow && 'WIKI', topic.title, category?.name].filter(Boolean).join(' · ')}
            accessibilityHint={isRowLayout ? rowHint : undefined}
            accessibilityActions={menuRef ? [{name: 'showMenu', label: t('更多操作')}] : undefined}
            onAccessibilityAction={menuRef ? event => {
                if (event.nativeEvent.actionName === 'showMenu') {
                    menuRef.current?.open();
                }
            } : undefined}
            pressOverlay={isRowLayout ? theme.pressOverlay : undefined}
            unstable_pressDelay={cardPressDelay}
            onLayout={isRowLayout ? undefined : event =>
                setCardWidth(event.nativeEvent.layout.width)
            }
            {...(prefetch
                ? prefetch.handlers(topic.id, openTopic, isPressAllowed, cardPressDelay)
                : {onPress: () => (!isPressAllowed || isPressAllowed()) && openTopic()})}
            style={[
                isRowLayout ? harborTopicRowInsets : styles.card,
                {
                    backgroundColor: isRowLayout
                        ? undefined
                        : theme.white,
                    borderColor: isRowLayout
                        ? undefined
                        : theme.themeColorUltraLight,
                },
            ]}>
            {isRowLayout ? (
                <>
                    {hideAuthor ? (
                        <View style={[styles.avatarFallback, avatarStyle, styles.topicIcon]}>
                            {isWikiRow ? (
                                <PhosphorFeatureIcon
                                    name="book-open"
                                    size={scale(22)}
                                    color={theme.themeColor}
                                    weight="duotone"
                                />
                            ) : (
                                <HarborCategoryIcon
                                    category={category}
                                    size={scale(22)}
                                    color={theme.themeColor}
                                />
                            )}
                        </View>
                    ) : avatar}
                    <View style={styles.rowBody}>
                        <View style={styles.rowHeader}>
                            {isWikiRow ? (
                                <View style={styles.wikiHeading}>
                                    {title}
                                    <View
                                        style={[
                                            styles.wikiBadge,
                                            { backgroundColor: theme.tonal.primary15 },
                                        ]}>
                                        <Text style={[styles.wikiBadgeText, { color: theme.themeColor }]}>
                                            WIKI
                                        </Text>
                                    </View>
                                </View>
                            ) : title}
                            {statusChips}
                            {newTopicDot}
                            {unreadChip}
                            {activityTime ? (
                                <Text
                                    numberOfLines={1}
                                    style={[styles.rowTime, { color: activityColor }]}>
                                    {activityTime}
                                </Text>
                            ) : null}
                        </View>
                        {excerpt || cover ? (
                            <View style={styles.previewRow}>
                                {excerpt}
                                {cover}
                            </View>
                        ) : null}
                        <View style={styles.rowFooter}>
                            {byline}
                            {metrics}
                        </View>
                    </View>
                </>
            ) : (
                <>
                    <View style={styles.authorRow}>
                        {avatar}
                        {byline}
                        {unreadChip}
                    </View>
                    {newTopicDot}
                    <View style={styles.preview}>
                        {title}
                        {excerpt}
                        {cover}
                    </View>
                    {statuses.length > 0 ? (
                        <View style={styles.statusRow}>{statusChips}</View>
                    ) : null}
                    <View style={styles.footer}>
                        {metrics}
                        {readPosition ? (
                            <Text
                                style={[
                                    styles.readPosition,
                                    { color: theme.black.third },
                                ]}>
                                {readPosition}
                            </Text>
                        ) : null}
                    </View>
                </>
            )}
        </ScalePressable>
    );
};

export const HarborTopicSeparator = () => {
    const { theme } = useTheme();
    return <View style={[styles.topicSeparator, {backgroundColor: theme.disabled}]} />;
};

export const harborTopicCardInsets = {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: scale(12),
    marginHorizontal: CARD_MARGIN_HORIZONTAL,
    marginBottom: verticalScale(2),
    paddingHorizontal: CARD_PADDING_HORIZONTAL,
    paddingTop: verticalScale(11),
    overflow: 'hidden',
};

const styles = StyleSheet.create({
    topicSeparator: {
        height: StyleSheet.hairlineWidth,
        marginLeft: harborTopicRowInsets.paddingHorizontal +
            harborTopicRowAvatarSize + harborTopicRowInsets.gap,
    },
    card: harborTopicCardInsets,
    authorRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    avatarFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    topicIcon: {
        borderRadius: scale(10),
    },
    wikiHeading: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
    },
    wikiRowTitle: {
        flex: 0,
        flexShrink: 1,
    },
    wikiBadge: {
        borderRadius: scale(4),
        paddingHorizontal: scale(4),
        paddingVertical: scale(1),
    },
    wikiBadgeText: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        lineHeight: scale(12),
        fontWeight: '700',
    },
    authorText: {
        flex: 1,
        minWidth: 0,
        marginLeft: scale(6),
        flexDirection: 'row',
        alignItems: 'center',
    },
    inlineAuthor: {
        flex: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
    },
    wikiUpdatedText: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(11),
    },
    authorName: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(11),
        lineHeight: AUTHOR_NAME_LINE_HEIGHT,
        fontWeight: '600',
    },
    rowMetaText: {
        fontSize: scale(11),
        lineHeight: scale(15),
        fontWeight: '400',
    },
    metaSeparator: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        marginHorizontal: scale(4),
    },
    unreadChip: {
        borderRadius: scale(8),
        marginLeft: scale(8),
        paddingHorizontal: scale(8),
        paddingVertical: verticalScale(4),
    },
    rowUnreadChip: {
        minWidth: scale(16),
        minHeight: scale(16),
        paddingHorizontal: scale(4),
        borderRadius: scale(10),
        alignItems: 'center',
        justifyContent: 'center',
    },
    unreadText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '700',
    },
    cardDotPosition: {
        position: 'absolute',
        top: verticalScale(8),
        right: scale(8),
    },
    newTopicDot: {
        width: scale(8),
        height: scale(8),
        borderRadius: scale(4),
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        lineHeight: scale(19),
        fontWeight: '600',
    },
    rowBody: {
        flex: 1,
        minWidth: 0,
    },
    rowHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
    },
    rowTitle: {
        flex: 1,
        fontSize: scale(13),
        lineHeight: scale(17),
    },
    rowTime: {
        ...uiStyle.defaultText,
        maxWidth: '32%',
        fontSize: scale(10),
    },
    excerpt: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        lineHeight: scale(17),
        marginTop: verticalScale(3),
    },
    preview: {
        marginTop: verticalScale(6),
    },
    previewRow: {
        flexDirection: 'row',
        gap: scale(8),
        marginTop: scale(4),
    },
    rowExcerpt: {
        flex: 1,
        marginTop: 0,
        fontSize: scale(12),
        lineHeight: scale(17),
    },
    coverWrap: {
        alignSelf: 'flex-start',
        marginTop: verticalScale(8),
        borderRadius: scale(8),
        overflow: 'hidden',
    },
    thumbnail: {
        width: scale(34),
        height: scale(34),
        marginLeft: 'auto',
        borderRadius: scale(6),
        marginTop: 0,
    },
    coverImage: {
        width: '100%',
        height: '100%',
    },
    categoryChip: {
        flexShrink: 1,
        maxWidth: scale(150),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(4),
    },
    categoryText: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(10),
        fontWeight: '600',
    },
    statusRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: verticalScale(3),
    },
    statusChip: {
        borderRadius: scale(7),
        flexDirection: 'row',
        alignItems: 'center',
        marginRight: scale(6),
        marginBottom: verticalScale(5),
        paddingHorizontal: scale(6),
        paddingVertical: verticalScale(3),
    },
    statusText: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        fontWeight: '600',
        marginLeft: scale(3),
    },
    footer: {
        paddingBottom: verticalScale(10),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: verticalScale(6),
    },
    rowFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: scale(4),
        flexWrap: 'wrap',
        gap: scale(4),
    },
    rowByline: {
        minWidth: scale(90),
    },
    metrics: {
        flexShrink: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(12),
        paddingRight: scale(12),
    },
    rowMetrics: {
        gap: scale(8),
        paddingRight: 0,
        marginLeft: 'auto',
    },
    metric: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    metricText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        marginLeft: scale(3),
    },
    readPosition: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        marginLeft: scale(8),
    },
});

export default memo(HarborTopicCard);

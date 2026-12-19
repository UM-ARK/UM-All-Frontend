import React, { memo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ArrowDown } from 'phosphor-react-native/src/icons/ArrowDown';
import { FishSimple } from 'phosphor-react-native/src/icons/FishSimple';
import { Lighthouse } from 'phosphor-react-native/src/icons/Lighthouse';
import { Sailboat } from 'phosphor-react-native/src/icons/Sailboat';
import { Waves } from 'phosphor-react-native/src/icons/Waves';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';
import Svg, { Defs, G, LinearGradient, Pattern, Rect, Stop } from 'react-native-svg';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import PhosphorFeatureIcon, { phosphorFeatureIcons as icons } from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborLikeFeedback, { useHarborLikeFeedback } from './HarborLikeFeedback';
import HarborInlineReply, { ReplyInputRow } from './HarborInlineReply';
import HarborBubbleGlass from './HarborBubbleGlass';

// 每項依次為圖示、中心座標、大小及旋轉角度。整頁共用同一塊底紋。
const harborMotifs = [
    [Sailboat, 25, 26, 32, -9],
    [icons.sparkles, 71, 42, 15, 12],
    [icons['book-open'], 112, 21, 27, 16],
    [icons.heart, 180, 39, 23, -14],
    [icons.compass, 245, 23, 31, 9],
    [icons.sparkles, 16, 65, 14, -12],
    [icons['paper-plane-tilt'], 49, 88, 28, 13],
    [icons.sun, 92, 78, 22, 8],
    [icons.coffee, 135, 76, 25, -11],
    [Waves, 211, 92, 26, 6],
    [icons.star, 272, 68, 17, 17],
    [icons.star, 19, 136, 19, -13],
    [icons['graduation-cap'], 90, 129, 33, -8],
    [FishSimple, 167, 134, 27, 18],
    [icons.star, 213, 132, 15, -15],
    [Lighthouse, 250, 145, 32, 10],
    [icons.camera, 46, 184, 27, 14],
    [icons.notebook, 86, 174, 24, -13],
    [icons.sparkles, 117, 172, 14, -8],
    [icons.anchor, 151, 201, 31, -18],
    [icons['message-circle'], 215, 185, 23, 9],
    [icons.heart, 268, 219, 21, 13],
    [Waves, 20, 245, 24, -7],
    [icons['pencil-simple'], 84, 226, 26, -14],
    [icons.star, 192, 248, 16, 11],
    [icons.sparkles, 237, 235, 17, 7],
    [icons.map, 62, 284, 29, 11],
    [icons.moon, 128, 272, 23, -12],
    [icons.envelope, 174, 290, 23, 14],
    [icons['paper-plane-tilt'], 231, 281, 30, -16],
];

export const HarborBubbleBackground = memo(() => {
    const { theme } = useTheme();

    return (
        <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[StyleSheet.absoluteFill, { backgroundColor: theme.homeCoast.shallow }]}>
            <Svg width="100%" height="100%">
                <Defs>
                    <LinearGradient id="harborSea" x1="0%" y1="0%" x2="75%" y2="100%">
                        <Stop offset="0" stopColor={theme.serviceCoast.dawn.shallow} />
                        <Stop
                            offset="0.5"
                            stopColor={theme.featureIconTones.green.foreground}
                            stopOpacity={theme.isLight ? 0.09 : 0.07}
                        />
                        <Stop offset="1" stopColor={theme.themeColorUltraLight} />
                    </LinearGradient>
                    <Pattern
                        id="harborSails"
                        width={scale(288)}
                        height={scale(312)}
                        viewBox="0 0 288 312"
                        patternUnits="userSpaceOnUse">
                        {harborMotifs.map(([Icon, x, y, size, angle]) => (
                            <G
                                key={`${x}-${y}`}
                                transform={`translate(${x} ${y}) rotate(${angle}) translate(${-size / 2} ${-size / 2})`}>
                                <Icon
                                    size={size}
                                    weight={size < 22 ? 'regular' : 'light'}
                                    color={theme.accentForeground + '16'}
                                />
                            </G>
                        ))}
                    </Pattern>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#harborSea)" />
                <Rect width="100%" height="100%" fill="url(#harborSails)" />
            </Svg>
        </View>
    );
});

export const HarborReadingBanner = memo(({ title, progress, onResume }) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const percent = Math.round(Math.max(0, Math.min(1, progress || 0)) * 100);
    const label = percent > 0 ? t('繼續閱讀') : t('回到原帖');

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={`${label} ${title || ''} ${percent}%`}
            onPress={() => {
                trigger();
                onResume();
            }}
            style={[styles.banner, theme.viewShadow, { backgroundColor: theme.white }]}>
            <View style={styles.bannerBody}>
                <Text style={[styles.label, { color: theme.themeColor }]}>{label}</Text>
                <Text numberOfLines={1} style={[styles.title, { color: theme.black.third }]}>
                    {title}
                </Text>
            </View>
            {percent > 0 ? (
                <Text style={[styles.count, { color: theme.black.third }]}>{percent}%</Text>
            ) : null}
            <PhosphorFeatureIcon
                name="caret-up"
                color={theme.themeColor}
                size={scale(16)}
                weight="regular"
            />
        </ScalePressable>
    );
});

const formatCount = value => {
    const count = Number(value);
    if (!Number.isFinite(count) || count <= 0) {
        return '';
    }
    return count < 1000 ? String(count) : `${Math.round(count / 100) / 10}k`;
};

// 首帖內與底欄使用相同的讚好、收藏和跳轉操作。
export const HarborBubbleActions = memo(({
    bar = false,
    reading = false,
    returnToDiscussion = false,
    onReturnToDiscussion,
    onQuote,
    onJumpToComments,
    commentCount,
    canReply,
    postId,
    liked,
    likeCount,
    reactionDisabled,
    reactionPending,
    onPressLike,
    onPressDisabledReaction,
    bookmarked,
    bookmarkPending,
    onPressBookmark,
}) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const feedback = useHarborLikeFeedback(postId, liked);
    const likes = formatCount(likeCount);
    const replies = formatCount(commentCount);
    const jumpBack = returnToDiscussion && Boolean(onReturnToDiscussion);
    const showLabel = bar && (reading || jumpBack);
    const replyLabel = jumpBack ? t('返回討論') : t('看回覆');
    const likeColor = liked ? theme.featureIconTones.pink.foreground : theme.black.main;
    const surface = bar ? styles.control : styles.inlineControl;
    const backdrop = bar ? <HarborBubbleGlass /> : null;

    return (
        <View pointerEvents="box-none" style={[styles.row, showLabel && styles.fill, !bar && styles.inlineRow]}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={liked ? t('取消讚好') : t('讚好')}
                accessibilityValue={{ text: String(likeCount || 0) }}
                disabled={reactionPending}
                onPressIn={feedback.pressIn}
                onPressOut={feedback.release}
                onPress={() => {
                    feedback.release();
                    trigger();
                    if (reactionDisabled) {
                        onPressDisabledReaction?.();
                        return;
                    }
                    onPressLike?.(feedback.playBurst);
                }}
                style={[
                    surface,
                    !bar && { backgroundColor: theme.tonal.primary15 },
                ]}>
                {backdrop}
                <HarborLikeFeedback color={likeColor} hearted={liked} motion={feedback}>
                    <PhosphorFeatureIcon
                        name="heart"
                        size={scale(18)}
                        weight={liked ? 'fill' : 'regular'}
                        color={likeColor}
                    />
                </HarborLikeFeedback>
                {likes ? (
                    <Text numberOfLines={1} style={[styles.count, { color: theme.black.main }]}>
                        {likes}
                    </Text>
                ) : null}
            </ScalePressable>
            {!bar ? <View style={styles.fill} /> : null}
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={bookmarked ? t('已收藏') : t('收藏')}
                disabled={bookmarkPending}
                onPress={() => {
                    trigger();
                    onPressBookmark?.();
                }}
                style={surface}>
                {backdrop}
                {bookmarkPending ? (
                    <ActivityIndicator color={theme.themeColor} size="small" />
                ) : (
                    <PhosphorFeatureIcon
                        name="bookmark"
                        size={scale(18)}
                        weight={bookmarked ? 'fill' : 'regular'}
                        color={bookmarked ? theme.themeColor : theme.black.main}
                    />
                )}
            </ScalePressable>
            {onQuote && canReply && (!bar || reading) ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('引用原句')}
                    onPress={() => {
                        trigger();
                        onQuote();
                    }}
                    style={surface}>
                    {backdrop}
                    <PhosphorFeatureIcon
                        name="arrow-bend-up-left"
                        size={scale(18)}
                        color={theme.black.main}
                        weight="regular"
                    />
                </ScalePressable>
            ) : null}
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={replyLabel}
                accessibilityValue={jumpBack ? undefined : { text: String(commentCount || 0) }}
                onPress={() => {
                    trigger();
                    if (jumpBack) {
                        onReturnToDiscussion();
                    } else {
                        onJumpToComments?.();
                    }
                }}
                style={[surface, showLabel && styles.fill]}>
                {backdrop}
                {showLabel ? (
                    <Text numberOfLines={1} style={[styles.label, { color: theme.themeColor }]}>
                        {replyLabel}{!jumpBack && replies ? ` ${replies}` : ''}
                    </Text>
                ) : null}
                {showLabel ? (
                    <ArrowDown size={scale(17)} color={theme.themeColor} />
                ) : (
                    <PhosphorFeatureIcon
                        name="message-circle"
                        size={scale(18)}
                        color={theme.black.main}
                        weight="regular"
                    />
                )}
                {!showLabel && replies ? (
                    <Text numberOfLines={1} style={[styles.count, { color: theme.black.third }]}>
                        {replies}
                    </Text>
                ) : null}
            </ScalePressable>
        </View>
    );
});

export const HarborBubbleActionBar = memo(props => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const insets = useSafeAreaInsets();
    const keyboardVisible = useKeyboardState(state => state.isVisible);
    const {
        archived, closed, canReply, reading, onJumpToComments, onActivate,
        request, navigation, posts, onFinish, onEditing, onBusy,
        showJump, onJumpToEnd, onLayoutHeight,
    } = props;
    const placeholder = archived
        ? t('已封存，無法回覆')
        : closed
            ? t('已關閉，無法回覆')
            : t('回覆主帖…');

    return (
        <View pointerEvents="box-none" style={styles.floating}>
            {!reading && showJump ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('跳到最底')}
                    onPress={() => {
                        trigger();
                        onJumpToEnd();
                    }}
                    style={styles.jump}>
                    <HarborBubbleGlass />
                    <PhosphorFeatureIcon
                        name="caret-down"
                        weight="regular"
                        color={theme.black.main}
                        size={scale(20)}
                    />
                </ScalePressable>
            ) : null}
            <View
                pointerEvents="box-none"
                onLayout={event => onLayoutHeight(event.nativeEvent.layout.height)}
                style={[
                    styles.bar,
                    { paddingBottom: keyboardVisible ? scale(6) : Math.max(insets.bottom, scale(9)) },
                ]}>
                {reading ? (
                    <View pointerEvents="box-none" style={styles.row}>
                        <HarborBubbleActions {...props} bar />
                    </View>
                ) : null}
                <View pointerEvents="box-none" style={reading && styles.hidden}>
                    {request ? (
                        <HarborInlineReply
                            request={request}
                            navigation={navigation}
                            posts={posts}
                            canReply={canReply}
                            placeholder={placeholder}
                            onJumpToComments={onJumpToComments}
                            onFinish={onFinish}
                            onEditing={onEditing}
                            onBusy={onBusy}
                        />
                    ) : (
                        <ReplyInputRow
                            canReply={canReply}
                            placeholder={placeholder}
                            onActivate={onActivate}
                            onJumpToComments={onJumpToComments}
                        />
                    )}
                </View>
            </View>
        </View>
    );
});

const styles = StyleSheet.create({
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(12),
        paddingVertical: scale(6),
        marginHorizontal: scale(10),
        marginBottom: scale(6),
        gap: scale(8),
        borderRadius: scale(13),
    },
    bannerBody: {
        flex: 1,
        minWidth: 0,
        gap: scale(2),
    },
    label: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(13),
        fontWeight: '600',
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(6),
    },
    inlineRow: {
        alignSelf: 'stretch',
    },
    fill: {
        flex: 1,
        minWidth: 0,
    },
    floating: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 30,
    },
    bar: {
        paddingHorizontal: scale(10),
        paddingTop: verticalScale(6),
    },
    hidden: { display: 'none' },
    jump: {
        alignSelf: 'flex-end',
        marginRight: scale(10),
        marginBottom: scale(6),
        width: scale(37),
        height: scale(37),
        borderRadius: scale(19),
        alignItems: 'center',
        justifyContent: 'center',
    },
    control: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: scale(37),
        minHeight: scale(37),
        borderRadius: scale(22),
        paddingHorizontal: scale(8),
        gap: scale(4),
    },
    inlineControl: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(7),
        minHeight: scale(29),
        borderRadius: scale(15),
        gap: scale(4),
    },
    count: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '500',
        fontVariant: ['tabular-nums'],
    },
});

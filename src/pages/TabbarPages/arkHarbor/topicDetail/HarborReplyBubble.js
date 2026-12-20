import React, { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Liftable } from 'react-native-lift';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scale } from 'react-native-size-matters';
import { scheduleOnRN } from 'react-native-worklets';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { ARK_HARBOR_AVATAR_TEMPLATE } from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborBubbleFrame, { HarborBubbleLabel } from '../components/HarborBubbleFrame';
import HarborBubbleActionMenu, { useBubbleMenuHold } from './HarborBubbleActionMenu';
import HarborBubbleQuote, { getBubbleAuthorColor } from './HarborBubbleQuote';
import {
    bubbleAvatar,
    bubbleAvatarGap,
    bubbleChildAvatar,
    bubbleChildGap,
    bubbleChildIndent,
    bubbleGutter,
    bubbleIndent,
    bubbleOppositeGap,
    bubblePadding,
} from './harborBubbleLayout';
import { getBubbleQuote } from './harborBubbleQuotes';
import HarborPostContent from './HarborPostContent';
import HarborPostEventCard from './HarborPostEventCard';
import { isHarborPostDeleted, NESTED_REPLY_BATCH_SIZE } from './harborTopicModels';
import styles from './styles';

const SWIPE_DISTANCE = scale(48);

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

const BubbleMenuBackdrop = ({ visible, isLight }) => {
    const intensity = useSharedValue(0);
    useEffect(() => {
        intensity.value = withTiming(visible ? 45 : 0, { duration: 200 });
    }, [intensity, visible]);
    const animatedProps = useAnimatedProps(() => ({ intensity: intensity.value }));
    return (
        <AnimatedBlurView
            animatedProps={animatedProps}
            tint={isLight ? 'systemUltraThinMaterialLight' : 'systemUltraThinMaterialDark'}
            style={StyleSheet.absoluteFill}
        />
    );
};

const BubbleMenu = ({ children, itemKey, own, actions, onAction, onOpen, onClose }) => {
    const { theme } = useTheme();
    const backgroundColor = own ? theme.harborOutgoingBubble : theme.white;
    const reducedMotion = useAppReducedMotion();
    const pendingAction = useRef(null);
    const { lift, slot, hold, pressScale, finger } = useBubbleMenuHold();
    return (
        <GestureDetector gesture={hold}>
            <Animated.View ref={slot} collapsable={false} style={s.bubbleSlot}>
                <Liftable
                    ref={lift}
                    itemKey={itemKey}
                    longPress={false}
                    scale={pressScale}
                    accessible={false}
                    // Lift 的 menu 會自動翻到上方，用底部 accessory 讓氣泡上移騰出空間。
                    accessoryPosition="bottom"
                    renderAccessory={close => (
                        <HarborBubbleActionMenu
                            actions={actions}
                            finger={finger}
                            onSelect={id => {
                                if (!pendingAction.current) {
                                    pendingAction.current = () => onAction(id);
                                    close();
                                }
                            }}
                        />
                    )}
                    renderBackdrop={Platform.OS === 'ios' && !reducedMotion
                        ? props => <BubbleMenuBackdrop {...props} isLight={theme.isLight} />
                        : undefined}
                    onLiftStart={onOpen}
                    onLiftEnd={() => {
                        finger.value = null;
                        onClose();
                        // 待氣泡回到原位才打開回覆欄或其他面板。
                        const runAction = pendingAction.current;
                        pendingAction.current = null;
                        runAction?.();
                    }}>
                    <HarborBubbleFrame own={own} backgroundColor={backgroundColor}>
                        {children}
                    </HarborBubbleFrame>
                </Liftable>
            </Animated.View>
        </GestureDetector>
    );
};

const ReplySwipe = ({ canReply, onReply, children }) => {
    const reducedMotion = useAppReducedMotion();
    const { theme } = useTheme();
    const offset = useSharedValue(0);
    const gesture = useMemo(() => Gesture.Pan()
        .enabled(Boolean(canReply))
        .activeOffsetX(-18)
        .failOffsetY([-10, 10])
        .failOffsetX(12)
        .onUpdate(event => {
            offset.value = Math.max(-SWIPE_DISTANCE * 1.3, Math.min(0, event.translationX));
        })
        .onEnd(event => {
            if (event.translationX <= -SWIPE_DISTANCE) {
                scheduleOnRN(onReply);
            }
        })
        .onFinalize(() => {
            offset.value = reducedMotion ? 0 : withTiming(0, { duration: 160 });
        }), [canReply, offset, onReply, reducedMotion]);
    const move = useAnimatedStyle(() => ({
        transform: [{ translateX: reducedMotion ? 0 : offset.value }],
    }));
    const hint = useAnimatedStyle(() => ({
        opacity: Math.min(1, -offset.value / SWIPE_DISTANCE),
    }));
    return (
        <GestureDetector gesture={gesture}>
            <View>
                <Animated.View
                    pointerEvents="none"
                    style={[s.swipeHint, { backgroundColor: theme.white }, hint]}>
                    <PhosphorFeatureIcon
                        name="arrow-bend-up-left"
                        size={scale(16)}
                        color={theme.themeColor}
                        weight="regular"
                    />
                </Animated.View>
                <Animated.View style={move}>{children}</Animated.View>
            </View>
        </GestureDetector>
    );
};

const ThreadToggle = ({ root, more, pending, onToggle }) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const count = root.__harborNestedReplyCount;
    const visible = root.__harborNestedVisibleReplyCount || 0;
    const collapse = !more && visible > 0;
    const avatars = [];
    if (!visible && !more) {
        for (const child of root.children || []) {
            if (child?.avatar_template && !child.hidden && !isHarborPostDeleted(child) &&
                !avatars.includes(child.avatar_template)) {
                avatars.push(child.avatar_template);
                if (avatars.length === 3) {
                    break;
                }
            }
        }
    }
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityState={{ expanded: visible > 0, disabled: pending }}
            disabled={pending}
            onPress={() => {
                onToggle(root, collapse);
            }}
            style={s.toggle}>
            {avatars.map((template, index) => (
                <Image
                    key={template}
                    source={{ uri: ARK_HARBOR_AVATAR_TEMPLATE(template) }}
                    style={[
                        s.previewAvatar,
                        index > 0 && s.overlap,
                        { borderColor: theme.white, backgroundColor: theme.tonal.primary15 },
                    ]}
                    contentFit="cover"
                />
            ))}
            <Text numberOfLines={1} style={[s.toggleText, { color: theme.themeColor }]}>
                {more
                    ? t('再展開 {{count}} 則回覆', {
                        count: Math.min(count - visible, NESTED_REPLY_BATCH_SIZE),
                    })
                    : t('{{count}} 則回覆', { count })}
            </Text>
            {pending ? (
                <ActivityIndicator size="small" color={theme.themeColor} />
            ) : (
                <PhosphorFeatureIcon
                    name={collapse ? 'caret-up' : 'caret-down'}
                    size={scale(11)}
                    color={theme.themeColor}
                    weight="regular"
                />
            )}
        </ScalePressable>
    );
};

export { HarborBubbleLabel };

// 每列只畫自己的一段。首則留言沒有左側頭像時，從氣泡左下方接入支線。
const BubbleLine = ({ bubble, unavailable, children }) => {
    const { theme } = useTheme();
    const { nested, continues } = bubble;
    const own = !unavailable && bubble.own;
    const start = !nested && continues && (own || unavailable);
    const color = theme.accentForeground + '66';
    return (
        <View style={[
            s.line,
            unavailable && s.unavailableLine,
            nested && s.childLine,
            own && s.outgoingLine,
            (nested || start) && s.threadLine,
        ]}>
            {nested || start ? (
                <View
                    pointerEvents="none"
                    style={[s.branch, own && s.ownBranch, own && nested && s.ownChildBranch]}>
                    {nested && continues ? (
                        <View style={[s.stem, { borderLeftColor: color }]}>
                            <View style={[s.branchLine, { backgroundColor: color }]} />
                        </View>
                    ) : (
                        <View style={[s.elbow, start ? s.start : s.end, { borderColor: color }]} />
                    )}
                </View>
            ) : null}
            {children}
        </View>
    );
};

export const HarborUnavailableBubble = ({ bubble, label, onToggle }) => {
    const { theme } = useTheme();
    const { toggle, more } = bubble;
    if (!bubble.nested && !toggle && !more) {
        return <HarborBubbleLabel>{label}</HarborBubbleLabel>;
    }
    return (
        <BubbleLine bubble={bubble} unavailable>
            <View style={[s.unavailable, { backgroundColor: theme.white }]}>
                <Text style={[s.labelText, { color: theme.black.third }]}>{label}</Text>
                {toggle || more ? (
                    <ThreadToggle
                        root={toggle || more}
                        more={Boolean(more)}
                        pending={bubble.loading}
                        onToggle={onToggle}
                    />
                ) : null}
            </View>
        </BubbleLine>
    );
};

const HarborReplyBubble = ({
    post, bubble, avatarUrl, displayName, staffAvatarBadge, authorAccessibilityLabel,
    onPressAuthor, postUrl, postEvent, contentWidth, imageUrls, onOpenImage,
    onPressLink, onPostBodyLayout, onPressReply, onToggleNestedReplies,
    isPostCollapsed, postContentToggle, likeButton, hasLikes, onDoubleTap, onReply, canReply,
    menuActions, onMenuAction, time, highlightText, onHighlightLayout,
}) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const { nested, toggle, more, parent, topicId, own } = bubble;
    const quote = useMemo(
        () => getBubbleQuote(post, parent, topicId),
        [parent, post, topicId],
    );
    const lastTap = useRef(null);
    const menuOpen = useRef(false);

    const pressBody = () => {
        if (menuOpen.current) {
            return;
        }
        const now = Date.now();
        if (lastTap.current && lastTap.current.id === post.id && now - lastTap.current.time < 230) {
            lastTap.current = null;
            onDoubleTap();
            return;
        }
        lastTap.current = { id: post.id, time: now };
    };
    const author = own ? null : (
        <ScalePressable
            accessibilityRole="link"
            accessibilityLabel={authorAccessibilityLabel}
            disabled={!post.username}
            style={s.avatarLink}
            onPress={() => {
                onPressAuthor(post.username);
            }}>
            <Image
                recyclingKey={String(post.id)}
                source={{ uri: avatarUrl }}
                style={[
                    nested ? s.childAvatar : s.avatar,
                    { backgroundColor: theme.tonal.primary15 },
                ]}
                contentFit="cover"
                placeholder={theme.imagePlaceholder}
                placeholderContentFit="cover"
            />
            {staffAvatarBadge}
        </ScalePressable>
    );
    const color = own ? theme.themeColor : getBubbleAuthorColor(displayName, theme);
    const replyButton = nested && canReply ? (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={t('回覆')}
            hitSlop={scale(4)}
            onPress={onReply}
            style={s.icon}>
            <PhosphorFeatureIcon
                name="arrow-bend-up-left"
                size={scale(14)}
                color={theme.black.third}
                weight="regular"
            />
        </ScalePressable>
    ) : null;

    const separateFooter = Boolean(hasLikes || toggle || more || postContentToggle);
    const footer = (
        <View style={separateFooter ? s.footer : s.inlineMeta}>
            {likeButton}
            {toggle || more ? (
                <ThreadToggle
                    root={toggle || more}
                    more={Boolean(more)}
                    pending={bubble.loading}
                    onToggle={onToggleNestedReplies}
                />
            ) : null}
            <Text style={[s.meta, s.time, { color: theme.black.third }]}>{time}</Text>
        </View>
    );

    return (
        <ReplySwipe canReply={canReply} onReply={onReply}>
            <BubbleLine bubble={bubble}>
                {author}
                <BubbleMenu
                    itemKey={post.id}
                    actions={menuActions}
                    onAction={onMenuAction}
                    own={own}
                    onOpen={() => {
                        menuOpen.current = true;
                        lastTap.current = null;
                        trigger('longPress');
                    }}
                    onClose={() => { menuOpen.current = false; }}>
                    <View style={s.header}>
                        <ScalePressable
                            accessibilityRole="link"
                            accessibilityLabel={post.user_title
                                ? `${authorAccessibilityLabel}, ${post.user_title}`
                                : authorAccessibilityLabel}
                            disabled={!post.username}
                            onPress={() => {
                                onPressAuthor(post.username);
                            }}
                            style={[styles.authorNameRow, s.nameLink]}>
                            <Text style={[s.name, { color }]} numberOfLines={1}>
                                {own ? t('我') : displayName}
                            </Text>
                            {post.user_title ? (
                                <Text style={[styles.userTitle, { color: theme.themeColor }]} numberOfLines={1}>
                                    {post.user_title}
                                </Text>
                            ) : null}
                        </ScalePressable>
                        {bubble.op ? (
                            <Text style={[s.op, { backgroundColor: theme.tonal.primary15, color: theme.themeColor }]}>
                                {t('樓主')}
                            </Text>
                        ) : null}
                        <Text style={[s.meta, s.floor, { color: theme.black.third }]} numberOfLines={1}>
                            #{post.post_number}
                        </Text>
                        {replyButton}
                    </View>
                    {quote ? (
                        <HarborBubbleQuote
                            quote={quote}
                            own={bubble.quotingSelf}
                            onPress={onPressReply}
                        />
                    ) : null}
                    <View style={!separateFooter && s.bodyRow}>
                        <Pressable
                            onPress={pressBody}
                            accessibilityActions={menuActions
                                .filter(action => !action.attributes?.hidden && !action.attributes?.disabled)
                                .map(action => ({ name: action.id, label: action.title }))}
                            onAccessibilityAction={event => onMenuAction(event.nativeEvent.actionName)}
                            style={[s.body, isPostCollapsed && s.collapsed]}>
                            <View onLayout={onPostBodyLayout}>
                                <HarborPostContent
                                    cooked={quote?.cooked ?? post.cooked}
                                    contentWidth={contentWidth}
                                    imageUrls={imageUrls}
                                    onOpenImage={onOpenImage}
                                    onPressLink={onPressLink}
                                    postUrl={postUrl}
                                    compact
                                    highlightText={highlightText}
                                    onHighlightLayout={onHighlightLayout}
                                    forceInteractiveFallback={Boolean(postEvent)}>
                                    {postEvent ? (
                                        <HarborPostEventCard event={postEvent} postUrl={postUrl} />
                                    ) : null}
                                </HarborPostContent>
                            </View>
                        </Pressable>
                        {separateFooter ? null : footer}
                    </View>
                    {postContentToggle}
                    {separateFooter ? footer : null}
                </BubbleMenu>
            </BubbleLine>
        </ReplySwipe>
    );
};

const stemLeft = bubbleGutter + bubbleAvatar / 2;
const stemWidth = scale(1.5);
const childSpacing = scale(5);

const s = StyleSheet.create({
    labelText: { ...uiStyle.defaultText, fontSize: scale(10), fontWeight: '500' },
    unavailable: {
        flexShrink: 1,
        alignItems: 'flex-start',
        paddingHorizontal: bubblePadding,
        paddingVertical: scale(4),
        borderRadius: scale(12),
    },
    line: {
        flexDirection: 'row',
        marginLeft: bubbleGutter,
        marginRight: bubbleOppositeGap,
        marginTop: scale(9),
        alignItems: 'flex-end',
    },
    unavailableLine: { marginLeft: bubbleIndent },
    childLine: {
        marginTop: 0,
        paddingTop: childSpacing,
        marginRight: bubbleChildGap,
    },
    outgoingLine: {
        marginLeft: bubbleOppositeGap,
        marginRight: bubbleGutter,
        justifyContent: 'flex-end',
    },
    threadLine: { marginLeft: stemLeft },
    branch: {
        alignSelf: 'stretch',
        width: bubbleIndent - stemLeft,
        paddingRight: scale(4),
    },
    ownBranch: { flexGrow: 1, width: bubbleOppositeGap - stemLeft },
    ownChildBranch: { width: bubbleChildIndent - stemLeft },
    stem: { flex: 1, marginTop: -childSpacing, borderLeftWidth: stemWidth },
    branchLine: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: bubbleChildAvatar / 2,
        height: stemWidth,
    },
    elbow: { borderLeftWidth: stemWidth },
    start: {
        marginTop: 'auto',
        height: bubbleAvatar / 2,
        borderTopWidth: stemWidth,
        borderTopLeftRadius: scale(9),
    },
    end: {
        flex: 1,
        marginTop: -childSpacing,
        marginBottom: bubbleChildAvatar / 2,
        borderBottomWidth: stemWidth,
        borderBottomLeftRadius: scale(9),
    },
    bubbleSlot: { flexShrink: 1 },
    header: { flexDirection: 'row', alignItems: 'center', gap: scale(4), marginBottom: scale(1) },
    nameLink: { flexShrink: 1, minWidth: 0 },
    name: { ...uiStyle.defaultText, flexShrink: 1, fontSize: scale(12), fontWeight: '600' },
    meta: { ...uiStyle.defaultText, fontSize: scale(10) },
    op: { ...uiStyle.defaultText, fontSize: scale(9), paddingHorizontal: scale(4), borderRadius: scale(4) },
    floor: { marginLeft: 'auto' },
    avatarLink: { marginRight: bubbleAvatarGap },
    avatar: { width: bubbleAvatar, height: bubbleAvatar, borderRadius: bubbleAvatar / 2 },
    childAvatar: { width: bubbleChildAvatar, height: bubbleChildAvatar, borderRadius: bubbleChildAvatar / 2 },
    previewAvatar: { width: scale(18), height: scale(18), borderRadius: scale(9), borderWidth: scale(1) },
    overlap: { marginLeft: -scale(9) },
    icon: { minWidth: scale(18), minHeight: scale(16), alignItems: 'center', justifyContent: 'center' },
    bodyRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: scale(5) },
    body: { maxWidth: '100%' },
    inlineMeta: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto', gap: scale(3) },
    footer: { flexDirection: 'row', alignItems: 'center', marginTop: scale(3), gap: scale(6) },
    time: { marginLeft: 'auto', flexShrink: 1 },
    collapsed: { maxHeight: scale(132), overflow: 'hidden' },
    toggle: {
        flexShrink: 1,
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: scale(22),
        gap: scale(3),
    },
    toggleText: { ...uiStyle.defaultText, fontWeight: '600', fontSize: scale(11), flexShrink: 1 },
    swipeHint: {
        position: 'absolute',
        top: scale(10),
        right: bubbleGutter,
        width: scale(29),
        height: scale(29),
        borderRadius: scale(15),
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default HarborReplyBubble;

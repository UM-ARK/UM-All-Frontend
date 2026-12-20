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
import HarborBubbleActionMenu, { useBubbleMenuHold } from './HarborBubbleActionMenu';
import HarborBubbleQuote, { getBubbleAuthorColor } from './HarborBubbleQuote';
import {
    bubbleAvatar,
    bubbleAvatarGap,
    bubbleChildAvatar,
    bubbleGutter,
    bubbleIndent,
    bubbleOwnPadding,
    bubblePadding,
    bubbleThreadGutter,
} from './harborBubbleLayout';
import { getBubbleQuote } from './harborBubbleQuotes';
import HarborPostContent from './HarborPostContent';
import HarborPostEventCard from './HarborPostEventCard';
import { isHarborPostDeleted, NESTED_REPLY_BATCH_SIZE } from './harborTopicModels';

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

const BubbleMenu = ({ children, itemKey, style, fullWidth, actions, onAction, onOpen, onClose }) => {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const pendingAction = useRef(null);
    const { lift, slot, hold, pressScale, finger } = useBubbleMenuHold();
    return (
        <GestureDetector gesture={hold}>
            <Animated.View ref={slot} collapsable={false} style={[s.bubbleSlot, fullWidth && s.fullWidth]}>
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
                    <View style={style}>{children}</View>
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
                trigger();
                onToggle(root, collapse);
            }}
            style={[s.toggle, { borderTopColor: theme.disabled }]}>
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
            <Text style={[s.toggleText, { color: theme.themeColor }]}>
                {more
                    ? t('再展開 {{count}} 則回覆', {
                        count: Math.min(count - visible, NESTED_REPLY_BATCH_SIZE),
                    })
                    : t('{{count}} 則回覆', { count })}
            </Text>
            {pending ? (
                <ActivityIndicator size="small" color={theme.themeColor} />
            ) : (
                <>
                    {!more ? (
                        <Text style={[s.fold, { color: theme.themeColor }]}>
                            {collapse ? t('收起') : t('展開')}
                        </Text>
                    ) : null}
                    <PhosphorFeatureIcon
                        name={collapse ? 'caret-up' : 'caret-down'}
                        size={scale(12)}
                        color={theme.themeColor}
                        weight="regular"
                    />
                </>
            )}
        </ScalePressable>
    );
};

export const HarborBubbleLabel = ({ children, backgroundColor }) => {
    const { theme } = useTheme();
    return (
        <View style={[s.label, { backgroundColor: backgroundColor ?? (theme.isLight ? theme.accentForeground + '80' : theme.trueBlack + '99') }]}>
            <Text style={[s.labelText, { color: theme.trueWhite }]}>{children}</Text>
        </View>
    );
};

export const HarborUnavailableBubble = ({ bubble, label, onToggle }) => {
    const { theme } = useTheme();
    const { nested, continues, toggle, more } = bubble;
    if (!nested && !toggle) {
        return <HarborBubbleLabel>{label}</HarborBubbleLabel>;
    }
    return (
        <View style={[
            s.unavailable,
            bubble.outgoing && s.outgoingCorner,
            nested && s.child,
            continues && s.joined,
            !bubble.outgoing && s.threadInset,
            { backgroundColor: bubble.outgoing ? theme.harborOutgoingBubble : theme.white },
        ]}>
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
    );
};

const HarborReplyBubble = ({
    post, bubble, avatarUrl, displayName, staffAvatarBadge, authorAccessibilityLabel,
    onPressAuthor, postUrl, postEvent, contentWidth, imageUrls, onOpenImage,
    onPressLink, onPostBodyLayout, onPressReply, onToggleNestedReplies,
    isPostCollapsed, postContentToggle, likeButton, onDoubleTap, onReply, canReply,
    onMore, menuActions, onMenuAction, time, highlightText, onHighlightLayout,
}) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const { nested, continues, toggle, more, parent, topicId, own, outgoing } = bubble;
    const quote = useMemo(
        () => getBubbleQuote(post, parent, topicId),
        [parent, post, topicId],
    );
    const tap = useRef(null);
    const menuOpen = useRef(false);
    useEffect(() => () => {
        clearTimeout(tap.current);
        tap.current = null;
    }, [post.id]);

    const pressBody = () => {
        if (menuOpen.current) {
            return;
        }
        if (tap.current) {
            clearTimeout(tap.current);
            tap.current = null;
            onDoubleTap();
            return;
        }
        tap.current = setTimeout(() => {
            tap.current = null;
            if (canReply) {
                onReply();
            }
        }, 230);
    };
    const author = !nested && own ? null : (
        <ScalePressable
            accessibilityRole="link"
            accessibilityLabel={authorAccessibilityLabel}
            disabled={!post.username}
            onPress={() => {
                trigger();
                onPressAuthor(post.username);
            }}
            style={s.avatarLink}>
            <Image
                recyclingKey={String(post.id)}
                source={{ uri: avatarUrl }}
                style={[
                    nested ? s.smallAvatar : s.avatar,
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
    const ownBackground = theme.harborOutgoingBubble;
    const moreButton = (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={t('更多')}
            hitSlop={scale(4)}
            onPress={onMore}
            style={s.icon}>
            <PhosphorFeatureIcon
                name="dots-three"
                size={scale(16)}
                color={theme.black.third}
                weight="bold"
            />
        </ScalePressable>
    );
    const replyButton = canReply ? (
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

    return (
        <ReplySwipe canReply={canReply} onReply={onReply}>
            <View style={[
                s.line,
                nested && s.childLine,
                !nested && outgoing && s.outgoingLine,
                !outgoing && (nested || continues || toggle) && s.threadInset,
            ]}>
                {nested ? null : author}
                <BubbleMenu
                    itemKey={post.id}
                    actions={menuActions}
                    onAction={onMenuAction}
                    fullWidth={nested || continues || toggle}
                    onOpen={() => {
                        menuOpen.current = true;
                        clearTimeout(tap.current);
                        tap.current = null;
                        trigger('context');
                    }}
                    onClose={() => { menuOpen.current = false; }}
                    style={[
                        s.bubble,
                        outgoing && s.outgoingCorner,
                        nested && s.child,
                        continues && s.joined,
                        { backgroundColor: outgoing ? ownBackground : theme.white },
                    ]}>
                    <View style={s.inner}>
                        {nested ? (
                            <View style={s.rail}>
                                {author}
                                {continues ? (
                                    <View style={[s.connector, { backgroundColor: theme.tonal.primary50 }]} />
                                ) : null}
                            </View>
                        ) : null}
                        <View style={[
                            s.main,
                            nested && own && [s.ownReply, { backgroundColor: ownBackground }],
                        ]}>
                            <View style={s.header}>
                                <ScalePressable
                                    accessibilityRole="link"
                                    accessibilityLabel={authorAccessibilityLabel}
                                    disabled={!post.username}
                                    onPress={() => {
                                        trigger();
                                        onPressAuthor(post.username);
                                    }}
                                    style={s.nameLink}>
                                    <Text style={[s.name, { color }]} numberOfLines={1}>
                                        {own ? t('我') : displayName}
                                    </Text>
                                </ScalePressable>
                                {bubble.op ? (
                                    <Text style={[s.op, { backgroundColor: theme.tonal.primary15, color: theme.themeColor }]}>
                                        {t('樓主')}
                                    </Text>
                                ) : null}
                                <View style={s.spacer} />
                                <Text style={[s.meta, { color: theme.black.third }]} numberOfLines={1}>
                                    {nested ? time + ' · ' : ''}#{post.post_number}
                                </Text>
                                {nested ? replyButton : null}
                                {nested && !canReply ? moreButton : null}
                            </View>
                            {quote ? (
                                <HarborBubbleQuote
                                    quote={quote}
                                    own={bubble.quotingSelf}
                                    onPress={onPressReply}
                                />
                            ) : null}
                            <View style={nested && s.childBody}>
                                <Pressable
                                    onPress={pressBody}
                                    accessibilityRole={canReply ? 'button' : undefined}
                                    accessibilityLabel={canReply ? t('回覆') : undefined}
                                    style={[nested && s.spacer, isPostCollapsed && s.collapsed]}>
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
                                {nested ? likeButton : null}
                            </View>
                            {postContentToggle}
                            {!nested ? (
                                <View style={s.bottom}>
                                    {likeButton}
                                    <View style={s.spacer} />
                                    <Text style={[s.meta, { color: theme.black.third }]}>{time}</Text>
                                    {moreButton}
                                </View>
                            ) : null}
                        </View>
                    </View>
                    {toggle || more ? (
                        <ThreadToggle
                            root={toggle || more}
                            more={Boolean(more)}
                            pending={bubble.loading}
                            onToggle={onToggleNestedReplies}
                        />
                    ) : null}
                </BubbleMenu>
            </View>
        </ReplySwipe>
    );
};

const s = StyleSheet.create({
    label: {
        alignSelf: 'center',
        marginVertical: scale(4),
        paddingHorizontal: scale(10),
        paddingVertical: scale(3),
        borderRadius: scale(12),
    },
    labelText: { ...uiStyle.defaultText, fontSize: scale(10), fontWeight: '500' },
    unavailable: {
        marginLeft: bubbleIndent,
        marginRight: bubbleGutter,
        paddingHorizontal: bubblePadding,
        paddingVertical: scale(6),
        borderRadius: scale(15),
    },
    line: {
        flexDirection: 'row',
        marginHorizontal: bubbleGutter,
        marginTop: scale(6),
        columnGap: bubbleAvatarGap,
        alignItems: 'flex-start',
    },
    childLine: { marginLeft: bubbleIndent, marginTop: 0 },
    outgoingLine: { marginLeft: bubbleIndent, justifyContent: 'flex-end' },
    outgoingCorner: { borderBottomLeftRadius: scale(15), borderBottomRightRadius: scale(5) },
    threadInset: { marginRight: bubbleThreadGutter },
    ownReply: {
        paddingHorizontal: bubbleOwnPadding,
        paddingVertical: scale(3),
        borderRadius: scale(6),
    },
    bubbleSlot: {
        minWidth: '50%',
        flexShrink: 1,
    },
    bubble: {
        paddingHorizontal: bubblePadding,
        paddingVertical: scale(6),
        borderRadius: scale(15),
        borderBottomLeftRadius: scale(5),
    },
    child: {
        borderTopLeftRadius: 0,
        borderTopRightRadius: 0,
        paddingTop: scale(5),
    },
    joined: {
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        paddingBottom: scale(2),
    },
    fullWidth: { flex: 1, minWidth: 0 },
    inner: { flexDirection: 'row', columnGap: bubbleAvatarGap },
    main: { minWidth: 0, flexShrink: 1, flexGrow: 1 },
    header: { flexDirection: 'row', alignItems: 'center', gap: scale(4), marginBottom: scale(2) },
    nameLink: { flexShrink: 1, minWidth: 0 },
    name: { ...uiStyle.defaultText, fontSize: scale(12), fontWeight: '600' },
    meta: { ...uiStyle.defaultText, fontSize: scale(10) },
    op: { ...uiStyle.defaultText, fontSize: scale(9), paddingHorizontal: scale(4), borderRadius: scale(4) },
    spacer: { flex: 1 },
    avatar: { width: bubbleAvatar, height: bubbleAvatar, borderRadius: bubbleAvatar / 2 },
    smallAvatar: { width: bubbleChildAvatar, height: bubbleChildAvatar, borderRadius: bubbleChildAvatar / 2 },
    previewAvatar: { width: scale(18), height: scale(18), borderRadius: scale(9), borderWidth: scale(1) },
    overlap: { marginLeft: -scale(9) },
    avatarLink: { marginTop: scale(2) },
    rail: { alignItems: 'center' },
    connector: { flex: 1, width: scale(1), marginTop: scale(4) },
    icon: { minWidth: scale(18), minHeight: scale(19), alignItems: 'center', justifyContent: 'center' },
    bottom: { flexDirection: 'row', alignItems: 'center', marginTop: scale(2), columnGap: scale(5) },
    childBody: { flexDirection: 'row', alignItems: 'flex-end', columnGap: scale(4) },
    collapsed: { maxHeight: scale(132), overflow: 'hidden' },
    toggle: {
        marginTop: scale(5),
        borderTopWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: scale(28),
        gap: scale(4),
    },
    toggleText: { ...uiStyle.defaultText, fontWeight: '600', fontSize: scale(11), flex: 1 },
    fold: { ...uiStyle.defaultText, fontSize: scale(11) },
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

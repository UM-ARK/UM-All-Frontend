import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import Ionicons from '@react-native-vector-icons/ionicons';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { scale, verticalScale } from 'react-native-size-matters';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import Text from '../../../../components/AppText';
import ActionSheet, { ScrollView } from '../../../../components/ControlledActionSheet';
import IconMotion from '../../../../components/IconMotion';
import ScalePressable from '../../../../components/ScalePressable';
import SheetActionButton from '../../../../components/SheetActionButton';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { trigger } from '../../../../utils/trigger';
import HarborProfileAvatar, { AVATAR_SIZE } from './HarborProfileAvatar';
import { ProfileAvatarTarget, profileAvatarLayout, useProfileTargetStyle } from './HarborAvatarTransition';

const arrive = {
    from: { transform: [{ translateX: 42 }, { translateY: 4 }, { rotate: '9deg' }] },
    '38%': { transform: [{ translateX: 16 }, { translateY: -3 }, { rotate: '-6deg' }] },
    '72%': { transform: [{ translateX: 4 }, { translateY: 1 }, { rotate: '3deg' }] },
    to: { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
};
const hoist = {
    from: { opacity: 0, transform: [{ translateY: 10 }, { scaleY: 0.45 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }, { scaleY: 1 }] },
};
const fly = {
    from: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] },
    to: { opacity: 0, transform: [{ translateX: 20 }, { translateY: -18 }] },
};
const swing = {
    from: { transform: [{ rotate: '-18deg' }] },
    '40%': { transform: [{ rotate: '12deg' }] },
    '70%': { transform: [{ rotate: '-5deg' }] },
    to: { transform: [{ rotate: '0deg' }] },
};

export function ProfileMedal({ active, index, children }) {
    return active && index < 5 ? (
        <IconMotion frames={swing} duration={520} delay={index * 45}>{children}</IconMotion>
    ) : children;
}

function Sailboat({ size, raise = false }) {
    const { theme } = useTheme();
    const sails = (
        <Svg width={size} height={size} viewBox="0 0 64 64">
            <Path fill={raise ? theme.sheetAction : theme.trueWhite} d="M33 9 3 48h30Z" />
            <Path fill={raise ? theme.themeColor : theme.sheetAction} d="M36 16v32h24Z" />
            {!raise ? <Path fill={theme.sand} d="M33 9V0L17 5Z" /> : null}
        </Svg>
    );
    return (
        <View style={{ width: size, height: size }}>
            {raise ? <IconMotion frames={hoist} delay={170} duration={360}>{sails}</IconMotion> : sails}
            {raise ? (
                <IconMotion frames={hoist} delay={420} duration={260} style={StyleSheet.absoluteFill}>
                    <Svg width={size} height={size} viewBox="0 0 64 64">
                        <Path fill={theme.sand} d="M33 9V0L17 5Z" />
                    </Svg>
                </IconMotion>
            ) : null}
            <Svg style={StyleSheet.absoluteFill} width={size} height={size} viewBox="0 0 64 64">
                <Path fill={theme.accentForeground} d="M0 51h64L54 62H11Z" />
            </Svg>
        </View>
    );
}

function HarborCoast() {
    const { theme } = useTheme();
    const { sky, shallow } = theme.serviceCoast.day;
    return (
        <View pointerEvents="none" style={styles.coast}>
            <Svg width="100%" height="100%" viewBox="0 0 400 150" preserveAspectRatio="none">
                <Defs>
                    <LinearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%">
                        <Stop offset="0%" stopColor={shallow} />
                        <Stop offset="100%" stopColor={theme.white} />
                    </LinearGradient>
                </Defs>
                <Rect width="400" height="150" fill="url(#sky)" />
                <Path fill={theme.trueWhite} opacity={theme.isLight ? 0.65 : 0.1}
                    d="M-4 74q12-20 29-12c8-25 43-21 48 1q18-2 20 11zM283 32q6-10 17-8c5-18 29-15 33-2q13-2 19 10z" />
                <Path d="M99 46q6-1 10 5 2-8 9-9m-49-8q4 0 8 4 2-5 7-6m191 24q5-1 9 4 3-7 8-7"
                    stroke={theme.themeColorLight} strokeWidth="2" fill="none" strokeLinecap="round" />
                <Path fill={sky} opacity={0.68} d="M0 90C100 64 161 132 275 99Q358 75 400 83V150H0Z" />
                <Path fill={theme.themeColor} opacity={0.36} d="M0 93Q90 124 206 96T400 105V150H0Z" />
            </Svg>
            <IconMotion style={styles.ship} frames={arrive} duration={1100} delay={80}>
                <Sailboat size={scale(52)} />
            </IconMotion>
            <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 400 150" preserveAspectRatio="none">
                <Path fill={shallow} d="M0 109Q103 77 209 103T400 98V150H0Z" />
                <Path fill={theme.white} d="M0 109Q96 145 211 119T400 117V150H0Z" />
            </Svg>
        </View>
    );
}

const crewNames = ['新旅客', '見習水手', '正式船員', '舵手', '領航員'];
const crewDescriptions = [
    '歡迎登上方舟！先看看大家在聊甚麼。達到 LV 1 或已認證為 UMer，就可以發起 Chat。',
    '你已經開始熟悉 Harbor 了。現在可以發起 Chat，跟其他船員打個招呼。',
    '你已經是方舟的一分子了。謝謝你在 Harbor 分享話題，回應同學。',
    '謝謝你一直參與討論，幫助新船員在 Harbor 找到方向。',
    '你已到達最高等級。謝謝你帶領新船員認識 Harbor，讓大家在這裏互相幫忙。',
];

export function ProfileLevel({ level, own = true, inline = false }) {
    const { theme } = useTheme();
    const { t } = useTranslation('my');
    const reduced = useAppReducedMotion();
    const sheet = React.useRef(null);
    const rank = Number(level);
    const title = crewNames[rank]
        ? `LV ${rank} · ${t(crewNames[rank])}`
        : t('Harbor 等級 · LV {{level}}', { level });
    const next = crewNames[rank + 1];
    const foreground = inline ? theme.black.second : theme.trueWhite;

    return (
        <>
            <ScalePressable
                accessibilityLabel={title}
                accessibilityRole="button"
                hitSlop={8}
                style={[styles.level, !inline && styles.levelPill, !inline && { backgroundColor: theme.sheetAction }]}
                onPress={() => { trigger(); sheet.current?.show(); }}>
                <Svg width={scale(12)} height={scale(12)} viewBox="0 0 24 24">
                    <Path fill={foreground} d="M12 2 2 16h10Zm2 3v11h8ZM1 18h22l-4 4H5Z" />
                </Svg>
                <Text style={[inline ? styles.inlineLevelText : styles.levelText, { color: foreground }]}>LV {level}</Text>
            </ScalePressable>
            <ActionSheet
                ref={sheet}
                gestureEnabled
                animated={!reduced}
                useBottomSafeAreaPadding
                containerStyle={{ backgroundColor: theme.white }}>
                <ScrollView contentContainerStyle={styles.sheet}>
                    <View style={[styles.emblem, { backgroundColor: theme.serviceCoast.day.shallow }]}>
                        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
                            <Path fill={theme.trueWhite} opacity={theme.isLight ? 0.75 : 0.16}
                                d="M-3 41q8-8 14-5c4-14 19-11 21 0q8-1 10 5ZM64 29q5-8 10-6 7-13 16 0 6 0 8 6Z" />
                            <Path fill={theme.serviceCoast.day.sky} d="M0 73Q16 61 51 69T100 64V100H0Z" />
                        </Svg>
                        <Sailboat size={scale(58)} raise />
                        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
                            <Path fill={theme.themeColor} d="M0 80Q21 72 52 78T100 75V100H0Z" />
                            <Path fill={theme.serviceCoast.day.shallow} d="M0 86Q27 93 51 86T100 85V100H0Z" />
                        </Svg>
                    </View>
                    <Text style={[styles.name, { color: theme.black.main }]}>{title}</Text>
                    <Text style={[styles.explanation, { color: theme.black.second }]}>
                        {own && crewDescriptions[rank]
                            ? t(crewDescriptions[rank])
                            : t('Harbor 會按閱讀和參與討論的情況調整論壇等級。達到 LV 1 或已認證為 UMer，就可以發起 Chat。')}
                    </Text>
                    {next ? (
                        <View style={[styles.next, { backgroundColor: theme.tonal.primary15 }]}>
                            <Ionicons name="compass-outline" size={scale(20)} color={theme.accentForeground} />
                            <Text style={[styles.nextLabel, { color: theme.accentForeground }]}>{t('下一站')}</Text>
                            <Text style={[styles.nextRank, { color: theme.accentForeground }]}>
                                LV {rank + 1} · {t(next)}
                            </Text>
                        </View>
                    ) : null}
                    <SheetActionButton label={t('知道了')} onPress={() => sheet.current?.hide()} />
                </ScrollView>
            </ActionSheet>
        </>
    );
}

export function ProfileHeaderTitle({ scrollY, source, name, miniFrame }) {
    const { theme } = useTheme();
    const motion = useProfileTargetStyle(true);
    const anchor = React.useRef(null);
    const measureMini = () => {
        anchor.current?.measureInWindow((x, y, size, height) => {
            if (size && height) {
                miniFrame.set({ x: x + size / 2, y: y + height / 2, size });
            }
        });
    };
    const appear = useAnimatedStyle(() => ({
        opacity: profileAvatarLayout(scrollY.get(), AVATAR_SIZE).titleOpacity,
    }));
    return (
        <Animated.View style={[styles.title, appear]} pointerEvents="none">
            <View ref={anchor} collapsable={false} onLayout={measureMini}>
                <Animated.View style={motion}>
                    <Image source={source} style={styles.mini} />
                </Animated.View>
            </View>
            <Text numberOfLines={1} style={[styles.titleText, { color: theme.black.main }]}>{name}</Text>
        </Animated.View>
    );
}

function ChatAction({ busy, restricted, onPress }) {
    const { theme } = useTheme();
    const { t } = useTranslation('my');
    const reduced = useAppReducedMotion();
    const color = restricted ? theme.accentForeground : theme.trueWhite;
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityState={{ busy }}
            disabled={busy}
            onPress={onPress}
            style={[styles.chat, { backgroundColor: restricted ? theme.tonal.primary15 : theme.sheetAction }]}>
            <View>
                {busy ? <ActivityIndicator size="small" color={color} /> : null}
                {busy && reduced ? null : (
                    <Animated.View style={busy && {
                        position: 'absolute',
                        animationName: fly,
                        animationDuration: 220,
                        animationFillMode: 'forwards',
                    }}>
                        <Ionicons name={restricted ? 'information-circle-outline' : 'paper-plane'} size={scale(16)} color={color} />
                    </Animated.View>
                )}
            </View>
            <Text style={[styles.chatText, { color }]}>
                {busy ? t('正在開啟…') : restricted ? t('為何無法開始 Chat？') : t('開始 Chat')}
            </Text>
        </ScalePressable>
    );
}

export default function HarborProfileHeader({
    user, username, source, avatarOrigin, miniFrame, isOwnProfile, scrollY, summaryVisible, badgesVisible,
    onTopics, onBadges, onChat, openingChat, chatRestriction,
}) {
    const { theme } = useTheme();
    const { t } = useTranslation('my');
    const umer = user?.isUMer || user?.groups?.some(group =>
        String(group).replace(/[^a-zA-Z0-9]/g, '').toLowerCase() === 'umer',
    );
    const role = user?.role;
    const showRole = role && role !== user?.profile?.workStatus &&
        !/^(?:trust[ _-]?level|信任等級|TL|LV)[ _-]*\d+$/i.test(role) &&
        !(umer && (role === 'Harbor 會員' || role === 'UMer'));
    const accent = theme.isLight ? theme.sheetAction : theme.accentForeground;
    const avatar = <HarborProfileAvatar source={source} scrollY={scrollY} />;
    const stats = [
        { key: 'topicsCreated', label: t('話題'), onPress: onTopics },
        { key: 'likesReceived', label: t('收到的讚') },
        { key: 'badges', label: t('徽章'), onPress: badgesVisible ? onBadges : null },
    ];

    return (
        <View style={[styles.hero, { backgroundColor: theme.white }]}>
            <HarborCoast />
            {avatarOrigin ? (
                <ProfileAvatarTarget origin={avatarOrigin} scrollY={scrollY} miniFrame={miniFrame}>
                    {avatar}
                </ProfileAvatarTarget>
            ) : avatar}
            <View style={styles.nameRow}>
                <Text numberOfLines={1} style={[styles.name, { color: theme.black.main }]}>
                    {user?.displayName || username}
                </Text>
                <ProfileLevel level={user?.trustLevel ?? 0} own={isOwnProfile} />
            </View>
            <Text numberOfLines={1} style={[styles.handle, { color: theme.black.third }]}>@{username}</Text>
            {umer || showRole ? (
                <View style={styles.identity}>
                    {umer ? <Ionicons name="school" size={scale(16)} color={accent} /> : null}
                    <Text style={[styles.role, { color: accent }]}>
                        {[umer && 'UMer', showRole && t(role)].filter(Boolean).join('  ·  ')}
                    </Text>
                </View>
            ) : null}
            {summaryVisible ? (
                <View style={styles.stats}>
                    {stats.map(({ key, label, onPress }, index) => {
                        const metric = user?.contributions?.find(item => item.key === key);
                        const value = key === 'badges' && !badgesVisible ? '—' : metric?.value ?? '—';
                        const Cell = onPress ? ScalePressable : View;
                        return (
                            <Cell
                                key={key}
                                accessibilityRole={onPress ? 'button' : 'text'}
                                accessibilityLabel={value + ' ' + label}
                                onPress={onPress}
                                style={[styles.cell, index > 0 && {
                                    borderLeftWidth: StyleSheet.hairlineWidth,
                                    borderLeftColor: theme.featuresScreen.divider,
                                }]}>
                                <Text style={[styles.count, { color: theme.black.main }]}>{value}</Text>
                                <Text style={[styles.caption, { color: theme.black.third }]}>{label}</Text>
                            </Cell>
                        );
                    })}
                </View>
            ) : (
                <Text style={[styles.explanation, { color: theme.black.third }]}>
                    {t('這位用戶的統計目前不可見。')}
                </Text>
            )}
            {onChat ? <ChatAction onPress={onChat} busy={openingChat} restricted={chatRestriction} /> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    hero: {
        marginHorizontal: scale(-14),
        paddingHorizontal: scale(14),
        paddingTop: scale(14),
        paddingBottom: scale(9),
        alignItems: 'center',
    },
    coast: { position: 'absolute', top: 0, left: 0, right: 0, height: scale(132), overflow: 'hidden' },
    ship: { position: 'absolute', right: '10%', top: scale(43) },
    title: { flexDirection: 'row', alignItems: 'center', gap: scale(7), maxWidth: scale(180) },
    mini: { width: scale(28), height: scale(28), borderRadius: scale(14) },
    titleText: { ...uiStyle.defaultText, fontSize: scale(14), fontWeight: '650', flexShrink: 1 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: scale(8), marginTop: scale(11) },
    name: { ...uiStyle.defaultText, fontSize: scale(21), fontWeight: '750', flexShrink: 1, textAlign: 'center' },
    level: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(3),
        paddingVertical: scale(3),
    },
    levelPill: {
        borderRadius: scale(18),
        paddingHorizontal: scale(7),
    },
    inlineLevelText: { ...uiStyle.defaultText, fontSize: scale(10), fontWeight: '600' },
    levelText: { ...uiStyle.defaultText, fontSize: scale(11), fontWeight: '750' },
    handle: { ...uiStyle.defaultText, fontSize: scale(13), marginTop: scale(3) },
    identity: { flexDirection: 'row', alignItems: 'center', gap: scale(5), marginTop: scale(7) },
    role: { ...uiStyle.defaultText, fontSize: scale(12), fontWeight: '600', flexShrink: 1 },
    stats: { flexDirection: 'row', marginTop: scale(18) },
    cell: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
    count: { ...uiStyle.defaultText, fontSize: scale(18), fontWeight: '680' },
    caption: { ...uiStyle.defaultText, fontSize: scale(11.5), marginTop: scale(2), textAlign: 'center' },
    chat: {
        marginTop: verticalScale(12),
        borderRadius: scale(32),
        minHeight: 44,
        paddingHorizontal: scale(28),
        paddingVertical: scale(9),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        overflow: 'hidden',
    },
    chatText: { ...uiStyle.defaultText, fontSize: scale(13), fontWeight: '650', flexShrink: 1 },
    sheet: { padding: scale(20), gap: scale(12) },
    emblem: {
        width: scale(94),
        height: scale(94),
        borderRadius: scale(47),
        overflow: 'hidden',
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
    },
    next: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        padding: scale(13),
        borderRadius: scale(14),
    },
    nextLabel: { ...uiStyle.defaultText, fontSize: scale(13), flex: 1 },
    nextRank: { ...uiStyle.defaultText, fontSize: scale(13), fontWeight: '650', flexShrink: 1 },
    explanation: { ...uiStyle.defaultText, fontSize: scale(13), lineHeight: scale(21), textAlign: 'center', marginVertical: scale(8) },
});

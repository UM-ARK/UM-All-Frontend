import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import { useTheme } from '../../../../components/ThemeContext';
import HarborBubbleBackground from './HarborBubbleBackground';
import {
    bubbleAvatar,
    bubbleAvatarGap,
    bubbleChildAvatar,
    bubbleGutter,
    bubblePadding,
} from './harborBubbleLayout';
import styles from './styles';

const Block = ({ color, style }) => (
    <View style={[s.block, { backgroundColor: color }, style]} />
);

const Reply = ({ theme, nested = false }) => {
    const { tonal, white, disabled } = theme;
    return (
        <View style={s.reply}>
            <Block color={white} style={s.avatar} />
            <View style={[s.bubble, nested ? s.wide : s.short, { backgroundColor: white }]}>
                <Block color={tonal.primary30} style={s.name} />
                <Block color={tonal.primary15} style={s.line} />
                <Block color={tonal.primary15} style={s.time} />
                {nested ? (
                    <View style={[s.child, { borderTopColor: disabled }]}>
                        <Block color={tonal.primary30} style={s.smallAvatar} />
                        <View style={s.body}>
                            <Block color={tonal.primary30} style={s.name} />
                            <Block color={tonal.primary15} style={s.quote} />
                            <Block color={tonal.primary15} style={s.lastLine} />
                        </View>
                    </View>
                ) : null}
            </View>
        </View>
    );
};

const HarborBubbleSkeleton = ({ topInset, title }) => {
    const { theme } = useTheme();
    const { bottom } = useSafeAreaInsets();
    const { white, tonal, black } = theme;

    return (
        <View
            pointerEvents="none"
            accessibilityState={{ busy: true }}
            style={[styles.page, { paddingTop: topInset }]}>
            <HarborBubbleBackground />
            <View style={styles.skeletonContent}>
                <View style={[s.bubble, s.first, { backgroundColor: white }]}>
                    <View style={s.header}>
                        <Block color={tonal.primary30} style={s.avatar} />
                        <Block color={tonal.primary15} style={s.name} />
                    </View>
                    {title ? (
                        <Text numberOfLines={2} style={[styles.firstPostTitle, { color: black.main }]}>
                            {title}
                        </Text>
                    ) : (
                        <Block color={tonal.primary30} style={s.title} />
                    )}
                    <Block color={tonal.primary15} style={s.line} />
                    <Block color={tonal.primary15} style={s.line} />
                    <Block color={tonal.primary15} style={s.lastLine} />
                    <View style={s.actions}>
                        <Block color={tonal.primary15} style={s.action} />
                        <Block color={tonal.primary15} style={s.action} />
                    </View>
                </View>
                <Reply theme={theme} nested />
                <Reply theme={theme} />
            </View>
            <View style={[s.bar, { paddingBottom: Math.max(bottom, scale(9)) }]}>
                <Block color={white} style={s.button} />
                <Block color={white} style={[s.button, s.body]} />
                <Block color={white} style={s.button} />
            </View>
        </View>
    );
};

const s = StyleSheet.create({
    block: { height: scale(10), borderRadius: scale(5) },
    header: { flexDirection: 'row', alignItems: 'center', gap: scale(8) },
    avatar: { width: bubbleAvatar, height: bubbleAvatar, borderRadius: bubbleAvatar / 2 },
    smallAvatar: { width: bubbleChildAvatar, height: bubbleChildAvatar, borderRadius: bubbleChildAvatar / 2 },
    name: { width: '34%' },
    title: { width: '82%', height: scale(16), marginTop: scale(9) },
    line: { width: '94%', marginTop: scale(9) },
    lastLine: { width: '62%', marginTop: scale(8) },
    time: { width: scale(40), height: scale(7), marginTop: scale(10), alignSelf: 'flex-end' },
    actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: scale(15) },
    action: { width: scale(42), height: scale(20), borderRadius: scale(10) },
    bubble: { padding: bubblePadding, borderRadius: scale(15), borderBottomLeftRadius: scale(5) },
    first: { marginHorizontal: scale(9), marginVertical: scale(5), borderRadius: scale(17), borderBottomLeftRadius: scale(5) },
    reply: { flexDirection: 'row', marginHorizontal: bubbleGutter, marginTop: scale(7), gap: bubbleAvatarGap },
    wide: { flex: 1 },
    short: { width: '56%' },
    child: {
        flexDirection: 'row',
        gap: bubbleAvatarGap,
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingTop: scale(12),
        marginTop: scale(9),
    },
    body: { flex: 1 },
    quote: { height: scale(33), marginTop: scale(8) },
    bar: { flexDirection: 'row', paddingHorizontal: bubbleGutter, paddingTop: scale(7), gap: scale(8) },
    button: { width: scale(37), height: scale(37), borderRadius: scale(19) },
});

export default HarborBubbleSkeleton;

import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import { useTheme } from '../../../../components/ThemeContext';
import Skeleton, { SkeletonBone } from '../../../../components/Skeleton';
import {
    bubbleAvatar,
    bubbleAvatarGap,
    bubbleGutter,
    bubbleOppositeGap,
    bubblePadding,
} from './harborBubbleLayout';
import styles from './styles';

const Block = ({ style }) => (
    <SkeletonBone style={[s.block, style]} />
);

const Reply = ({ white, wide }) => (
    <View style={s.reply}>
        <SkeletonBone style={s.avatar} />
        <View style={[s.bubble, wide ? s.wide : s.short, { backgroundColor: white }]}>
            <Block style={s.name} />
            <Block style={s.line} />
            {wide ? <Block style={s.lastLine} /> : null}
            <Block style={s.time} />
        </View>
    </View>
);

const HarborBubbleSkeleton = ({ topInset, title, replyCount }) => {
    const { theme } = useTheme();
    const { bottom } = useSafeAreaInsets();
    const { white, black } = theme;
    const replies = replyCount ?? 1;

    return (
        <Skeleton delay={0} style={[StyleSheet.absoluteFill, s.overlay, { paddingTop: topInset }]}>
            <View style={styles.skeletonContent}>
                <View style={[s.bubble, styles.firstPostCard, s.first, { backgroundColor: white }]}>
                    <View style={s.header}>
                        <Block style={styles.avatar} />
                        <Block style={s.name} />
                    </View>
                    {title ? (
                        <Text numberOfLines={2} style={[styles.firstPostTitle, { color: black.main }]}>
                            {title}
                        </Text>
                    ) : (
                        <Block style={s.title} />
                    )}
                    <Block style={s.line} />
                    <Block style={s.line} />
                    <Block style={s.lastLine} />
                    <View style={s.actions}>
                        <Block style={s.action} />
                        <Block style={s.action} />
                    </View>
                </View>
                {replies > 0 ? <Reply white={white} wide /> : null}
                {replies > 1 ? <Reply white={white} /> : null}
            </View>
            <View style={[s.bar, { paddingBottom: Math.max(bottom, scale(9)) }]}>
                <Block style={s.button} />
                <Block style={[s.button, s.body]} />
                <Block style={s.button} />
            </View>
        </Skeleton>
    );
};

const s = StyleSheet.create({
    overlay: { zIndex: 1, overflow: 'hidden' },
    block: { height: scale(10), borderRadius: scale(5) },
    header: { flexDirection: 'row', alignItems: 'center', gap: scale(8) },
    avatar: { width: bubbleAvatar, height: bubbleAvatar, borderRadius: bubbleAvatar / 2 },
    name: { width: '34%' },
    title: { width: '82%', height: scale(16), marginTop: scale(9) },
    line: { width: '94%', marginTop: scale(9) },
    lastLine: { width: '62%', marginTop: scale(8) },
    time: { width: scale(40), height: scale(7), marginTop: scale(10), alignSelf: 'flex-end' },
    actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: scale(15) },
    action: { width: scale(42), height: scale(20), borderRadius: scale(10) },
    bubble: { padding: bubblePadding, borderRadius: scale(15), borderBottomLeftRadius: scale(5) },
    first: { marginHorizontal: scale(9), marginVertical: scale(5), borderRadius: scale(17), borderBottomLeftRadius: scale(5) },
    reply: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        marginLeft: bubbleGutter,
        marginRight: bubbleOppositeGap,
        marginTop: scale(5),
        gap: bubbleAvatarGap,
    },
    wide: { flex: 1 },
    short: { width: '56%' },
    body: { flex: 1 },
    bar: { flexDirection: 'row', paddingHorizontal: bubbleGutter, paddingTop: scale(7), gap: scale(8) },
    button: { width: scale(37), height: scale(37), borderRadius: scale(19) },
});

export default HarborBubbleSkeleton;

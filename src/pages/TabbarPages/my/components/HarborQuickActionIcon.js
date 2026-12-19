import React from 'react';
import {StyleSheet, View} from 'react-native';
import Animated, {
    Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming,
} from 'react-native-reanimated';
import {scale} from 'react-native-size-matters';
import Svg, {Path} from 'react-native-svg';

import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';

const size = scale(24);

function MessageDot({progress, index, color}) {
    const style = useAnimatedStyle(() => {
        const t = progress.get() - index * 0.16;
        const jump = interpolate(t, [0, 0.2, 0.55], [0, 1, 0], 'clamp');
        return {transform: [{translateY: -jump * size * 0.14}]};
    });
    return (
        <Animated.View style={[styles.dot, {
            left: size * (72 + 44 * index) / 256,
            backgroundColor: color,
        }, style]} />
    );
}

function Draft({progress, color}) {
    const pencil = useAnimatedStyle(() => {
        const p = progress.get();
        return {
            transform: [
                {translateX: size * interpolate(p, [0, 0.15, 0.62, 1], [0, -0.11, 0.17, 0])},
                {translateY: size * interpolate(p, [0, 0.15, 0.62, 1], [0, 0.05, 0.05, 0])},
            ],
        };
    });
    const ink = useAnimatedStyle(() => ({
        opacity: interpolate(progress.get(), [0, 0.15, 0.62, 1], [0, 1, 1, 0]),
        transform: [{scaleX: interpolate(progress.get(), [0.15, 0.62], [0.01, 1], 'clamp')}],
    }));
    return (
        <View style={styles.box}>
            <Svg width={size} height={size} viewBox="0 0 256 256">
                <Path d="M128 40H48Q40 40 40 48V208Q40 216 48 216H208Q216 216 216 208V128"
                    fill="none" stroke={color} strokeWidth={16} strokeLinecap="round" />
            </Svg>
            <Animated.View style={[styles.ink, {backgroundColor: color}, ink]} />
            <Animated.View style={[StyleSheet.absoluteFill, pencil]}>
                <Svg width={size} height={size} viewBox="0 0 256 256">
                    <Path d="M96 160V128L168 56L200 88L128 160Z" fill={color} opacity={0.2} />
                    <Path d="M96 160V128L192 32L224 64L128 160ZM168 56L200 88"
                        fill="none" stroke={color} strokeWidth={16} strokeLinejoin="round" />
                </Svg>
            </Animated.View>
        </View>
    );
}

// 按下便播放，放手照常導覽。未讀角標留在圖標外，避免一起晃動。
const HarborQuickActionIcon = React.forwardRef(function HarborQuickActionIcon({name, color}, ref) {
    const reduced = useAppReducedMotion();
    const progress = useSharedValue(1);
    React.useImperativeHandle(ref, () => ({
        play() {
            if (reduced) return;
            progress.set(0);
            progress.set(withTiming(1, {
                duration: name === 'bell' ? 410 : 330,
                easing: Easing.linear,
            }));
        },
    }), [name, progress, reduced]);

    const motion = useAnimatedStyle(() => {
        const p = progress.get();
        if (name === 'bell') {
            const angle = interpolate(p, [0, 0.15, 0.36, 0.56, 0.76, 1], [0, 20, -15, 9, -4, 0]);
            return {transform: [{rotate: `${angle}deg`}]};
        }
        if (name === 'bookmark') {
            const y = interpolate(p, [0, 0.2, 0.54, 0.76, 1], [0, -0.18, 0.1, -0.04, 0]);
            return {transform: [{translateY: size * y}]};
        }
        return {transform: [{scale: interpolate(p, [0, 0.16, 0.42, 0.72, 1], [1, 0.88, 1.22, 0.96, 1])}]};
    });
    const fill = useAnimatedStyle(() => ({
        opacity: interpolate(progress.get(), [0, 0.25, 0.57, 1], [0, 1, 1, 0]),
    }));

    if (name === 'message-circle') {
        return (
            <View style={styles.box}>
                <Svg width={size} height={size} viewBox="0 0 256 256">
                    <Path d="M224 128a96 96 0 0 1-144 83L40 224l13-39A96 96 0 1 1 224 128Z"
                        fill={color} fillOpacity={0.2} stroke={color} strokeWidth={16} strokeLinejoin="round" />
                </Svg>
                {[0, 1, 2].map(index => (
                    <MessageDot key={index} index={index} progress={progress} color={color} />
                ))}
            </View>
        );
    }
    if (name === 'note') return <Draft progress={progress} color={color} />;

    return (
        <Animated.View style={[name === 'bell' && styles.bell, motion]}>
            <PhosphorFeatureIcon name={name} size={size} color={color} />
            {name !== 'bell' ? (
                <Animated.View style={[StyleSheet.absoluteFill, fill]}>
                    <PhosphorFeatureIcon name={name} size={size} color={color} weight="fill" />
                </Animated.View>
            ) : null}
        </Animated.View>
    );
});

const styles = StyleSheet.create({
    box: {width: size, height: size},
    bell: {transformOrigin: '50% 18%'},
    dot: {
        position: 'absolute',
        top: size * 116 / 256,
        width: size * 24 / 256,
        height: size * 24 / 256,
        borderRadius: size * 12 / 256,
    },
    ink: {
        position: 'absolute',
        left: size * 0.27,
        top: size * 0.67,
        width: size * 0.3,
        height: size * 0.06,
        borderRadius: size * 0.03,
        transformOrigin: 'left center',
    },
});

export default HarborQuickActionIcon;

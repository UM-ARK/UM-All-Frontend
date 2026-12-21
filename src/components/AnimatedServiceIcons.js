import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Bus } from 'phosphor-react-native/src/icons/Bus';
import { CalendarDots } from 'phosphor-react-native/src/icons/CalendarDots';
import { Hamburger } from 'phosphor-react-native/src/icons/Hamburger';
import Svg, { Circle, Line } from 'react-native-svg';

import IconMotion from './IconMotion';

// 用 Phosphor 原圖的 256 × 256 座標分層，保留原來的線條和雙色填充。
function IconSlice({ icon: Icon, size, color, start, end, frames, delay, hinge }) {
    const top = size * start / 256;
    return (
        <IconMotion
            frames={frames}
            delay={delay}
            duration={280}
            style={{
                position: 'absolute',
                overflow: 'hidden',
                top,
                width: size,
                height: size * (end - start) / 256,
                transformOrigin: hinge ? '50% 0%' : '50% 50%',
            }}>
            <View style={{ position: 'absolute', top: -top }}>
                <Icon size={size} color={color} weight="duotone" />
            </View>
        </IconMotion>
    );
}

const drop = distance => ({
    from: { opacity: 0, transform: [{ translateY: -distance }] },
    to: { opacity: 1, transform: [{ translateY: 0 }] },
});

function AnimatedBurger({ size, color }) {
    const slice = { icon: Hamburger, size, color };
    return (
        <View style={{ width: size, height: size }}>
            <IconSlice {...slice} start={144} end={256} frames={drop(size * 0.1)} delay={80} />
            <IconSlice {...slice} start={112} end={144} frames={drop(size * 0.2)} delay={145} />
            <IconSlice {...slice} start={0} end={112} frames={drop(size * 0.3)} delay={210} />
        </View>
    );
}

const turnPage = {
    from: { opacity: 0, transform: [{ perspective: 300 }, { rotateX: '-85deg' }] },
    to: { opacity: 1, transform: [{ perspective: 300 }, { rotateX: '0deg' }] },
};

export const AnimatedCalendarDots = React.memo(function AnimatedCalendarDots({ size, color }) {
    const slice = { icon: CalendarDots, size, color };
    return (
        <View style={{ width: size, height: size }}>
            <IconSlice {...slice} start={0} end={96} frames={drop(size * 0.1)} delay={70} />
            <IconSlice {...slice} start={96} end={256} frames={turnPage} delay={170} hinge />
        </View>
    );
});

const sweep = {
    from: { transform: [{ rotate: '-145deg' }] },
    to: { transform: [{ rotate: '0deg' }] },
};

function AnimatedClock({ size, color }) {
    // Phosphor 的時針、分針和外圈共用一條路徑，按原來的尺寸分開繪製。
    const hand = { x1: 128, y1: 128, stroke: color, strokeWidth: 16, strokeLinecap: 'round' };
    return (
        <View style={{ width: size, height: size }}>
            <Svg width={size} height={size} viewBox="0 0 256 256">
                <Circle cx={128} cy={128} r={96} fill={color} fillOpacity={0.2} stroke={color} strokeWidth={16} />
                <Line {...hand} x2={184} y2={128} />
            </Svg>
            <IconMotion style={StyleSheet.absoluteFill} frames={sweep} delay={130} duration={300}>
                <Svg width={size} height={size} viewBox="0 0 256 256">
                    <Line {...hand} x2={128} y2={72} />
                </Svg>
            </IconMotion>
        </View>
    );
}

const arrive = {
    from: { opacity: 0, transform: [{ translateX: '-30%' }, { scale: 0.9 }] },
    to: { opacity: 1, transform: [{ translateX: '0%' }, { scale: 1 }] },
};
const headlights = {
    from: { opacity: 0 },
    '40%': { opacity: 0.35 },
    to: { opacity: 0 },
};

function AnimatedBus({ size, color }) {
    return (
        <IconMotion frames={arrive} delay={90} duration={280}>
            <Bus size={size} color={color} weight="duotone" />
            <IconMotion style={[StyleSheet.absoluteFill, { opacity: 0 }]} frames={headlights} delay={300}>
                <Svg width={size} height={size} viewBox="0 0 256 256">
                    <Circle cx={92} cy={148} r={23} fill={color} />
                    <Circle cx={164} cy={148} r={23} fill={color} />
                </Svg>
            </IconMotion>
        </IconMotion>
    );
}

export const serviceIconAnimations = {
    burger: React.memo(AnimatedBurger),
    clock: React.memo(AnimatedClock),
    bus: React.memo(AnimatedBus),
    calendar: AnimatedCalendarDots,
};

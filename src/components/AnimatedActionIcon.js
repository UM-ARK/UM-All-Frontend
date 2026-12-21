import React from 'react';
import { StyleSheet, View } from 'react-native';
import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import Svg, { Path } from 'react-native-svg';

import IconMotion from './IconMotion';

// 只移動箭嘴或鏈環，外框和按鈕文字保持原位。
const slide = (x, y) => ({
    from: { opacity: 0, transform: [{ translateX: x }, { translateY: y }] },
    to: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] },
});
const connect = {
    from: { opacity: 0, transform: [{ scaleX: 0.2 }] },
    to: { opacity: 1, transform: [{ scaleX: 1 }] },
};

function Stroke({ path, size, color }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path d={path} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
    );
}

function AnimatedActionIcon({ name, size, color, delay = 150 }) {
    const step = size * 0.22;
    const layer = (path, frames, offset = 0) => (
        <IconMotion style={StyleSheet.absoluteFill} frames={frames} delay={delay + offset} duration={240}>
            <Stroke path={path} size={size} color={color} />
        </IconMotion>
    );

    if (name === 'forward') {
        return (
            <IconMotion frames={slide(-step, 0)} delay={delay}>
                <PhosphorFeatureIcon weight="regular" name="arrow-right" size={size} color={color} />
            </IconMotion>
        );
    }
    if (name === 'link') {
        return (
            <View style={{ width: size, height: size }}>
                {layer('M9 7H7a5 5 0 0 0 0 10h2', slide(-step, 0))}
                {layer('M15 7h2a5 5 0 0 1 0 10h-2', slide(step, 0))}
                {layer('M8 12h8', connect, 85)}
            </View>
        );
    }
    if (name === 'share') {
        return (
            <View style={{ width: size, height: size }}>
                <Stroke
                    path="M8 9H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-3"
                    size={size}
                    color={color}
                />
                {layer('M12 15V2m-5 5 5-5 5 5', slide(0, step))}
            </View>
        );
    }
    if (name !== 'open') return null;
    return (
        <View style={{ width: size, height: size }}>
            <Stroke
                path="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"
                size={size}
                color={color}
            />
            {layer('M11 13 21 3m-6 0h6v6', slide(-step, step))}
        </View>
    );
}

export default React.memo(AnimatedActionIcon);

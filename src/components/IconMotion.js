import React from 'react';
import Animated, { cubicBezier } from 'react-native-reanimated';

import { useAppReducedMotion } from '../contexts/ReducedMotionContext';

const appear = {
    from: { opacity: 0, transform: [{ translateY: 5 }, { scale: 0.9 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
};

// 跟隨圖標掛載播放一次，之後保持原圖；減少動態效果時直接顯示原圖。
export default function IconMotion({ frames = appear, delay = 60, duration = 220, style, children }) {
    const reducedMotion = useAppReducedMotion();
    return (
        <Animated.View style={[style, !reducedMotion && {
            animationName: frames,
            animationDuration: duration,
            animationDelay: delay,
            animationTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
            animationFillMode: 'backwards',
        }]}>
            {children}
        </Animated.View>
    );
}

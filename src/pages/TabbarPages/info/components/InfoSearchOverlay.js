import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';

import { useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';

const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
const enterSearch = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 7 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: easeOut },
}).duration(200);
const exitSearch = new Keyframe({
    0: { opacity: 1, transform: [{ translateY: 0 }] },
    100: { opacity: 0, transform: [{ translateY: 7 }], easing: easeOut },
}).duration(180);

export default function InfoSearchOverlay({ topHeaderHeight, children }) {
    const { theme } = useTheme();
    const reduced = useAppReducedMotion();

    return (
        <Animated.View
            entering={reduced ? undefined : enterSearch}
            exiting={reduced ? undefined : exitSearch}
            style={[StyleSheet.absoluteFill, { paddingTop: topHeaderHeight, backgroundColor: theme.bg_color }]}>
            {children}
        </Animated.View>
    );
}

import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';
import { scale } from 'react-native-size-matters';

import { useTheme } from './ThemeContext';
import { useAppReducedMotion } from '../contexts/ReducedMotionContext';

const fadeOut = FadeOut.duration(160);

export default function Skeleton({ children, style, fullPage = false }) {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    return (
        <Animated.View
            style={[fullPage && styles.page, fullPage && { backgroundColor: theme.bg_color }, style]}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            exiting={reducedMotion ? undefined : fadeOut}>
            {children}
        </Animated.View>
    );
}

export function SkeletonBone({ width, height, muted = false, style }) {
    const { theme } = useTheme();
    return (
        <View style={[
            styles.bone,
            { width, height, backgroundColor: theme.pressOverlay },
            muted && styles.muted,
            style,
        ]} />
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, alignSelf: 'stretch', overflow: 'hidden', zIndex: 1 },
    bone: { borderRadius: scale(4) },
    muted: { opacity: 0.6 },
});

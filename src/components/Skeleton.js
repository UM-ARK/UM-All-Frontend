import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';
import { scale } from 'react-native-size-matters';

import { useTheme } from './ThemeContext';
import { useAppReducedMotion } from '../contexts/ReducedMotionContext';

export const SKELETON_DELAY = 150;
const fadeOut = FadeOut.duration(160);

// 延遲顯示佔位，不延遲請求或內容。列表已自行等候首張卡片時可傳入 delay={0}。
export default function Skeleton({ children, style, delay = SKELETON_DELAY, fullPage = false }) {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const [visible, setVisible] = useState(delay === 0);

    useEffect(() => {
        if (!delay) {return undefined;}
        const timer = setTimeout(() => setVisible(true), delay);
        return () => clearTimeout(timer);
    }, [delay]);

    // 未顯示骨架前先保留頁面底色，快速回應時直接交給內容，毋須淡出空白層。
    const containerStyle = [fullPage && styles.page, fullPage && { backgroundColor: theme.bg_color }, style];
    if (!visible) {return fullPage ? <View style={containerStyle} /> : null;}
    return (
        <Animated.View
            style={containerStyle}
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

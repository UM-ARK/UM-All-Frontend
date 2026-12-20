import React, { useCallback } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, {
    ReduceMotion,
    useAnimatedReaction,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withTiming,
} from 'react-native-reanimated';

import { useTheme } from './ThemeContext';
import { useAppReducedMotion } from '../contexts/ReducedMotionContext';

const isAndroid = Platform.OS === 'android';

// Android 原生捲動條忽略 scrollIndicatorInsets。每個捲動區各自記錄位置。
export const useAndroidScrollIndicator = (top, bottom = 0, right = 0) => {
    const metrics = useSharedValue(null);
    const updateIndicator = useCallback(event => {
        'worklet';
        if (!isAndroid) {
            return;
        }
        const { contentOffset, contentSize, layoutMeasurement } = event;
        metrics.set({
            offset: contentOffset.y,
            viewport: layoutMeasurement.height,
            range: contentSize.height - layoutMeasurement.height,
        });
    }, [metrics]);

    return {
        updateIndicator,
        indicator: isAndroid ? (
            <AndroidScrollIndicator metrics={metrics} top={top} bottom={bottom} right={right} />
        ) : null,
    };
};

const AndroidScrollIndicator = ({ metrics, top, bottom, right }) => {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const opacity = useSharedValue(0);

    useAnimatedReaction(
        () => metrics.get()?.offset ?? 0,
        (offset, previous) => {
            if (previous === null || offset === previous) {
                return;
            }
            opacity.set(0.35);
            // 減少動態效果時仍保留閱讀時間，只略過淡出。
            opacity.set(withDelay(400, withTiming(0, {
                duration: reducedMotion ? 0 : 180,
            }), ReduceMotion.Never));
        },
    );

    const thumbStyle = useAnimatedStyle(() => {
        const scroll = metrics.get();
        if (!scroll || scroll.range <= 0 || scroll.viewport <= top + bottom) {
            return { opacity: 0 };
        }
        // 只扣覆蓋列表的固定欄，捲動距離仍以實際內容與視窗的高度差計算。
        const track = scroll.viewport - top - bottom;
        const height = Math.min(track, Math.max(24, track * track / (track + scroll.range)));
        const progress = Math.max(0, Math.min(1, scroll.offset / scroll.range));
        return {
            height,
            opacity: opacity.get(),
            transform: [{ translateY: progress * (track - height) }],
        };
    });

    return (
        <Animated.View
            pointerEvents="none"
            importantForAccessibility="no"
            style={[styles.thumb, { top, right: right + 2, backgroundColor: theme.black.main }, thumbStyle]}
        />
    );
};

const styles = StyleSheet.create({
    thumb: {
        position: 'absolute',
        width: 3,
        borderRadius: 2,
    },
});


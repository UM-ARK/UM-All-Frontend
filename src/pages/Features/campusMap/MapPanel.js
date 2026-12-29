import React, {useCallback, useLayoutEffect, useMemo} from 'react';
import {Keyboard, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {runOnJS, useAnimatedStyle, useSharedValue, withTiming} from 'react-native-reanimated';
import {scale} from 'react-native-size-matters';

import ScalePressable from '../../../components/ScalePressable';
import {useTheme} from '../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../contexts/ReducedMotionContext';
import {trigger} from '../../../utils/trigger';

export const PANEL_INSET = scale(14);

export function getPanelStops(height, bottom, detail) {
    const full = Math.max(0, height - Math.min(height * 0.12, 94));
    const small = Math.min(full, bottom + (detail ? 164 : 126));
    const middle = Math.max(small, Math.min(full, detail ? bottom + 293 : height * 0.51));
    return [small, middle, full];
}

export default function MapPanel({wide, stops, bottom, level, onLevel, onDragging, children}) {
    const {theme} = useTheme();
    const {t} = useTranslation('features');
    const reduced = useAppReducedMotion();
    const beginDrag = useCallback(() => {
        trigger('dragStart');
        onDragging(true);
    }, [onDragging]);
    const size = useSharedValue(stops[level]);
    const start = useSharedValue(0);
    const snap = useCallback(index => {
        const target = stops[index];
        size.value = reduced ? target : withTiming(target, {duration: 200});
    }, [reduced, size, stops]);

    useLayoutEffect(() => {
        if (!wide) snap(level);
    }, [level, snap, wide]);

    const change = useCallback(next => {
        Keyboard.dismiss();
        onLevel(next);
        snap(next);
    }, [onLevel, snap]);
    const drag = useMemo(() => Gesture.Pan()
        .activeOffsetY([-6, 6])
        .failOffsetX([-20, 20])
        .onStart(() => {
            start.value = size.value;
            runOnJS(beginDrag)();
        })
        .onUpdate(event => {
            size.value = Math.max(stops[0], Math.min(stops[2], start.value - event.translationY));
        })
        .onEnd(event => {
            const projected = size.value - event.velocityY * 0.13;
            const index = projected > (stops[1] + stops[2]) / 2
                ? 2 : projected > (stops[0] + stops[1]) / 2 ? 1 : 0;
            runOnJS(change)(index);
        })
        .onFinalize((_event, success) => {
            if (!success) size.value = stops[level];
            runOnJS(onDragging)(false);
        }), [beginDrag, change, level, onDragging, size, start, stops]);
    const animatedStyle = useAnimatedStyle(() => ({height: size.value}));
    return (
        <Animated.View style={[
            styles.panel,
            {backgroundColor: theme.white, paddingBottom: bottom},
            wide ? styles.sidebar : [styles.sheet, theme.viewShadow, animatedStyle],
        ]}>
            {!wide && (
                <GestureDetector gesture={drag}>
                    <View collapsable={false}>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t(level ? '收起地點面板' : '展開地點面板')}
                            accessibilityState={{expanded: level !== 0}}
                            hitSlop={{top: 6, bottom: 3}}
                            style={styles.grip}
                            onPress={() => change(level ? 0 : 1)}>
                            <View style={[styles.bar, {backgroundColor: theme.black.third}]} />
                        </ScalePressable>
                    </View>
                </GestureDetector>
            )}
            {children}
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    panel: {overflow: 'hidden', paddingHorizontal: PANEL_INSET},
    sheet: {borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '100%'},
    sidebar: {width: 360, paddingTop: scale(12)},
    grip: {height: 24, alignItems: 'center', justifyContent: 'center'},
    bar: {height: 4, width: 38, borderRadius: 2, opacity: 0.55},
});

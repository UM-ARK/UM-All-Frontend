import React, {useCallback, useLayoutEffect, useMemo, useRef} from 'react';
import {Keyboard, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withSpring} from 'react-native-reanimated';
import {scale} from 'react-native-size-matters';

import ScalePressable from '../../../components/ScalePressable';
import {useTheme} from '../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../contexts/ReducedMotionContext';
import {trigger} from '../../../utils/trigger';

export const PANEL_INSET = scale(14);
const DECELERATION = 0.996;
const PanelDragContext = React.createContext(null);

export function PanelDragArea({children}) {
    const createDrag = React.useContext(PanelDragContext);
    const drag = useMemo(() => createDrag?.(), [createDrag]);
    return drag ? <GestureDetector gesture={drag}>{children}</GestureDetector> : children;
}

export function getPanelStops(height, bottom, mode) {
    const full = Math.max(0, height - Math.min(height * 0.12, 94));
    if (mode === 'route') {
        return [Math.min(full, bottom + 188), Math.min(full, Math.max(bottom + 305, height * 0.46)), full];
    }
    const detail = mode === true || mode === 'detail';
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
    const releasedTarget = useRef(null);
    const snap = useCallback(index => {
        const target = stops[index];
        size.value = reduced ? target : withSpring(target, {duration: 300, dampingRatio: 1});
    }, [reduced, size, stops]);

    useLayoutEffect(() => {
        // 放手時已在 UI 執行緒啟動彈簧，同步停靠點時保留該次速度。
        if (!wide && releasedTarget.current !== stops[level]) snap(level);
        releasedTarget.current = null;
    }, [level, snap, stops, wide]);

    const change = useCallback((next, released = false) => {
        Keyboard.dismiss();
        releasedTarget.current = released && next !== level ? stops[next] : null;
        onLevel(next);
    }, [level, onLevel, stops]);
    const createDrag = useCallback(() => Gesture.Pan()
        .activeOffsetY([-6, 6])
        .failOffsetX([-20, 20])
        .onStart(event => {
            cancelAnimation(size);
            start.value = size.value + event.translationY;
            runOnJS(beginDrag)();
        })
        .onUpdate(event => {
            size.value = Math.max(stops[0], Math.min(stops[2], start.value - event.translationY));
        })
        .onEnd((event, success) => {
            if (!success) {
                size.value = stops[level];
                return;
            }
            const projected = size.value - ((event.velocityY / 1000) * DECELERATION) / (1 - DECELERATION);
            const index = projected > (stops[1] + stops[2]) / 2
                ? 2 : projected > (stops[0] + stops[1]) / 2 ? 1 : 0;
            const target = stops[index];
            size.value = reduced ? target : withSpring(target, {
                duration: 300, dampingRatio: 0.9, velocity: -event.velocityY, overshootClamping: true,
            });
            runOnJS(change)(index, true);
        })
        .onFinalize(() => {
            runOnJS(onDragging)(false);
        }), [beginDrag, change, level, onDragging, reduced, size, start, stops]);
    const animatedStyle = useAnimatedStyle(() => ({height: Math.max(stops[0], Math.min(stops[2], size.value))}));
    return (
        <Animated.View style={[
            styles.panel,
            {backgroundColor: theme.white, paddingBottom: bottom},
            wide ? styles.sidebar : [styles.sheet, theme.viewShadow, animatedStyle],
        ]}>
            <PanelDragContext.Provider value={wide ? null : createDrag}>
                {!wide && <PanelDragArea>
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
                </PanelDragArea>}
                {children}
            </PanelDragContext.Provider>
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

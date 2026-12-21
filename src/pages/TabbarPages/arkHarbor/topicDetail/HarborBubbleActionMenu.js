import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useLiftRef } from 'react-native-lift';
import Animated, {
    Easing,
    measure,
    useAnimatedReaction,
    useAnimatedRef,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale } from 'react-native-size-matters';
import { scheduleOnRN } from 'react-native-worklets';

import Text from '../../../../components/AppText';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { GlassView, isLiquidGlassSupported } from '../../../../utils/glassEffect';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import { trackBubbleMenuRow } from './bubbleMenuFeedback';

const SLIDE_DISTANCE = 8;
const menuScale = size => Math.min(scale(size), size * 1.2);
const MENU_INSET = menuScale(8);

// 手勢留在氣泡原位的外框。Lift 移走內容後，仍可用按下時的座標追蹤同一隻手指。
export const useBubbleMenuHold = () => {
    const lift = useLiftRef();
    const slot = useAnimatedRef();
    const pressScale = useSharedValue(1);
    const finger = useSharedValue(null);
    const reducedMotion = useAppReducedMotion();
    const hold = useMemo(() => {
        const open = () => lift.current?.lift();
        return Gesture.Pan()
            .activateAfterLongPress(400)
            .maxPointers(1)
            .shouldCancelWhenOutside(false)
            .onBegin(() => {
                finger.value = null;
                if (!reducedMotion) {
                    pressScale.value = withDelay(100, withTiming(0.95, { duration: 150 }));
                }
            })
            .onStart(event => {
                const frame = measure(slot);
                if (frame) {
                    finger.value = {
                        startX: event.absoluteX,
                        startY: event.absoluteY,
                        offsetX: frame.pageX + event.x - event.absoluteX,
                        offsetY: frame.pageY + event.y - event.absoluteY,
                        moving: false,
                    };
                }
                pressScale.value = reducedMotion ? 1 : withSpring(1);
                scheduleOnRN(open);
            })
            .onUpdate(event => {
                const start = finger.value;
                if (!start) {
                    return;
                }
                // 原地鬆手只打開選單，避免氣泡讓位時誤選手指下方的項目。
                if (!start.moving && Math.hypot(event.absoluteX - start.startX, event.absoluteY - start.startY) < SLIDE_DISTANCE) {
                    return;
                }
                finger.value = {
                    ...start,
                    moving: true,
                    x: event.absoluteX + start.offsetX,
                    y: event.absoluteY + start.offsetY,
                };
            })
            .onFinalize((event, success) => {
                const start = finger.value;
                finger.value = success && start?.moving ? {
                    ...start,
                    released: true,
                    x: event.absoluteX + start.offsetX,
                    y: event.absoluteY + start.offsetY,
                } : null;
                if (!success) {
                    pressScale.value = reducedMotion ? 1 : withSpring(1);
                }
            });
    }, [finger, lift, pressScale, reducedMotion, slot]);

    return { lift, slot, hold, pressScale, finger };
};

const HarborBubbleActionMenu = ({ actions, finger, onSelect }) => {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const { width, height } = useWindowSizeClass();
    const insets = useSafeAreaInsets();
    const panel = useAnimatedRef();
    const ready = useSharedValue(false);
    const selected = useSharedValue(-1);
    const lastRow = useSharedValue(-1);
    const offset = useSharedValue(0);
    const opacity = useSharedValue(0);
    const items = actions.filter(action => !action.attributes?.hidden);
    const ids = items.map(action => action.attributes?.disabled ? null : action.id);
    const menuWidth = Math.min(menuScale(184), width - insets.left - insets.right - 16);
    const availableHeight = height - insets.top - insets.bottom - MENU_INSET * 2 - 48;
    const rowHeight = Math.min(Math.max(38, menuScale(34)), Math.floor(availableHeight / items.length));
    const highlight = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [{ translateY: offset.value }],
    }));

    const highlightRow = (index, sliding = false) => {
        'worklet';
        trackBubbleMenuRow(lastRow, index, sliding);
        const previous = selected.value;
        if (index === previous) {
            return;
        }
        selected.value = index;
        if (index < 0) {
            opacity.value = reducedMotion ? 0 : withTiming(0, { duration: 200 });
            return;
        }
        const y = index * rowHeight;
        offset.value = reducedMotion || previous < 0 ? y : withTiming(y, {
            duration: 160,
            easing: Easing.inOut(Easing.ease),
        });
        opacity.value = 0.1;
    };

    const rowAt = (x, y) => {
        'worklet';
        const index = Math.floor((y - MENU_INSET) / rowHeight);
        return x >= 0 && x < menuWidth && ids[index] ? index : -1;
    };

    const release = index => {
        'worklet';
        if (index >= 0 && index === selected.value) {
            scheduleOnRN(onSelect, ids[index]);
        }
        highlightRow(-1);
    };

    // Lift 會先在左上角隱藏量度，再移到氣泡旁。跳過量度期間的手指位置。
    useEffect(() => {
        let frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(() => { ready.value = true; });
        });
        return () => cancelAnimationFrame(frame);
    }, [ready]);

    // 從氣泡一路滑入。只有已高亮的項目可在鬆手時執行。
    useAnimatedReaction(() => ready.value ? finger.value : null, (point, previous) => {
        if (!point?.moving) {
            if (previous?.moving) {
                highlightRow(-1);
            }
            return;
        }
        if (point.released && !previous?.moving) {
            return;
        }
        const frame = measure(panel);
        const index = frame ? rowAt(point.x - frame.pageX, point.y - frame.pageY) : -1;
        if (point.released) {
            release(index);
        } else {
            highlightRow(index, true);
        }
    });

    // 已鬆手後可直接點選或再次滑選。整個面板共用一個手勢，跨行時不會中斷。
    const slide = Gesture.Manual()
        .shouldCancelWhenOutside(false)
        .onTouchesDown((event, manager) => {
            if (event.numberOfTouches !== 1) {
                highlightRow(-1);
                manager.fail();
                return;
            }
            manager.begin();
            manager.activate();
            const { x, y } = event.changedTouches[0];
            highlightRow(rowAt(x, y));
        })
        .onTouchesMove(event => {
            const touch = event.changedTouches[0];
            highlightRow(touch && event.numberOfTouches === 1 ? rowAt(touch.x, touch.y) : -1, true);
        })
        .onTouchesUp((event, manager) => {
            const touch = event.changedTouches[0];
            release(touch ? rowAt(touch.x, touch.y) : -1);
            manager.end();
        })
        .onTouchesCancelled((_, manager) => {
            highlightRow(-1);
            manager.fail();
        });

    return (
        <GestureDetector gesture={slide}>
            <Animated.View
                ref={panel}
                collapsable={false}
                accessibilityViewIsModal
                style={[
                    s.panel,
                    { width: menuWidth },
                    !isLiquidGlassSupported && [theme.viewShadow, { backgroundColor: theme.white }],
                ]}>
                {isLiquidGlassSupported ? (
                    <GlassView
                        pointerEvents="none"
                        glassEffectStyle="regular"
                        colorScheme={theme.isLight ? 'light' : 'dark'}
                        style={s.glass}
                    />
                ) : null}
                <Animated.View
                    pointerEvents="none"
                    style={[s.highlight, { height: rowHeight, backgroundColor: theme.black.main }, highlight]}
                />
                {items.map(action => {
                    const disabled = Boolean(action.attributes?.disabled);
                    const color = action.attributes?.destructive ? theme.unread : theme.black.main;
                    return (
                        <View
                            key={action.id}
                            accessible
                            accessibilityRole="menuitem"
                            accessibilityLabel={action.title}
                            accessibilityState={{ disabled }}
                            accessibilityActions={[{ name: 'activate' }]}
                            onAccessibilityAction={() => !disabled && onSelect(action.id)}
                            style={[s.row, { height: rowHeight, opacity: disabled ? 0.4 : 1 }]}>
                            <PhosphorFeatureIcon name={action.icon} size={menuScale(17)} color={color} weight="regular" />
                            <Text numberOfLines={1} style={[s.title, { color }]}>{action.title}</Text>
                        </View>
                    );
                })}
            </Animated.View>
        </GestureDetector>
    );
};

const s = StyleSheet.create({
    panel: { paddingVertical: MENU_INSET, borderRadius: menuScale(24) },
    glass: { ...StyleSheet.absoluteFill, borderRadius: menuScale(24) },
    highlight: {
        position: 'absolute',
        top: MENU_INSET,
        left: MENU_INSET,
        right: MENU_INSET,
        borderRadius: menuScale(16),
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: menuScale(20),
        gap: menuScale(11),
    },
    title: { ...uiStyle.defaultText, flexShrink: 1, fontSize: menuScale(14) },
});

export default HarborBubbleActionMenu;

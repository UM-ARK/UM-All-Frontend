import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { Platform, StyleSheet } from 'react-native';

import { BlurView } from 'expo-blur';
import { GestureDetector } from 'react-native-gesture-handler';
import { Liftable } from 'react-native-lift';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { useBubbleMenuHold } from '../topicDetail/HarborBubbleActionMenu';

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

const BubbleMenuBackdrop = ({ visible, isLight }) => {
    const intensity = useSharedValue(0);
    useEffect(() => {
        intensity.value = withTiming(visible ? 45 : 0, { duration: 200 });
    }, [intensity, visible]);
    const animatedProps = useAnimatedProps(() => ({ intensity: intensity.value }));
    return (
        <AnimatedBlurView
            animatedProps={animatedProps}
            tint={isLight ? 'systemUltraThinMaterialLight' : 'systemUltraThinMaterialDark'}
            style={StyleSheet.absoluteFill}
        />
    );
};

const HarborMenuLift = ({ children, itemKey, style, renderMenu, onOpen, onClose, menuRef }) => {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const pendingAction = useRef(null);
    const { lift, slot, hold, pressScale, finger } = useBubbleMenuHold();
    useImperativeHandle(menuRef, () => ({ open: () => lift.current?.lift() }), [lift]);
    return (
        <GestureDetector gesture={hold}>
            <Animated.View ref={slot} collapsable={false} style={style}>
                <Liftable
                    ref={lift}
                    itemKey={itemKey}
                    longPress={false}
                    scale={pressScale}
                    accessible={false}
                    // Lift 的 menu 會自動翻到上方，用底部 accessory 讓氣泡上移騰出空間。
                    accessoryPosition="bottom"
                    renderAccessory={close => renderMenu(finger, action => {
                        if (!pendingAction.current) {
                            pendingAction.current = action;
                            close();
                        }
                    })}
                    renderBackdrop={Platform.OS === 'ios' && !reducedMotion
                        ? props => <BubbleMenuBackdrop {...props} isLight={theme.isLight} />
                        : undefined}
                    onLiftStart={onOpen}
                    onLiftEnd={() => {
                        finger.value = null;
                        onClose();
                        // 待氣泡回到原位才打開回覆欄或其他面板。
                        const runAction = pendingAction.current;
                        pendingAction.current = null;
                        runAction?.();
                    }}>
                    {children}
                </Liftable>
            </Animated.View>
        </GestureDetector>
    );
};

export default HarborMenuLift;

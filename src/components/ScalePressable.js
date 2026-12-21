import React from 'react';
import {Animated, Pressable, StyleSheet, useAnimatedValue} from 'react-native';

import {useAppReducedMotion} from '../contexts/ReducedMotionContext';
import TouchableScale from './TouchableScale';

const ACTIVE_SCALE = 0.98;
const ACTIVE_OPACITY = 0.84;

function OverlayPressable({pressOverlay, children, onPressIn, onPressOut, ...props}) {
    const opacity = useAnimatedValue(0);

    return (
        <Pressable
            {...props}
            onPressIn={event => {
                opacity.setValue(1);
                onPressIn?.(event);
            }}
            onPressOut={event => {
                Animated.timing(opacity, {
                    toValue: 0,
                    duration: 160,
                    useNativeDriver: true,
                }).start();
                onPressOut?.(event);
            }}>
            <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, {backgroundColor: pressOverlay, opacity}]}
            />
            {children}
        </Pressable>
    );
}

export default function ScalePressable({style, pressOverlay, ...props}) {
    const reducedMotion = useAppReducedMotion();

    if (pressOverlay) {
        return <OverlayPressable {...props} style={style} pressOverlay={pressOverlay} />;
    }

    if (reducedMotion) {
        const opacity = StyleSheet.flatten(style)?.opacity ?? 1;

        return (
            <Pressable
                {...props}
                style={({pressed}) => [
                    style,
                    pressed && {opacity: opacity * ACTIVE_OPACITY},
                ]}
            />
        );
    }

    return <TouchableScale {...props} style={style} activeScale={ACTIVE_SCALE} />;
}

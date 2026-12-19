import React from 'react';
import { useIsFocused } from '@react-navigation/native';
import { Image } from 'expo-image';
import Animated, {
    Easing, SharedTransition, SharedTransitionBoundary,
} from 'react-native-reanimated';

import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';

export const PROFILE_FADE_DURATION = 460;

// 顯示和回程共用同一個收合比例，避免捲到一半時頭像跳位。
export function profileAvatarLayout(offset, size) {
    'worklet';
    const p = Math.min(1, Math.max(0, offset / size));
    return {
        shift: p * size * 0.34,
        scale: 1 - p * 0.65,
        opacity: Math.min(1, (1 - p) * 3),
        titleOpacity: Math.max(0, (p - 0.72) / 0.28),
    };
}

const AnimatedImage = Animated.createAnimatedComponent(Image);
const transition = SharedTransition.duration(PROFILE_FADE_DURATION)
    .easing(Easing.bezier(0.23, 1, 0.32, 1));

// 只包住需要配對的兩個頁面。外層 Tabbar 仍有焦點時，不能蓋過內層「我的」。
export function withHarborAvatarBoundary(Screen) {
    return function HarborAvatarScreen(props) {
        const focused = useIsFocused();
        return (
            <SharedTransitionBoundary isActive={focused}>
                <Screen {...props} />
            </SharedTransitionBoundary>
        );
    };
}

export function SharedHarborAvatar({ userId, ...props }) {
    const reduced = useAppReducedMotion();
    return (
        <AnimatedImage
            {...props}
            contentFit="cover"
            sharedTransitionTag={!reduced && userId != null ? `harbor-avatar-${userId}` : undefined}
            sharedTransitionStyle={transition}
        />
    );
}

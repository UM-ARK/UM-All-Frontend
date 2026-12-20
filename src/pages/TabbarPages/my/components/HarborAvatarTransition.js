import React from 'react';
import { Platform } from 'react-native';
import { Easing, SharedTransition } from 'react-native-reanimated';

import { SHARED_IMAGE_DURATION, SharedImage } from '../../../../components/SharedImageTransition';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';

export {
    SHARED_IMAGE_DURATION as PROFILE_FADE_DURATION,
    withSharedImageBoundary as withHarborAvatarBoundary,
} from '../../../../components/SharedImageTransition';

// 讓頭像隨頁面淡入逐步加速，減少起步時突然移過大段距離。
const iosAvatarTransition = SharedTransition.duration(SHARED_IMAGE_DURATION)
    .easing(Easing.bezier(0.32, 0.36, 0.22, 1));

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

export function SharedHarborAvatar({ userId, ...props }) {
    const reduced = useAppReducedMotion();
    return (
        <SharedImage
            {...props}
            contentFit="cover"
            sharedTransitionStyle={!reduced && Platform.OS === 'ios' ? iosAvatarTransition : undefined}
            sharedTransitionTag={!reduced && userId != null ? `harbor-avatar-${userId}` : undefined}
        />
    );
}

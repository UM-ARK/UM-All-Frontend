import React from 'react';

import { SharedImage } from '../../../../components/SharedImageTransition';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';

export {
    SHARED_IMAGE_DURATION as PROFILE_FADE_DURATION,
    withSharedImageBoundary as withHarborAvatarBoundary,
} from '../../../../components/SharedImageTransition';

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
            sharedTransitionTag={!reduced && userId != null ? `harbor-avatar-${userId}` : undefined}
        />
    );
}

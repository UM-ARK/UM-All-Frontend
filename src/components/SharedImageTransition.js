import React from 'react';
import { useIsFocused } from '@react-navigation/native';
import { Image } from 'expo-image';
import Animated, {
    Easing, SharedTransition, SharedTransitionBoundary,
} from 'react-native-reanimated';

export const SHARED_IMAGE_DURATION = 460;

const AnimatedImage = Animated.createAnimatedComponent(Image);
const transition = SharedTransition.duration(SHARED_IMAGE_DURATION)
    .easing(Easing.bezier(0.23, 1, 0.32, 1));

// 只包住需要配對的頁面，避免外層 Tabbar 蓋過內層頁面的焦點。
export function withSharedImageBoundary(Screen) {
    return function SharedImageScreen(props) {
        const focused = useIsFocused();
        return (
            <SharedTransitionBoundary isActive={focused}>
                <Screen {...props} />
            </SharedTransitionBoundary>
        );
    };
}

export function SharedImage({ sharedTransitionTag, ...props }) {
    if (!sharedTransitionTag) {return <Image {...props} />;}
    return (
        <AnimatedImage
            {...props}
            sharedTransitionTag={sharedTransitionTag}
            sharedTransitionStyle={transition}
        />
    );
}

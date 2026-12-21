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

export function SharedImage({ sharedTransitionTag, sharedTransitionStyle, ...props }) {
    // 自訂轉場可在進場後解除配對，保留同一個圖片元件，避免重新載入。
    if (!sharedTransitionTag && !sharedTransitionStyle) {return <Image {...props} />;}
    return (
        <AnimatedImage
            {...props}
            sharedTransitionTag={sharedTransitionTag}
            sharedTransitionStyle={sharedTransitionStyle ?? transition}
        />
    );
}

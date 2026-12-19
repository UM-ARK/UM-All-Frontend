import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
    Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { scale } from 'react-native-size-matters';

import ScalePressable from '../../../../components/ScalePressable';
import { useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import { trigger } from '../../../../utils/trigger';
import { profileAvatarLayout, SharedHarborAvatar } from './HarborAvatarTransition';

export const AVATAR_SIZE = scale(94);
export const AVATAR_TOP = scale(14);
export const MINI_SIZE = scale(28);

function sharedAvatarTransform(offset, target, inScrollView) {
    'worklet';
    if (offset < 0) return [{ translateY: inScrollView ? 0 : -offset }];
    const p = Math.min(1, offset / AVATAR_SIZE);
    return [
        { translateX: target.x * p },
        { translateY: target.y * p + (inScrollView ? offset : 0) },
        { scale: 1 + (MINI_SIZE / AVATAR_SIZE - 1) * p },
    ];
}

// 共用頭像留在頁面內，捲動時移到透明導覽列下方。觸控區仍在捲動容器內。
export function ProfileAvatarLayer({ userId, source, scrollY, miniFrame, headerHeight }) {
    const { theme } = useTheme();
    const motion = useAnimatedStyle(() => ({
        transform: sharedAvatarTransform(scrollY.get(), miniFrame.get(), false),
    }));
    return (
        <Animated.View
            pointerEvents="none"
            style={[styles.layer, { top: headerHeight + AVATAR_TOP }, motion]}>
            <SharedHarborAvatar
                userId={userId}
                source={source}
                style={[styles.avatar, { borderColor: theme.white }]}
            />
        </Animated.View>
    );
}

function AvatarPreview({ source, origin, onClose }) {
    const { theme } = useTheme();
    const { t } = useTranslation('my');
    const reduced = useAppReducedMotion();
    const { width, height } = useWindowSizeClass();
    const size = Math.min(width * 0.87, height * 0.72, 520);
    const progress = useSharedValue(0);
    const drag = useSharedValue(0);
    const startY = useSharedValue(0);
    const closing = useSharedValue(false);

    const dismiss = () => {
        'worklet';
        if (closing.get()) return;
        closing.set(true);
        progress.set(withTiming(0, {
            duration: reduced ? 100 : 220,
            easing: Easing.bezier(0.23, 1, 0.32, 1),
        }, finished => {
            if (finished) scheduleOnRN(onClose);
        }));
    };
    const pan = Gesture.Pan()
        .activeOffsetY(8)
        .onStart(() => {
            cancelAnimation(drag);
            startY.set(drag.get());
        })
        .onUpdate(event => {
            if (!closing.get()) drag.set(Math.max(0, startY.get() + event.translationY));
        })
        .onEnd(event => {
            if (drag.get() + event.velocityY * 0.1 > size * 0.25) {
                dismiss();
            }
        })
        .onFinalize(event => {
            if (!closing.get()) {
                drag.set(withSpring(0, {
                    duration: 400, dampingRatio: 0.8, velocity: event.velocityY || 0,
                    overshootClamping: true,
                }));
            }
        });
    const backdrop = useAnimatedStyle(() => ({
        opacity: progress.get() * Math.max(0.25, 0.86 - drag.get() / size),
    }));
    const zoom = useAnimatedStyle(() => {
        const p = progress.get();
        if (reduced) return { opacity: p };
        return {
            transform: [
                { translateX: (origin.x - width / 2) * (1 - p) },
                { translateY: (origin.y - height / 2) * (1 - p) + drag.get() * p },
                { scale: origin.size / size * (1 - p) + p * Math.max(0.7, 1 - drag.get() / size * 0.4) },
            ],
        };
    });

    return (
        <Modal
            transparent
            statusBarTranslucent
            animationType="none"
            onRequestClose={dismiss}
            onShow={() => {
                if (!closing.get()) {
                    progress.set(withTiming(1, {
                        duration: reduced ? 100 : 260,
                        easing: Easing.bezier(0.23, 1, 0.32, 1),
                    }));
                }
            }}>
            <GestureHandlerRootView style={styles.preview}>
                <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.trueBlack }, backdrop]} />
                <ScalePressable
                    style={StyleSheet.absoluteFill}
                    accessibilityRole="button"
                    accessibilityLabel={t('收起頭像')}
                    onPress={() => { trigger(); dismiss(); }}
                />
                <GestureDetector gesture={pan}>
                    <Animated.View style={zoom}>
                        <Image source={source} style={{ width: size, height: size, borderRadius: size / 2 }} />
                    </Animated.View>
                </GestureDetector>
            </GestureHandlerRootView>
        </Modal>
    );
}

export default function HarborProfileAvatar({ source, scrollY, miniFrame }) {
    const { theme } = useTheme();
    const { t } = useTranslation('my');
    const reduced = useAppReducedMotion();
    const ref = React.useRef(null);
    const [origin, setOrigin] = React.useState(null);
    const collapse = useAnimatedStyle(() => {
        if (miniFrame) {
            const offset = scrollY.get();
            return {
                opacity: 1,
                transform: sharedAvatarTransform(Math.min(offset, AVATAR_SIZE), miniFrame.get(), true),
            };
        }
        const layout = profileAvatarLayout(scrollY.get(), AVATAR_SIZE);
        return {
            opacity: layout.opacity,
            transform: reduced ? [] : [
                { translateY: layout.shift },
                { scale: layout.scale },
            ],
        };
    });

    return (
        <View>
            <Animated.View ref={ref} collapsable={false} style={collapse}>
                <ScalePressable
                    accessibilityLabel={t('查看頭像')}
                    accessibilityRole="imagebutton"
                    onPress={() => {
                        trigger();
                        ref.current?.measureInWindow((x, y, width, height) => {
                            if (width > 0) setOrigin({ x: x + width / 2, y: y + height / 2, size: width });
                        });
                    }}>
                    {miniFrame ? (
                        <View style={styles.slot} />
                    ) : (
                        <Image source={source} style={[styles.avatar, { borderColor: theme.white }]} />
                    )}
                </ScalePressable>
            </Animated.View>
            {origin ? (
                <AvatarPreview source={source} origin={origin} onClose={() => setOrigin(null)} />
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    layer: { position: 'absolute', alignSelf: 'center' },
    slot: { width: AVATAR_SIZE, height: AVATAR_SIZE },
    preview: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    avatar: {
        width: AVATAR_SIZE,
        height: AVATAR_SIZE,
        borderRadius: AVATAR_SIZE / 2,
        borderWidth: scale(3),
    },
});

import React from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useHeaderHeight } from '@react-navigation/elements';
import Animated, {
    Easing, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { ReanimatedScreenProvider, useReanimatedTransitionProgress } from 'react-native-screens/reanimated';

import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';

const AvatarMotion = React.createContext(null);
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

// 兩頁共用同一組位移，原生堆疊負責淡入淡出和互動式返回。
export function HarborAvatarProvider({ children }) {
    const path = useSharedValue(null);
    const entering = useSharedValue(null);
    const returning = useSharedValue(null);
    const motion = useDerivedValue(() => {
        const frame = path.get();
        const p = returning.get() ?? entering.get();
        return frame && p != null ? { ...frame, p } : null;
    });
    const shared = React.useMemo(() => ({
        path, entering, returning, motion,
    }), [path, entering, returning, motion]);
    return (
        <ReanimatedScreenProvider>
            <AvatarMotion.Provider value={shared}>{children}</AvatarMotion.Provider>
        </ReanimatedScreenProvider>
    );
}

// 返回時 Profile 可能已被移出 React 樹，改由一直掛載的根分頁接手。
export function useProfileReturn() {
    const navigation = useNavigation();
    const { progress, closing } = useReanimatedTransitionProgress();
    const { path, returning } = React.useContext(AvatarMotion);
    const reduced = useAppReducedMotion();

    useAnimatedReaction(
        () => closing.get() ? null : progress.get(),
        fraction => {
            if (reduced || !path.get() || fraction == null) return;
            // 原生進度一到就接管計時動畫，返回手勢可停在中途或反向。
            if (fraction > 0 && fraction < 1) returning.set(1 - fraction);
        },
    );

    React.useEffect(() => {
        const start = navigation.addListener('transitionStart', event => {
            if (event.data.closing || reduced) return;
            scheduleOnUI(() => {
                'worklet';
                if (!path.get() || returning.get() != null) return;
                // 部分原生返回只送出首尾事件，仍要讓頭像隨淡出縮回。
                returning.set(1);
                returning.set(withTiming(0, {
                    duration: PROFILE_FADE_DURATION,
                    easing: Easing.bezier(0.42, 0, 0.58, 1),
                }));
            });
        });
        const end = navigation.addListener('transitionEnd', event => {
            if (event.data.closing) return;
            returning.set(null);
            path.set(null);
        });
        return () => {
            start();
            end();
        };
    }, [navigation, path, reduced, returning]);
}

export function useProfileOrigin(onOpen) {
    const anchor = React.useRef(null);
    const motion = React.useContext(AvatarMotion)?.motion;
    const reduced = useAppReducedMotion();
    const { width, height } = useWindowSizeClass();
    const style = useAnimatedStyle(() => {
        const move = motion?.get();
        if (!move || reduced) return { transform: [] };
        return {
            transform: [
                { translateX: move.dx * move.p },
                { translateY: move.dy * move.p },
                { scale: 1 + (move.ratio - 1) * move.p },
            ],
        };
    });

    const open = () => {
        if (!anchor.current || !motion || reduced) {
            onOpen?.();
            return;
        }
        anchor.current.measureInWindow((x, y, size, h) => {
            if (!anchor.current) return;
            onOpen?.(size > 0 && h > 0 && y >= 0 ? {
                x: x + size / 2, y: y + h / 2, size, width, height,
            } : undefined);
        });
    };
    return { anchor, style, open };
}

export function useProfileTargetStyle(mini) {
    const motion = React.useContext(AvatarMotion)?.motion;
    return useAnimatedStyle(() => {
        const move = motion?.get();
        if (!move) return { transform: [], opacity: 1 };
        if (move.mini !== mini) return { transform: [], opacity: move.p };
        const ratio = move.p + (1 - move.p) / move.ratio;
        return {
            opacity: 1,
            transform: [
                { translateX: move.dx * (move.p - 1) },
                { translateY: move.dy * (move.p - 1) + move.shift * (1 - ratio) },
                { scale: ratio },
            ],
        };
    });
}

export function ProfileAvatarTarget({ origin, scrollY, miniFrame, children }) {
    const { progress, closing, goingForward } = useReanimatedTransitionProgress();
    const navigation = useNavigation();
    const headerHeight = useHeaderHeight();
    const { path, entering, returning } = React.useContext(AvatarMotion);
    const style = useProfileTargetStyle(false);
    const anchor = React.useRef(null);
    const target = useSharedValue(null);
    const { width, height } = useWindowSizeClass();
    const reduced = useAppReducedMotion();
    const enabled = !reduced && width === origin.width && height === origin.height;

    const measureTarget = React.useCallback(() => {
        anchor.current?.measureInWindow((x, y, size, h) => {
            if (!size || !h) return;
            target.set({
                dx: x + size / 2 - origin.x,
                dy: y + h / 2 - origin.y,
                ratio: size / origin.size,
                size,
            });
        });
    }, [origin, target]);

    // 原生導覽列可能在頭像首次排版後才回報實際高度。
    React.useLayoutEffect(() => {
        const frame = requestAnimationFrame(measureTarget);
        return () => cancelAnimationFrame(frame);
    }, [headerHeight, measureTarget]);

    useAnimatedReaction(
        () => {
            const frame = target.get();
            if (!enabled || !frame) return null;
            const offset = scrollY.get();
            const layout = profileAvatarLayout(offset, frame.size);
            const mini = miniFrame.get();
            if (layout.titleOpacity > layout.opacity && mini) {
                return {
                    dx: mini.x - origin.x,
                    dy: mini.y - origin.y,
                    ratio: mini.size / origin.size,
                    mini: true,
                    shift: 0,
                };
            }
            return {
                dx: frame.dx,
                dy: frame.dy - Math.min(offset, frame.size) + layout.shift,
                ratio: frame.ratio * layout.scale,
                mini: false,
                shift: layout.shift,
            };
        },
        frame => path.set(frame),
    );
    useAnimatedReaction(
        () => !closing.get() && goingForward.get() ? progress.get() : null,
        fraction => entering.set(fraction > 0 && fraction < 1 ? fraction : null),
    );
    React.useEffect(() => {
        const cancel = navigation.addListener('gestureCancel', () => returning.set(null));
        return () => {
            cancel();
            entering.set(null);
        };
    }, [entering, navigation, returning]);

    return (
        <View ref={anchor} collapsable={false} onLayout={measureTarget}>
            <Animated.View style={style}>{children}</Animated.View>
        </View>
    );
}

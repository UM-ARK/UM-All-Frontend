import React from 'react';
import { Platform, SectionList, StyleSheet, View } from 'react-native';
import { AnimatedFlashList, FlashList } from '@shopify/flash-list';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    Easing,
    useAnimatedReaction,
    useAnimatedProps,
    useAnimatedStyle,
    useDerivedValue,
    useSharedValue,
    withDelay,
    withRepeat,
    withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from './ThemeContext';
import { useAppReducedMotion } from '../contexts/ReducedMotionContext';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const THRESHOLD = 68;
const CANCEL_AT = 54;
const HOLD = 52;
const RING = 2 * Math.PI * 13;

const IOS = Platform.OS === 'ios';
const ANDROID = Platform.OS === 'android';
const WEB = Platform.OS === 'web';
const TideContext = React.createContext(null);

function pullDistance(translation) {
    'worklet';
    return 154 * (1 - Math.exp(-Math.max(0, translation) / 185));
}

// 各種列表都保留原有的 ref 和捲動事件，只替換內層的垂直 ScrollView。
function renderTideScroll(props) {
    return <TideListScroll {...props} />;
}

const TideListScroll = React.forwardRef(function TideListScroll(props, ref) {
    const options = React.useContext(TideContext);
    return <TideScrollView {...props} {...options} ref={ref} />;
});

export function withTideRefresh(List) {
    return React.forwardRef(function TideList({ onRefresh, refreshing, progressViewOffset, tideContainerStyle, ...props }, ref) {
        const options = React.useMemo(() => ({
            onRefresh, refreshing, progressViewOffset, tideContainerStyle,
        }), [onRefresh, refreshing, progressViewOffset, tideContainerStyle]);
        return (
            <TideContext.Provider value={options}>
                <List {...props} ref={ref} renderScrollComponent={renderTideScroll} />
            </TideContext.Provider>
        );
    });
}

export const TideFlashList = withTideRefresh(FlashList);
export const TideAnimatedFlashList = withTideRefresh(AnimatedFlashList);
export const TideSectionList = withTideRefresh(SectionList);

export const TideScrollView = React.forwardRef(function TideScrollView({
    onRefresh,
    refreshing,
    progressViewOffset = 0,
    tideContainerStyle,
    tideScrollY,
    onScrollBeginDrag,
    onScrollEndDrag,
    ...props
}, ref) {
    const reducedMotion = useAppReducedMotion();
    const enabled = !!onRefresh && props.scrollEnabled !== false;
    const offset = useSharedValue(0);
    const inset = useSharedValue(IOS ? props.contentInset?.top ?? 0 : 0);
    const automatic = IOS && props.contentInsetAdjustmentBehavior === 'automatic';
    const dragging = useSharedValue(false);
    const hasDragged = useSharedValue(false);
    const pull = useSharedValue(0);
    const hold = useSharedValue(0);
    const armed = useSharedValue(false);
    const rotation = useSharedValue(0);
    const complete = useSharedValue(0);
    const inFlight = React.useRef(false);
    const mounted = React.useRef(false);
    React.useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);
    const distance = useDerivedValue(() => IOS ? Math.max(0, -offset.get() - inset.get()) : pull.get());
    const extra = useDerivedValue(() => IOS ? Math.max(0, hold.get() - distance.get()) : pull.get());
    const scrollY = useDerivedValue(() => offset.get() + inset.get() - extra.get());
    // 第一次佈局已可能有負偏移，不能把安全區當成下拉進度。
    useAnimatedReaction(() => offset.get(), value => {
        if (automatic && !hasDragged.get() && value < -inset.get()) {
            inset.set(-value);
        }
    });
    useAnimatedReaction(() => distance.get(), value => {
        if (!hold.get() && (dragging.get() || !IOS)) {
            armed.set(value >= (armed.get() ? CANCEL_AT : THRESHOLD));
        }
    });
    useAnimatedReaction(() => scrollY.get(), value => {
        if (tideScrollY) {
            tideScrollY.set(value);
        }
    });

    const refresh = React.useCallback(async () => {
        if (!mounted.current || !enabled || refreshing || inFlight.current || hold.get()) {
            if (!IOS && !hold.get()) {
                pull.set(withTiming(0, { duration: reducedMotion ? 0 : 180 }));
            }
            return;
        }
        inFlight.current = true;
        armed.set(false);
        hold.set(HOLD);
        if (!IOS) {
            pull.set(withTiming(HOLD, { duration: reducedMotion ? 0 : 180 }));
        }
        if (!reducedMotion) {
            rotation.set(withRepeat(withTiming(360, { duration: 920, easing: Easing.linear }), -1));
        }
        const started = Date.now();
        const finish = success => {
            if (!mounted.current) {
                return;
            }
            // 快速回應也讓指示器自然收起，不延遲資料更新。
            const remaining = Math.max(0, 300 - (Date.now() - started));
            if (success) {
                complete.set(withDelay(remaining, withTiming(1, { duration: reducedMotion ? 0 : 120 })));
            }
            const delay = remaining + (success ? 230 : 0);
            if (!IOS) {
                pull.set(withDelay(delay, withTiming(0, { duration: reducedMotion ? 0 : 210 })));
            }
            hold.set(withDelay(delay, withTiming(0, { duration: reducedMotion ? 0 : 210 }, () => {
                rotation.set(0);
                complete.set(0);
            })));
        };
        let success = false;
        try {
            // 頁面負責錯誤提示；取消、略過或局部失敗均不顯示成功勾號。
            success = await onRefresh() === true;
        } finally {
            inFlight.current = false;
            finish(success);
        }
    }, [armed, complete, enabled, hold, onRefresh, pull, reducedMotion, refreshing, rotation]);

    const beginDrag = event => {
        if (IOS) {
            const { contentInset, contentOffset } = event.nativeEvent;
            const top = contentInset?.top ?? props.contentInset?.top ?? 0;
            // 自動安全區不一定包含在 RN 回傳的 contentInset 內。
            dragging.set(true);
            hasDragged.set(true);
            inset.set(automatic
                ? Math.max(top, -contentOffset.y, inset.get())
                : top);
            armed.set(false);
        }
        onScrollBeginDrag?.(event);
    };
    const endDrag = event => {
        if (IOS) {
            const y = event.nativeEvent.contentOffset.y;
            if (y <= -CANCEL_AT && -y - inset.get() >= (armed.get() ? CANCEL_AT : THRESHOLD)) {
                refresh();
            }
            dragging.set(false);
        }
        onScrollEndDrag?.(event);
    };

    // Android 和 Web 沒有 iOS 的負偏移量，只在列表頂部接管向下的手勢。
    const canPull = useSharedValue(false);
    const pan = React.useMemo(() => ANDROID && Gesture.Simultaneous(Gesture.Native(), Gesture.Pan()
        .enabled(enabled && !refreshing)
        .activeOffsetY(8)
        .failOffsetY(-8)
        .failOffsetX([-14, 14])
        .onBegin(() => {
            canPull.set(offset.get() <= 0 && !hold.get());
        })
        .onUpdate(event => {
            if (canPull.get()) {
                pull.set(pullDistance(event.translationY));
            }
        })
        .onFinalize((_, success) => {
            if (!canPull.get()) {
                return;
            }
            canPull.set(false);
            const commit = success && pull.get() >= (armed.get() ? CANCEL_AT : THRESHOLD);
            if (commit) {
                scheduleOnRN(refresh);
            } else {
                pull.set(withTiming(0, { duration: reducedMotion ? 0 : 180 }));
            }
        })), [armed, canPull, enabled, hold, offset, pull, reducedMotion, refresh, refreshing]);
    // Web 保留瀏覽器原生捲動，只觀察從頂部開始的單指下拉。
    const touch = React.useRef(null);
    const cancelTouch = () => {
        if (touch.current) {
            touch.current = null;
            pull.set(withTiming(0, { duration: reducedMotion ? 0 : 180 }));
        }
    };
    const webEvents = WEB ? {
        onTouchStart: ({ nativeEvent }) => {
            if (nativeEvent.touches.length !== 1) {
                cancelTouch();
            } else if (enabled && !refreshing && !hold.get() && offset.get() <= 0) {
                const { pageX, pageY } = nativeEvent.touches[0];
                touch.current = { pageX, pageY };
            }
        },
        onTouchMove: ({ nativeEvent }) => {
            if (!touch.current) {
                return;
            }
            const { pageX, pageY } = nativeEvent.touches[0];
            const dy = pageY - touch.current.pageY;
            if (dy < -8 || Math.abs(pageX - touch.current.pageX) > Math.max(14, dy)) {
                cancelTouch();
                return;
            }
            pull.set(pullDistance(dy));
        },
        onTouchEnd: () => {
            if (touch.current && pull.get() >= (armed.get() ? CANCEL_AT : THRESHOLD)) {
                touch.current = null;
                refresh();
            } else {
                cancelTouch();
            }
        },
        onTouchCancel: cancelTouch,
    } : undefined;
    const contentStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: extra.get() }],
    }));
    const scroll = (
        <Animated.ScrollView
            scrollEventThrottle={16}
            {...props}
            ref={ref}
            style={WEB ? [props.style, styles.webScroll] : props.style}
            scrollViewOffset={offset}
            onScrollBeginDrag={beginDrag}
            onScrollEndDrag={endDrag}
        />
    );
    return (
        <View style={[styles.container, tideContainerStyle]} {...webEvents}>
            <Animated.View style={[styles.container, contentStyle]}>
                {ANDROID ? (
                    <GestureDetector gesture={pan}>
                        {scroll}
                    </GestureDetector>
                ) : scroll}
            </Animated.View>
            {enabled ? (
                <TideIndicator
                    top={progressViewOffset}
                    inset={inset}
                    scrollY={scrollY}
                    armed={armed}
                    hold={hold}
                    rotation={rotation}
                    complete={complete}
                />
            ) : null}
        </View>
    );
});

function TideIndicator({ top, inset, scrollY, armed, hold, rotation, complete }) {
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const blue = theme.themeColor;
    const distance = useDerivedValue(() => Math.max(0, -scrollY.get()));
    const progress = useDerivedValue(() => hold.get() || armed.get() ? 1 : Math.min(1, distance.get() / THRESHOLD));
    const position = useAnimatedStyle(() => ({
        opacity: Math.min(1, distance.get() / 36),
        transform: [
            { translateY: inset.get() + distance.get() / 2 },
            { scale: reducedMotion ? 1 : 0.55 + 0.45 * progress.get() },
        ],
    }));
    const spinner = useAnimatedStyle(() => ({
        opacity: 1 - complete.get(),
        transform: [{ rotate: `${rotation.get()}deg` }],
    }));
    const arc = useAnimatedProps(() => ({
        strokeDashoffset: RING * (1 - progress.get() * 0.81),
    }));
    const arrow = useAnimatedStyle(() => ({
        opacity: hold.get() ? 0 : 1,
        transform: [{ rotate: `${progress.get() * 291.6}deg` }],
    }));
    const level = useAnimatedStyle(() => ({
        transform: [
            { translateX: -20 * rotation.get() / 360 },
            { translateY: 9 * (1 - progress.get()) },
        ],
    }));
    const water = useAnimatedStyle(() => ({ opacity: 1 - complete.get() }));
    const check = useAnimatedStyle(() => ({ opacity: complete.get() }));

    return (
        <Animated.View pointerEvents="none" style={[styles.indicator, { top: top - 18 }, position]}>
            <Animated.View style={[StyleSheet.absoluteFill, spinner]}>
                <Svg width={36} height={36} viewBox="-18 -18 36 36">
                    <Circle r={13} fill="none" stroke={theme.tonal.primary30} strokeWidth={2.7} />
                    <AnimatedCircle
                        r={13} fill="none" stroke={blue} strokeWidth={2.7} strokeLinecap="round"
                        rotation={-90} strokeDasharray={[RING, RING]} animatedProps={arc}
                    />
                </Svg>
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, arrow]}>
                <Svg width={36} height={36} viewBox="-18 -18 36 36">
                    <Path d="M-3.4 -16.3L0 -13 -3.4 -9.7" stroke={blue} strokeWidth={2.35} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
            </Animated.View>
            <Animated.View style={[styles.water, water]}>
                <Animated.View style={level}>
                    <Svg width={40} height={30} viewBox="0 -10 40 30">
                        <Path d="M0 1q5-4 10 0t10 0t10 0t10 0v18h-40Z" fill={theme.coastCalendar.buoy} />
                        <Path d="M0 3q5 3 10 0t10 0t10 0t10 0v16h-40Z" fill={theme.themeColor} />
                    </Svg>
                </Animated.View>
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, check]}>
                <Svg width={36} height={36} viewBox="-18 -18 36 36">
                    <Circle r={13} fill={blue} />
                    <Path d="M-6 0L-1.8 4.3 6.5-4.5" fill="none" stroke={theme.trueWhite} strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
            </Animated.View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    webScroll: {
        overscrollBehaviorY: 'contain',
    },
    indicator: {
        position: 'absolute',
        alignSelf: 'center',
        width: 36,
        height: 36,
    },
    water: {
        position: 'absolute',
        left: 8,
        top: 8,
        width: 20,
        height: 20,
        borderRadius: 10,
        overflow: 'hidden',
    },
});

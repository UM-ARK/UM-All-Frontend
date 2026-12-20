import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { HeaderBackButton } from '@react-navigation/elements';
import { usePreventRemove } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
    Easing, interpolate, LayoutAnimationConfig, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { scale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { getNativeStackScreenOptions } from '../../../../navigation/nativeStackOptions';
import { renderTabStackScreens } from '../../../../navigation/sharedScreens';
import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import ArkEventRow from '../components/ArkEventRow';
import HomeFeedCard from './HomeFeedCard';

const Stack = createNativeStackNavigator();
const corner = scale(8);
const ease = Easing.bezier(0.25, 0.65, 0.29, 1);

export const homeCardDetailOptions = {
    presentation: 'transparentModal',
    animation: 'none',
    gestureEnabled: false,
    headerShown: false,
    contentStyle: { backgroundColor: 'transparent' },
};

// 首頁留在下層。拖動時整頁連同原生頂欄一起移動，放手才切回原卡片。
export default function HomeCardDetail({ route, navigation }) {
    const { cardFrame: frame, card, cardLayout } = route.params;
    const { theme } = useTheme();
    const isArkRow = cardLayout === 'arkPreview' || cardLayout === 'arkRow';
    const originBackground = cardLayout === 'arkPreview' ? theme.white : theme.bg_color;
    const { t } = useTranslation(['common', 'features', 'event', 'home', 'my']);
    const { width, height } = useWindowSizeClass();
    const reduced = useAppReducedMotion();
    const canZoom = !reduced && frame.width === width && frame.height === height;
    const [atRoot, setAtRoot] = useState(true);
    // UIKit 要在原位量度原生頂欄的安全區，首次佈局時不可把導覽棧縮到卡片內。
    const ready = useSharedValue(Platform.OS !== 'ios' || !canZoom);
    const folded = useSharedValue(canZoom ? 1 : 0);
    const drag = useSharedValue(0);
    const lift = useSharedValue(0);
    const closing = useSharedValue(false);
    const opened = useRef(false);
    const pendingBack = useRef(null);
    const finish = useCallback(() => {
        if (!navigation.isFocused()) {return;}
        if (pendingBack.current) {
            navigation.dispatch(pendingBack.current);
        } else {
            navigation.goBack();
        }
    }, [navigation]);

    const open = useCallback(() => {
        if (opened.current || closing.get()) {return;}
        opened.current = true;
        ready.set(true);
        folded.set(withTiming(0, { duration: 370, easing: ease }));
    }, [closing, folded, ready]);

    // Android 無原生轉場時以首次佈局為準，iOS 等透明頁真正出現在螢幕上。
    useLayoutEffect(() => {
        if (Platform.OS === 'android') {return undefined;}
        return navigation.addListener('transitionEnd', event => {
            if (!event.data.closing) {open();}
        });
    }, [navigation, open]);

    const close = useCallback(() => {
        'worklet';
        if (closing.get()) {return;}
        closing.set(true);
        folded.set(withTiming(1, { duration: canZoom ? 300 : 0, easing: ease }, done => {
            if (done) {scheduleOnRN(finish);}
        }));
    }, [canZoom, closing, finish, folded]);

    // Android 系統返回和沉浸式頂欄會直接要求離頁。只在卡片首層延後返回，
    // 內層討論、主辦方等頁面仍然逐頁退出。
    usePreventRemove(Platform.OS === 'android' && atRoot && canZoom, ({ data }) => {
        const back = data.action.type === 'GO_BACK' ||
            (data.action.type === 'POP' && data.action.payload?.count === 1);
        if (!back || (closing.get() && folded.get() === 1)) {
            navigation.dispatch(data.action);
            return;
        }
        pendingBack.current = data.action;
        close();
    });

    const pan = Gesture.Pan()
        .enabled(canZoom && atRoot)
        .activeOffsetX(12)
        .failOffsetX(-12)
        .failOffsetY([-10, 10])
        .onUpdate(event => {
            if (closing.get()) {return;}
            drag.set(Math.max(0, event.translationX));
            lift.set(event.translationY * 0.35);
        })
        .onEnd((event, success) => {
            if (success && event.velocityX > -300 && event.translationX + event.velocityX * 0.15 > width * 0.29) {
                close();
            }
        })
        .onFinalize(() => {
            if (closing.get()) {return;}
            const spring = { duration: 320, dampingRatio: 0.9, overshootClamping: true };
            drag.set(withSpring(0, spring));
            lift.set(withSpring(0, spring));
        });

    const visible = useAnimatedStyle(() => ({ opacity: ready.get() ? 1 : 0 }));
    const shade = useAnimatedStyle(() => ({
        opacity: (1 - folded.get()) * (0.44 - Math.min(1, drag.get() / width) * 0.24),
    }));
    // 外層只縮放裁切範圍，內層抵消額外的縱向縮放，避免每幀改動導覽棧佈局。
    const targetScale = frame.cardWidth / width;
    const cropRatio = frame.cardHeight / (targetScale * height);
    const sheet = useAnimatedStyle(() => {
        if (!canZoom || !ready.get()) {return { borderRadius: 0, transform: [] };}
        const p = folded.get();
        const dx = drag.get();
        const amount = Math.min(1, dx / width);
        const shrink = amount * 0.48;
        const size = (1 - shrink) * (1 - p) + targetScale * p;
        const x = dx * 0.66 + width * shrink / 2;
        const y = height * shrink / 2 + lift.get();
        return {
            borderRadius: (Math.min(1, amount * 7) * 12 * (1 - p) + corner * p) / size,
            transform: [
                { translateX: x * (1 - p) + (frame.x - frame.cardWidth / 2) * p },
                { translateY: y * (1 - p) + (frame.y - frame.cardHeight / 2) * p },
                { scaleX: size },
                { scaleY: size * (1 + (cropRatio - 1) * p) },
            ],
        };
    });
    const content = useAnimatedStyle(() => ({
        transform: [{ scaleY: canZoom && ready.get() ? 1 / (1 + (cropRatio - 1) * folded.get()) : 1 }],
    }));
    const preview = useAnimatedStyle(() => ({
        opacity: canZoom ? interpolate(folded.get(), [0.25, 0.8], [0, 1], 'clamp') : 0,
    }));

    // 詳情內繼續打開主辦方、討論等頁面時，保留原本的堆疊導覽。
    const goBack = useCallback(() => {
        close();
    }, [close]);
    const options = useMemo(() => ({ route: child }) => ({
        ...getNativeStackScreenOptions({ theme, reducedMotion: reduced, headerTitle: '' }),
        ...(child.params?.fromHomeCard ? {
            headerBackVisible: false,
            ...(isLiquidGlassSupported ? {
                unstable_headerLeftItems: () => [{
                    type: 'button', label: t('返回'), icon: { type: 'sfSymbol', name: 'chevron.backward' },
                    onPress: goBack,
                }],
            } : {
                headerLeft: props => <HeaderBackButton {...props} label="" onPress={goBack} />,
            }),
        } : {}),
    }), [goBack, reduced, t, theme]);

    return (
        <GestureHandlerRootView style={styles.root} onLayout={Platform.OS === 'android' ? open : undefined}>
            {canZoom ? (
                <Animated.View style={[visible, {
                    position: 'absolute', backgroundColor: originBackground,
                    left: frame.x - frame.cardWidth / 2, top: frame.y - frame.cardHeight / 2,
                    width: frame.cardWidth, height: frame.cardHeight,
                }]} />
            ) : null}
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.trueBlack }, shade]} />
            <GestureDetector gesture={pan}>
                <Animated.View style={[styles.sheet, { width, height, backgroundColor: theme.bg_color }, visible, sheet]}>
                    <Animated.View style={[styles.content, { width, height }, content]}>
                        <LayoutAnimationConfig skipEntering>
                            <Stack.Navigator
                                screenOptions={options}
                                screenListeners={{ state: event => setAtRoot(event.data.state.index === 0) }}>
                                {renderTabStackScreens(Stack, { theme, t })}
                            </Stack.Navigator>
                        </LayoutAnimationConfig>
                        <Animated.View
                            pointerEvents="none"
                            accessibilityElementsHidden
                            importantForAccessibility="no-hide-descendants"
                            style={[styles.preview, {
                                width: frame.cardWidth,
                                backgroundColor: originBackground,
                                transform: [{ scale: width / frame.cardWidth }],
                            }, preview]}>
                            {isArkRow ? (
                                <ArkEventRow event={card} transitionCopy />
                            ) : (
                                <HomeFeedCard item={card} cardWidth={frame.cardWidth} />
                            )}
                        </Animated.View>
                    </Animated.View>
                </Animated.View>
            </GestureDetector>
        </GestureHandlerRootView>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
    sheet: { transformOrigin: 'top left', overflow: 'hidden' },
    content: { transformOrigin: 'top left' },
    preview: { position: 'absolute', top: 0, left: 0, transformOrigin: 'top left' },
});

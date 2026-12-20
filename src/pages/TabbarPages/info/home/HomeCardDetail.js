import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HeaderBackButton } from '@react-navigation/elements';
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
import { trigger } from '../../../../utils/trigger';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import HomeFeedCard from './HomeFeedCard';

const Stack = createNativeStackNavigator();
const corner = scale(8);
const ease = Easing.bezier(0.25, 0.65, 0.29, 1);

// 首頁留在下層。拖動時整頁連同原生頂欄一起移動，放手才切回原卡片。
export default function HomeCardDetail({ route, navigation }) {
    const { cardFrame: frame, card } = route.params;
    const { theme } = useTheme();
    const { t } = useTranslation(['common', 'features', 'event', 'home', 'my']);
    const { width, height } = useWindowSizeClass();
    const reduced = useAppReducedMotion();
    const canZoom = !reduced && frame.width === width && frame.height === height;
    const [atRoot, setAtRoot] = useState(true);
    const folded = useSharedValue(canZoom ? 1 : 0);
    const drag = useSharedValue(0);
    const lift = useSharedValue(0);
    const closing = useSharedValue(false);
    const finish = useCallback(() => {
        if (navigation.isFocused()) {navigation.goBack();}
    }, [navigation]);

    // 透明頁實際出現在螢幕上後才展開，避免掛載內層頂欄時已播完動畫。
    useLayoutEffect(() => {
        const unsubscribe = navigation.addListener('transitionEnd', event => {
            if (event.data.closing || closing.get()) {return;}
            unsubscribe();
            folded.set(withTiming(0, { duration: 370, easing: ease }));
        });
        return unsubscribe;
    }, [closing, folded, navigation]);

    const close = useCallback(() => {
        'worklet';
        if (closing.get()) {return;}
        closing.set(true);
        folded.set(withTiming(1, { duration: canZoom ? 300 : 0, easing: ease }, done => {
            if (done) {scheduleOnRN(finish);}
        }));
    }, [canZoom, closing, finish, folded]);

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

    const shade = useAnimatedStyle(() => ({
        opacity: (1 - folded.get()) * (0.44 - Math.min(1, drag.get() / width) * 0.24),
    }));
    const sheet = useAnimatedStyle(() => {
        if (!canZoom) {return { height, borderRadius: 0, transform: [] };}
        const p = folded.get();
        const dx = drag.get();
        const amount = Math.min(1, dx / width);
        const shrink = amount * 0.48;
        const targetScale = frame.cardWidth / width;
        const size = (1 - shrink) * (1 - p) + targetScale * p;
        const clipHeight = height + (frame.cardHeight / targetScale - height) * p;
        const x = dx * 0.66 + width * shrink / 2;
        const y = height * shrink / 2 + lift.get();
        return {
            height: clipHeight,
            borderRadius: (Math.min(1, amount * 7) * 12 * (1 - p) + corner * p) / size,
            transform: [
                { translateX: x * (1 - p) + (frame.x - frame.cardWidth / 2) * p },
                { translateY: y * (1 - p) + (frame.y - frame.cardHeight / 2) * p },
                { scale: size },
            ],
        };
    });
    const preview = useAnimatedStyle(() => ({
        opacity: canZoom ? interpolate(folded.get(), [0.25, 0.8], [0, 1], 'clamp') : 0,
    }));

    // 詳情內繼續打開主辦方、討論等頁面時，保留原本的堆疊導覽。
    const goBack = useCallback(() => {
        trigger();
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
        <GestureHandlerRootView style={styles.root}>
            {canZoom ? (
                <View style={{
                    position: 'absolute', backgroundColor: theme.bg_color,
                    left: frame.x - frame.cardWidth / 2, top: frame.y - frame.cardHeight / 2,
                    width: frame.cardWidth, height: frame.cardHeight,
                }} />
            ) : null}
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.trueBlack }, shade]} />
            <GestureDetector gesture={pan}>
                <Animated.View style={[styles.sheet, { width, backgroundColor: theme.bg_color }, sheet]}>
                    <View style={{ width, height }}>
                        <LayoutAnimationConfig skipEntering>
                            <Stack.Navigator
                                screenOptions={options}
                                screenListeners={{ state: event => setAtRoot(event.data.state.index === 0) }}>
                                {renderTabStackScreens(Stack, { theme, t })}
                            </Stack.Navigator>
                        </LayoutAnimationConfig>
                    </View>
                    <Animated.View
                        pointerEvents="none"
                        accessibilityElementsHidden
                        style={[styles.preview, {
                            width: frame.cardWidth,
                            transform: [{ scale: width / frame.cardWidth }],
                        }, preview]}>
                        <HomeFeedCard item={card} cardWidth={frame.cardWidth} />
                    </Animated.View>
                </Animated.View>
            </GestureDetector>
        </GestureHandlerRootView>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
    sheet: { transformOrigin: 'top left', overflow: 'hidden' },
    preview: { position: 'absolute', top: 0, left: 0, transformOrigin: 'top left' },
});

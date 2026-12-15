import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
    Extrapolation,
    interpolate,
    interpolateColor,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { scale, verticalScale } from 'react-native-size-matters';
import Text from '../../../../../../components/AppText';
import { uiStyle } from '../../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../../contexts/ReducedMotionContext';
import { GlassView, isLiquidGlassSupported } from '../../../../../../utils/glassEffect';

const FirstLetterNavContainer = isLiquidGlassSupported ? GlassView : View;
const AnimatedText = Animated.createAnimatedComponent(Text);

const SIDE_MARGIN = scale(8);
const EDGE_MARGIN = verticalScale(8);
const NAV_SPRING = {
    stiffness: 200,
    damping: 25,
    mass: 0.5,
    overshootClamping: true,
};
// 高亮指標滑動用的彈簧：比拖動吸附略快，避免字母多時拖尾太長
const HIGHLIGHT_SPRING = {
    stiffness: 260,
    damping: 24,
    mass: 0.6,
};
const HIGHLIGHT_FADE_DURATION = 160;
const HIGHLIGHT_SCALE = 0.12;

/**
 * 單個字母。
 *
 * 顏色與字級由共用值 activeIndex 連續推導（距離越近越接近主題色），
 * 指標滑過時自然淡入淡出，唔使逐個字母切換 state。
 */
const FirstLetterItem = ({
    letter,
    index,
    activeIndex,
    theme,
    reducedMotion,
    onPress,
    onMeasure,
}) => {
    const animatedStyle = useAnimatedStyle(() => {
        const progress = interpolate(
            activeIndex.value,
            [index - 0.5, index, index + 0.5],
            [0, 1, 0],
            Extrapolation.CLAMP,
        );

        return {
            color: interpolateColor(
                progress,
                [0, 1],
                [theme.black.third, theme.themeColor],
            ),
            // 減少動態效果時只保留顏色變化，唔做縮放
            transform: reducedMotion
                ? []
                : [{ scale: 1 + progress * HIGHLIGHT_SCALE }],
        };
    });

    return (
        <Pressable
            style={{
                padding: scale(3),
                // 窄字母（如 I）都撐到同一欄寬，字母同指標先可以置中對齊
                minWidth: scale(22),
                alignItems: 'center',
                justifyContent: 'center',
            }}
            onPress={onPress}
            onLayout={onMeasure}
        >
            <AnimatedText
                style={[
                    { ...uiStyle.defaultText, fontSize: scale(15) },
                    animatedStyle,
                ]}
            >
                {letter}
            </AnimatedText>
        </Pressable>
    );
};

/**
 * 側邊首字母快速導航
 *
 * 預設貼右並垂直置中；可上下拖動，放手後吸附到上／中／下，
 * 避免蓋住篩選區或課程卡時無法移開。
 *
 * @param {string[]} firstLetterList 可見課程代碼首字母
 * @param {Object} scrollData 字母 → 滾動偏移（呼叫端使用，元件本身不讀）
 * @param {string} [activeLetter] 目前捲到嘅字母，會以主題色高亮並有滑動指標
 * @param {Object} theme 主題色
 * @param {Function} onScrollTo 點字母後滾到對應課程
 * @param {number} [topInset=0] 頂部浮層佔用高度（搜尋列等）
 * @param {number} [bottom=0] 底部浮層佔用高度（Tab Bar 等）
 */
const FirstLetterNav = ({
    firstLetterList,
    scrollData,
    activeLetter,
    theme,
    onScrollTo,
    topInset = 0,
    bottom = 0,
}) => {
    const translateY = useSharedValue(0);
    const startY = useSharedValue(0);
    const [containerHeight, setContainerHeight] = useState(0);
    const [navHeight, setNavHeight] = useState(0);
    const [itemHeight, setItemHeight] = useState(0);
    const reducedMotion = useAppReducedMotion();
    // 高亮指標位置（以字母索引為單位）與顯隱
    const activeIndex = useSharedValue(-1);
    const highlightOpacity = useSharedValue(0);
    const itemHeightValue = useSharedValue(0);

    const activeIndexTarget = (firstLetterList || []).indexOf(activeLetter);

    useEffect(() => {
        itemHeightValue.value = itemHeight;
    }, [itemHeight, itemHeightValue]);

    useEffect(() => {
        const hasActive = activeIndexTarget >= 0;
        if (reducedMotion) {
            activeIndex.value = activeIndexTarget;
            highlightOpacity.value = hasActive ? 1 : 0;
            return;
        }
        // 無高亮時指標原地淡出，唔好跳走；下次有高亮先由原位滑入
        if (hasActive) {
            activeIndex.value = withSpring(activeIndexTarget, HIGHLIGHT_SPRING);
        }
        highlightOpacity.value = withTiming(hasActive ? 1 : 0, { duration: HIGHLIGHT_FADE_DURATION });
    }, [activeIndex, activeIndexTarget, highlightOpacity, reducedMotion]);

    const handleMeasureItem = useCallback(event => {
        const nextHeight = event.nativeEvent.layout.height;
        setItemHeight(currentHeight => (
            Math.abs(currentHeight - nextHeight) > 0.5 ? nextHeight : currentHeight
        ));
    }, []);

    const minY = topInset + EDGE_MARGIN;
    const maxY = Math.max(
        minY,
        containerHeight - bottom - navHeight - EDGE_MARGIN,
    );
    // 尚未量到尺寸時先靠可用區頂部，量完後置中
    const baseTop = containerHeight > 0 && navHeight > 0
        ? (minY + maxY) / 2
        : minY;
    const maxUpOffset = Math.max(0, baseTop - minY);
    const maxDownOffset = Math.max(0, maxY - baseTop);

    // 可用範圍變更時，把目前偏移夾回合法區間
    useEffect(() => {
        translateY.value = Math.max(
            -maxUpOffset,
            Math.min(maxDownOffset, translateY.value),
        );
    }, [maxDownOffset, maxUpOffset, translateY]);

    const panGesture = useMemo(
        () =>
            Gesture.Pan()
                // 小位移先當點字母，超過門檻才進入拖動
                .minDistance(scale(8))
                .onStart(() => {
                    startY.value = translateY.value;
                })
                .onUpdate(event => {
                    translateY.value = Math.max(
                        -maxUpOffset,
                        Math.min(maxDownOffset, startY.value + event.translationY),
                    );
                })
                .onEnd(() => {
                    const points = [-maxUpOffset, 0, maxDownOffset];
                    let nearest = points[0];
                    let nearestDistance = Infinity;
                    for (let i = 0; i < points.length; i++) {
                        const distance = Math.abs(translateY.value - points[i]);
                        if (distance < nearestDistance) {
                            nearestDistance = distance;
                            nearest = points[i];
                        }
                    }
                    translateY.value = withSpring(nearest, NAV_SPRING);
                }),
        [maxDownOffset, maxUpOffset, startY, translateY],
    );

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: translateY.value }],
    }));

    const indicatorStyle = useAnimatedStyle(() => ({
        opacity: highlightOpacity.value,
        transform: [{ translateY: activeIndex.value * itemHeightValue.value }],
    }));

    if ((firstLetterList || []).length <= 1) {
        return null;
    }

    const borderRadius = scale(8);

    return (
        <View
            pointerEvents="box-none"
            style={StyleSheet.absoluteFill}
            onLayout={event => {
                setContainerHeight(event.nativeEvent.layout.height);
            }}
        >
            <GestureDetector gesture={panGesture}>
                <Animated.View
                    style={[
                        {
                            position: 'absolute',
                            right: SIDE_MARGIN,
                            top: baseTop,
                            borderRadius,
                            ...(isLiquidGlassSupported ? theme.viewShadow : {}),
                        },
                        animatedStyle,
                    ]}
                    onLayout={event => {
                        setNavHeight(event.nativeEvent.layout.height);
                    }}
                >
                    <FirstLetterNavContainer style={{
                        justifyContent: 'center',
                        alignItems: 'center',
                        borderRadius,
                        padding: scale(3),
                        ...(isLiquidGlassSupported ? {
                            overflow: 'hidden',
                        } : {
                            backgroundColor: theme.white,
                            ...theme.floatingShadow,
                        }),
                    }}>
                        {/* alignItems: center：每個字母按自身寬度置中，唔會被拉成左對齊 */}
                        <View style={{ alignItems: 'center' }}>
                            {/* 高亮指標：跟住 activeIndex 滑動，字母本身唔需要各自切換底色 */}
                            <Animated.View
                                pointerEvents="none"
                                style={[
                                    {
                                        position: 'absolute',
                                        top: 0,
                                        left: 0,
                                        right: 0,
                                        height: itemHeight,
                                        borderRadius: scale(6),
                                        backgroundColor: theme.tonal.primary15,
                                    },
                                    indicatorStyle,
                                ]}
                            />
                            {firstLetterList.map((letter, index) => (
                                <FirstLetterItem
                                    key={letter}
                                    letter={letter}
                                    index={index}
                                    activeIndex={activeIndex}
                                    theme={theme}
                                    reducedMotion={reducedMotion}
                                    onPress={() => onScrollTo(letter)}
                                    // 字母等高，量第一個即可；清單換咗首字母會重新掛載再量
                                    onMeasure={index === 0 ? handleMeasureItem : undefined}
                                />
                            ))}
                        </View>
                    </FirstLetterNavContainer>
                </Animated.View>
            </GestureDetector>
        </View>
    );
};

export default FirstLetterNav;

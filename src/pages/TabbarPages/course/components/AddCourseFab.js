import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Books } from 'phosphor-react-native/src/icons/Books';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import { scale, verticalScale } from 'react-native-size-matters';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
    GlassView,
    isLiquidGlassSupported,
} from '../../../../utils/glassEffect';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { t } from 'i18next';

import { useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import TouchableScale from '../../../../components/TouchableScale';

const FAB_FADE_MS = 220;
const FAB_SIZE = scale(44);
const FAB_GAP = verticalScale(4);
const FAB_SIDE_MARGIN = scale(16);
const FAB_TOP_MARGIN = verticalScale(16);
// iOS 26 UIVisualEffectView：父層 opacity 到 0 後液態玻璃會永久失效，隱藏時需留極低透明度
const FAB_HIDDEN_OPACITY = isLiquidGlassSupported ? 0.02 : 0;
const FAB_SPRING = {
    stiffness: 200,
    damping: 25,
    mass: 0.5,
    overshootClamping: true,
};

/**
 * 課表段落右下角浮動操作列：加課 → 課程目錄。
 *
 * 清空收進頂欄 ⋯ 選單，避免低頻危險操作長期遮擋課表；
 * 課程目錄切到隔壁段落，與搵課頁底部課表膠囊對稱；
 * 整組按鈕可拖動，放手後吸附到左右兩側的上／中／下位置；
 * sheet 展開時由呼叫端以 visible=false 淡出（會被 sheet 蓋住）。
 *
 * @param {number} bottom 距底部距離（呼叫端需扣掉 Tab Bar 高度）
 * @param {Function} onAddPress 開啟加課 sheet
 * @param {Function} [onSearchPress] 跳轉到搵課段落；未提供時（寬屏分屏，搵課就在旁邊）不渲染該按鈕
 * @param {boolean} [visible] 是否可見（關閉時淡出，不卸載以保留動畫）
 */
const AddCourseFab = ({
    bottom,
    onAddPress,
    onSearchPress,
    visible = true,
}) => {
    const { theme } = useTheme();
    const { black, white, floatingShadow } = theme;
    // 從隱藏恢復顯示時 remount 玻璃，避免曾被 opacity:0 弄壞後無法自癒
    const [glassKey, setGlassKey] = useState(0);
    const wasVisibleRef = useRef(visible);
    const opacity = useSharedValue(visible ? 1 : FAB_HIDDEN_OPACITY);
    const translateX = useSharedValue(0);
    const translateY = useSharedValue(0);
    const startX = useSharedValue(0);
    const startY = useSharedValue(0);
    const containerWidth = useSharedValue(0);
    const containerHeight = useSharedValue(0);
    const hasSearchButton = typeof onSearchPress === 'function';
    const stackHeight = hasSearchButton ? FAB_SIZE * 2 + FAB_GAP : FAB_SIZE;

    useEffect(() => {
        if (
            visible &&
            isLiquidGlassSupported &&
            !wasVisibleRef.current
        ) {
            setGlassKey(key => key + 1);
        }
        wasVisibleRef.current = visible;
        opacity.value = withTiming(visible ? 1 : FAB_HIDDEN_OPACITY, {
            duration: FAB_FADE_MS,
        });
    }, [opacity, visible]);

    const animatedStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [
            { translateX: translateX.value },
            { translateY: translateY.value },
        ],
    }));

    const panGesture = useMemo(
        () =>
            Gesture.Pan()
                .minDistance(scale(8))
                .onStart(() => {
                    startX.value = translateX.value;
                    startY.value = translateY.value;
                })
                .onUpdate(event => {
                    const maxLeftOffset = Math.max(
                        0,
                        containerWidth.value -
                        FAB_SIDE_MARGIN * 2 -
                        FAB_SIZE,
                    );
                    const maxUpOffset = Math.max(
                        0,
                        containerHeight.value -
                        bottom -
                        FAB_TOP_MARGIN -
                        stackHeight,
                    );

                    translateX.value = Math.max(
                        -maxLeftOffset,
                        Math.min(0, startX.value + event.translationX),
                    );
                    translateY.value = Math.max(
                        -maxUpOffset,
                        Math.min(0, startY.value + event.translationY),
                    );
                })
                .onEnd(() => {
                    const maxLeftOffset = Math.max(
                        0,
                        containerWidth.value -
                        FAB_SIDE_MARGIN * 2 -
                        FAB_SIZE,
                    );
                    const maxUpOffset = Math.max(
                        0,
                        containerHeight.value -
                        bottom -
                        FAB_TOP_MARGIN -
                        stackHeight,
                    );
                    const horizontalPoints = [-maxLeftOffset, 0];
                    const verticalPoints = [
                        -maxUpOffset,
                        -maxUpOffset / 2,
                        0,
                    ];
                    let nearestX = 0;
                    let nearestY = 0;
                    let nearestDistance = Infinity;

                    for (let xIndex = 0; xIndex < horizontalPoints.length; xIndex++) {
                        for (let yIndex = 0; yIndex < verticalPoints.length; yIndex++) {
                            const offsetX =
                                translateX.value - horizontalPoints[xIndex];
                            const offsetY =
                                translateY.value - verticalPoints[yIndex];
                            const distance =
                                offsetX * offsetX + offsetY * offsetY;

                            if (distance < nearestDistance) {
                                nearestDistance = distance;
                                nearestX = horizontalPoints[xIndex];
                                nearestY = verticalPoints[yIndex];
                            }
                        }
                    }

                    translateX.value = withSpring(nearestX, FAB_SPRING);
                    translateY.value = withSpring(nearestY, FAB_SPRING);
                }),
        [
            bottom,
            containerHeight,
            containerWidth,
            stackHeight,
            startX,
            startY,
            translateX,
            translateY,
        ],
    );

    const styles = useMemo(() => {
        return {
            stack: {
                position: 'absolute',
                right: FAB_SIDE_MARGIN,
                bottom,
                alignItems: 'flex-end',
                rowGap: FAB_GAP,
            },
            pill: {
                alignItems: 'center',
                justifyContent: 'center',
                width: FAB_SIZE,
                height: FAB_SIZE,
                borderRadius: FAB_SIZE / 2,
                overflow: 'hidden',
                backgroundColor: isLiquidGlassSupported ? null : white,
            },
            pillShadow: isLiquidGlassSupported
                ? null
                : {
                    borderRadius: FAB_SIZE / 2,
                    ...floatingShadow,
                },
        };
    }, [bottom, floatingShadow, white]);

    return (
        <View
            pointerEvents={visible ? 'box-none' : 'none'}
            style={StyleSheet.absoluteFill}
            onLayout={event => {
                const { width, height } = event.nativeEvent.layout;
                containerWidth.value = width;
                containerHeight.value = height;

                const maxLeftOffset = Math.max(
                    0,
                    width - FAB_SIDE_MARGIN * 2 - FAB_SIZE,
                );
                const maxUpOffset = Math.max(
                    0,
                    height - bottom - FAB_TOP_MARGIN - stackHeight,
                );
                translateX.value = Math.max(
                    -maxLeftOffset,
                    Math.min(0, translateX.value),
                );
                translateY.value = Math.max(
                    -maxUpOffset,
                    Math.min(0, translateY.value),
                );
            }}>
            <GestureDetector gesture={panGesture}>
                <Animated.View style={[styles.stack, animatedStyle]}>
                    <TouchableScale
                        onPress={() => {
                            trigger();
                            onAddPress?.();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={t('加課', { ns: 'timetable' })}
                        hitSlop={scale(8)}
                        style={styles.pillShadow}>
                        <GlassView
                            key={`add-${glassKey}`}
                            isInteractive
                            style={styles.pill}>
                            <PhosphorFeatureIcon
                                name="plus"
                                weight="regular"
                                size={scale(24)}
                                color={black.third}
                            />
                        </GlassView>
                    </TouchableScale>

                    {hasSearchButton ? (
                        <TouchableScale
                            onPress={() => {
                                trigger();
                                onSearchPress();
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={t('搵課')}
                            hitSlop={scale(8)}
                            style={styles.pillShadow}>
                            <GlassView
                                key={`search-${glassKey}`}
                                isInteractive
                                style={styles.pill}>
                                <Books
                                    weight="duotone"
                                    size={scale(21)}
                                    color={black.third}
                                />
                            </GlassView>
                        </TouchableScale>
                    ) : null}
                </Animated.View>
            </GestureDetector>
        </View>
    );
};

export default AddCourseFab;

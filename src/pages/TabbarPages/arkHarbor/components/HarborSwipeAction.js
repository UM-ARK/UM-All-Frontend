import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';

import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { ReduceMotion, useAnimatedStyle } from 'react-native-reanimated';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';

const actionWidth = Math.min(scale(106), 136);

const RightAction = ({ translation, label, onPress, bubble }) => {
    const { theme } = useTheme();
    // 列表和氣泡都有透明部分，按鈕跟着內容移入，收起時完全留在畫面外。
    const slide = useAnimatedStyle(() => ({
        transform: [{ translateX: actionWidth + translation.value }],
    }));
    return (
        <Animated.View style={[styles.action, bubble && styles.bubbleInset, slide]}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={onPress}
                style={[styles.button, bubble && styles.rounded, { backgroundColor: theme.unread }]}>
                <Text style={[styles.label, { color: theme.trueWhite }]}>{label}</Text>
            </ScalePressable>
        </Animated.View>
    );
};

const HarborSwipeAction = ({ children, itemKey, activeRow, label, onPress, bubble = false }) => {
    const row = useRef(null);
    const handle = useMemo(() => ({ close: () => row.current?.close() }), []);
    const reducedMotion = useAppReducedMotion();
    const closeOtherRow = () => {
        if (activeRow.current !== handle) {
            activeRow.current?.close();
        }
    };

    useLayoutEffect(() => {
        const current = row.current;
        return () => {
            // FlashList 重用同一列時，不把上一個項目的展開狀態帶過去。
            if (activeRow.current === handle) {
                activeRow.current = null;
                current?.reset();
                current?.close();
            }
        };
    }, [activeRow, handle, itemKey]);

    return (
        <ReanimatedSwipeable
            ref={row}
            overshootRight={false}
            dragOffsetFromRight={-16}
            animationOptions={reducedMotion ? { reduceMotion: ReduceMotion.Always } : undefined}
            onTouchStart={closeOtherRow}
            onSwipeableWillOpen={() => {
                closeOtherRow();
                activeRow.current = handle;
            }}
            onSwipeableClose={() => {
                if (activeRow.current === handle) {
                    activeRow.current = null;
                }
            }}
            renderRightActions={(_, translation) => (
                <RightAction
                    translation={translation}
                    label={label}
                    bubble={bubble}
                    onPress={() => {
                        row.current?.close();
                        onPress();
                    }}
                />
            )}>
            {children}
        </ReanimatedSwipeable>
    );
};

const styles = StyleSheet.create({
    action: { width: actionWidth },
    bubbleInset: { paddingVertical: verticalScale(3), paddingRight: scale(10) },
    rounded: { borderRadius: scale(16) },
    button: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: scale(4) },
    label: { ...uiStyle.defaultText, fontSize: Math.min(scale(14), 18), fontWeight: '600', textAlign: 'center' },
});

export default HarborSwipeAction;

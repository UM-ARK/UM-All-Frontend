import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { scale } from 'react-native-size-matters';

import { useTheme } from '../../../../components/ThemeContext';
import { GlassView, isLiquidGlassSupported } from '../../../../utils/glassEffect';

// 玻璃只墊在各個控制項下，輸入框本身保留原生文字選取和焦點。
const HarborBubbleGlass = memo(({ tintColor }) => {
    const { theme } = useTheme();
    if (!isLiquidGlassSupported) {
        return (
            <View
                pointerEvents="none"
                style={[styles.surface, theme.viewShadow, { backgroundColor: tintColor || theme.white }]}
            />
        );
    }
    return (
        <GlassView
            pointerEvents="none"
            glassEffectStyle="regular"
            colorScheme={theme.isLight ? 'light' : 'dark'}
            tintColor={tintColor}
            style={styles.surface}
        />
    );
});

const styles = StyleSheet.create({
    surface: {
        ...StyleSheet.absoluteFill,
        borderRadius: scale(20),
    },
});

export default HarborBubbleGlass;

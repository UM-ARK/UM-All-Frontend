import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { scale } from 'react-native-size-matters';
import Svg, { Defs, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg';

import { useTheme } from '../../../../components/ThemeContext';

// 船帆、紙飛機和海浪只畫在列表背後，不隨每個氣泡重繪。
export const HarborBubbleBackground = memo(() => {
    const { theme } = useTheme();

    return (
        <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[StyleSheet.absoluteFill, { backgroundColor: theme.homeCoast.shallow }]}>
            <Svg width="100%" height="100%">
                <Defs>
                    <LinearGradient id="harborSea" x1="0%" y1="0%" x2="75%" y2="100%">
                        <Stop offset="0" stopColor={theme.serviceCoast.dawn.shallow} />
                        <Stop
                            offset="0.5"
                            stopColor={theme.featureIconTones.green.foreground}
                            stopOpacity={theme.isLight ? 0.09 : 0.07}
                        />
                        <Stop offset="1" stopColor={theme.themeColorUltraLight} />
                    </LinearGradient>
                    <Pattern
                        id="harborSails"
                        width={scale(122)}
                        height={scale(126)}
                        viewBox="0 0 140 144"
                        patternUnits="userSpaceOnUse">
                        <Path
                            d="M12 32h30l-7 7H18z M26 30V10L14 30z M29 15l10 15H29z
                                M84 43l3 7 8 1-6 6 2 8-7-4-7 4 2-8-6-6 8-1z
                                M27 86l30-9-12 23-7-9-8 3 3-5z M33 89l24-12
                                M93 112l16 3 6-17-16-2-6 16-14-8 6-16 14 8
                                M8 126q5 7 11 0 5 7 11 0 M117 20q6-11 10 0t-10 13q-16-12-7-17 6-1 7 4z
                                M61 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M126 76a3 3 0 1 1-6 0 3 3 0 1 1 6 0"
                            fill="none"
                            stroke={theme.accentForeground}
                            strokeOpacity={0.1}
                            strokeWidth={1.3}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </Pattern>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#harborSea)" />
                <Rect width="100%" height="100%" fill="url(#harborSails)" />
            </Svg>
        </View>
    );
});

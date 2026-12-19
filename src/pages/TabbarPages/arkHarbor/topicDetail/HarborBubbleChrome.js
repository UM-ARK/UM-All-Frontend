import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { FishSimple } from 'phosphor-react-native/src/icons/FishSimple';
import { Lighthouse } from 'phosphor-react-native/src/icons/Lighthouse';
import { Sailboat } from 'phosphor-react-native/src/icons/Sailboat';
import { Waves } from 'phosphor-react-native/src/icons/Waves';
import { scale } from 'react-native-size-matters';
import Svg, { Defs, G, LinearGradient, Pattern, Rect, Stop } from 'react-native-svg';

import { useTheme } from '../../../../components/ThemeContext';
import { phosphorFeatureIcons as icons } from '../../info/home/search/components/PhosphorFeatureIcon';

// 每項依次為圖示、中心座標、大小及旋轉角度。整頁共用同一塊底紋。
const harborMotifs = [
    [Sailboat, 25, 26, 32, -9],
    [icons.sparkles, 71, 42, 15, 12],
    [icons['book-open'], 112, 21, 27, 16],
    [icons.heart, 180, 39, 23, -14],
    [icons.compass, 245, 23, 31, 9],
    [icons.sparkles, 16, 65, 14, -12],
    [icons['paper-plane-tilt'], 49, 88, 28, 13],
    [icons.sun, 92, 78, 22, 8],
    [icons.coffee, 135, 76, 25, -11],
    [Waves, 211, 92, 26, 6],
    [icons.star, 272, 68, 17, 17],
    [icons.star, 19, 136, 19, -13],
    [icons['graduation-cap'], 90, 129, 33, -8],
    [FishSimple, 167, 134, 27, 18],
    [icons.star, 213, 132, 15, -15],
    [Lighthouse, 250, 145, 32, 10],
    [icons.camera, 46, 184, 27, 14],
    [icons.notebook, 86, 174, 24, -13],
    [icons.sparkles, 117, 172, 14, -8],
    [icons.anchor, 151, 201, 31, -18],
    [icons['message-circle'], 215, 185, 23, 9],
    [icons.heart, 268, 219, 21, 13],
    [Waves, 20, 245, 24, -7],
    [icons['pencil-simple'], 84, 226, 26, -14],
    [icons.star, 192, 248, 16, 11],
    [icons.sparkles, 237, 235, 17, 7],
    [icons.map, 62, 284, 29, 11],
    [icons.moon, 128, 272, 23, -12],
    [icons.envelope, 174, 290, 23, 14],
    [icons['paper-plane-tilt'], 231, 281, 30, -16],
];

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
                        width={scale(288)}
                        height={scale(312)}
                        viewBox="0 0 288 312"
                        patternUnits="userSpaceOnUse">
                        {harborMotifs.map(([Icon, x, y, size, angle]) => (
                            <G
                                key={`${x}-${y}`}
                                transform={`translate(${x} ${y}) rotate(${angle}) translate(${-size / 2} ${-size / 2})`}>
                                <Icon
                                    size={size}
                                    weight={size < 22 ? 'regular' : 'light'}
                                    color={theme.accentForeground + '16'}
                                />
                            </G>
                        ))}
                    </Pattern>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#harborSea)" />
                <Rect width="100%" height="100%" fill="url(#harborSails)" />
            </Svg>
        </View>
    );
});

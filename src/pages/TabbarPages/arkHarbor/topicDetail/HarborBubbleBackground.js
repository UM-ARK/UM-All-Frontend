import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '../../../../components/ThemeContext';
import HarborWallpaperPattern from './HarborWallpaperPattern';

// 由遠至近疊加三處柔光，圖案則使用固定尺寸，分欄時不會被拉長。
const highlights = [
    { key: 'bottomLeft', cx: '10%', cy: '99%', rx: '82%', ry: '67%' },
    { key: 'right', cx: '98%', cy: '35%', rx: '66%', ry: '60%' },
    { key: 'topLeft', cx: '3%', cy: '4%', rx: '88%', ry: '87%' },
];

const HarborBubbleBackground = memo(({ wallpaper }) => {
    const { theme } = useTheme();
    const palette = wallpaper ?? theme.harborWallpaper;

    return (
        <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[StyleSheet.absoluteFill, { backgroundColor: palette.right }]}>
            <Svg width="100%" height="100%">
                <Defs>
                    <LinearGradient id="harborBase" x1="0%" y1="0%" x2="100%" y2="100%">
                        <Stop offset="0" stopColor={palette.right} />
                        <Stop offset="1" stopColor={palette.bottomRight} />
                    </LinearGradient>
                    {highlights.map(({ key, ...position }) => (
                        <RadialGradient key={key} id={key} {...position}>
                            <Stop offset="0" stopColor={palette[key]} />
                            <Stop offset="1" stopColor={palette[key]} stopOpacity={0} />
                        </RadialGradient>
                    ))}
                    <HarborWallpaperPattern ink={palette.ink} />
                </Defs>
                <Rect width="100%" height="100%" fill="url(#harborBase)" />
                {highlights.map(({ key }) => (
                    <Rect key={key} width="100%" height="100%" fill={`url(#${key})`} />
                ))}
                <Rect width="100%" height="100%" fill="url(#harborIcons)" />
            </Svg>
        </View>
    );
});

export default HarborBubbleBackground;

import React, { memo, useMemo, useState } from 'react';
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
    const pattern = useMemo(() => <HarborWallpaperPattern ink={palette.ink} />, [palette.ink]);
    const [size, setSize] = useState({ width: '100%', height: '100%' });

    // 首幀先鋪滿，量度後用實際尺寸更新矩形，避免原生 SVG 沿用舊的百分比路徑。
    const handleLayout = event => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) {
            setSize(current => current.width === width && current.height === height ? current : { width, height });
        }
    };

    return (
        <View
            onLayout={handleLayout}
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
                    {pattern}
                </Defs>
                <Rect {...size} fill="url(#harborBase)" />
                {highlights.map(({ key }) => (
                    <Rect key={key} {...size} fill={`url(#${key})`} />
                ))}
                <Rect {...size} fill="url(#harborIcons)" />
            </Svg>
        </View>
    );
});

export default HarborBubbleBackground;

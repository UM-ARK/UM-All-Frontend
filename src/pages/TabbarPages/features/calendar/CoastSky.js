import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { verticalScale } from 'react-native-size-matters';

import { useTheme } from '../../../../components/ThemeContext';
import { useForeground } from '../../../../utils/useForeground';

export const SKY_GAP = verticalScale(12);
const MINUTE = 60000;
const SUNRISE = 6 * 60;
const SUNSET = 19 * 60;
const DAY_LENGTH = SUNSET - SUNRISE;
const NIGHT_LENGTH = 24 * 60 - DAY_LENGTH;

// 固定澳門夏日作息。跨過午夜後，月亮繼續走昨晚開始的同一段圓弧。
function coastTime(now) {
    const minute = (Math.floor(now / MINUTE) + 8 * 60) % (24 * 60);
    if (minute < SUNRISE || minute >= SUNSET) {
        const elapsed = minute >= SUNSET ? minute - SUNSET : minute + 24 * 60 - SUNSET;
        return { period: 'night', progress: elapsed / NIGHT_LENGTH };
    }
    return {
        period: minute < 8 * 60 ? 'dawn' : minute < 17 * 60 ? 'day' : 'dusk',
        progress: (minute - SUNRISE) / DAY_LENGTH,
    };
}

export function useSummerCoast(enabled = true) {
    const { theme } = useTheme();
    const active = useForeground(useIsFocused() && enabled);
    const initial = coastTime(Date.now());
    const [period, setPeriod] = useState(initial.period);
    const progress = useSharedValue(initial.progress);

    useEffect(() => {
        if (!active) {
            return;
        }
        let timer;
        const update = () => {
            const now = Date.now();
            const current = coastTime(now);
            setPeriod(current.period);
            progress.set(current.progress);
            timer = setTimeout(update, MINUTE - now % MINUTE);
        };
        update();
        return () => clearTimeout(timer);
    }, [active, progress]);

    return { coast: theme.serviceCoast[period], progress };
}

export default function CoastSky({ coast, progress, width, waveHeight }) {
    const { theme } = useTheme();
    const horizon = SKY_GAP + waveHeight * 0.56;
    const radius = Math.min(12, horizon * 0.29);
    const size = radius * 3.2;
    const orbit = useAnimatedStyle(() => {
        // 以海平線中點為圓心，只壓縮垂直半徑，讓日月留在搜尋框之下。
        const angle = Math.PI * progress.get();
        const x = width / 2 - Math.max(0, (width - size) / 2) * Math.cos(angle);
        const y = horizon - radius * 0.4 - (horizon - radius * 1.6) * Math.sin(angle);
        return { transform: [{ translateX: x - size / 2 }, { translateY: y - size / 2 }] };
    });

    return (
        <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={StyleSheet.absoluteFill}>
            {coast.moon ? (
                <Svg width="100%" height={horizon}>
                    <Circle cx="12%" cy="45%" r={1} fill={theme.trueWhite} />
                    <Circle cx="29%" cy="68%" r={1.3} fill={coast.moon} />
                    <Circle cx="64%" cy="24%" r={1} fill={theme.trueWhite} />
                    <Circle cx="81%" cy="55%" r={1.4} fill={coast.moon} />
                    <Circle cx="92%" cy="24%" r={0.8} fill={theme.trueWhite} />
                </Svg>
            ) : null}
            {width > 0 ? (
                <Animated.View style={[{ position: 'absolute', width: size, height: size }, orbit]}>
                    <Svg width={size} height={size} viewBox="0 0 32 32">
                        <Circle cx="16" cy="16" r="16" fill={coast.moon || coast.sun} opacity={coast.moon ? 0.1 : 0.24} />
                        {coast.moon ? (
                            <Path d="M17 6 A10 10 0 1 0 26 19 A9 9 0 0 1 17 6Z" fill={coast.moon} />
                        ) : (
                            <Circle cx="16" cy="16" r="10" fill={coast.sun} stroke={theme.trueWhite} strokeWidth="1.2" />
                        )}
                    </Svg>
                </Animated.View>
            ) : null}
        </View>
    );
}

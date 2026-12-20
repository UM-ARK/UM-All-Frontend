import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';

import ScalePressable from './ScalePressable';
import { useTheme } from './ThemeContext';
import { trigger } from '../utils/trigger';

const BUTTON_SIZE = 36;

/**
 * Android 沉浸式封面頁返回鈕：深色半透明圓 + 白箭頭，
 * 在淺色／深色海報上都能辨識觸控範圍（不跟隨主題切換）。
 * iOS 請沿用原生返回鈕（含 Liquid Glass 膠囊），不要使用此元件。
 */
export default function ImmersiveHeaderBackButton({ navigation }) {
    const { theme } = useTheme();

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={8}
            onPress={() => {
                trigger();
                navigation.goBack();
            }}
            style={styles.pressable}>
            <View
                style={[
                    styles.circle,
                    { borderColor: `${theme.trueWhite}73` },
                ]}>
                {Platform.OS === 'ios' ? (
                    <BlurView
                        intensity={36}
                        tint="systemUltraThinMaterialDark"
                        style={StyleSheet.absoluteFill}
                    />
                ) : null}
                <View
                    pointerEvents="none"
                    style={[
                        StyleSheet.absoluteFill,
                        { backgroundColor: `${theme.trueBlack}A8` },
                    ]}
                />
                <PhosphorFeatureIcon
                    weight="regular"
                    name="caret-left"
                    size={20}
                    color={theme.trueWhite}
                    style={styles.icon}
                />
            </View>
        </ScalePressable>
    );
}

const styles = StyleSheet.create({
    pressable: {
        width: BUTTON_SIZE,
        height: BUTTON_SIZE,
        borderRadius: BUTTON_SIZE / 2,
    },
    circle: {
        width: BUTTON_SIZE,
        height: BUTTON_SIZE,
        borderRadius: BUTTON_SIZE / 2,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    icon: {
        marginLeft: -1,
    },
});

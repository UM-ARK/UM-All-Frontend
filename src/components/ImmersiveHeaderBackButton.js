import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Ionicons from '@react-native-vector-icons/ionicons';

import ScalePressable from './ScalePressable';
import { useTheme } from './ThemeContext';
import { trigger } from '../utils/trigger';

const BUTTON_SIZE = 36;

/**
 * 沉浸式封面頁返回鈕：圓形、可辨識觸控範圍，對齊 iOS 26 液態玻璃返回膠囊。
 * 自身帶淺色底，不隨封面／內容切換改色。
 */
export default function ImmersiveHeaderBackButton({ navigation }) {
    const { theme } = useTheme();
    const fill = Platform.OS === 'ios'
        ? `${theme.trueWhite}B8`
        : `${theme.trueWhite}F0`;

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={6}
            onPress={() => {
                trigger();
                navigation.goBack();
            }}
            style={styles.pressable}>
            <View
                style={[
                    styles.circle,
                    { borderColor: `${theme.trueBlack}14` },
                ]}>
                {Platform.OS === 'ios' ? (
                    <BlurView
                        intensity={48}
                        tint="systemUltraThinMaterialLight"
                        style={StyleSheet.absoluteFill}
                    />
                ) : null}
                <View
                    pointerEvents="none"
                    style={[
                        StyleSheet.absoluteFill,
                        { backgroundColor: fill },
                    ]}
                />
                <Ionicons
                    name="chevron-back"
                    size={20}
                    color={theme.trueBlack}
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

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { WarningCircle } from 'phosphor-react-native/src/icons/WarningCircle';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from './AppText';
import ScalePressable from './ScalePressable';
import { uiStyle, useTheme } from './ThemeContext';

// 仍有可讀資料時在內容旁提示，讓使用者保留目前位置。
export default function InlineRetry({ message, actionLabel, onRetry, disabled = false, style, numberOfLines = 2 }) {
    const { theme } = useTheme();
    return (
        <View style={[
            styles.row,
            { backgroundColor: theme.tonal.unread15, borderColor: theme.tonal.unread30 },
            style,
        ]}>
            <WarningCircle weight="regular" size={scale(18)} color={theme.unread} />
            <Text numberOfLines={numberOfLines} style={[styles.message, { color: theme.black.second }]}>
                {message}
            </Text>
            <ScalePressable
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                disabled={disabled}
                hitSlop={scale(8)}
                onPress={() => onRetry()}
                style={[styles.button, { backgroundColor: disabled ? theme.tonal.primary08 : theme.tonal.primary15 }]}>
                <Text style={[styles.label, { color: disabled ? theme.black.third : theme.accentForeground }]}>
                    {actionLabel}
                </Text>
            </ScalePressable>
        </View>
    );
}

const styles = StyleSheet.create({
    row: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: scale(12),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(11),
        paddingVertical: verticalScale(9),
    },
    message: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(11),
        lineHeight: scale(16),
        marginHorizontal: scale(8),
    },
    button: {
        borderRadius: scale(8),
        paddingHorizontal: scale(9),
        paddingVertical: verticalScale(6),
    },
    label: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        fontWeight: '700',
    },
});

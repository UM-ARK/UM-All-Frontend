import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Check } from 'phosphor-react-native/src/icons/Check';
import { scale, verticalScale } from 'react-native-size-matters';

import { trigger } from '../utils/trigger';
import Text from './AppText';
import IconMotion from './IconMotion';
import ScalePressable from './ScalePressable';
import { uiStyle, useTheme } from './ThemeContext';

export default function SheetActionButton({ label, onPress, style, disabled, busy, checked, leadingIcon, trailingIcon }) {
    const { theme } = useTheme();
    const [pressed, setPressed] = useState(false);
    const text = <Text style={[styles.label, { color: theme.trueWhite }]}>{label}</Text>;
    let content = text;
    if (busy) {
        content = <ActivityIndicator color={theme.trueWhite} />;
    } else if (checked) {
        content = (
            <IconMotion style={styles.row}>
                <Check size={scale(17)} weight="bold" color={theme.trueWhite} />
                {text}
            </IconMotion>
        );
    } else if (leadingIcon || trailingIcon) {
        content = (
            <View style={styles.row}>
                {leadingIcon}
                {text}
                {trailingIcon}
            </View>
        );
    }
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ busy: !!busy, disabled: !!(disabled || busy) }}
            disabled={!!(disabled || busy)}
            style={[styles.button, { backgroundColor: theme.sheetAction }, style,
                disabled && !busy && !checked && styles.disabled, pressed && styles.pressed]}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            onPress={() => {
                trigger();
                return onPress();
            }}>
            {content}
        </ScalePressable>
    );
}

const styles = StyleSheet.create({
    button: {
        minHeight: Math.max(50, verticalScale(42)),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(8),
        borderRadius: scale(50),
        alignItems: 'center',
        justifyContent: 'center',
    },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', columnGap: scale(6) },
    label: { ...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600', textAlign: 'center', flexShrink: 1 },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.82 },
});

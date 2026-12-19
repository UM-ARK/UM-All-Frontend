import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Check } from 'phosphor-react-native/src/icons/Check';
import { scale, verticalScale } from 'react-native-size-matters';

import { trigger } from '../utils/trigger';
import Text from './AppText';
import IconMotion from './IconMotion';
import ScalePressable from './ScalePressable';
import { uiStyle, useTheme } from './ThemeContext';

function buttonColors(theme, variant) {
    switch (variant) {
        case 'tonal': return [theme.tonal.primary15, theme.accentForeground];
        case 'secondary': return [theme.pressOverlay, theme.black.second];
        case 'destructive': return [theme.tonal.unread15, theme.unreadForeground];
        case 'positive': return [theme.tonal.success15, theme.successForeground];
        case 'text': return [undefined, theme.black.third];
        default: return [theme.sheetAction, theme.trueWhite];
    }
}

export default function SheetActionButton({
    label, onPress, style, disabled, busy, checked, leadingIcon, trailingIcon,
    variant = 'primary', compact = false, haptic = true, numberOfLines,
    accessibilityLabel = label, accessibilityRole = 'button',
}) {
    const { theme } = useTheme();
    const [pressed, setPressed] = useState(false);
    const [backgroundColor, color] = buttonColors(theme, variant);
    const blocked = !!(disabled || busy);
    const text = (
        <Text
            numberOfLines={numberOfLines}
            style={[styles.label, compact && styles.compactLabel, variant === 'text' && styles.quiet, { color }]}>
            {label}
        </Text>
    );
    let content = text;
    if (busy) {
        content = <ActivityIndicator color={color} />;
    } else if (checked) {
        content = (
            <IconMotion style={styles.row}>
                <Check size={scale(17)} weight="bold" color={color} />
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
            accessibilityRole={accessibilityRole}
            accessibilityLabel={accessibilityLabel}
            accessibilityLiveRegion={checked ? 'polite' : undefined}
            accessibilityState={{ busy: !!busy, disabled: blocked }}
            disabled={blocked}
            style={[styles.button, (compact || variant === 'text') && styles.compact, { backgroundColor }, style,
                disabled && !busy && !checked && styles.disabled, pressed && styles.pressed]}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            onPress={() => {
                if (blocked) return;
                if (haptic) trigger();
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
    compact: { minHeight: 44, paddingHorizontal: scale(6) },
    row: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', columnGap: scale(6) },
    label: { ...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600', textAlign: 'center', flexShrink: 1 },
    compactLabel: { fontSize: scale(12) },
    quiet: { fontSize: scale(13), fontWeight: '500' },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.82 },
});

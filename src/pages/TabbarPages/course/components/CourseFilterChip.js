import React from 'react';
import { scale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';

export default function CourseFilterChip({ label, selected, color, onPress, style }) {
    const { theme } = useTheme();
    const activeColor = color ?? theme.themeColor;
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityState={{ selected }}
            hitSlop={{ top: scale(6), bottom: scale(6) }}
            style={[{
                borderRadius: scale(10),
                marginHorizontal: scale(2),
                paddingHorizontal: scale(5),
                paddingVertical: scale(2),
                backgroundColor: selected ? `${activeColor}15` : null,
            }, style]}
            onPress={onPress}
        >
            <Text style={{
                ...uiStyle.defaultText,
                color: selected ? activeColor : theme.black.third,
                fontWeight: selected ? '600' : 'normal',
                fontSize: scale(12),
            }}>
                {label}
            </Text>
        </ScalePressable>
    );
}

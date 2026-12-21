import React, {memo} from 'react';
import {
    StyleSheet,
} from 'react-native';

import {scale} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';

const SearchFilterRow = memo(({label, value, selected, onPress}) => {
    const {theme} = useTheme();

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityValue={{text: value}}
            onPress={onPress}
            style={styles.row}>
            <Text style={[styles.label, {color: theme.black.main}]}>
                {label}
            </Text>
            <Text
                numberOfLines={1}
                style={[
                    styles.value,
                    {color: selected ? theme.accentForeground : theme.black.third},
                ]}>
                {value}
            </Text>
            <PhosphorFeatureIcon
                name="caret-right"
                size={scale(16)}
                color={theme.black.third}
                weight="regular"
            />
        </ScalePressable>
    );
});

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        minHeight: Math.max(44, scale(46)),
        alignItems: 'center',
        gap: scale(8),
        paddingHorizontal: scale(14),
        paddingVertical: scale(8),
    },
    label: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        fontWeight: '500',
    },
    value: {
        ...uiStyle.defaultText,
        flex: 1,
        textAlign: 'right',
        fontSize: scale(13),
    },
});

export default SearchFilterRow;

/**
 * 可用時間編輯底部：取消／確定
 */
import React, {memo} from 'react';
import {StyleSheet, View} from 'react-native';

import {useTranslation} from 'react-i18next';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import SheetActionButton from '../../../components/SheetActionButton';
import {useTheme} from '../../../components/ThemeContext';

const AvailabilityEditorFooter = ({
    onCancel,
    onConfirm,
    confirming = false,
    disabled = false,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('my');
    const insets = useSafeAreaInsets();

    return (
        <View
            style={[
                styles.wrap,
                {
                    backgroundColor: theme.bg_color,
                    borderTopColor: theme.disabled,
                    paddingBottom: Math.max(insets.bottom, verticalScale(8)),
                },
            ]}>
            <SheetActionButton
                style={{flex: 1}}
                variant="secondary"
                label={t('取消')}
                disabled={confirming}
                onPress={() => onCancel?.()}
            />
            <SheetActionButton
                style={{flex: 1.2}}
                label={t('確定')}
                disabled={disabled}
                busy={confirming}
                onPress={() => onConfirm?.()}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    wrap: {
        borderTopWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: scale(10),
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(10),
    },
});

export default memo(AvailabilityEditorFooter);

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { X } from 'phosphor-react-native/src/icons/X';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';

export function Header({ title, onClose, disabled }) {
    const { theme } = useTheme();
    const { t } = useTranslation('timetable');
    return (
        <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: theme.black.main }]}>{title}</Text>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={t('關閉')}
                disabled={disabled}
                hitSlop={scale(10)}
                onPress={() => {
                    trigger();
                    onClose();
                }}>
                <X size={scale(20)} color={theme.black.second} weight="regular" />
            </ScalePressable>
        </View>
    );
}

export function Step({ number, children }) {
    const { theme } = useTheme();
    return (
        <View style={styles.step}>
            <View style={[styles.number, { backgroundColor: theme.tonal.primary15 }]}>
                <Text style={[styles.heading, { color: theme.themeColor }]}>{number}</Text>
            </View>
            <View style={styles.stepCopy}>{children}</View>
        </View>
    );
}

export const styles = StyleSheet.create({
    content: { paddingHorizontal: scale(14), paddingBottom: verticalScale(10) },
    header: {
        flexDirection: 'row', alignItems: 'center', columnGap: scale(12),
        paddingVertical: verticalScale(10), paddingHorizontal: scale(4),
    },
    title: { ...uiStyle.defaultText, flex: 1, fontSize: scale(18), fontWeight: '700' },
    body: { ...uiStyle.defaultText, fontSize: scale(13), lineHeight: scale(19) },
    caption: { ...uiStyle.defaultText, fontSize: scale(12) },
    summary: { rowGap: verticalScale(8), paddingBottom: verticalScale(12) },
    heading: { ...uiStyle.defaultText, fontSize: scale(15), fontWeight: '600' },
    instructions: { padding: scale(14), borderRadius: scale(16), rowGap: verticalScale(10) },
    step: { flexDirection: 'row', alignItems: 'flex-start', columnGap: scale(9) },
    stepCopy: { flex: 1, minHeight: scale(22), justifyContent: 'center' },
    number: { width: scale(22), height: scale(22), borderRadius: scale(11), alignItems: 'center', justifyContent: 'center' },
    login: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', columnGap: scale(5) },
    input: {
        ...uiStyle.defaultText, borderRadius: scale(14), padding: scale(12), textAlignVertical: 'top',
        fontSize: scale(13), height: verticalScale(102),
    },
    credits: { ...uiStyle.defaultText, fontSize: scale(11), textAlign: 'center', marginTop: verticalScale(6) },
});

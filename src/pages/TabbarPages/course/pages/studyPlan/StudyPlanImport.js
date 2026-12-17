import React, { useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../../components/AppText';
import TextInput from '../../../../../components/AppTextInput';
import ScalePressable from '../../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { openLink } from '../../../../../utils/browser';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { UM_ISW_NEW } from '../../../../../utils/pathMap';
import { trigger } from '../../../../../utils/trigger';

export default function StudyPlanImport({ onImport, busy, onCancel }) {
    const { t } = useTranslation('studyPlan');
    const { black, tonal, themeColor, themeColorUltraLight, trueWhite } = useTheme().theme;
    const [text, setText] = useState('');
    const canImport = Boolean(text.trim()) && !busy;

    const openStudyPlan = () => {
        trigger();
        logToFirebase('funcUse', { funcName: 'studyPlan_isw' });
        openLink(`${UM_ISW_NEW}/faces/external_link/studyplan`);
    };

    const importStudyPlan = async () => {
        trigger();
        Keyboard.dismiss();
        if (await onImport(text)) {
            setText('');
        }
    };

    return (
        <KeyboardAwareScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            bottomOffset={scale(16)}>
            <ScalePressable
                accessibilityRole="button"
                disabled={busy}
                onPress={openStudyPlan}
                style={[styles.button, { backgroundColor: tonal.primary30 }]}>
                <Text style={[styles.buttonLabel, { color: themeColor }]}>
                    {t('開啟 ISW study plan')}
                </Text>
            </ScalePressable>
            <View style={styles.instructions}>
                <Text style={[styles.body, { color: black.second }]}>
                    {t('登入後，點右上角的 Print。')}
                </Text>
                <Text style={[styles.body, { color: black.second }]}>
                    {t('在 Print 頁面全選並複製，再貼上下方。')}
                </Text>
                {onCancel && (
                    <Text style={[styles.body, { color: black.third }]}>
                        {t('匯入後會取代原有 study plan，同一專業仍可保留待修科目的勾選。')}
                    </Text>
                )}
            </View>
            <TextInput
                accessibilityLabel={t('貼上 study plan')}
                accessibilityHint={t('匯入的 study plan 只儲存在此裝置。')}
                multiline
                editable={!busy}
                autoCorrect={false}
                autoCapitalize="none"
                numberOfLines={6}
                placeholder={t('貼上 study plan')}
                placeholderTextColor={black.third}
                onChangeText={setText}
                value={text}
                style={[styles.input, {
                    backgroundColor: tonal.primary08,
                    borderColor: themeColorUltraLight,
                    color: black.main,
                }]}
            />
            <Text style={[styles.hint, { color: black.second }]}>
                {t('匯入的 study plan 只儲存在此裝置。')}
            </Text>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={t('一鍵匯入')}
                accessibilityState={{ disabled: !canImport, busy: Boolean(busy) }}
                disabled={!canImport}
                onPress={importStudyPlan}
                style={[styles.button, { backgroundColor: canImport ? themeColor : tonal.primary30 }]}>
                {busy ? (
                    <ActivityIndicator color={themeColor} />
                ) : (
                    <Text style={[styles.buttonLabel, { color: canImport ? trueWhite : themeColor }]}>
                        {t('一鍵匯入')}
                    </Text>
                )}
            </ScalePressable>
            {onCancel && (
                <ScalePressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => {
                        trigger();
                        Keyboard.dismiss();
                        onCancel();
                    }}
                    style={styles.button}>
                    <Text style={[styles.buttonLabel, { color: themeColor }]}>
                        {t('取消', { ns: 'common' })}
                    </Text>
                </ScalePressable>
            )}
        </KeyboardAwareScrollView>
    );
}

const styles = StyleSheet.create({
    scroll: {
        flex: 1,
    },
    content: {
        paddingHorizontal: scale(16),
        gap: scale(12),
    },
    instructions: {
        gap: scale(4),
    },
    body: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        lineHeight: scale(21),
    },
    input: {
        ...uiStyle.defaultText,
        borderWidth: 1,
        borderRadius: scale(10),
        padding: scale(12),
        height: verticalScale(150),
        fontSize: scale(14),
        textAlignVertical: 'top',
    },
    hint: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        textAlign: 'center',
    },
    button: {
        borderRadius: scale(10),
        paddingVertical: scale(12),
        paddingHorizontal: scale(16),
        alignItems: 'center',
    },
    buttonLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(15),
        fontWeight: '600',
    },
});

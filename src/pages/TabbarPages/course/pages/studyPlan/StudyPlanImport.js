import React, { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { scale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import { ClipboardText } from 'phosphor-react-native/src/icons/ClipboardText';
import { ArrowSquareOut } from 'phosphor-react-native/src/icons/ArrowSquareOut';
import { DownloadSimple } from 'phosphor-react-native/src/icons/DownloadSimple';
import Text from '../../../../../components/AppText';
import TextInput from '../../../../../components/AppTextInput';
import ScalePressable from '../../../../../components/ScalePressable';
import { useTheme } from '../../../../../components/ThemeContext';
import { openLink } from '../../../../../utils/browser';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { UM_ISW_NEW } from '../../../../../utils/pathMap';
import { trigger } from '../../../../../utils/trigger';

import courseImportStyles from '../../components/courseImportStyles';

export default function StudyPlanImport({ onImport, busy, onCancel }) {
    const { t } = useTranslation('studyPlan');
    const { theme } = useTheme();
    const { black, tonal, themeColor, success } = theme;
    const guide = courseImportStyles(theme);
    const [text, setText] = useState('');
    const inputLogged = useRef(false);
    const mode = onCancel ? 'reimport' : 'first';
    const canImport = Boolean(text.trim()) && !busy;

    const openStudyPlan = () => {
        trigger();
        logToFirebase('funcUse', { funcName: 'studyPlan_isw', mode });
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
            <Text accessibilityRole="header" style={guide.guideTitle}>
                {t('如何匯入 Study Plan？')}
            </Text>
            <View style={guide.methodCard}>
                <View style={[guide.stepBadge, styles.badge]}>
                    <Text style={guide.stepBadgeText}>{t('步驟 {{step}}', { step: 1 })}</Text>
                </View>
                <View style={styles.instructions}>
                    <ClipboardText weight="duotone" size={scale(28)} color={themeColor} />
                    <Text style={guide.cardDescription}>
                        {t('登入後，點右上角的 Print。')}{'\n'}
                        {t('在 Print 頁面全選並複製，再貼到下方：')}
                    </Text>
                </View>
                <ScalePressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={openStudyPlan}
                    style={[guide.stepButton, styles.button]}>
                    <ArrowSquareOut weight="regular" size={scale(16)} color={themeColor} />
                    <Text style={guide.stepButtonText}>{t('開啟 ISW Study Plan')}</Text>
                </ScalePressable>
            </View>
            <View style={guide.methodCard}>
                <View style={styles.heading}>
                    <View style={guide.stepBadge}>
                        <Text style={guide.stepBadgeText}>{t('步驟 {{step}}', { step: 2 })}</Text>
                    </View>
                    <Text style={[guide.inputLabel, { marginBottom: 0 }]}>{t('貼上 Study Plan')}</Text>
                </View>
                <TextInput
                    accessibilityLabel={t('貼上 Study Plan')}
                    multiline
                    editable={!busy}
                    autoCorrect={false}
                    autoCapitalize="none"
                    numberOfLines={6}
                    placeholder={t('範例（節錄）') + '\nStudent Information\nMajor Code  FLL-BLD18\n…\nMajor Requirements\n…'}
                    placeholderTextColor={black.third}
                    onChangeText={value => {
                        setText(value);
                        if (!inputLogged.current && value.trim()) {
                            inputLogged.current = true;
                            logToFirebase('study_plan_input', { mode });
                        }
                    }}
                    value={text}
                    style={[guide.guideTextInput, { textAlignVertical: 'top' }]}
                />
                {onCancel && (
                    <Text style={guide.inputHint}>
                        {t('匯入後會取代原有 Study Plan，同一專業仍可保留待修科目的勾選。')}
                    </Text>
                )}
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('一鍵匯入')}
                    accessibilityState={{ disabled: !canImport, busy: Boolean(busy) }}
                    disabled={!canImport}
                    onPress={importStudyPlan}
                    style={[guide.importButton, styles.button, {
                        marginTop: onCancel ? 0 : scale(12),
                        backgroundColor: canImport ? tonal.success30 : tonal.primary30,
                    }]}>
                    {busy ? (
                        <ActivityIndicator color={themeColor} />
                    ) : (
                        <>
                            <DownloadSimple weight="duotone" size={scale(18)} color={canImport ? success : themeColor} />
                            <Text style={[guide.importButtonText, { color: canImport ? success : themeColor }]}>
                                {t('一鍵匯入')}
                            </Text>
                        </>
                    )}
                </ScalePressable>
            </View>
            {onCancel && (
                <ScalePressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => {
                        trigger();
                        Keyboard.dismiss();
                        onCancel();
                    }}
                    style={[guide.importButton, styles.button]}>
                    <Text style={guide.stepButtonText}>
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
        paddingTop: scale(6),
    },
    heading: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(10),
        marginBottom: scale(10),
    },
    badge: {
        alignSelf: 'flex-start',
    },
    instructions: {
        flexDirection: 'row',
        alignItems: 'center',
        marginVertical: scale(12),
    },
    button: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: scale(6),
    },
});

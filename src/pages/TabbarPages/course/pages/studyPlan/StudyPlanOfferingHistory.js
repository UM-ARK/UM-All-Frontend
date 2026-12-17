import React, { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';

import Text from '../../../../../components/AppText';
import ControlledActionSheet, { ScrollView } from '../../../../../components/ControlledActionSheet';
import ScalePressable from '../../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../contexts/ReducedMotionContext';
import { trigger } from '../../../../../utils/trigger';

export default function StudyPlanOfferingHistory({ code, history, onClose }) {
    const { t } = useTranslation('studyPlan');
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const sheet = useRef(null);
    const pendingPeriod = useRef(null);

    return (
        <ControlledActionSheet
            ref={sheet}
            visible={Boolean(history)}
            animated={!reducedMotion}
            gestureEnabled
            containerStyle={[styles.sheet, { backgroundColor: theme.bg_color }]}
            indicatorStyle={{ backgroundColor: theme.black.third }}
            onClose={() => {
                const period = pendingPeriod.current;
                pendingPeriod.current = null;
                onClose(period);
            }}>
            <View style={styles.content}>
                <Text accessibilityRole="header" style={[uiStyle.defaultText, styles.title, { color: theme.black.main }]}>
                    {code} · {t('歷年開課紀錄')}
                </Text>
                <Text style={[uiStyle.defaultText, styles.note, { color: theme.black.second }]}>
                    {t('由 2018/19 學年起，僅列出所選學期之前的紀錄。')}
                </Text>
                {history?.periods.length > 0 && (
                    <ScrollView style={styles.periods}>
                        {history.periods.map(({ id, academicYear, sem, courseCode }) => (
                            <ScalePressable
                                key={id}
                                accessibilityRole="button"
                                style={[styles.period, { borderColor: theme.featuresScreen.divider }]}
                                onPress={() => {
                                    if (pendingPeriod.current) return;
                                    trigger();
                                    pendingPeriod.current = id;
                                    sheet.current?.hide();
                                }}>
                                <Text style={[uiStyle.defaultText, styles.label, { color: theme.black.main }]}>
                                    {t('{{academicYear}} 第{{sem}}學期', { ns: 'catalog', academicYear, sem })}
                                </Text>
                                {courseCode !== code && (
                                    <Text style={[uiStyle.defaultText, styles.note, styles.alias, { color: theme.black.second }]}>
                                        {courseCode}
                                    </Text>
                                )}
                                <CaretRight size={scale(14)} color={theme.black.third} weight="regular" />
                            </ScalePressable>
                        ))}
                    </ScrollView>
                )}
                {history && (!history.complete || !history.periods.length) && (
                    <Text style={[uiStyle.defaultText, styles.label, { color: theme.black.third }]}>
                        {t(history.complete ? '暫無開課紀錄' : '部分學期的開課資料未能確認')}
                    </Text>
                )}
            </View>
        </ControlledActionSheet>
    );
}

const styles = StyleSheet.create({
    sheet: { borderTopLeftRadius: scale(18), borderTopRightRadius: scale(18) },
    content: { paddingHorizontal: scale(16), paddingVertical: scale(14), gap: scale(8) },
    title: { fontSize: scale(16), fontWeight: '700' },
    note: { fontSize: scale(12) },
    alias: { marginStart: 'auto', marginEnd: scale(8) },
    periods: { maxHeight: scale(300) },
    period: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: scale(44),
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    label: { fontSize: scale(14) },
});

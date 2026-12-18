import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Trans, useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';

import { Info } from 'phosphor-react-native/src/icons/Info';
import Text from '../../../../../components/AppText';
import ScalePressable from '../../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { useCoursePlan } from '../../context/CoursePlanContext';
import openStudyPlan from './openStudyPlan';

const fraction = item => Math.min(1, item.earned / item.required);

export default function StudyPlanCredits({ plan, timetableReady }) {
    const { theme } = useTheme();
    const { t } = useTranslation('studyPlan');
    const { planCredits, isHistoricalPeriod } = useCoursePlan();
    const { estimated } = planCredits;
    const courseCount = plan.inProgress?.count ?? planCredits.courseCount;
    let units = plan.inProgress?.units ?? planCredits.units;
    let complete = !plan.inProgress?.missing;
    for (const code of isHistoricalPeriod ? planCredits.missingCodes : []) {
        const value = plan.courses[code]?.credits;
        if (!Number.isFinite(value)) {
            complete = false;
            break;
        }
        units += value;
    }
    const credits = !complete
        ? t('{{amount}} 科', { amount: courseCount })
        : estimated
            ? t('約 {{units}} 學分', { ns: 'timetable', units })
            : t('{{units}} 學分', { ns: 'catalog', units });
    const total = plan.credits.Total;
    const remaining = total ? Math.max(0, total.required - total.earned - (plan.projectedUnits ?? 0)) : 0;
    const groups = Object.entries(plan.credits).filter(([key, item]) => key !== 'Total' && item.required > 0);
    const muted = { color: theme.black.third };
    const primary = { color: theme.black.main };
    const green = theme.featureIconTones.green.foreground;

    return (
        <View style={[styles.summary, { backgroundColor: theme.white }]}>
            <View style={styles.overview}>
                <View style={styles.copy}>
                    <View style={styles.heading}>
                        <Text style={[styles.title, primary]}>{plan.major || 'study plan'}</Text>
                        <ScalePressable
                            accessibilityRole="link"
                            accessibilityLabel={t('開啟 ISW Study Plan')}
                            hitSlop={scale(10)}
                            onPress={() => openStudyPlan('summary')}>
                            <Info size={scale(19)} color={theme.accentForeground} />
                        </ScalePressable>
                    </View>
                    {(!!total || timetableReady) && (
                        <View style={styles.numbers}>
                            {!!total && <Text style={[styles.earned, { color: theme.accentForeground }]} accessibilityLiveRegion="polite">
                                {total.earned}
                            </Text>}
                            {!!total && <Text style={[styles.label, muted]}>{t('/ {{required}} 學分', total)}</Text>}
                            {timetableReady && <Text style={[styles.label, { color: theme.successForeground }]} accessibilityLiveRegion="polite">
                                {t(isHistoricalPeriod ? '歷史排課 {{credits}}' : '課表在修 {{credits}}', { credits })}
                            </Text>}
                            {!!total && <Text style={[styles.label, { color: theme.accentForeground }]}>
                                {t(plan.inProgress ? '預計還差 {{units}} 學分' : '還差 {{units}} 學分', { units: remaining })}
                            </Text>}
                        </View>
                    )}
                </View>
            </View>
            {!!groups.length && (
                <View style={styles.groups}>
                    {groups.map(([name, item]) => (
                        <View key={name} style={styles.group}>
                            <Text style={[styles.label, muted]}>{name}</Text>
                            <View style={[styles.track, { backgroundColor: theme.tonal.primary30 }]}>
                                <View style={[styles.fill, {
                                    width: `${fraction(item) * 100}%`,
                                    backgroundColor: !item.manual && item.earned >= item.required ? green : theme.themeColor,
                                }]} />
                            </View>
                            <Text style={[styles.value, primary]}>{item.earned}/{item.required}</Text>
                        </View>
                    ))}
                </View>
            )}
            {!!total && plan.inProgress && (!complete || units !== plan.projectedUnits) && (
                <Text style={[styles.date, muted]}>
                    {t('在修課程中，預計可計入 {{units}} 學分', { units: plan.projectedUnits })}
                </Text>
            )}
            {!!total && plan.manualCredits > 0 && (
                <Text style={[styles.date, { color: theme.accentForeground }]}>
                    {t('含手動勾選的 {{units}} 學分', { units: plan.manualCredits })}
                </Text>
            )}
            <Text style={[styles.notice, muted]}>
                <Trans
                    t={t}
                    i18nKey="此為模擬Study Plan，請時常檢查<plan>官方頁面</plan>更新。"
                    components={{
                        plan: <Text accessibilityRole="link" style={{ color: theme.accentForeground }} onPress={() => openStudyPlan('summary')} />,
                    }}
                />
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    summary: { padding: scale(10), borderRadius: scale(14) },
    overview: { flexDirection: 'row', alignItems: 'center', gap: scale(10) },
    copy: { flex: 1, gap: scale(4) },
    notice: { ...uiStyle.defaultText, fontSize: scale(11), lineHeight: scale(16), marginTop: scale(8) },
    heading: { flexDirection: 'row', alignItems: 'center', gap: scale(8) },
    title: { ...uiStyle.defaultText, flex: 1, fontSize: scale(16), fontWeight: '700' },
    numbers: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: scale(7) },
    earned: { ...uiStyle.defaultText, fontSize: scale(27), fontWeight: '700' },
    date: { ...uiStyle.defaultText, fontSize: scale(11), marginTop: scale(3), textAlign: 'right' },
    label: { ...uiStyle.defaultText, fontSize: scale(12) },
    groups: { flexDirection: 'row', flexWrap: 'wrap', gap: scale(12), paddingTop: scale(14) },
    group: { flexGrow: 1, minWidth: scale(46), gap: scale(5) },
    track: { height: scale(4), borderRadius: scale(2) },
    fill: { height: '100%', borderRadius: scale(2) },
    value: { ...uiStyle.defaultText, fontSize: scale(13), fontWeight: '600', fontVariant: ['tabular-nums'] },
});

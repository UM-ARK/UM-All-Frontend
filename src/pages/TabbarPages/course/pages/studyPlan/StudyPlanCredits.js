import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';

import Text from '../../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';

const fraction = item => Math.min(1, item.earned / item.required);

export default function StudyPlanCredits({ plan }) {
    const { theme } = useTheme();
    const { t } = useTranslation('studyPlan');
    const total = plan.credits.Total;
    const remaining = total ? Math.max(0, total.required - total.earned) : 0;
    const groups = Object.entries(plan.credits).filter(([key, item]) => key !== 'Total' && item.required > 0);
    const muted = { color: theme.black.third };
    const primary = { color: theme.black.main };
    const green = theme.featureIconTones.green.foreground;

    return (
        <View style={styles.summary}>
            <View style={styles.overview}>
                <View style={styles.copy}>
                    <Text style={[styles.title, primary]}>{[plan.major, plan.term].filter(Boolean).join(' · ') || 'study plan'}</Text>
                    {!!total && (
                        <View style={styles.numbers}>
                            <Text style={[styles.earned, { color: theme.accentForeground }]} accessibilityLiveRegion="polite">
                                {total.earned}
                            </Text>
                            <Text style={[styles.label, muted]}>{t('/ {{required}} 學分', total)}</Text>
                            <Text style={[styles.label, { color: theme.successForeground }]}>{t('在修 {{inProgress}} 學分', total)}</Text>
                            <Text style={[styles.label, { color: theme.accentForeground }]}>
                                {t('還差 {{units}} 學分', { units: remaining })}
                            </Text>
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
            {!!total && (plan.manualCredits > 0 || !!plan.updated) && (
                <Text style={[styles.date, plan.manualCredits > 0 ? { color: theme.accentForeground } : muted]}>
                    {plan.manualCredits > 0
                        ? t('預估進度含手動勾選的 {{units}} 學分', { units: plan.manualCredits })
                        : t('校方更新時間 {{date}}', { date: plan.updated })}
                </Text>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    summary: { paddingHorizontal: scale(4), paddingTop: scale(5) },
    overview: { flexDirection: 'row', alignItems: 'center', gap: scale(10) },
    copy: { flex: 1, gap: scale(4) },
    title: { ...uiStyle.defaultText, fontSize: scale(16), fontWeight: '700' },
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

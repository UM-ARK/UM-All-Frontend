import React, { useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';

import Text from '../../../../../components/AppText';
import ControlledActionSheet, { ScrollView } from '../../../../../components/ControlledActionSheet';
import ScalePressable from '../../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../contexts/ReducedMotionContext';
import { trigger } from '../../../../../utils/trigger';

function getSummary(history, rows, t) {
    if (!history) return '';
    if (!history.complete) return t('部分學期的開課資料未能確認');
    const latest = history.periods[0];
    if (!latest) return t('暫無開課紀錄');

    const fullYears = rows.filter(row => row.cells.every(cell => ['offered', 'empty'].includes(cell.state))).slice(0, 5);
    const both = fullYears.filter(row => row.cells.every(cell => cell.offering)).length;
    if (both >= 2 && both === fullYears.length) {
        return t('過去 {{years}} 個完整學年，每學期都有開課。', { years: both });
    }
    if (both >= 2 && both > fullYears.length / 2 && latest.year >= fullYears[0].year) {
        return t('最近 {{years}} 個完整學年中，有 {{both}} 年兩個學期均開課。', { years: fullYears.length, both });
    }

    const { academicYear, sem } = latest;
    const years = new Set(history.periods.map(period => period.year));
    if (years.size > 1 && history.periods.every(period => period.sem === sem) &&
        latest.year - history.periods[history.periods.length - 1].year + 1 === years.size) {
        return t('曾連續 {{years}} 年在第 {{sem}} 學期開課，最近一次為 {{academicYear}}。', { years: years.size, sem, academicYear });
    }
    return t('共 {{years}} 個學年有開課，最近一次為 {{academicYear}} 第 {{sem}} 學期。', { years: years.size, academicYear, sem });
}

export default function StudyPlanOfferingHistory({ code, history, rows, selectedCode, onClose }) {
    const { t } = useTranslation('studyPlan');
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const sheet = useRef(null);
    const pendingPeriod = useRef(null);
    const { height } = useWindowDimensions();
    const note = [uiStyle.defaultText, styles.note, { color: theme.black.third }];
    const labels = { selected: t('所選學期'), future: '', unknown: '?', empty: '–' };

    const renderCell = ({ state, offering }, column, academicYear) => {
        const periodLabel = t('{{academicYear}} 第{{sem}}學期', { ns: 'catalog', academicYear, sem: column + 1 });
        const selected = state === 'selected';
        const courseCode = selected ? selectedCode : offering?.courseCode;
        const available = !!courseCode;
        const color = selected ? theme.accentForeground : theme.successForeground;
        const label = selected ? labels.selected : offering ? t('開課') : labels[state];
        const status = state === 'unknown' ? t('資料未齊') : state === 'empty' ? t('暫無開課紀錄') : label;
        const backgroundColor = selected ? theme.tonal.primary30 : offering ? theme.tonal.success15
            : state === 'empty' ? theme.featuresScreen.divider : undefined;
        const content = (
            <View style={[styles.tile, { backgroundColor }]}>
                <View style={styles.action}>
                    <Text style={[note, (selected || offering) && { color, fontWeight: '600' }]}>{label}</Text>
                    {available && <CaretRight size={scale(12)} color={color} weight="regular" />}
                </View>
                {courseCode && courseCode !== code && <Text style={note}>{courseCode}</Text>}
            </View>
        );
        if (!available) {
            return (
                <View key={column} style={styles.cell}
                    accessible={state !== 'future'} accessibilityLabel={status && `${periodLabel} · ${status}`}>
                    {content}
                </View>
            );
        }
        return (
            <ScalePressable
                key={column}
                accessibilityRole="button"
                accessibilityLabel={`${periodLabel} · ${label}`}
                accessibilityHint={t('查看 {{code}} 班別', { code: courseCode })}
                style={styles.cell}
                onPress={() => {
                    if (pendingPeriod.current) return;
                    trigger();
                    pendingPeriod.current = selected ? 'selected' : offering.id;
                    sheet.current?.hide();
                }}>
                {content}
            </ScalePressable>
        );
    };

    const legend = [
        rows.some(row => row.cells.some(cell => cell.state === 'empty')) && t('– 未見開課紀錄'),
        !history?.complete && t('? 資料未齊'),
        (selectedCode || history?.periods.length > 0) && t('點按有箭嘴的格子查看班別'),
    ].filter(Boolean).join(' · ');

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
            <ScrollView style={{ maxHeight: height * 0.82 }} contentContainerStyle={styles.content}>
                <Text accessibilityRole="header" style={[uiStyle.defaultText, styles.title, { color: theme.black.main }]}>
                    {code} · {t('歷年開課紀錄')}
                </Text>
                <Text style={note}>{getSummary(history, rows, t)}</Text>
                {rows.length > 0 && (
                    <>
                        <View style={styles.row}>
                            <Text style={[note, styles.year]}>{t('學年')}</Text>
                            <Text style={[note, styles.heading]}>{t('第 1 學期')}</Text>
                            <Text style={[note, styles.heading]}>{t('第 2 學期')}</Text>
                        </View>
                        <View>
                            {rows.map(({ year, academicYear, cells }) => (
                                <View key={year} style={styles.row}>
                                    <Text style={[uiStyle.defaultText, styles.year, styles.label, { color: theme.black.main }]}>{academicYear}</Text>
                                    {cells.map((cell, column) => renderCell(cell, column, academicYear))}
                                </View>
                            ))}
                        </View>
                        {!!legend && <Text style={[note, styles.legend]}>{legend}</Text>}
                    </>
                )}
            </ScrollView>
        </ControlledActionSheet>
    );
}

const styles = StyleSheet.create({
    sheet: { borderTopLeftRadius: scale(18), borderTopRightRadius: scale(18) },
    content: { paddingHorizontal: scale(16), paddingVertical: scale(14), gap: scale(8) },
    title: { fontSize: scale(16), fontWeight: '700' },
    note: { fontSize: scale(12) },
    row: { flexDirection: 'row', alignItems: 'center', gap: scale(4), width: '100%', maxWidth: scale(320), alignSelf: 'center' },
    year: { width: '22%', textAlign: 'center', fontVariant: ['tabular-nums'] },
    heading: { flex: 1, textAlign: 'center' },
    legend: { textAlign: 'center' },
    action: { flexDirection: 'row', alignItems: 'center', gap: scale(2) },
    cell: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 44,
    },
    tile: {
        width: '100%',
        maxWidth: scale(94),
        minHeight: scale(31),
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: scale(4),
        borderRadius: scale(8),
    },
    label: { fontSize: scale(13) },
});

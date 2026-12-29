import React from 'react';
import { StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import { getOfferingHistoryRows, getOfferingStatus } from '../../../../utils/courseOfferings';

function getSummary(history, rows, first, t) {
    if (!history.complete) return t('部分學期的開課資料未能確認');
    if (first) return t('首次開課，選咩課可能暫無評價。');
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

export default function CourseOfferingHistory({
    code, history, index, period, selectedCode, onSelect, onOpenAlias, renderScrollComponent, contentContainerStyle,
}) {
    const { t } = useTranslation('studyPlan');
    const { theme } = useTheme();
    const rows = getOfferingHistoryRows(index, period, history);
    const { kind, alias } = getOfferingStatus(history, code, period);
    const note = [uiStyle.defaultText, styles.note, { color: theme.black.third }];
    const labels = { selected: t('所選學期'), future: '', unknown: '?', empty: '–' };

    const renderCell = ({ state, offering }, column, academicYear) => {
        const periodLabel = t('{{academicYear}} 第{{sem}}學期', { ns: 'catalog', academicYear, sem: column + 1 });
        const selected = state === 'selected';
        const courseCode = selected ? selectedCode : offering?.courseCode;
        const available = !!courseCode;
        const color = selected ? theme.accentForeground : offering ? theme.successForeground : theme.black.third;
        const label = selected ? labels.selected : offering ? t('開課') : labels[state];
        const status = state === 'unknown' ? t('資料未齊') : state === 'empty' ? t('暫無開課紀錄') : label;
        const backgroundColor = selected ? theme.tonal.primary30 : offering ? theme.tonal.success15
            : state === 'empty' ? theme.featuresScreen.divider : undefined;
        const content = (
            <View style={[styles.tile, { backgroundColor }]}>
                <View style={styles.action}>
                    <Text style={[note, (selected || offering) && styles.available, { color }]}>{label}</Text>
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
                onPress={() => onSelect(selected ? 'selected' : offering.id)}>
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
        <FlashList
            data={rows}
            renderScrollComponent={renderScrollComponent}
            contentContainerStyle={{ paddingHorizontal: scale(16), paddingVertical: scale(14), ...contentContainerStyle }}
            keyExtractor={item => String(item.year)}
            ListHeaderComponent={(
                <View style={{ gap: scale(8) }}>
                    <Text accessibilityRole="header" style={[uiStyle.defaultText, styles.title, { color: theme.black.main }]}>
                        {code} · {t('歷年開課紀錄')}
                    </Text>
                    <Text style={note}>{getSummary(history, rows, selectedCode && kind === 'first', t)}</Text>
                    {alias && (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('用 {{code}} 查選咩課', { code: alias })}
                            hitSlop={scale(6)}
                            style={[styles.action, styles.alias]}
                            onPress={() => onOpenAlias(alias)}>
                            <Text style={[note, { color: theme.accentForeground }]}>{t('用 {{code}} 查選咩課', { code: alias })}</Text>
                            <CaretRight size={scale(12)} color={theme.accentForeground} weight="regular" />
                        </ScalePressable>
                    )}
                    {rows.length > 0 && (
                        <View style={styles.row}>
                            <Text style={[note, styles.year]}>{t('學年')}</Text>
                            <Text style={[note, styles.heading]}>{t('第 1 學期')}</Text>
                            <Text style={[note, styles.heading]}>{t('第 2 學期')}</Text>
                        </View>
                    )}
                </View>
            )}
            renderItem={({ item: { academicYear, cells } }) => (
                <View style={styles.row}>
                    <Text style={[uiStyle.defaultText, styles.year, styles.label, { color: theme.black.main }]}>{academicYear}</Text>
                    {cells.map((cell, column) => renderCell(cell, column, academicYear))}
                </View>
            )}
            ListFooterComponent={rows.length && legend ? <Text style={[note, styles.legend]}>{legend}</Text> : null}
        />
    );
}

const styles = StyleSheet.create({
    title: { fontSize: scale(16), fontWeight: '700' },
    note: { fontSize: scale(12) },
    row: { flexDirection: 'row', alignItems: 'center', gap: scale(4), width: '100%', maxWidth: scale(320), alignSelf: 'center' },
    year: { width: '22%', textAlign: 'center', fontVariant: ['tabular-nums'] },
    heading: { flex: 1, textAlign: 'center' },
    legend: { textAlign: 'center' },
    action: { flexDirection: 'row', alignItems: 'center', gap: scale(2) },
    alias: { alignSelf: 'flex-start' },
    available: { fontWeight: '600' },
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

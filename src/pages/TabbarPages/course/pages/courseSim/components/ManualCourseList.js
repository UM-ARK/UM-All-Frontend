import React, { useMemo, useState } from 'react';
import { Alert, Platform, StyleSheet, Switch, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { ArrowsLeftRight } from 'phosphor-react-native/src/icons/ArrowsLeftRight';
import { CaretLeft } from 'phosphor-react-native/src/icons/CaretLeft';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { Check } from 'phosphor-react-native/src/icons/Check';
import { Plus } from 'phosphor-react-native/src/icons/Plus';
import { Warning } from 'phosphor-react-native/src/icons/Warning';
import { X } from 'phosphor-react-native/src/icons/X';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../../../components/AppText';
import ScalePressable from '../../../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../../../components/ThemeContext';
import { logToFirebase } from '../../../../../../utils/firebaseAnalytics';
import { trigger } from '../../../../../../utils/trigger';
import { hasTimetableSlot } from '../../../utils/resolveCoursePlan';
import { getCourseDisplayTitle, getCourseSectionDisplayTitle } from '../../what2Reg/utils/courseTitle';
import { getConflictLabels, getManualCourseResults } from '../utils/manualCourseResults';

const weekdays = { MON: '週一', TUE: '週二', WED: '週三', THU: '週四', FRI: '週五', SAT: '週六', SUN: '週日' };
const kinds = ['match', 'conflict', 'added', 'time'];

function meetingText(slots, t) {
    const groups = new Map();
    for (const slot of slots) {
        if (!hasTimetableSlot(slot)) continue;
        const time = `${slot['Time From'].slice(0, 5)}–${slot['Time To'].slice(0, 5)}`;
        if (!groups.has(time)) groups.set(time, new Set());
        groups.get(time).add(slot.Day);
    }
    const lines = [...groups].map(([time, days]) => {
        const names = Object.keys(weekdays).filter(day => days.has(day)).map(day => t(weekdays[day]));
        return `${names.join(' / ')}  ${time}`;
    });
    if (!slots.every(hasTimetableSlot)) lines.push(t('時間待定'));
    return lines.join('\n');
}

function confirmAction(title, message, label, onPress, cancel, destructive = false) {
    if (Platform.OS === 'web') {
        if (window.confirm([title, message].filter(Boolean).join('\n'))) onPress();
        return;
    }
    Alert.alert(title, message, [
        { text: cancel, style: 'cancel' },
        { text: label, style: destructive ? 'destructive' : 'default', onPress },
    ], { cancelable: true });
}

function ManualCourseList({
    courses, hasQuery, drilled, searchBar, filters, day, from, to, scrollable, bottomInset,
    planSlots, sectionsByCourseCode,
    onSelect, onBack, onClose, onAdd, onAddAll, onRemove, replacement,
}) {
    const { theme } = useTheme();
    const { t } = useTranslation('timetable');
    const [availableOnly, setAvailableOnly] = useState(false);
    // 平替已按移除原班別後的課表篩選，不能再用加課邏輯補回其他班別。
    const replacing = Boolean(replacement);
    const results = useMemo(() => replacing ? courses.map(course => ({
        code: course['Course Code'],
        course,
        sections: course.sections.map(item => ({ ...item, kind: 'match' })),
        counts: { match: course.sections.length },
    })) : getManualCourseResults(
        courses, sectionsByCourseCode, planSlots, { day, from, to },
    ), [replacing, courses, sectionsByCourseCode, planSlots, day, from, to]);
    const detail = results.length === 1 && (!replacing || drilled) ? results[0] : null;
    const data = useMemo(() => detail ? detail.sections : results.filter(item =>
        item.sections.length && (!availableOnly || item.counts.match > 0),
    ), [detail, results, availableOnly]);
    const { black, tonal, white, featuresScreen } = theme;
    const tint = theme.isLight ? theme.sheetAction : theme.themeColor;
    const tones = {
        match: { color: theme.successForeground, bg: tonal.success30, label: t(replacing ? '替換' : '可加') },
        conflict: { color: theme.unreadForeground, bg: tonal.unread30, label: t('衝突') },
        added: { color: tint, bg: tonal.primary30, label: t('已加') },
        time: { color: black.third, bg: theme.pressOverlay, label: t('時間待定') },
    };
    const body = [styles.body, { color: black.main }];
    const caption = [styles.caption, { color: black.third }];
    const link = [styles.link, { color: tint }];
    const cancel = t('取消');
    const renderNumber = ({ section, kind }, large = false) => {
        const tone = tones[kind];
        return (
            <View key={section} style={[styles.tag, large && styles.largeTag, { backgroundColor: tone.bg }]}>
                {!large && kind === 'conflict' && <X size={scale(10)} weight="bold" color={tone.color} />}
                {!large && kind === 'added' && <Check size={scale(10)} weight="bold" color={tone.color} />}
                <Text style={[styles.number, large && styles.largeNumber, { color: tone.color }]}>{section}</Text>
            </View>
        );
    };

    const renderCourse = item => {
        const { code, course, sections, counts } = item;
        const kind = counts.match ? 'match' : counts.conflict === sections.length ? 'conflict'
            : counts.added ? 'added' : 'time';
        const title = getCourseDisplayTitle(code, course['Course Title Chi']);
        const english = getCourseDisplayTitle(code, course['Course Title']);
        return (
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={[code, title, english, ...sections.map(s => `${s.section} ${tones[s.kind].label}`)].join(', ')}
                style={styles.course}
                onPress={() => onSelect(code)}>
                <View style={styles.line}>
                    <Text style={[styles.code, { color: black.main }]}>{code}</Text>
                    <Text style={[body, styles.flex]}>{title}</Text>
                    <Text style={[styles.ratio, { color: tones[kind].color }]}>
                        {replacing ? counts.match : `${counts.match}/${sections.length}`}
                    </Text>
                    <CaretRight size={scale(13)} weight="regular" color={black.third} />
                </View>
                {!!english && <Text style={caption}>{english}</Text>}
                <View style={styles.tags}>{sections.map(item => renderNumber(item))}</View>
            </ScalePressable>
        );
    };

    const renderSection = item => {
        const { code } = detail;
        const { section, kind, slots, conflict } = item;
        const first = slots[0];
        const added = kind === 'added';
        const conflicts = conflict ? getConflictLabels(item, added ? planSlots : detail.otherCourses) : '';
        const warning = conflicts ? t('與 {{sections}} 衝突', { sections: conflicts }) : '';
        const targetDay = replacement?.window?.day;
        const targetTimes = targetDay ? meetingText(slots.filter(slot => slot.Day === targetDay), t) : '';
        const times = meetingText(targetDay ? slots.filter(slot => slot.Day !== targetDay) : slots, t);
        const teacher = first['Teacher Information'];
        const sport = code.startsWith('CPED') ? [
            getCourseSectionDisplayTitle(code, first['Course Title Chi']),
            getCourseSectionDisplayTitle(code, first['Course Title']),
        ].filter(Boolean).join(' · ') : '';
        const action = replacing ? t('替換') : added ? t('移除') : t('加課');
        const onPress = () => {
            trigger();
            if (replacing) {
                replacement.onReplace(detail.course, item);
            } else if (added) {
                confirmAction(t('刪除Section確認', { code, section }), '', action,
                    () => onRemove(code, section), cancel, true);
            } else {
                onAdd(first);
            }
        };

        const description = [section, sport, targetTimes, times, teacher].filter(Boolean).join(', ');
        const content = (
            <>
                {renderNumber(item, true)}
                <View style={styles.flex}>
                    {!!sport && <Text style={body}>{sport}</Text>}
                    {!!targetTimes && <Text style={[styles.body, styles.times, { color: tint }]}>{targetTimes}</Text>}
                    {!!times && <Text style={[body, styles.times]}>{times}</Text>}
                    {!!teacher && <Text style={caption}>{teacher}</Text>}
                    {!!warning && <Text style={[styles.caption, { color: tones.conflict.color }]}>{warning}</Text>}
                </View>
            </>
        );
        if (replacing) {
            return (
                <View style={styles.replacementRow}>
                    {replacement.renderMenu(item, description, (
                        <View style={styles.section}>{content}</View>
                    ))}
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={`${action} · ${code}-${section}`}
                        style={styles.replaceButton}
                        onPress={onPress}>
                        <View style={[styles.action, { backgroundColor: tonal.primary15 }]}>
                            <ArrowsLeftRight size={scale(18)} color={tint} weight="duotone" />
                        </View>
                    </ScalePressable>
                </View>
            );
        }
        return (
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={[description, tones[kind].label, warning, action].filter(Boolean).join(', ')}
                style={styles.section}
                onPress={onPress}>
                {content}
                <View style={[styles.action, { backgroundColor: added ? theme.sheetAction : conflict ? tonal.unread30 : tonal.primary15 }]}>
                    {added ? <Check size={scale(18)} color={theme.trueWhite} weight="bold" />
                        : conflict ? <Warning size={scale(17)} color={tones.conflict.color} weight="duotone" />
                            : <Plus size={scale(18)} color={tint} weight="bold" />}
                </View>
            </ScalePressable>
        );
    };

    const toggleAvailable = value => {
        trigger('selection');
        logToFirebase('course_timetable_action', { entry_source: 'manual', action: value ? 'available_only' : 'show_all' });
        setAvailableOnly(value);
    };
    const showAll = !replacing && detail && detail.sections.length > 0 && Object.keys(detail.groups).length > 1;
    const target = replacement?.target;
    const gap = replacement?.window;
    const header = (
        <View>
            {detail && (
                <View style={styles.summary}>
                    <Text style={[styles.heading, { color: black.main }]}>
                        {!drilled && `${detail.code}  `}
                        {getCourseDisplayTitle(detail.code, detail.course['Course Title Chi'])}
                    </Text>
                    <Text style={caption}>{getCourseDisplayTitle(detail.code, detail.course['Course Title'])}</Text>
                </View>
            )}
            {filters}
            {replacing ? (
                <View style={[styles.legend, styles.replacementLegend]}>
                    <Text style={caption}>
                        {target && `${target['Course Code']}-${target.Section}`}
                        {gap && ` · ${t(weekdays[gap.day])} ${gap.from}–${gap.to}`}
                    </Text>
                    <Text style={[styles.caption, { color: tones.match.color, marginLeft: 'auto' }]}>
                        {detail ? t('個可選Section', { count: data.length }) : t('{{num}} 門課程', { num: data.length })}
                    </Text>
                </View>
            ) : hasQuery && <View style={styles.legend}>
                {!detail && <Text style={caption}>{t('{{num}} 門課程', { num: data.length })}</Text>}
                {kinds.map(kind => {
                    const tone = tones[kind];
                    if (detail ? !detail.counts[kind] : kind !== 'match' && kind !== 'conflict' && !data.some(item => item.counts[kind])) return null;
                    return (
                        <View key={kind} style={styles.legendItem} accessibilityLabel={detail ? `${tone.label} ${detail.counts[kind]}` : tone.label}>
                            <View style={[styles.dot, { backgroundColor: tone.color }]} />
                            <Text style={[styles.caption, { color: tone.color }]}>{detail ? detail.counts[kind] : tone.label}</Text>
                        </View>
                    );
                })}
                {detail ? (
                    <View style={[styles.trailing, styles.courseActions]}>
                        {detail.enrolled && (
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={t('移除 {{code}} 所有班別', { code: detail.code })}
                                style={styles.courseAction}
                                onPress={() => {
                                    trigger();
                                    logToFirebase('course_timetable_action', { entry_source: 'manual', action: 'drop' });
                                    confirmAction(t('刪除所有Section確認', { code: detail.code }), '', 'Drop',
                                        () => onRemove(detail.code, null), cancel, true);
                                }}>
                                <Text style={[styles.link, { color: tones.conflict.color }]}>Drop</Text>
                            </ScalePressable>
                        )}
                        {showAll && (
                            <ScalePressable
                                accessibilityRole="button"
                                style={styles.courseAction}
                                onPress={() => {
                                    trigger();
                                    onAddAll(detail.code, detail.groups);
                                }}>
                                <Text style={link}>{t('全部加入')}</Text>
                            </ScalePressable>
                        )}
                    </View>
                ) : (
                    <View style={[styles.trailing, styles.legendItem]}>
                        <Text style={caption}>{t('只看可加')}</Text>
                        <Switch
                            accessibilityLabel={t('只看可加')}
                            value={availableOnly}
                            trackColor={{ true: theme.success, false: theme.pressOverlay }}
                            onValueChange={toggleAvailable}
                            style={styles.toggle}
                        />
                    </View>
                )}
            </View>}
        </View>
    );

    return (
        <View style={[styles.container, { backgroundColor: theme.bg_color }]}>
            {drilled ? (
                <View style={styles.nav}>
                    <ScalePressable accessibilityRole="button" style={styles.back} onPress={onBack}>
                        <CaretLeft size={scale(17)} color={tint} />
                        <Text style={link}>{t('返回')}</Text>
                    </ScalePressable>
                    <Text style={[styles.code, { color: black.main }]}>{detail?.code}</Text>
                    <ScalePressable accessibilityRole="button" style={styles.done} onPress={onClose}>
                        <Text style={link}>{t('完成')}</Text>
                    </ScalePressable>
                </View>
            ) : (
                <View style={styles.search}>
                    {replacing && <Text style={[styles.heading, styles.replacementTitle, { color: black.main }]}>{t('查看平替')}</Text>}
                    {searchBar}
                </View>
            )}
            <FlashList
                key={detail?.code ?? 'courses'}
                data={data}
                keyExtractor={item => detail ? item.section : item.code}
                renderScrollComponent={scrollable}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                maintainVisibleContentPosition={{ disabled: true }}
                contentContainerStyle={{ paddingBottom: bottomInset }}
                ListHeaderComponent={header}
                renderItem={({ item, index }) => (
                    <View style={[
                        { backgroundColor: white },
                        index === 0 && styles.first,
                        index === data.length - 1 && styles.last,
                    ]}>
                        {index > 0 && (
                            <View style={[styles.divider, detail && styles.sectionDivider, { backgroundColor: featuresScreen.divider }]} />
                        )}
                        {detail ? renderSection(item) : renderCourse(item)}
                    </View>
                )}
                ListEmptyComponent={replacing || hasQuery ? (
                    <Text style={[caption, styles.empty]}>
                        {replacing ? t(hasQuery ? '沒有符合搜索的平替課程' : '沒有可用的平替課程') : t('沒有符合條件的課程或班別')}
                    </Text>
                ) : null}
            />
        </View>
    );
}

// 收起時保留捲動位置及篩選，重新開啟才按最新課表更新。換目錄時釋放舊資料。
export default React.memo(ManualCourseList, (previous, next) =>
    next.paused && previous.sectionsByCourseCode === next.sectionsByCourseCode,
);

const styles = StyleSheet.create({
    container: { flex: 1, paddingHorizontal: scale(12) },
    flex: { flex: 1 },
    search: { paddingHorizontal: scale(2), paddingTop: verticalScale(4) },
    replacementTitle: { textAlign: 'center', marginBottom: verticalScale(8) },
    replacementLegend: { alignContent: 'center', paddingVertical: verticalScale(10), marginBottom: 0 },
    replacementRow: { flexDirection: 'row', alignItems: 'center' },
    replaceButton: { minWidth: 44, minHeight: 44, paddingHorizontal: scale(11), alignItems: 'center', justifyContent: 'center' },
    nav: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
    back: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44 },
    done: { flex: 1, alignItems: 'flex-end', justifyContent: 'center', minHeight: 44 },
    summary: { paddingHorizontal: scale(7), paddingVertical: verticalScale(6) },
    heading: { ...uiStyle.defaultText, fontSize: scale(18), fontWeight: '700' },
    body: { ...uiStyle.defaultText, fontSize: scale(13.5) },
    caption: { ...uiStyle.defaultText, fontSize: scale(11.5), lineHeight: scale(16) },
    code: { ...uiStyle.defaultText, fontSize: scale(14.5), fontWeight: '700' },
    ratio: { ...uiStyle.defaultText, fontSize: scale(12), fontWeight: '600', fontVariant: ['tabular-nums'] },
    link: { ...uiStyle.defaultText, fontSize: scale(13.5), fontWeight: '600' },
    legend: {
        flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: scale(9),
        minHeight: 38, paddingHorizontal: scale(5), marginBottom: verticalScale(4),
    },
    legendItem: { flexDirection: 'row', alignItems: 'center', columnGap: scale(4) },
    dot: { width: scale(7), height: scale(7), borderRadius: scale(4) },
    trailing: { marginLeft: 'auto', minHeight: 38, justifyContent: 'center' },
    courseActions: { flexDirection: 'row', columnGap: scale(14) },
    courseAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    toggle: { transform: [{ scale: 0.8 }] },
    first: { borderTopLeftRadius: scale(16), borderTopRightRadius: scale(16) },
    last: { borderBottomLeftRadius: scale(16), borderBottomRightRadius: scale(16) },
    divider: { height: StyleSheet.hairlineWidth, marginLeft: scale(13) },
    sectionDivider: { marginLeft: scale(60) },
    course: { paddingHorizontal: scale(13), paddingVertical: verticalScale(11), rowGap: verticalScale(3) },
    line: { flexDirection: 'row', alignItems: 'center', columnGap: scale(6) },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: scale(4), marginTop: verticalScale(4) },
    tag: {
        minWidth: scale(38), minHeight: scale(21), borderRadius: scale(6), paddingHorizontal: scale(4),
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', columnGap: scale(2),
    },
    number: { ...uiStyle.defaultText, fontVariant: ['tabular-nums'], fontSize: scale(11), fontWeight: '600' },
    largeTag: { minWidth: scale(39), minHeight: scale(36), borderRadius: scale(10) },
    largeNumber: { fontSize: scale(13) },
    section: { flexDirection: 'row', alignItems: 'center', columnGap: scale(10), padding: scale(11) },
    times: { fontWeight: '600', fontVariant: ['tabular-nums'] },
    action: { width: scale(28), height: scale(28), alignItems: 'center', justifyContent: 'center', borderRadius: scale(14) },
    empty: { textAlign: 'center', paddingVertical: verticalScale(30) },
});

import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import moment from 'moment';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import ControlledActionSheet, { ScrollView } from '../../../../components/ControlledActionSheet';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import { WIDE_CONTENT_MAX_WIDTH, useWindowSizeClass } from '../../../../utils/windowSizeClass';
import { trigger } from '../../../../utils/trigger';
import { openLink } from '../../../../utils/browser';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { UM_IMPORTANT_DATE } from '../../../../utils/pathMap';
import SegmentedTabControl from '../../../../components/SegmentedTabControl';
import { normalizeSearchText } from '../../../../utils/featureSearch';
import { termLabel, titleMatches } from './registryDates';

export function SearchMatch({ text, query, title }) {
    const { theme } = useTheme();
    const key = normalizeSearchText(query).replace(/[\s／/–-]/g, '');
    if (!key || !text) {
        return text;
    }
    const source = normalizeSearchText(text);
    const offsets = [];
    let compact = '';
    for (let i = 0; i < source.length; i += 1) {
        if (!/[\s／/–-]/.test(source[i])) {
            offsets.push(i);
            compact += source[i];
        }
    }
    const start = compact.indexOf(key);
    let from = offsets[start];
    let to = offsets[start + key.length - 1] + 1;
    if (start < 0) {
        if (!title || !titleMatches(title, query)) {
            return text;
        }
        // 別稱或另一語言命中時，標示對應的官方名稱。
        from = 0;
        to = text === '增選／退選科目' ? '增選／退選'.length : text.length;
    }
    return (
        <>
            {text.slice(0, from)}
            <Text style={{ color: theme.accentForeground, backgroundColor: theme.coastCalendar.dateBadgeBg, fontWeight: '700' }}>
                {text.slice(from, to)}
            </Text>
            {text.slice(to)}
        </>
    );
}

export function DateTerms({ data, filter, onChange }) {
    const { t, i18n } = useTranslation('features');
    const shortNames = { 'First Semester': 'Sem 1', 'Second Semester': 'Sem 2', 'Summer Term': 'Summer', 'Winter Term': 'Winter' };
    const options = data.terms.map(term => {
        const label = termLabel(term, i18n.language === 'tc').replace(/^\d{4}年?\s*/, '');
        return { key: term.en, label: shortNames[label] || label };
    });
    return (
        <View style={styles.filters}>
            <SegmentedTabControl
                inset
                medium
                fullWidth
                options={[{ key: 'all', label: t('全部學期') }, ...options]}
                selectedIndex={options.findIndex(option => option.key === filter) + 1}
                onChange={index => {
                    trigger('selection');
                    onChange(options[index - 1]?.key || null);
                }}
            />
        </View>
    );
}

// 純日期以澳門當天完結為界，只有註冊處列明時間才顯示時分。
function timing(event, now) {
    const start = event.start || event.date;
    if (!start) {
        return { rank: 2, time: 0 };
    }
    const end = event.end || start;
    const from = moment.parseZone(start).utcOffset(480, !start.includes('T')).valueOf();
    const until = end.includes('T') ? Date.parse(end) : Date.parse(end + 'T23:59:59+08:00');
    if (until < now) {
        return { rank: 3, time: -until, target: start };
    }
    if (from <= now) {
        return { rank: 0, time: until, target: end };
    }
    return { rank: 1, time: from, target: start };
}

function dateText(event, isTc, t, now) {
    if (!event) {
        return '—';
    }
    if (!event.date && !event.start) {
        return event.raw[isTc ? 'zh' : 'en'];
    }
    const format = (value, omitYear = false) => {
        const day = moment.parseZone(value).locale('en');
        const pattern = isTc ? (omitYear ? 'M月D日' : 'YYYY年M月D日') : (omitYear ? 'D MMM' : 'D MMM YYYY');
        return day.format(pattern + (value.includes('T') ? ' HH:mm' : ''));
    };
    if (event.end) {
        const sameYear = event.start.slice(0, 4) === event.end.slice(0, 4);
        const thisYear = moment(now).utcOffset(480).year() === Number(event.start.slice(0, 4));
        const separator = event.start.includes('T') || !sameYear ? '\n' + t('直至') + ' ' : ' – ';
        const end = isTc && !event.end.includes('T') && event.start.slice(0, 7) === event.end.slice(0, 7)
            ? moment.parseZone(event.end).format('D日') : format(event.end, sameYear);
        return format(event.start, sameYear && thisYear) + separator + end;
    }
    const value = format(event.date, moment(now).utcOffset(480).year() === Number(event.date.slice(0, 4)));
    return event.kind === 'deadline' ? t('截至 {{date}}', { date: value }) : value;
}

export function datePreview(group, isTc) {
    const now = Date.now();
    const cells = Array.from(group.cells, ([term, event]) => ({ term, event, ...timing(event, now) }));
    const { term, event } = cells.sort((a, b) => a.rank - b.rank || a.time - b.time)[0];
    return termLabel(term, isTc) + ' · ' + event.raw[isTc ? 'zh' : 'en'];
}

function DateCell({ event, term, isTc, wide, single, now, query, onJump }) {
    const { theme } = useTheme();
    const { t } = useTranslation('features');
    const { target, rank } = event ? timing(event, now) : {};
    const active = rank === 0;
    const ended = rank === 3;
    const status = active ? (event.end ? t('現正進行') : event.kind === 'deadline' ? t('今天截止') : t('今天')) : null;
    const muted = theme.isLight ? theme.black.third : theme.black.third + 'BF';
    const color = ended ? muted : active ? theme.accentForeground : target ? theme.black.main : theme.black.third;
    const content = (
        <>
            {!wide && !single ? (
                <View style={styles.term}>
                    <Text style={[styles.termText, { color: ended || active ? color : theme.black.second }]}>
                        <SearchMatch text={termLabel(term, isTc)} query={query} />
                    </Text>
                    {status ? <Text style={[styles.active, { color }]}>{status}</Text> : null}
                </View>
            ) : null}
            <View style={styles.fill}>
                {status && (wide || single) ? <Text style={[styles.active, { color }]}>{status}</Text> : null}
                <Text style={[styles.value, { color, fontWeight: active ? '600' : '400' }]}>
                    <SearchMatch text={dateText(event, isTc, t, now)} query={query} />
                </Text>
            </View>
            {target && onJump ? <PhosphorFeatureIcon weight="regular" name="caret-right" size={scale(13)} color={theme.black.third} /> : null}
        </>
    );
    const style = [styles.cell, wide && styles.fill, single && styles.singleCell];
    return target && onJump ? (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={[termLabel(term, isTc), event.title[isTc ? 'zh' : 'en'], ended ? t('已結束') : status, event.raw[isTc ? 'zh' : 'en']].filter(Boolean).join(' ')}
            style={style}
            onPress={() => onJump({ startKey: target.slice(0, 10) })}>
            {content}
        </ScalePressable>
    ) : <View style={style}>{content}</View>;
}

export function DateDetailSheet({ group, academicYear, onClose, onJump, onViewAll }) {
    const sheet = useRef(null);
    const { theme } = useTheme();
    const { t, i18n } = useTranslation('features');
    const isTc = i18n.language === 'tc';
    const reducedMotion = useAppReducedMotion();
    const { height } = useWindowDimensions();
    const now = Date.now();
    const jump = event => sheet.current?.hide({ event });
    return (
        <ControlledActionSheet
            ref={sheet}
            visible={!!group}
            animated={!reducedMotion}
            gestureEnabled
            containerStyle={{ backgroundColor: theme.white }}
            indicatorStyle={{ backgroundColor: theme.black.third }}
            onClose={action => {
                onClose();
                if (action?.event) {
                    onJump(action.event);
                } else if (action?.viewAll) {
                    onViewAll?.();
                }
            }}>
            {group ? (
                <ScrollView style={{ maxHeight: height * 0.8 }} contentContainerStyle={styles.detail}>
                    <View style={styles.header}>
                        <View style={styles.fill}>
                            <Text accessibilityRole="header" style={[styles.heading, { color: theme.black.main }]}>
                                {group.title[isTc ? 'zh' : 'en']}
                            </Text>
                            <Text style={[styles.value, { color: theme.black.second }]}>{group.title[isTc ? 'en' : 'zh']}</Text>
                        </View>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('關閉', { ns: 'common' })}
                            style={styles.close}
                            onPress={() => {
                                trigger('tap');
                                sheet.current?.hide();
                            }}>
                            <PhosphorFeatureIcon weight="regular" name="x" size={scale(21)} color={theme.black.second} />
                        </ScalePressable>
                    </View>
                    <Text style={[styles.title, { color: theme.black.second, marginVertical: verticalScale(10) }]}>
                        {t('{{year}} 學年', { year: academicYear })}
                    </Text>
                    {Array.from(group.cells, ([term, event]) => (
                        <View key={term.en} style={[styles.item, { borderColor: theme.featuresScreen.divider }]}>
                            <DateCell term={term} event={event} isTc={isTc} now={now} query="" onJump={jump} />
                        </View>
                    ))}
                    {onViewAll ? (
                        <ScalePressable accessibilityRole="button" style={styles.link} onPress={() => sheet.current?.hide({ viewAll: true })}>
                            <Text style={[styles.title, styles.fill, { color: theme.accentForeground }]}>{t('查看全部重要日期')}</Text>
                            <PhosphorFeatureIcon weight="regular" name="caret-right" size={scale(15)} color={theme.accentForeground} />
                        </ScalePressable>
                    ) : null}
                </ScrollView>
            ) : null}
        </ControlledActionSheet>
    );
}

export default function ImportantDates({ listRef, bottomInset, data, groups, termFilter, query, onOpenDetail }) {
    const { theme } = useTheme();
    const { black, featuresScreen, accentForeground } = theme;
    const { t, i18n } = useTranslation('features');
    const isTc = i18n.language === 'tc';
    const { isExpanded } = useWindowSizeClass();
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60000);
        return () => clearInterval(timer);
    }, []);
    const selected = data.terms.find(term => term.en === termFilter);
    const terms = selected ? [selected] : data.terms.filter(term => groups.some(group => group.cells.has(term)));
    const wide = isExpanded && terms.length <= 4 && !selected;
    const compare = (a, b) => a.rank - b.rank || a.time - b.time;
    const rows = groups.filter(group => !selected || group.cells.has(selected)).map(group => {
        const dates = terms.map(term => group.cells.get(term)).filter(Boolean).map(event => timing(event, now));
        return { ...group, ...dates.sort(compare)[0] };
    }).sort(compare);
    const sections = [t('今天及進行中'), t('即將到來'), t('待公布及其他安排'), t('已結束')];
    const card = [styles.card, { backgroundColor: featuresScreen.cardBg }];
    const header = (
        <View style={[card, styles.cardTop]}>
            <View style={styles.header}>
                <Text style={[styles.heading, { color: black.main }]}>
                    {t('{{year}} 學年', { year: data.academicYear })}
                </Text>
                <Text style={[styles.year, { color: black.second }]}>
                    {t('{{total}} 項', { total: rows.length })}
                </Text>
            </View>
            {wide ? (
                <View style={styles.row}>
                    <View style={styles.fill} />
                    {terms.map(term => (
                        <Text key={term.en} style={[styles.column, { color: black.second }]}><SearchMatch text={termLabel(term, isTc)} query={query} /></Text>
                    ))}
                    <View style={{ width: scale(13) }} />
                </View>
            ) : null}
        </View>
    );
    const footer = (
        <View style={[card, styles.cardBottom]}>
            <View style={[styles.footer, { borderColor: featuresScreen.divider }]}>
                <Text style={[styles.year, { color: black.third, textAlign: 'left' }]}>{t('資料更新於 {{date}}', { date: data.updatedAt })}</Text>
                <ScalePressable accessibilityRole="link" style={styles.link} onPress={() => {
                    trigger('tap');
                    logToFirebase('funcUse', { funcName: 'registry_important_dates' });
                    openLink({ URL: isTc ? UM_IMPORTANT_DATE : UM_IMPORTANT_DATE.split('?')[0] });
                }}>
                    <Text style={[styles.value, { color: accentForeground }]}>{t('註冊處原文')}</Text>
                    <PhosphorFeatureIcon weight="regular" name="arrow-square-out" size={scale(14)} color={accentForeground} />
                </ScalePressable>
            </View>
        </View>
    );
    return (
        <View style={styles.list}>
            <FlashList
                ref={listRef}
                data={rows}
                keyExtractor={group => group.title.en}
                renderScrollComponent={KeyboardAwareScrollView}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentInsetAdjustmentBehavior="never"
                maintainVisibleContentPosition={{ disabled: true }}
                contentContainerStyle={{ paddingBottom: bottomInset + verticalScale(12) }}
                ListHeaderComponent={header}
                ListFooterComponent={footer}
                ListEmptyComponent={
                    <View style={card}>
                        <Text style={[styles.value, { color: black.second }]}>{t('找不到相關事項')}</Text>
                    </View>
                }
                renderItem={({ item: group, index }) => (
                    <View style={card}>
                        {rows.length > 1 && rows[index - 1]?.rank !== group.rank ? (
                            <Text accessibilityRole="header" style={[styles.section, { color: group.rank === 3 ? black.third : accentForeground, backgroundColor: group.rank === 3 ? featuresScreen.bg_color : theme.coastCalendar.dateBadgeBg }]}>
                                {sections[group.rank]}
                            </Text>
                        ) : null}
                        <ScalePressable
                            accessibilityRole="button"
                            onPress={() => onOpenDetail(group)}
                            style={[styles.item, styles.row, { borderColor: featuresScreen.divider }]}>
                            <View style={[styles.fill, (wide || selected) && styles.row]}>
                                <Text style={[styles.title, wide && styles.fill, selected && styles.singleTitle, { color: group.rank === 3 ? black.third : black.main }]}>
                                    <SearchMatch text={group.title[isTc ? 'zh' : 'en']} query={query} title={group.title} />
                                </Text>
                                {terms.map(term => !wide && !group.cells.has(term) ? null : (
                                    <DateCell key={term.en} term={term} event={group.cells.get(term)} wide={wide} single={!!selected} now={now} isTc={isTc} query={query} />
                                ))}
                            </View>
                            <PhosphorFeatureIcon weight="regular" name="caret-right" size={scale(13)} color={black.third} />
                        </ScalePressable>
                    </View>
                )}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    detail: { width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: scale(20), paddingVertical: verticalScale(14) },
    close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    list: { flex: 1, width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: scale(12) },
    card: { paddingHorizontal: scale(15) },
    cardTop: { borderTopLeftRadius: scale(16), borderTopRightRadius: scale(16), paddingTop: verticalScale(10) },
    cardBottom: { borderBottomLeftRadius: scale(16), borderBottomRightRadius: scale(16) },
    header: { flexDirection: 'row', alignItems: 'center', gap: scale(9), minHeight: verticalScale(34) },
    heading: { ...uiStyle.defaultText, fontWeight: '700', fontSize: scale(17) },
    year: { ...uiStyle.defaultText, fontSize: scale(12), flex: 1, textAlign: 'right' },
    filters: { width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: scale(12), paddingVertical: verticalScale(9) },
    section: { ...uiStyle.defaultText, fontSize: scale(12), fontWeight: '600', paddingHorizontal: scale(10), paddingVertical: verticalScale(6), borderRadius: scale(8), overflow: 'hidden', marginVertical: verticalScale(5) },
    singleTitle: { width: '34%', fontSize: scale(13) },
    singleCell: { flex: 1 },
    item: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: verticalScale(5) },
    row: { flexDirection: 'row', alignItems: 'center', gap: scale(10) },
    fill: { flex: 1 },
    column: { ...uiStyle.defaultText, flex: 1, fontSize: scale(12), fontWeight: '600', marginBottom: verticalScale(8) },
    title: { ...uiStyle.defaultText, fontWeight: '600', fontSize: scale(14) },
    cell: { flexDirection: 'row', alignItems: 'center', gap: scale(6), paddingVertical: verticalScale(4), minHeight: 44 },
    term: { width: '24%' },
    termText: { ...uiStyle.defaultText, fontSize: scale(12) },
    value: { ...uiStyle.defaultText, fontSize: scale(13), fontVariant: ['tabular-nums'] },
    active: { ...uiStyle.defaultText, fontSize: scale(11), fontWeight: '600' },
    footer: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, marginTop: verticalScale(6) },
    link: { flexDirection: 'row', alignItems: 'center', gap: scale(4), paddingVertical: verticalScale(14) },
});

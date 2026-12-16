import React, { forwardRef, useCallback, useContext, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import moment from 'moment-timezone';
import { scale, verticalScale } from 'react-native-size-matters';
import Ionicons from '@react-native-vector-icons/ionicons';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import SegmentedTabControl from '../../../components/SegmentedTabControl';
import { uiStyle, useTheme } from '../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../contexts/ReducedMotionContext';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../utils/windowSizeClass';
import { trigger } from '../../../utils/trigger';
import CampusHero from './components/CampusHero';
import CampusTimelineRow from './components/CampusTimelineRow';
import EventAgendaRow from './components/EventAgendaRow';
import { NewsRowSeparator } from './components/NewsCard';
import { buildCampusTimeline } from './utils/campusTimeline';
import { formatAgendaDate, formatAgendaWeekday } from './utils/umEventAgenda';
import { useCampusSources } from './utils/useCampusSources';

const dayNow = () => moment().utcOffset(8).format('YYYY-MM-DD');
const scopes = ['all', 'event', 'bulletin', 'news'];
const header = date => ({ key: 'day:' + date, kind: 'day', date });
const flatten = groups => groups.flatMap(group => [header(group.date), ...group.items]);
const keyExtractor = row => row.key;
const rowType = row => row.kind;
const Separator = ({ leadingItem, trailingItem }) => (
    leadingItem?.item && trailingItem?.item ? <NewsRowSeparator /> : null
);

const CampusTimelinePage = forwardRef(function CampusTimelinePage({
    active, topHeaderHeight, useNativeLiquidGlassHeader, searchQuery: inputQuery, searching,
}, ref) {
    const { t, i18n } = useTranslation('common');
    const language = i18n.resolvedLanguage || i18n.language;
    const { theme } = useTheme();
    const bottom = useContext(BottomTabBarHeightContext) || 0;
    const reduced = useAppReducedMotion();
    const searchQuery = useDeferredValue(inputQuery);
    const timeline = useRef(null);
    const results = useRef(null);
    const [today, setToday] = useState(dayNow);
    const [picked, setPicked] = useState(null);
    const [scope, setScope] = useState('all');
    const { events, news, bulletins, meta, loading, refreshing, refresh, errors } = useCampusSources(active);
    const options = [
        { key: 'all', label: t('全部', { ns: 'home' }) },
        { key: 'event', label: t('活動') },
        { key: 'bulletin', label: t('公告') },
        { key: 'news', label: t('新聞') },
    ];

    useEffect(() => {
        if (!active) {return;}
        setToday(dayNow());
        const timer = setInterval(() => setToday(dayNow()), 60000);
        return () => clearInterval(timer);
    }, [active]);

    useEffect(() => {
        if (!searching) {setScope('all');}
    }, [searching]);

    const hero = useMemo(() => news.filter(item => item?._id && item.common?.imageUrls?.[0])
        .sort((a, b) => String(b.common.publishDate).localeCompare(String(a.common.publishDate)))[0], [news]);
    const groups = useMemo(() => buildCampusTimeline({ events, news, bulletins, today }),
        [events, news, bulletins, today]);
    const rows = useMemo(() => {
        const list = flatten(groups);
        const index = list.findIndex(row => row.date === today);
        const previous = groups[groups.findIndex(group => group.date === today) - 1];
        const previousIndex = previous ? list.findIndex(row => row.date === previous.date) : -1;
        list.splice(index, 0, { key: 'focus', kind: 'focus', previousIndex });
        return list;
    }, [groups, today]);
    const focusIndex = useMemo(() => rows.findIndex(row => row.kind === 'focus'), [rows]);
    const matches = useMemo(() => {
        if (!searching) {return [];}
        const filtered = scope === 'all' && !searchQuery.trim() ? groups :
            buildCampusTimeline({ events, news, bulletins, today, query: searchQuery, scope });
        const dated = filtered.filter(group => group.items.length);
        if (scope === 'news' || scope === 'bulletin') {
            dated.reverse();
        } else {
            dated.sort((a, b) => {
                const past = a.date < today;
                if (past !== (b.date < today)) {return past ? 1 : -1;}
                return past ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
            });
        }
        return flatten(dated);
    }, [searching, groups, events, news, bulletins, today, searchQuery, scope]);

    useEffect(() => {
        if (searching) {results.current?.scrollToOffset({ offset: 0, animated: false });}
    }, [searching, searchQuery]);

    const jump = useCallback((index, offset = 0) => {
        if (index < 0) {return;}
        timeline.current?.scrollToIndex({ index, animated: !reduced, viewOffset: -offset });
    }, [reduced]);
    useImperativeHandle(ref, () => ({
        scrollToTop: () => searching
            ? results.current?.scrollToOffset({ offset: 0, animated: !reduced })
            : jump(focusIndex, topHeaderHeight),
    }), [searching, reduced, jump, focusIndex, topHeaderHeight]);

    const renderDay = (date, inSearch) => {
        const day = moment(date, 'YYYY-MM-DD');
        const distance = day.diff(moment(today, 'YYYY-MM-DD'), 'days');
        const label = distance === 0 ? t('今天') : distance === 1 ? t('明天') : distance === -1 ? t('昨天') : '';
        const formatted = date.slice(0, 4) === today.slice(0, 4) ? formatAgendaDate(date, language) : date;
        return (
            <ScalePressable style={styles.day} disabled={inSearch} accessibilityRole={inSearch ? 'header' : 'button'}
                onPress={() => {trigger(); setPicked(date);}}>
                <Text style={[styles.title, { color: theme.black.main }]}>{label || formatted}</Text>
                <Text style={[styles.aside, { color: theme.black.third }]}>
                    {[label && formatted, formatAgendaWeekday(date, language)].filter(Boolean).join(' ')}
                </Text>
                {!inSearch && <Ionicons name="calendar-outline" color={theme.black.third} size={scale(14)} />}
            </ScalePressable>
        );
    };

    const renderRow = (row, inSearch) => {
        if (row.kind === 'focus') {
            return (
                <View>
                    {hero ? <CampusHero news={hero} /> : null}
                    <View style={styles.tools}>
                        {row.previousIndex >= 0 && (
                            <ScalePressable accessibilityRole="button" style={styles.tool} onPress={() => {
                                trigger();
                                jump(row.previousIndex, topHeaderHeight);
                            }}>
                                <Ionicons name="arrow-up" size={scale(13)} color={theme.accentForeground} />
                                <Text style={[styles.aside, { color: theme.accentForeground }]}>{t('查看較早資訊')}</Text>
                            </ScalePressable>
                        )}
                        <ScalePressable accessibilityRole="button" accessibilityLabel={t('重新整理')}
                            hitSlop={scale(8)} onPress={() => {trigger(); refresh();}} disabled={refreshing}>
                            {refreshing ? <ActivityIndicator size="small" color={theme.themeColor} /> :
                                <Ionicons name="refresh" size={scale(17)} color={theme.accentForeground} />}
                        </ScalePressable>
                    </View>
                </View>
            );
        }
        if (row.kind === 'day') {return renderDay(row.date, inSearch);}
        const query = inSearch ? searchQuery : '';
        if (row.kind === 'event') {
            const entry = meta?.[String(row.item.itemId)];
            return <EventAgendaRow {...row.agenda} language={language} searchQuery={query}
                arkEventId={entry?.id} discussion={entry?.discussion} />;
        }
        return <CampusTimelineRow kind={row.kind} item={row.item} language={language} searchQuery={query} />;
    };

    const listProps = {
        keyExtractor, getItemType: rowType, ItemSeparatorComponent: Separator,
        contentInsetAdjustmentBehavior: 'never', automaticallyAdjustsScrollIndicatorInsets: false,
        keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'on-drag',
        contentContainerStyle: { paddingBottom: bottom + verticalScale(48) },
    };
    return (
        <View style={styles.page}>
            {loading ? <ActivityIndicator style={styles.page} color={theme.themeColor} /> : (
                <FlashList {...listProps} ref={timeline} data={rows} initialScrollIndex={focusIndex}
                    initialScrollIndexParams={{ viewOffset: -topHeaderHeight }}
                    contentContainerStyle={{ ...listProps.contentContainerStyle, paddingTop: topHeaderHeight }}
                    renderItem={({ item }) => renderRow(item, false)}
                    accessibilityElementsHidden={searching} importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'}
                    scrollsToTop={!searching} scrollIndicatorInsets={{ top: topHeaderHeight, bottom }}
                    refreshing={refreshing} onRefresh={refresh} progressViewOffset={topHeaderHeight} />
            )}
            {!useNativeLiquidGlassHeader && (
                <View pointerEvents="none" style={[styles.chrome, { height: topHeaderHeight, backgroundColor: theme.bg_color }]} />
            )}
            {searching && (
                <View style={[StyleSheet.absoluteFill, { paddingTop: topHeaderHeight, backgroundColor: theme.bg_color }]}>
                    <View style={styles.filters}>
                        <SegmentedTabControl small fullWidth options={options} selectedIndex={scopes.indexOf(scope)}
                            onChange={index => {trigger('selection'); setScope(scopes[index]);}} />
                    </View>
                    <FlashList {...listProps} ref={results} key={scope} data={matches}
                        maintainVisibleContentPosition={{ disabled: true }}
                        renderItem={({ item }) => renderRow(item, true)}
                        ListEmptyComponent={loading ? <ActivityIndicator color={theme.themeColor} /> :
                            <Text style={[styles.empty, { color: theme.black.third }]}>{t('沒有相關結果', { ns: 'home' })}</Text>} />
                </View>
            )}
            {!!errors.length && (
                <ScalePressable onPress={() => {trigger(); refresh();}}
                    style={[styles.failure, { bottom: bottom + scale(8), backgroundColor: theme.white }, theme.viewShadow]}>
                    <Text style={[styles.aside, { color: theme.accentForeground }]}>
                        {errors.map(key => options[scopes.indexOf(key)].label).join(' · ')}　{t('載入失敗，點按重試')}
                    </Text>
                </ScalePressable>
            )}
            <DateTimePickerModal isVisible={!!picked} mode="date" date={moment(picked || today).toDate()}
                locale={language.startsWith('en') ? 'en' : 'zh-HK'}
                confirmTextIOS={t('確定')} cancelTextIOS={t('取消')}
                minimumDate={moment(groups[0]?.date).toDate()} maximumDate={moment(groups[groups.length - 1]?.date).toDate()}
                onCancel={() => setPicked(null)} onConfirm={value => {
                    setPicked(null);
                    const date = moment(value).format('YYYY-MM-DD');
                    jump(rows.findIndex(row => row.date >= date), topHeaderHeight);
                }} />
        </View>
    );
});

const styles = StyleSheet.create({
    page: { flex: 1, width: '100%', alignSelf: 'center', maxWidth: WIDE_CONTENT_MAX_WIDTH },
    chrome: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0.95 },
    filters: { marginHorizontal: scale(16), marginVertical: scale(8) },
    tools: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: scale(16), marginTop: scale(8) },
    tool: { flexDirection: 'row', gap: scale(4), alignItems: 'center' },
    day: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: scale(16), gap: scale(5), paddingTop: verticalScale(14), paddingBottom: verticalScale(2) },
    title: { ...uiStyle.defaultText, fontSize: scale(17), fontWeight: '700', flex: 1 },
    aside: { ...uiStyle.defaultText, fontSize: scale(12) },
    empty: { ...uiStyle.defaultText, textAlign: 'center', padding: scale(24) },
    failure: { position: 'absolute', alignSelf: 'center', padding: scale(12), borderRadius: scale(12) },
});

export default CampusTimelinePage;

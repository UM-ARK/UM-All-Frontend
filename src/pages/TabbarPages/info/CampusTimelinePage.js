import React, { forwardRef, useCallback, useContext, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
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
import { sanitizeSearchHistory } from '../../../utils/searchHistory';
import { getLocalStorage, setLocalStorage } from '../../../utils/storageKits';
import InfoSearchOverlay from './components/InfoSearchOverlay';
import CampusHero from './components/CampusHero';
import CampusTimelineRow from './components/CampusTimelineRow';
import EventAgendaRow from './components/EventAgendaRow';
import { NewsRowSeparator } from './components/NewsCard';
import { buildCampusTimeline } from './utils/campusTimeline';
import { formatAgendaDate, formatAgendaWeekday } from './utils/umEventAgenda';
import { useBulletinAudience } from './utils/bulletinAudience';
import { filterBulletinsByAudience } from './utils/umBulletins';
import { useCampusSources } from './utils/useCampusSources';

const historyKey = 'ARK_Campus_Search_History';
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
    active, topHeaderHeight, useNativeLiquidGlassHeader, searchQuery: inputQuery, searching, onSelectQuery,
    onCollapseSearch, onShowReturn, onShowResultsReturn, chromeTranslateY,
}, ref) {
    const { t, i18n } = useTranslation('common');
    const language = i18n.resolvedLanguage || i18n.language;
    const { theme } = useTheme();
    const bottom = useContext(BottomTabBarHeightContext) || 0;
    const reduced = useAppReducedMotion();
    const keyword = (inputQuery ?? '').trim();
    const deferredQuery = useDeferredValue(keyword);
    const searchQuery = keyword ? deferredQuery : '';
    const [history, setHistory] = useState([]);
    const historyQueue = useRef(Promise.resolve());

    useEffect(() => {
        historyQueue.current = getLocalStorage(historyKey).then(saved => {
            const records = sanitizeSearchHistory(saved);
            setHistory(records);
            return records;
        });
    }, []);

    const updateHistory = useCallback(query => {
        historyQueue.current = historyQueue.current.then(async records => {
            const next = query ? sanitizeSearchHistory([{ query, searchedAt: Date.now() }, ...records]) : [];
            if (await setLocalStorage(historyKey, next) !== 'ok') {
                Alert.alert(t('未能儲存搜索記錄', { ns: 'home' }));
                return records;
            }
            setHistory(next);
            return next;
        });
    }, [t]);

    const saveQuery = useCallback(query => {
        if (query?.trim()) {updateHistory(query.trim());}
    }, [updateHistory]);

    const clearHistory = () => {
        trigger();
        Alert.alert(t('清除搜索歷史？', { ns: 'home' }), t('清除後將無法復原。', { ns: 'home' }), [
            { text: t('取消', { ns: 'home' }), style: 'cancel' },
            { text: t('清除', { ns: 'home' }), style: 'destructive', onPress: () => updateHistory('') },
        ]);
    };

    const timeline = useRef(null);
    const results = useRef(null);
    const [today, setToday] = useState(dayNow);
    const [picked, setPicked] = useState(null);
    const [scope, setScope] = useState('all');
    const { events, news, bulletins: notices, meta, loading, refreshing, refresh, errors } = useCampusSources(active);
    const [audience] = useBulletinAudience();
    const bulletins = useMemo(() => filterBulletinsByAudience(notices, audience), [notices, audience]);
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
        list[index].previousIndex = previousIndex;
        list.splice(index, 0, { key: 'focus', kind: 'focus' });
        return list;
    }, [groups, today]);
    const focusIndex = useMemo(() => rows.findIndex(row => row.kind === 'focus'), [rows]);
    const matches = useMemo(() => {
        if (!searching || !searchQuery) {return [];}
        const filtered = buildCampusTimeline({ events, news, bulletins, today, query: searchQuery, scope });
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
    }, [searching, events, news, bulletins, today, searchQuery, scope]);

    useEffect(() => {
        onShowResultsReturn(false);
        if (searching) {results.current?.scrollToOffset({ offset: 0, animated: false });}
    }, [searching, searchQuery, scope, onShowResultsReturn]);

    // 快取和網絡資料分批插入封面之前，首次排版後仍要跟隨封面，直至使用者自行瀏覽。
    const followFocus = useRef(true);
    const focusFrame = useRef(null);
    const releaseFocus = useCallback(() => {
        followFocus.current = false;
    }, []);
    const alignFocus = useCallback(() => {
        if (!followFocus.current) {return;}
        if (focusFrame.current !== null) {cancelAnimationFrame(focusFrame.current);}
        focusFrame.current = requestAnimationFrame(() => {
            focusFrame.current = null;
            const list = timeline.current;
            if (!list || !followFocus.current) {return;}
            const layout = list.getLayout(focusIndex);
            if (!layout) {return;}
            const offset = Math.max(0, layout.y + list.getFirstItemOffset() - topHeaderHeight);
            if (Math.abs(list.getAbsoluteLastScrollOffset() - offset) < 1) {return;}
            list.scrollToOffset({ offset, animated: false });
        });
    }, [focusIndex, topHeaderHeight]);

    // 今天前面已有歷史資料，回頂按鈕以封面為基準，搜尋列只跟隨手勢。
    const dragAnchor = useRef(null);
    const collapsed = useRef(false);
    const away = useRef(false);
    const setCollapsed = useCallback(value => {
        if (collapsed.current === value) {return;}
        collapsed.current = value;
        onCollapseSearch(value);
    }, [onCollapseSearch]);
    useEffect(() => {
        dragAnchor.current = null;
        setCollapsed(false);
    }, [active, searching, setCollapsed]);

    const handleScroll = ({ nativeEvent }) => {
        if (!active || searching || followFocus.current) {return;}
        const list = timeline.current;
        const layout = list?.getLayout(focusIndex);
        if (!layout) {return;}
        const y = nativeEvent.contentOffset.y;
        const distance = y - (layout.y + list.getFirstItemOffset() - topHeaderHeight);
        const show = Math.abs(distance) > verticalScale(140);
        if (away.current !== show) {
            away.current = show;
            onShowReturn(show);
        }
        if (dragAnchor.current === null) {return;}
        if (y <= 0 || Math.abs(distance) < verticalScale(12)) {
            setCollapsed(false);
        } else if (collapsed.current ? y < dragAnchor.current - 12 : y > dragAnchor.current + 28) {
            setCollapsed(!collapsed.current);
        }
        dragAnchor.current = collapsed.current ? Math.max(y, dragAnchor.current) : Math.min(y, dragAnchor.current);
    };

    const jump = useCallback((index, offset = 0) => {
        if (index < 0) {return;}
        releaseFocus();
        dragAnchor.current = null;
        setCollapsed(false);
        timeline.current?.scrollToIndex({ index, animated: !reduced, viewOffset: -offset });
    }, [reduced, releaseFocus, setCollapsed]);
    useImperativeHandle(ref, () => ({
        submitSearch: saveQuery,
        scrollToTop: () => searching
            ? results.current?.scrollToOffset({ offset: 0, animated: !reduced })
            : jump(focusIndex, topHeaderHeight),
    }), [saveQuery, searching, reduced, jump, focusIndex, topHeaderHeight]);

    const renderDay = ({ date, previousIndex }, inSearch) => {
        const day = moment(date, 'YYYY-MM-DD');
        const distance = day.diff(moment(today, 'YYYY-MM-DD'), 'days');
        const label = distance === 0 ? t('今天') : distance === 1 ? t('明天') : distance === -1 ? t('昨天') : '';
        const formatted = date.slice(0, 4) === today.slice(0, 4) ? formatAgendaDate(date, language) : date;
        const isToday = !inSearch && distance === 0;
        return (
            <View style={[styles.day, isToday && styles.today]}>
                <ScalePressable style={[styles.date, isToday && styles.todayDate]} disabled={inSearch} accessibilityRole={inSearch ? 'header' : 'button'}
                    onPress={() => {trigger(); setPicked(date);}}>
                    <Text style={[styles.title, isToday && styles.todayTitle, { color: theme.black.main }]}>{label || formatted}</Text>
                    <Text numberOfLines={1} style={[styles.aside, styles.dateText, { color: theme.black.third }]}>
                        {[label && formatted, formatAgendaWeekday(date, language)].filter(Boolean).join(' ')}
                    </Text>
                    {!inSearch && <Ionicons name="calendar-outline" color={theme.black.third} size={scale(14)} />}
                </ScalePressable>
                {isToday && previousIndex >= 0 && (
                    <ScalePressable accessibilityRole="button" style={styles.tool} onPress={() => {
                        trigger();
                        jump(previousIndex, topHeaderHeight);
                    }}>
                        <Ionicons name="arrow-up" size={scale(13)} color={theme.accentForeground} />
                        <Text style={[styles.aside, { color: theme.accentForeground }]}>{t('查看較早資訊')}</Text>
                    </ScalePressable>
                )}
                {isToday && (
                    <ScalePressable accessibilityRole="button" accessibilityLabel={t('重新整理')}
                        style={styles.refresh} onPress={() => {trigger(); refresh();}} disabled={refreshing}>
                        {refreshing ? <ActivityIndicator size="small" color={theme.themeColor} /> :
                            <Ionicons name="refresh" size={scale(17)} color={theme.accentForeground} />}
                    </ScalePressable>
                )}
            </View>
        );
    };

    const renderRow = (row, inSearch) => {
        if (row.kind === 'focus') {return hero ? <CampusHero news={hero} /> : <View />;}
        if (row.kind === 'day') {return renderDay(row, inSearch);}
        const query = inSearch ? searchQuery : '';
        if (row.kind === 'event') {
            const entry = meta?.[String(row.item.itemId)];
            return <EventAgendaRow {...row.agenda} compact language={language} searchQuery={query}
                onSearchResultPress={inSearch ? saveQuery : undefined}
                arkEventId={entry?.id} discussion={entry?.discussion} />;
        }
        return <CampusTimelineRow kind={row.kind} item={row.item} language={language} searchQuery={query}
            onSearchResultPress={inSearch ? saveQuery : undefined} />;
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
                    onCommitLayoutEffect={alignFocus} onScroll={handleScroll} scrollEventThrottle={16}
                    onScrollBeginDrag={event => {
                        releaseFocus();
                        dragAnchor.current = event.nativeEvent.contentOffset.y;
                    }}
                    onScrollEndDrag={() => {dragAnchor.current = null;}}
                    initialScrollIndexParams={{ viewOffset: -topHeaderHeight }}
                    contentContainerStyle={{ ...listProps.contentContainerStyle, paddingTop: topHeaderHeight }}
                    renderItem={({ item }) => renderRow(item, false)}
                    accessibilityElementsHidden={searching} importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'}
                    scrollsToTop={!searching} scrollIndicatorInsets={{ top: topHeaderHeight, bottom }}
                    refreshing={refreshing} onRefresh={refresh} progressViewOffset={topHeaderHeight} />
            )}
            {!useNativeLiquidGlassHeader && (
                <Animated.View pointerEvents="none" style={[styles.chrome, { height: topHeaderHeight,
                    backgroundColor: theme.bg_color, transform: [{ translateY: chromeTranslateY }] }]} />
            )}
            {searching && (
                <InfoSearchOverlay topHeaderHeight={topHeaderHeight}>
                    <View style={styles.filters}>
                        <SegmentedTabControl small fullWidth options={options} selectedIndex={scopes.indexOf(scope)}
                            onChange={index => {trigger('selection'); setScope(scopes[index]);}} />
                    </View>
                    {!keyword ? (
                        <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
                            contentContainerStyle={[styles.history, { paddingBottom: bottom + verticalScale(48) }]}>
                            {history.length ? (
                                <>
                                    <View style={styles.historyHeader}>
                                        <Text style={[styles.title, { color: theme.black.main }]}>{t('最近搜索', { ns: 'home' })}</Text>
                                        <ScalePressable onPress={clearHistory} accessibilityRole="button" hitSlop={8}>
                                            <Text style={[styles.aside, { color: theme.accentForeground }]}>{t('清除全部', { ns: 'home' })}</Text>
                                        </ScalePressable>
                                    </View>
                                    <View style={styles.chips}>
                                        {history.map(({ query }) => (
                                            <ScalePressable key={query} accessibilityRole="button"
                                                style={[styles.chip, { backgroundColor: theme.tonal.primary15 }]}
                                                onPress={() => {trigger(); onSelectQuery(query); saveQuery(query);}}>
                                                <Text numberOfLines={1} style={[styles.chipText, { color: theme.black.main }]}>{query}</Text>
                                            </ScalePressable>
                                        ))}
                                    </View>
                                </>
                            ) : (
                                <Text style={[styles.empty, { color: theme.black.third }]}>
                                    {t('輸入關鍵字搜尋活動、公告或新聞', { ns: 'home' })}
                                </Text>
                            )}
                        </KeyboardAwareScrollView>
                    ) : searchQuery ? (
                        <FlashList {...listProps} ref={results} key={scope} data={matches}
                            onScroll={event => onShowResultsReturn(event.nativeEvent.contentOffset.y > verticalScale(140))}
                            maintainVisibleContentPosition={{ disabled: true }}
                            renderItem={({ item }) => renderRow(item, true)}
                            ListEmptyComponent={loading ? <ActivityIndicator color={theme.themeColor} /> :
                                <Text style={[styles.empty, { color: theme.black.third }]}>{t('沒有相關結果', { ns: 'home' })}</Text>} />
                    ) : null}
                </InfoSearchOverlay>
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
    history: { paddingHorizontal: scale(16), paddingTop: scale(12), gap: scale(12) },
    historyHeader: { flexDirection: 'row', alignItems: 'center' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: scale(8) },
    chip: { maxWidth: '100%', paddingHorizontal: scale(12), paddingVertical: scale(9), borderRadius: scale(16) },
    chipText: { ...uiStyle.defaultText, fontSize: scale(14) },
    filters: { marginHorizontal: scale(16), marginVertical: scale(8) },
    tool: { flexDirection: 'row', gap: scale(3), alignItems: 'center', minHeight: 44 },
    day: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: scale(16), gap: scale(5), paddingTop: verticalScale(14), paddingBottom: verticalScale(2) },
    today: { paddingTop: 0, paddingBottom: 0, paddingRight: scale(6) },
    date: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: scale(5) },
    todayDate: { minHeight: 44 },
    todayTitle: { flex: 0 },
    dateText: { flexShrink: 1 },
    refresh: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    title: { ...uiStyle.defaultText, fontSize: scale(17), fontWeight: '700', flex: 1 },
    aside: { ...uiStyle.defaultText, fontSize: scale(12) },
    empty: { ...uiStyle.defaultText, textAlign: 'center', padding: scale(24) },
    failure: { position: 'absolute', alignSelf: 'center', padding: scale(12), borderRadius: scale(12) },
});

export default CampusTimelinePage;

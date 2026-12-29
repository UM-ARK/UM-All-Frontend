import React, { forwardRef, useCallback, useContext, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { FlashList } from '@shopify/flash-list';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import moment from 'moment-timezone';
import { scale, verticalScale } from 'react-native-size-matters';
import PhosphorFeatureIcon from './home/search/components/PhosphorFeatureIcon';

import Text from '../../../components/AppText';
import { TideFlashList, TideScrollView } from '../../../components/TideRefresh';
import { PageLoadError } from '../../../components/PageState';
import InlineRetry from '../../../components/InlineRetry';
import { ScrollEdgeContent } from '../../../components/TopScrollEdgeBackdrop';
import { useAndroidScrollIndicator } from '../../../components/AndroidScrollIndicator';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import ScalePressable from '../../../components/ScalePressable';
import SegmentedTabControl from '../../../components/SegmentedTabControl';
import { uiStyle, useTheme } from '../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../contexts/ReducedMotionContext';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../utils/windowSizeClass';
import { sanitizeSearchHistory } from '../../../utils/searchHistory';
import { getLocalStorage, setLocalStorage } from '../../../utils/storageKits';
import InfoSearchOverlay from './components/InfoSearchOverlay';
import CampusHero from './components/CampusHero';
import CampusTimelineRow from './components/CampusTimelineRow';
import EventAgendaRow, { agendaRowStyles } from './components/EventAgendaRow';
import { NewsRowSeparator } from './components/NewsCard';
import { campusFavoriteKey, syncCampusFavorites, useCampusFavorites } from './utils/campusFavorites';
import { campusFavoriteTitle, useCampusFavoriteActions } from './utils/campusFavoriteActions';
import { buildCampusTimeline, buildCampusTimelineRows, buildCampusTimelineWithOngoing, selectCampusHero } from './utils/campusTimeline';
import { formatAgendaDate, formatAgendaWeekday, formatFavoriteEventSchedule, nextEventDay } from './utils/umEventAgenda';
import { useBulletinAudience } from './utils/bulletinAudience';
import { filterBulletinsByAudience } from './utils/umBulletins';
import { useCampusSources } from './utils/useCampusSources';

const historyKey = 'ARK_Campus_Search_History';
const dayOf = now => moment(now).utcOffset(8).format('YYYY-MM-DD');
const scopes = ['all', 'event', 'bulletin', 'news'];
const header = date => ({ key: 'day:' + date, kind: 'day', date });
const flatten = groups => groups.flatMap(group => [header(group.date), ...group.items]);
const keyExtractor = row => row.key;
const rowType = row => row.kind;
const Separator = ({ leadingItem, trailingItem }) => (
    leadingItem?.item && trailingItem?.item ? <NewsRowSeparator /> : null
);

const CampusTimelinePage = forwardRef(function CampusTimelinePage({
    active, topHeaderHeight, searchQuery: inputQuery, searching, onSelectQuery,
    onReturnDirectionChange, onShowResultsReturn,
}, ref) {
    const { t, i18n } = useTranslation('common');
    const language = i18n.resolvedLanguage || i18n.language;
    const { theme } = useTheme();
    const bottom = useContext(BottomTabBarHeightContext) || 0;
    const insets = useSafeAreaInsets();
    const indicatorBottom = isLiquidGlassSupported ? bottom || insets.bottom + 49 : 0;
    const { indicator, updateIndicator } = useAndroidScrollIndicator(topHeaderHeight);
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
        Alert.alert(t('清除搜索歷史？', { ns: 'home' }), t('清除後將無法復原。', { ns: 'home' }), [
            { text: t('取消', { ns: 'home' }), style: 'cancel' },
            { text: t('清除', { ns: 'home' }), style: 'destructive', onPress: () => updateHistory('') },
        ]);
    };

    const timeline = useRef(null);
    const scrollY = useRef(new Animated.Value(0)).current;
    const results = useRef(null);
    const [agendaDate, setAgendaDate] = useState(() => ({ today: dayOf(Date.now()) }));
    const { today } = agendaDate;
    const [ongoingExpanded, setOngoingExpanded] = useState(false);
    const [picked, setPicked] = useState(null);
    const [scope, setScope] = useState('all');
    const { events, news, newsSavedAt, bulletins: notices, meta, loading, bulletinsLoading, refreshing, refresh, errors } = useCampusSources(active);
    const { favorites } = useCampusFavorites();
    const { showMenu, openFavorite, menu } = useCampusFavoriteActions();
    const savedKeys = useMemo(() => new Set(favorites.map(record => record.key)), [favorites]);
    const pinned = useMemo(() => favorites
        .filter(record => record.pinnedAt)
        .sort((a, b) => b.pinnedAt - a.pinnedAt)
        .map(record => ({ key: 'pin:' + record.key, kind: 'pin', record })), [favorites]);

    useEffect(() => {
        syncCampusFavorites({ events, news, bulletins: notices, meta });
    }, [events, news, notices, meta]);

    const [audience] = useBulletinAudience();
    const bulletins = useMemo(() => filterBulletinsByAudience(notices, audience), [notices, audience]);
    const options = [
        { key: 'all', label: t('全部', { ns: 'home' }) },
        { key: 'event', label: t('活動') },
        { key: 'bulletin', label: t('公告') },
        { key: 'news', label: t('新聞') },
    ];

    useEffect(() => {
        if (!searching) {setScope('all');}
    }, [searching]);

    const hero = useMemo(() => selectCampusHero(news), [news]);
    const { groups, ongoing } = useMemo(() => buildCampusTimelineWithOngoing({ events, news, bulletins, ...agendaDate }),
        [events, news, bulletins, agendaDate]);
    useEffect(() => {
        if (!active) {return;}
        // 跨日或最後一場結束才重排行程，避免每分鐘重建整條時間軸。
        const update = () => {
            const at = Date.now();
            const day = dayOf(at);
            if (day !== today || ongoing.some(row => !nextEventDay(row.item, at))) {setAgendaDate({ today: day });}
        };
        update();
        const timer = setInterval(update, 60000);
        return () => clearInterval(timer);
    }, [active, today, ongoing]);
    const showFullError = errors.length > 0 && !hero && !pinned.length && !ongoing.length && !bulletinsLoading &&
        !groups.some(group => group.items.length);
    const renderFailure = (filter = 'all') => {
        const failed = errors.filter(key => filter === 'all' || key === filter);
        if (!failed.length) {return null;}
        const sources = failed.map(key => options[scopes.indexOf(key)].label).join(' · ');
        const savedAt = failed.includes('news') && newsSavedAt && news.length
            ? '\n' + t('新聞快取時間 {{time}}', { time: moment(newsSavedAt).format('MM/DD HH:mm') })
            : '';
        return (
            <InlineRetry
                style={styles.failure}
                numberOfLines={0}
                message={t('未能更新{{sources}}', { sources }) + savedAt}
                actionLabel={t('重試')}
                disabled={refreshing}
                onRetry={refresh}
            />
        );
    };
    const rows = useMemo(() => buildCampusTimelineRows({
        groups, today, pinned, ongoing, expanded: ongoingExpanded, bulletinsLoading,
    }), [groups, today, pinned, ongoing, ongoingExpanded, bulletinsLoading]);
    const focusIndex = useMemo(() => rows.findIndex(row => row.kind === 'focus'), [rows]);
    const matches = useMemo(() => {
        if (!searching || !searchQuery) {return [];}
        const filtered = buildCampusTimeline({ events, news, bulletins, ...agendaDate, query: searchQuery, scope });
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
    }, [searching, events, news, bulletins, today, agendaDate, searchQuery, scope]);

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

    // 今天前面已有歷史資料，回頂按鈕以封面為基準。
    const returnDirection = useRef('up');

    const handleScroll = ({ nativeEvent }) => {
        updateIndicator(nativeEvent);
        // 封面前可能已有歷史項目，首次定位時亦要柔化捲入頂欄的內容。
        scrollY.setValue(nativeEvent.contentOffset.y);
        if (!active || searching || followFocus.current) {return;}
        const list = timeline.current;
        const layout = list?.getLayout(focusIndex);
        if (!layout) {return;}
        const y = nativeEvent.contentOffset.y;
        const distance = y - (layout.y + list.getFirstItemOffset() - topHeaderHeight);
        const direction = distance < -1 ? 'down' : 'up';
        if (returnDirection.current !== direction) {
            returnDirection.current = direction;
            onReturnDirectionChange(direction);
        }
    };

    const jump = useCallback((index, offset = 0) => {
        if (index < 0) {return;}
        releaseFocus();
        timeline.current?.scrollToIndex({ index, animated: !reduced, viewOffset: -offset });
    }, [reduced, releaseFocus]);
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
                    onPress={() => {setPicked(date);}}>
                    <Text style={[styles.title, isToday && styles.todayTitle, { color: theme.black.main }]}>{label || formatted}</Text>
                    <Text numberOfLines={1} style={[styles.aside, styles.dateText, { color: theme.black.third }]}>
                        {[label && formatted, formatAgendaWeekday(date, language)].filter(Boolean).join(' ')}
                    </Text>
                    {!inSearch && <PhosphorFeatureIcon weight="regular" name="calendar" color={theme.black.third} size={scale(14)} />}
                </ScalePressable>
                {isToday && previousIndex >= 0 && (
                    <ScalePressable accessibilityRole="button" style={styles.tool} onPress={() => {
                        jump(previousIndex, topHeaderHeight);
                    }}>
                        <PhosphorFeatureIcon weight="regular" name="arrow-up" size={scale(13)} color={theme.accentForeground} />
                        <Text style={[styles.aside, { color: theme.accentForeground }]}>{t('查看較早資訊')}</Text>
                    </ScalePressable>
                )}
                {isToday && (
                    <ScalePressable accessibilityRole="button" accessibilityLabel={t('重新整理')}
                        style={styles.refresh} onPress={() => {refresh();}} disabled={refreshing}>
                        {refreshing ? <ActivityIndicator size="small" color={theme.themeColor} /> :
                            <PhosphorFeatureIcon weight="regular" name="arrow-clockwise" size={scale(17)} color={theme.accentForeground} />}
                    </ScalePressable>
                )}
            </View>
        );
    };

    const renderPin = record => {
        const title = campusFavoriteTitle(record, language);
        let label = options[scopes.indexOf(record.kind)].label;
        if (record.kind === 'event') {
            label = formatFavoriteEventSchedule(record.item, { today, language, t, compact: true }) || label;
        }
        return (
            <ScalePressable style={styles.pin} accessibilityRole="button"
                accessibilityLabel={[t('已置頂'), title, label].join(' ')}
                accessibilityHint={t('長按顯示更多操作')}
                onPress={() => openFavorite(record)} onLongPress={() => showMenu(record)}>
                <PhosphorFeatureIcon name="push-pin" weight="fill" color={theme.accentForeground} size={scale(15)} />
                <Text style={[styles.pinTitle, { color: theme.black.main }]} numberOfLines={1}>{title}</Text>
                <Text style={[styles.aside, { color: theme.black.second }]} numberOfLines={1}>{label}</Text>
            </ScalePressable>
        );
    };

    const renderRow = (row, inSearch, target, index) => {
        const track = active && !picked && Boolean(searching) === inSearch && target === 'Cell';
        if (row.kind === 'focus') {
            return (
                <View>
                    {hero ? <CampusHero news={hero} active={track} onShowMenu={showMenu}
                        saved={savedKeys.has(campusFavoriteKey('news', hero))} /> : null}
                    {renderFailure()}
                </View>
            );
        }
        if (row.kind === 'pin') {return renderPin(row.record);}
        if (row.kind === 'ongoingHeader') {
            const preview = ongoing.slice(0, 2).map(entry => campusFavoriteTitle(entry, language)).filter(Boolean).join(' · ');
            return (
                <ScalePressable accessibilityRole="button" accessibilityState={{ expanded: ongoingExpanded }}
                    style={[styles.ongoing, { backgroundColor: theme.tonal.primary15 }]}
                    onPress={() => setOngoingExpanded(value => !value)}>
                    <PhosphorFeatureIcon name="calendar" color={theme.accentForeground} size={scale(17)} />
                    <Text style={[styles.ongoingTitle, { color: theme.black.main }]} numberOfLines={1}>
                        {t('進行中長期活動')} {ongoing.length}
                    </Text>
                    <Text style={[styles.aside, styles.preview, { color: theme.black.second }]} numberOfLines={1}>
                        {ongoingExpanded ? '' : preview}
                    </Text>
                    <PhosphorFeatureIcon name={ongoingExpanded ? 'caret-up' : 'caret-down'} weight="regular"
                        color={theme.black.second} size={scale(16)} />
                </ScalePressable>
            );
        }
        if (row.kind === 'day') {return renderDay(row, inSearch);}
        if (row.kind === 'bulletinsLoading') {
            return (
                <View pointerEvents="none" style={agendaRowStyles.row}>
                    <View style={agendaRowStyles.timeColumn}>
                        <ActivityIndicator size="small" color={theme.themeColor} />
                    </View>
                    <Text style={[styles.chipText, { color: theme.black.second }]}>{t('公告載入中…')}</Text>
                </View>
            );
        }
        const query = inSearch ? searchQuery : '';
        const kind = row.kind === 'ongoingEvent' ? 'event' : row.kind;
        const saved = savedKeys.has(campusFavoriteKey(kind, row.item));
        if (kind === 'event') {
            const entry = meta?.[String(row.item.itemId)];
            const { key, ...agenda } = row.agenda;
            return <EventAgendaRow key={key} {...agenda} compact language={language} searchQuery={query} active={track}
                index={index}
                saved={saved} onShowMenu={showMenu}
                onSearchResultPress={inSearch ? saveQuery : undefined}
                arkEventId={entry?.id} discussion={entry?.discussion} />;
        }
        return <CampusTimelineRow kind={row.kind} item={row.item} language={language} searchQuery={query} active={track}
            index={index}
            saved={saved} onShowMenu={showMenu}
            onSearchResultPress={inSearch ? saveQuery : undefined} />;
    };

    const listProps = {
        keyExtractor, getItemType: rowType, ItemSeparatorComponent: Separator,
        contentInsetAdjustmentBehavior: 'never',
        keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'on-drag',
        contentContainerStyle: { paddingBottom: bottom + verticalScale(48) },
    };
    return (
        <View style={styles.page}>
            <ScrollEdgeContent headerHeight={topHeaderHeight} scrollY={scrollY} zIndex={0}>
            {loading && !refreshing && !pinned.length ? <ActivityIndicator style={styles.page} color={theme.themeColor} /> : showFullError ? (
                <TideScrollView
                    contentInsetAdjustmentBehavior="never"
                    contentContainerStyle={[styles.errorContent, { paddingTop: topHeaderHeight, paddingBottom: indicatorBottom }]}
                    accessibilityElementsHidden={searching} importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'}
                    scrollsToTop={!searching} refreshing={refreshing} onRefresh={refresh} progressViewOffset={topHeaderHeight}>
                    <PageLoadError
                        title={t('未能載入校園資訊')}
                        actionDisabled={refreshing}
                        onAction={refresh}
                    />
                </TideScrollView>
            ) : (
                <TideFlashList {...listProps} ref={timeline} data={rows} initialScrollIndex={focusIndex}
                    onCommitLayoutEffect={alignFocus} onScroll={handleScroll} scrollEventThrottle={16}
                    onScrollBeginDrag={releaseFocus}
                    initialScrollIndexParams={{ viewOffset: -topHeaderHeight }}
                    contentContainerStyle={{ ...listProps.contentContainerStyle, paddingTop: topHeaderHeight }}
                    renderItem={({ item, target, index }) => renderRow(item, false, target, index)}
                    accessibilityElementsHidden={searching} importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'}
                    scrollsToTop={!searching} showsVerticalScrollIndicator={!indicator}
                    automaticallyAdjustsScrollIndicatorInsets={false}
                    scrollIndicatorInsets={{ top: topHeaderHeight, bottom: indicatorBottom, right: 1 }}
                    refreshing={refreshing} onRefresh={refresh} progressViewOffset={topHeaderHeight} />
            )}
            {!loading && !searching && !showFullError && indicator}
            </ScrollEdgeContent>
            {searching && (
                <InfoSearchOverlay topHeaderHeight={topHeaderHeight}>
                    <View style={styles.filters}>
                        <SegmentedTabControl small fullWidth options={options} selectedIndex={scopes.indexOf(scope)}
                            onChange={index => {setScope(scopes[index]);}} />
                    </View>
                    {renderFailure(scope)}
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
                                                onPress={() => {onSelectQuery(query); saveQuery(query);}}>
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
                            automaticallyAdjustsScrollIndicatorInsets={false}
                            scrollIndicatorInsets={{ bottom: indicatorBottom, right: 1 }}
                            onScroll={event => onShowResultsReturn(event.nativeEvent.contentOffset.y > verticalScale(140))}
                            maintainVisibleContentPosition={{ disabled: true }}
                            renderItem={({ item, target, index }) => renderRow(item, true, target, index)}
                            ListEmptyComponent={loading ? <ActivityIndicator color={theme.themeColor} /> :
                                <Text style={[styles.empty, { color: theme.black.third }]}>{t('沒有相關結果', { ns: 'home' })}</Text>} />
                    ) : null}
                </InfoSearchOverlay>
            )}
            {menu}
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
    errorContent: { flexGrow: 1, justifyContent: 'center' },
    history: { paddingHorizontal: scale(16), paddingTop: scale(12), gap: scale(12) },
    historyHeader: { flexDirection: 'row', alignItems: 'center' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: scale(8) },
    chip: { maxWidth: '100%', paddingHorizontal: scale(12), paddingVertical: scale(9), borderRadius: scale(16) },
    chipText: { ...uiStyle.defaultText, fontSize: scale(14) },
    filters: { marginHorizontal: scale(16), marginVertical: scale(8) },
    pin: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: scale(16), gap: scale(8) },
    pinTitle: { ...uiStyle.defaultText, flex: 1, fontSize: scale(14), fontWeight: '600' },
    ongoing: {
        flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: scale(7),
        marginHorizontal: scale(16), marginVertical: scale(4), paddingHorizontal: scale(10), borderRadius: scale(12),
    },
    ongoingTitle: { ...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600', flexShrink: 1 },
    preview: { flex: 1 },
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
    failure: { marginHorizontal: scale(16), marginVertical: verticalScale(6) },
});

export default CampusTimelinePage;

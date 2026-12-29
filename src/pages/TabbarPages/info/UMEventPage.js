import React, {
    forwardRef,
    memo,
    useState,
    useEffect,
    useRef,
    useContext,
    useCallback,
    useImperativeHandle,
    useMemo,
} from 'react';
import { View, StyleSheet } from 'react-native';

import Text from '../../../components/AppText';
import { TideAnimatedFlashList } from '../../../components/TideRefresh';
import { ThemeContext, uiStyle } from '../../../components/ThemeContext';
import { ScrollEdgeContent } from '../../../components/TopScrollEdgeBackdrop';
import { EVENT_CACHE_KEY, fetchUMPublicData } from '../../../utils/umPublicData';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { readUMOpenDataCache } from '../../../utils/umOpenDataCache';

import EventAgendaRow from './components/EventAgendaRow';
import { NewsRowSeparator } from './components/NewsCard';
import NewsListSkeleton from './components/NewsListSkeleton';
import { buildEventAgenda, formatAgendaDate, formatAgendaWeekday } from './utils/umEventAgenda';
import { filterUMOpenDataItemsBySearchQuery } from './utils/umOpenDataSearch';
import { useStickySearchHeader } from './utils/useCollapsingSearchHeader';

import { useTranslation } from 'react-i18next';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';
import Toast from 'react-native-simple-toast';

const EventRowSeparator = ({ leadingItem, trailingItem }) => (
    leadingItem?.type === 'event' && trailingItem?.type === 'event'
        ? <NewsRowSeparator />
        : null
);

const DayHeader = memo(function DayHeader({ day, kind }) {
    const { theme } = useContext(ThemeContext);
    const { t, i18n } = useTranslation('common');
    const language = i18n.resolvedLanguage || i18n.language;
    const title = kind === 'today'
        ? t('今天')
        : kind === 'tomorrow'
            ? t('明天')
            : kind === 'past'
                ? t('已結束')
                : kind === 'ongoing'
                    ? t('進行中長期活動')
                    : formatAgendaDate(day, language);
    const aside = kind === 'today' || kind === 'tomorrow'
        ? `${formatAgendaDate(day, language)} ${formatAgendaWeekday(day, language)}`
        : kind === 'day'
            ? formatAgendaWeekday(day, language)
            : '';

    return (
        <View style={styles.dayHeader}>
            <Text
                accessibilityRole="header"
                style={[
                    styles.dayTitle,
                    { color: kind === 'past' ? theme.black.third : theme.black.main },
                ]}>
                {title}
            </Text>
            {aside ? (
                <Text style={[styles.dayAside, { color: theme.black.third }]}>
                    {aside}
                </Text>
            ) : null}
        </View>
    );
});

const styles = StyleSheet.create({
    page: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    content: { flex: 1, width: '100%', overflow: 'hidden' },
    list: { flex: 1, width: '100%' },
    dayHeader: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        paddingHorizontal: scale(16),
        paddingTop: verticalScale(14),
        paddingBottom: verticalScale(2),
    },
    dayTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(17),
        fontWeight: '700',
    },
    dayAside: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
    },
});

/**
 * 澳大活動列表
 */
const UMEventPage = forwardRef(function UMEventPage({
    topHeaderHeight,
    searchQuery = '',
}, ref) {
    const scrollViewRef = useRef(null);
    const hasDraggedListRef = useRef(false);
    const mountedRef = useRef(true);
    const hasVisibleDataRef = useRef(false);
    const requestIdRef = useRef(0);
    const { theme } = useContext(ThemeContext);
    const insets = useSafeAreaInsets();
    // 指示器底部要停在底欄之上；原生 Tab 沒給高度時用安全區加底欄估算
    const tabBarHeight =
        useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    // 自動 contentInset 已關掉；iOS 浮動 Tab 需列表自行留白
    const listBottomPad = isLiquidGlassSupported
        ? tabBarHeight + verticalScale(10)
        : verticalScale(10);
    const { t, i18n } = useTranslation('common');
    const currentLanguage = i18n.resolvedLanguage || i18n.language;

    const [data, setData] = useState(undefined);
    const [isLoading, setIsLoading] = useState(true);
    // 後端日程如附帶 ark_meta（key 為 String(itemId)），透傳給詳情頁顯示討論入口。
    const [arkMeta, setArkMeta] = useState(null);
    const {
        scrollY,
        onScroll: onSearchScroll,
    } = useStickySearchHeader();
    const [isRefreshing, setIsRefreshing] = useState(false);

    useImperativeHandle(
        ref,
        () => ({
            scrollToTop: () => {
                if (scrollViewRef.current?.scrollToOffset) {
                    scrollViewRef.current.scrollToOffset({
                        offset: 0,
                        animated: true,
                    });
                } else {
                    scrollViewRef.current?.scrollTo({
                        x: 0,
                        y: 0,
                        animated: true,
                    });
                }
            },
        }),
        [],
    );

    // 獲取澳大舉辦活動的資訊
    const getData = useCallback(async ({ refreshing = false, shouldApply } = {}) => {
        const requestId = ++requestIdRef.current;
        const canApply = () =>
            (shouldApply ? shouldApply() : mountedRef.current) &&
            requestId === requestIdRef.current;
        if (refreshing) {
            setIsRefreshing(true);
        }
        try {
            const result = await fetchUMPublicData('agenda');
            if (!canApply()) {
                return;
            }
            hasVisibleDataRef.current = true;
            setData(result.items);
            setArkMeta(result.meta || null);
            return true;
        } catch (error) {
            if (!canApply()) {
                return;
            }
            if (refreshing || !hasVisibleDataRef.current) {
                Toast.show(t('未能更新活動，請稍後再試'));
            }
            return false;
        } finally {
            if (canApply()) {
                setIsLoading(false);
                setIsRefreshing(false);
            }
        }
    }, [t]);

    useEffect(() => {
        let cancelled = false;
        mountedRef.current = true;

        const initializeData = async () => {
            const cached = await readUMOpenDataCache(EVENT_CACHE_KEY);
            if (cancelled) {
                return;
            }
            if (cached) {
                hasVisibleDataRef.current = true;
                setData(cached.items);
                setArkMeta(cached.meta || null);
                setIsLoading(false);
                if (cached.isFresh) {
                    return;
                }
            }
            getData({ shouldApply: () => !cancelled });
        };

        initializeData();
        return () => {
            cancelled = true;
            mountedRef.current = false;
        };
    }, [getData]);

    useEffect(() => {
        if (!data || isLoading || hasDraggedListRef.current) {
            return;
        }
        // 快取、網絡資料或頂欄更新後，仍未開始閱讀的列表停在頂部。
        const frame = requestAnimationFrame(() => {
            if (!hasDraggedListRef.current) {
                scrollViewRef.current?.scrollToOffset({ offset: 0, animated: false });
            }
        });
        return () => cancelAnimationFrame(frame);
    }, [data, isLoading, topHeaderHeight]);

    const listItems = useMemo(
        () => buildEventAgenda(
            filterUMOpenDataItemsBySearchQuery(data, searchQuery),
        ),
        [data, searchQuery],
    );

    // 渲染列表 Item
    const renderItem = useCallback(
        ({ item }) => {
            if (item.type === 'header') {
                return <DayHeader day={item.day} kind={item.kind} />;
            }
            const metaEntry = arkMeta?.[String(item.event?.itemId)] || null;
            return (
                <EventAgendaRow
                    event={item.event}
                    timeStart={item.timeStart}
                    timeEnd={item.timeEnd}
                    dateFrom={item.dateFrom}
                    dateTo={item.dateTo}
                    longRunning={item.longRunning}
                    ongoing={item.ongoing}
                    ended={item.ended}
                    dimmed={item.dimmed}
                    language={currentLanguage}
                    searchQuery={searchQuery}
                    arkEventId={metaEntry?.id || null}
                    discussion={metaEntry?.discussion || null}
                />
            );
        },
        [arkMeta, currentLanguage, searchQuery],
    );

    // 渲染主要內容
    const renderPage = () => {
        return (
            <View style={styles.content}>
                <ScrollEdgeContent headerHeight={topHeaderHeight} scrollY={scrollY}>
                <TideAnimatedFlashList
                    ref={scrollViewRef}
                    style={styles.list}
                    data={listItems}
                    maintainVisibleContentPosition={{ disabled: true }}
                    contentContainerStyle={{
                        paddingTop: topHeaderHeight + verticalScale(8),
                        paddingBottom: listBottomPad,
                    }}
                    onScroll={onSearchScroll}
                    onScrollBeginDrag={() => {
                        hasDraggedListRef.current = true;
                    }}
                    scrollEventThrottle={16}
                    // 只關 contentInset 不夠。指示器預設仍會把外層橫向 Pager 的
                    // safe area 疊加上去；17 Pro 貼齊右緣時，這段間距會被算到
                    // 水平方向，滾動條就落到內容裡。18 Pro Max 不會走這條計算。
                    contentInsetAdjustmentBehavior="never"
                    automaticallyAdjustsScrollIndicatorInsets={false}
                    scrollIndicatorInsets={{
                        top: topHeaderHeight,
                        bottom: isLiquidGlassSupported ? tabBarHeight : 0,
                        right: 1,
                    }}
                    keyExtractor={item => item.key}
                    getItemType={item => item.type}
                    renderItem={renderItem}
                    ItemSeparatorComponent={EventRowSeparator}
                    drawDistance={500}
                    refreshing={isRefreshing}
                    progressViewOffset={topHeaderHeight}
                    onRefresh={() => getData({ refreshing: true })}
                />
                </ScrollEdgeContent>
            </View>
        );
    };

    const { bg_color } = theme;

    return (
        <View style={[styles.page, { backgroundColor: bg_color }]}>
            {isLoading ? (
                <NewsListSkeleton contentTopInset={topHeaderHeight} variant="agenda" />
            ) : (
                data !== undefined && data !== null && renderPage()
            )}
        </View>
    );
});

export default memo(UMEventPage);

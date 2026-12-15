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
import { View, RefreshControl, StyleSheet } from 'react-native';
import { AnimatedFlashList } from '@shopify/flash-list';

import Text from '../../../components/AppText';
import { ThemeContext, uiStyle } from '../../../components/ThemeContext';
import TopScrollEdgeBackdrop from '../../../components/TopScrollEdgeBackdrop';
import { LOCAL_AGENDA_URL, UM_API_EVENT, UM_API_TOKEN } from '../../../utils/pathMap';
import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import {
    readUMOpenDataCache,
    UM_EVENT_CACHE_KEY,
    writeUMOpenDataCache,
} from '../../../utils/umOpenDataCache';

import EventAgendaRow from './components/EventAgendaRow';
import { NewsRowSeparator } from './components/NewsCard';
import NewsListSkeleton from './components/NewsListSkeleton';
import { buildEventAgenda, formatAgendaDate, formatAgendaWeekday } from './utils/umEventAgenda';
import { filterUMOpenDataItemsBySearchQuery } from './utils/umOpenDataSearch';
import { useStickySearchHeader } from './utils/useCollapsingSearchHeader';

import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';

// 本機日程快取與線上隔離；正式未切換前沿用線上 key
const LOCAL_UM_EVENT_CACHE_KEY = 'ARK_UM_OPEN_DATA_EVENT_CACHE_LOCAL_V1';
// LOCAL_AGENDA_URL 開啟時為完整 URL 否則 null；本機不帶校方 token
const USE_LOCAL_AGENDA = Boolean(LOCAL_AGENDA_URL);
const EVENT_URL = USE_LOCAL_AGENDA ? LOCAL_AGENDA_URL : UM_API_EVENT;
const EVENT_CACHE_KEY = USE_LOCAL_AGENDA ? LOCAL_UM_EVENT_CACHE_KEY : UM_EVENT_CACHE_KEY;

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
    useNativeLiquidGlassHeader = false,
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
    const { i18n } = useTranslation('common');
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
            const res = await axios.get(EVENT_URL, {
                headers: USE_LOCAL_AGENDA
                    ? {
                        Accept: 'application/json',
                    }
                    : {
                        Accept: 'application/json',
                        Authorization: UM_API_TOKEN,
                    },
            });
            const result = res.data._embedded;
            if (!Array.isArray(result)) {
                throw new Error('Invalid UM event response');
            }
            if (!canApply()) {
                return;
            }
            hasVisibleDataRef.current = true;
            setData(result);
            const metaPayload = res.data?.ark_meta;
            setArkMeta(
                metaPayload && typeof metaPayload === 'object' && !Array.isArray(metaPayload)
                    ? metaPayload
                    : null,
            );
            writeUMOpenDataCache(EVENT_CACHE_KEY, result);
        } catch (error) {
            if (!canApply()) {
                return;
            }
            if (
                error.code !== 'ERR_NETWORK' &&
                error.code !== 'ECONNABORTED' &&
                !hasVisibleDataRef.current
            ) {
                alert('澳大活動頁，未知錯誤，請聯繫開發者！');
            }
        } finally {
            if (canApply()) {
                setIsLoading(false);
                setIsRefreshing(false);
            }
        }
    }, []);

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
                setArkMeta(null);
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
        const { themeColor } = theme;
        return (
            <View style={{ flex: 1, width: '100%', overflow: 'hidden' }}>
                <AnimatedFlashList
                    ref={scrollViewRef}
                    style={{ flex: 1, width: '100%' }}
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
                    refreshControl={
                        <RefreshControl
                            colors={[themeColor]}
                            tintColor={themeColor}
                            refreshing={isRefreshing}
                            progressViewOffset={topHeaderHeight}
                            onRefresh={() => {
                                getData({ refreshing: true });
                            }}
                        />
                    }
                />
                {useNativeLiquidGlassHeader ? null : (
                    <TopScrollEdgeBackdrop
                        headerHeight={topHeaderHeight}
                        scrollY={scrollY}
                    />
                )}
            </View>
        );
    };

    const { bg_color } = theme;

    return (
        <View
            style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: bg_color,
            }}>
            {isLoading ? (
                <NewsListSkeleton contentTopInset={topHeaderHeight} variant="agenda" />
            ) : (
                data != undefined && renderPage()
            )}
        </View>
    );
});

export default memo(UMEventPage);

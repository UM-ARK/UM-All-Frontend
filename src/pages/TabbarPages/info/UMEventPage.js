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
import { Platform, View, RefreshControl, StyleSheet } from 'react-native';
import { AnimatedFlashList } from '@shopify/flash-list';

import Text from '../../../components/AppText';
import { ThemeContext, uiStyle } from '../../../components/ThemeContext';
import TopScrollEdgeBackdrop from '../../../components/TopScrollEdgeBackdrop';
import { UM_API_EVENT, UM_API_TOKEN } from '../../../utils/pathMap';
import {
    readUMOpenDataCache,
    UM_EVENT_CACHE_KEY,
    writeUMOpenDataCache,
} from '../../../utils/umOpenDataCache';

import NewsCard, { NewsRowSeparator } from './components/NewsCard';
import NewsListSkeleton from './components/NewsListSkeleton';
import { filterUMOpenDataItemsBySearchQuery } from './utils/umOpenDataSearch';
import { useStickySearchHeader } from './utils/useCollapsingSearchHeader';

import axios from 'axios';
import moment from 'moment-timezone';
import { useTranslation } from 'react-i18next';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';

const orderEventData = result => {
    const nowTimeStamp = new Date().getTime();
    const nowMomentDate = moment(nowTimeStamp);

    // 分隔今天/未來的活動 和 過往的活動
    let resultList = [];
    let outdatedList = [];
    result.forEach(itm => {
        let beginMomentDate = moment(itm.common.dateFrom);
        if (
            nowMomentDate.isSame(beginMomentDate, 'day') ||
            beginMomentDate.isSameOrAfter(nowMomentDate)
        ) {
            resultList.push(itm);
        } else {
            outdatedList.push(itm);
        }
    });
    // 排序：距離今天最近
    resultList.sort((a, b) => {
        return Math.abs(
            nowTimeStamp - new Date(a.common.dateFrom).getTime(),
        ) >
            Math.abs(
                nowTimeStamp - new Date(b.common.dateFrom).getTime(),
            )
            ? 1
            : -1;
    });
    outdatedList.sort((a, b) => {
        return Math.abs(
            nowTimeStamp - new Date(a.common.dateFrom).getTime(),
        ) >
            Math.abs(
                nowTimeStamp - new Date(b.common.dateFrom).getTime(),
            )
            ? 1
            : -1;
    });

    return resultList.concat(outdatedList);
};

const EventRowSeparator = ({ leadingItem, trailingItem }) => (
    leadingItem?.type === 'event' && trailingItem?.type === 'event'
        ? <NewsRowSeparator />
        : null
);

const styles = StyleSheet.create({
    sectionDivider: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: scale(16),
        marginVertical: verticalScale(7),
    },
    sectionDividerLine: {
        flex: 1,
        height: StyleSheet.hairlineWidth,
    },
    sectionDividerText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '700',
        marginHorizontal: scale(8),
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
    const listBottomPad = Platform.OS === 'ios'
        ? tabBarHeight + verticalScale(10)
        : verticalScale(10);
    const { t, i18n } = useTranslation('common');
    const currentLanguage = i18n.resolvedLanguage || i18n.language;

    const [data, setData] = useState(undefined);
    const [isLoading, setIsLoading] = useState(true);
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
            const res = await axios.get(UM_API_EVENT, {
                headers: {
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
            setData(orderEventData(result));
            writeUMOpenDataCache(UM_EVENT_CACHE_KEY, result);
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
            const cached = await readUMOpenDataCache(UM_EVENT_CACHE_KEY);
            if (cancelled) {
                return;
            }
            if (cached) {
                hasVisibleDataRef.current = true;
                setData(orderEventData(cached.items));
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

    const listItems = useMemo(() => {
        const today = moment().startOf('day');
        const yesterday = today.clone().subtract(1, 'day');
        const todayEvents = [];
        const yesterdayEvents = [];
        const otherEvents = [];

        filterUMOpenDataItemsBySearchQuery(data, searchQuery).forEach(event => {
            const start = moment(event.common?.dateFrom ?? null);
            const row = { type: 'event', key: event._id, event };
            if (start.isSame(today, 'day')) {
                todayEvents.push({ ...row, isToday: true });
            } else if (start.isSame(yesterday, 'day')) {
                yesterdayEvents.push(row);
            } else {
                otherEvents.push(row);
            }
        });

        return [
            ['今天', todayEvents],
            ['昨天', yesterdayEvents],
            ['未來及其他', otherEvents],
        ].flatMap(([label, items]) => (
            items.length > 0
                ? [{ type: 'divider', key: `section-${label}`, label }, ...items]
                : []
        ));
    }, [data, searchQuery]);

    // 渲染列表 Item
    const renderItem = useCallback(
        ({ item }) => {
            if (item.type === 'divider') {
                const lineStyle = [styles.sectionDividerLine, { backgroundColor: theme.disabled }];
                return (
                    <View style={styles.sectionDivider}>
                        <View style={lineStyle} />
                        <Text
                            accessibilityRole="header"
                            style={[styles.sectionDividerText, { color: theme.black.third }]}>
                            {t(item.label)}
                        </Text>
                        <View style={lineStyle} />
                    </View>
                );
            }
            return (
                <NewsCard
                    data={item.event}
                    type={'event'}
                    language={currentLanguage}
                    searchQuery={searchQuery}
                    todayLabel={item.isToday ? t('今天') : undefined}
                />
            );
        },
        [currentLanguage, searchQuery, t, theme.black.third, theme.disabled],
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
                        bottom: tabBarHeight,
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
                <NewsListSkeleton contentTopInset={topHeaderHeight} />
            ) : (
                data != undefined && renderPage()
            )}
        </View>
    );
});

export default memo(UMEventPage);

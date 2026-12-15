import React, {
    useCallback,
    useMemo,
} from 'react';
import {
    ActivityIndicator,
    StyleSheet,
    View,
} from 'react-native';

import {isLiquidGlassSupported} from '../../../../utils/glassEffect';
import {FlashList} from '@shopify/flash-list';
import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import TouchableScale from '../../../../components/TouchableScale';
import {
    buildGroupedHarborSearchItems,
    filterHarborSearchItems,
    getHarborEncyclopediaCategoryId,
} from '../../../../utils/harbor/harborSearch';
import {trigger} from '../../../../utils/trigger';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {
    HarborFullState,
    HarborInlineRetry,
} from '../components/HarborListStates';
import HarborTopicCard from '../components/HarborTopicCard';
import HarborSearchResultCard from './HarborSearchResultCard';

/** 無輸入時疊加顯示的最近搜尋筆數 */
const HISTORY_PREVIEW_LIMIT = 3;

/** 將搜尋命中合併進 topic，供 HarborTopicCard 直接複用 */
const toTopicCardTopic = item => {
    if (!item?.topic) {
        return null;
    }
    return {
        ...item.topic,
        // 搜尋命中作者（貼文 username）優先；topic 摘要常缺 posters 會變成「Harbor 會員」
        author: item.author || item.topic.author,
        excerpt: item.excerpt || item.topic.excerpt,
        activityAt:
            item.createdAt ||
            item.topic.activityAt ||
            item.topic.lastPostedAt ||
            item.topic.createdAt,
    };
};

const HarborSearchResults = ({
    results,
    history,
    actions,
    options = {},
    resultTab,
    query = '',
    isSearchFocused = false,
    filtersExpanded = false,
    headerHeight,
    onCollapseSearch,
    onResultPress,
    onAuthorPress,
    onProfilePress,
    onCategoryPress,
    onClearHistory,
    onComposePress,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const {
        items,
        hasSearched,
        isLoading,
        isLoadingMore,
        error,
        loadMoreError,
        isQueryDirty = false,
    } = results;
    const {items: historyRecords} = history;
    const {
        setQuery,
        runSearch,
        handleLoadMore,
        removeHistory,
    } = actions;
    const isUsersTab = resultTab === 'users';
    const isWikiTab = resultTab === 'wiki';
    const encyclopediaCategoryId = getHarborEncyclopediaCategoryId(
        options.categories,
    );
    // 僅在無輸入、未展開篩選時顯示最近搜尋（聚焦或尚未搜尋）
    const showHistoryPreview =
        historyRecords.length > 0 &&
        !query.trim() &&
        !filtersExpanded &&
        (isSearchFocused || !hasSearched);
    const historyItems = useMemo(
        () =>
            historyRecords.slice(0, HISTORY_PREVIEW_LIMIT).map(record => ({
                id: `history-${record.query.toLowerCase()}`,
                kind: 'history',
                ...record,
            })),
        [historyRecords],
    );
    const filteredItems = useMemo(() => {
        if (isUsersTab) {
            const userItems = items.filter(item => item.kind === 'user');
            // 輸入中：先對既有結果做本地篩選；防抖 API 回來後 isQueryDirty=false
            if (isQueryDirty) {
                return filterHarborSearchItems(userItems, query);
            }
            return userItems;
        }
        const contentItems = items.filter(item => item.kind !== 'user');
        const visibleItems = isQueryDirty
            ? filterHarborSearchItems(contentItems, query)
            : contentItems;
        // 話題分頁百科置頂分段；百科分頁只保留百科結果
        return buildGroupedHarborSearchItems(visibleItems, {
            encyclopediaCategoryId,
            resultTab: isWikiTab ? 'wiki' : 'topics',
        });
    }, [
        encyclopediaCategoryId,
        isQueryDirty,
        isUsersTab,
        isWikiTab,
        items,
        query,
    ]);
    // 分段標題不計入搜尋結果筆數
    const resultCount = useMemo(
        () =>
            filteredItems.filter(item => item?.kind !== 'groupHeader').length,
        [filteredItems],
    );
    const showResultsCount =
        hasSearched && !error && resultCount > 0;
    // 話題分頁搜尋完成後顯示發佈入口（有結果在底部、無結果在空狀態）
    const showComposePrompt =
        typeof onComposePress === 'function' &&
        hasSearched &&
        !isUsersTab &&
        !isLoading &&
        !isQueryDirty &&
        !error;
    const listData = useMemo(() => {
        if (!hasSearched) {
            return historyItems;
        }
        if (!showHistoryPreview) {
            return filteredItems;
        }
        // 聚焦時：最近搜尋 → 結果標題 → 既有結果
        const nextItems = [...historyItems];
        if (showResultsCount) {
            nextItems.push({
                id: 'results-header',
                kind: 'resultsHeader',
                count: resultCount,
            });
        }
        return nextItems.concat(filteredItems);
    }, [
        filteredItems,
        hasSearched,
        historyItems,
        resultCount,
        showHistoryPreview,
        showResultsCount,
    ]);

    const renderItem = useCallback(
        ({item}) => {
            if (item.kind === 'history') {
                return (
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={() => {
                            trigger();
                            logToFirebase('harbor_search_history', {
                                action: 'open',
                            });
                            onCollapseSearch();
                            setQuery(item.query);
                            runSearch({
                                queryOverride: item.query,
                                source: 'history',
                            });
                        }}
                        style={[
                            styles.historyRow,
                            {
                                backgroundColor: theme.white,
                                borderBottomColor:
                                    theme.themeColorUltraLight,
                            },
                        ]}>
                        <PhosphorFeatureIcon
                            name="clock-counter-clockwise"
                            size={scale(18)}
                            color={theme.black.third}
                            weight="regular"
                        />
                        <Text
                            numberOfLines={2}
                            style={[
                                styles.historyText,
                                {color: theme.black.main},
                            ]}>
                            {item.query}
                        </Text>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t(
                                '刪除搜尋記錄：{{query}}',
                                {query: item.query},
                            )}
                            hitSlop={scale(8)}
                            onPress={async event => {
                                event.stopPropagation?.();
                                trigger();
                                logToFirebase('harbor_search_history', {
                                    action: 'remove',
                                });
                                onCollapseSearch();
                                await removeHistory(item.query);
                            }}
                            style={styles.historyDeleteButton}>
                            <PhosphorFeatureIcon
                                name="x"
                                size={scale(17)}
                                color={theme.black.third}
                                weight="regular"
                            />
                        </ScalePressable>
                    </ScalePressable>
                );
            }

            if (item.kind === 'resultsHeader') {
                return (
                    <Text
                        style={[
                            styles.sectionTitle,
                            styles.resultsTitleAfterHistory,
                            {color: theme.black.second},
                        ]}>
                        {t('{{count}} 個搜尋結果', {count: item.count})}
                    </Text>
                );
            }

            if (item.kind === 'groupHeader') {
                const isWikiGroup = item.group === 'wiki';
                return (
                    <View style={styles.groupHeader}>
                        <View
                            style={[
                                styles.groupHeaderBadge,
                                {backgroundColor: theme.tonal.primary15},
                            ]}>
                            <PhosphorFeatureIcon
                                name={isWikiGroup ? 'book-open' : 'messages-square'}
                                size={scale(14)}
                                color={theme.themeColor}
                                weight="duotone"
                            />
                            <Text
                                style={[
                                    styles.groupHeaderLabel,
                                    {color: theme.themeColor},
                                ]}>
                                {t(item.label)}
                            </Text>
                            <Text
                                style={[
                                    styles.groupHeaderCount,
                                    {color: theme.themeColor},
                                ]}>
                                {item.count}
                            </Text>
                        </View>
                    </View>
                );
            }

            if (item.kind === 'user') {
                return (
                    <HarborSearchResultCard
                        user={item.user}
                        onPress={onAuthorPress}
                        onAvatarPress={username => onProfilePress(username, item)}
                    />
                );
            }

            const topic = toTopicCardTopic(item);
            if (!topic) {
                return null;
            }

            return (
                <HarborTopicCard
                    topic={topic}
                    onPress={() => onResultPress(item)}
                    onAuthorPress={onProfilePress}
                    onCategoryPress={onCategoryPress}
                    preserveAuthorIdentity={item.kind === 'post'}
                />
            );
        },
        [
            onAuthorPress,
            onProfilePress,
            onCategoryPress,
            onCollapseSearch,
            onResultPress,
            removeHistory,
            runSearch,
            setQuery,
            t,
            theme,
        ],
    );

    const renderComposePrompt = useCallback(
        () => (
            <View style={styles.composePrompt}>
                <Text
                    style={[
                        styles.composePromptText,
                        {color: theme.black.third},
                    ]}>
                    {t('沒有找到想要的？')}
                </Text>
                <TouchableScale
                    accessibilityRole="button"
                    accessibilityLabel={t('發佈話題')}
                    onPress={() => {
                        trigger();
                        onCollapseSearch();
                        onComposePress();
                    }}
                    style={[
                        styles.composeButton,
                        {backgroundColor: theme.tonal.primary15},
                    ]}>
                    <PhosphorFeatureIcon
                        name="plus"
                        size={scale(16)}
                        color={theme.themeColor}
                        weight="regular"
                    />
                    <Text
                        style={[
                            styles.composeButtonText,
                            {color: theme.themeColor},
                        ]}>
                        {t('發佈話題')}
                    </Text>
                </TouchableScale>
            </View>
        ),
        [onCollapseSearch, onComposePress, t, theme],
    );

    const renderListHeader = useCallback(() => {
        if (showHistoryPreview) {
            return (
                <View style={styles.historyHeader}>
                    <Text
                        style={[
                            styles.sectionTitle,
                            {color: theme.black.second},
                        ]}>
                        {t('最近搜尋')}
                    </Text>
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={() => {
                            trigger();
                            onCollapseSearch();
                            onClearHistory();
                        }}
                        style={styles.clearHistoryButton}>
                        <Text
                            style={[
                                styles.clearHistoryText,
                                {color: theme.themeColor},
                            ]}>
                            {t('清除全部')}
                        </Text>
                    </ScalePressable>
                </View>
            );
        }
        if (!showResultsCount) {
            return null;
        }
        return (
            <Text
                style={[
                    styles.sectionTitle,
                    {color: theme.black.second},
                ]}>
                {t('{{count}} 個搜尋結果', {count: resultCount})}
            </Text>
        );
    }, [
        onClearHistory,
        onCollapseSearch,
        resultCount,
        showHistoryPreview,
        showResultsCount,
        t,
        theme,
    ]);

    const renderEmptyState = useCallback(() => {
        if (resultCount > 0) {
            return null;
        }
        if (isLoading) {
            return (
                <View style={styles.loadingState}>
                    <ActivityIndicator
                        size="large"
                        color={theme.themeColor}
                    />
                    <Text
                        style={[
                            styles.loadingText,
                            {color: theme.black.third},
                        ]}>
                        {t('正在搜尋 Harbor…')}
                    </Text>
                </View>
            );
        }
        // 輸入中等待防抖：只留最近搜尋，不搶先顯示「無結果」
        if (isQueryDirty) {
            return null;
        }
        if (error) {
            const noPermission = [401, 403].includes(error?.response?.status);
            return (
                <HarborFullState
                    icon={noPermission ? 'lock' : 'warning-circle'}
                    title={
                        noPermission
                            ? t('你沒有權限查看此搜尋結果')
                            : t('搜尋失敗')
                    }
                    description={
                        noPermission
                            ? t('Harbor 已按你的帳號權限過濾搜尋內容。')
                            : t('請檢查網絡後再試。')
                    }
                    actionLabel={t('重試')}
                    onAction={() => runSearch()}
                />
            );
        }
        if (hasSearched) {
            return (
                <View style={styles.emptyState}>
                    <HarborFullState
                        icon="search"
                        title={
                            isUsersTab
                                ? t('沒有找到使用者')
                                : t('沒有找到搜尋結果')
                        }
                        description={
                            isUsersTab
                                ? t('試試其他關鍵字。')
                                : t('試試其他關鍵字或調整搜尋篩選。')
                        }
                    />
                    {showComposePrompt ? renderComposePrompt() : null}
                </View>
            );
        }
        return (
            <HarborFullState
                icon="search"
                title={t('搜尋 Harbor')}
                description={t(
                    '搜尋話題、貼文與使用者，也可直接輸入 Discourse 進階語法。',
                )}
            />
        );
    }, [
        error,
        hasSearched,
        isLoading,
        isQueryDirty,
        isUsersTab,
        renderComposePrompt,
        resultCount,
        runSearch,
        showComposePrompt,
        t,
        theme,
    ]);

    const renderFooter = useCallback(() => {
        // 用戶分頁僅首頁結果，不顯示載入更多
        if (isUsersTab) {
            return <View style={styles.footerSpacing} />;
        }
        if (isLoadingMore) {
            return (
                <View style={styles.footerLoading}>
                    <ActivityIndicator
                        size="small"
                        color={theme.themeColor}
                    />
                </View>
            );
        }
        if (loadMoreError) {
            return (
                <View>
                    <View style={styles.footerRetry}>
                        <HarborInlineRetry
                            message={t('暫時無法載入更多搜尋結果')}
                            actionLabel={t('重試')}
                            onRetry={handleLoadMore}
                        />
                    </View>
                    {showComposePrompt && resultCount > 0
                        ? renderComposePrompt()
                        : null}
                </View>
            );
        }
        // 有結果時在列表底部顯示發佈入口；無結果已在空狀態顯示，避免重複
        if (showComposePrompt && resultCount > 0) {
            return renderComposePrompt();
        }
        return <View style={styles.footerSpacing} />;
    }, [
        handleLoadMore,
        isLoadingMore,
        isUsersTab,
        loadMoreError,
        renderComposePrompt,
        resultCount,
        showComposePrompt,
        t,
        theme.themeColor,
    ]);

    return (
        <FlashList
            data={listData}
            keyExtractor={item => item.id}
            renderItem={renderItem}
            ListHeaderComponent={renderListHeader}
            ListEmptyComponent={renderEmptyState}
            ListFooterComponent={renderFooter}
            onEndReached={isUsersTab ? undefined : handleLoadMore}
            onEndReachedThreshold={0.35}
            onScrollBeginDrag={onCollapseSearch}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            contentInsetAdjustmentBehavior="never"
            scrollIndicatorInsets={
                isLiquidGlassSupported ? {top: headerHeight} : undefined
            }
        />
    );
};

const styles = StyleSheet.create({
    listContent: {
        paddingTop: verticalScale(10),
        paddingBottom: verticalScale(16),
    },
    sectionTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '700',
        marginHorizontal: scale(14),
        marginBottom: verticalScale(8),
    },
    resultsTitleAfterHistory: {
        marginTop: verticalScale(12),
    },
    groupHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: scale(14),
        marginTop: verticalScale(10),
        marginBottom: verticalScale(8),
    },
    groupHeaderBadge: {
        borderRadius: scale(8),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(8),
        paddingVertical: verticalScale(4),
    },
    groupHeaderLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '700',
        marginLeft: scale(4),
    },
    groupHeaderCount: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        fontWeight: '700',
        marginLeft: scale(4),
    },
    historyHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    clearHistoryButton: {
        borderRadius: scale(8),
        marginRight: scale(10),
        marginBottom: verticalScale(8),
        paddingHorizontal: scale(8),
        paddingVertical: verticalScale(4),
    },
    clearHistoryText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '700',
    },
    historyRow: {
        minHeight: verticalScale(46),
        borderBottomWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: scale(14),
        paddingHorizontal: scale(8),
    },
    historyText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(12),
        marginHorizontal: scale(9),
    },
    historyDeleteButton: {
        width: scale(30),
        height: scale(30),
        borderRadius: scale(9),
        alignItems: 'center',
        justifyContent: 'center',
    },
    resultTypeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: verticalScale(7),
    },
    resultTypeChip: {
        borderRadius: scale(7),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(7),
        paddingVertical: verticalScale(3),
    },
    resultTypeText: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        fontWeight: '700',
        marginLeft: scale(3),
    },
    loadingState: {
        minHeight: verticalScale(220),
        alignItems: 'center',
        justifyContent: 'center',
    },
    loadingText: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        marginTop: verticalScale(10),
    },
    emptyState: {
        paddingBottom: verticalScale(8),
    },
    composePrompt: {
        alignItems: 'center',
        marginHorizontal: scale(14),
        marginTop: verticalScale(4),
        marginBottom: verticalScale(20),
        paddingTop: verticalScale(12),
    },
    composePromptText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        marginBottom: verticalScale(10),
    },
    composeButton: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: scale(11),
        paddingHorizontal: scale(16),
        paddingVertical: verticalScale(9),
    },
    composeButtonText: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '700',
        marginLeft: scale(4),
    },
    footerLoading: {
        minHeight: verticalScale(54),
        alignItems: 'center',
        justifyContent: 'center',
    },
    footerRetry: {
        marginHorizontal: scale(14),
        marginBottom: verticalScale(10),
    },
    footerSpacing: {
        height: verticalScale(12),
    },
});

export default HarborSearchResults;

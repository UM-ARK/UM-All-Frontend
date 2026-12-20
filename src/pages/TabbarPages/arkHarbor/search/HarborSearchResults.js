import React, {
    useCallback,
    useMemo,
    useState,
} from 'react';
import {
    ActivityIndicator,
    StyleSheet,
    View,
} from 'react-native';

import {isLiquidGlassSupported} from '../../../../utils/glassEffect';
import {FlashList} from '@shopify/flash-list';
import {KeyboardAwareScrollView} from 'react-native-keyboard-controller';
import escapeRegExp from 'lodash/escapeRegExp';
import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import SheetActionButton from '../../../../components/SheetActionButton';
import {useWindowSizeClass} from '../../../../utils/windowSizeClass';
import {
    buildGroupedHarborSearchItems,
    filterHarborSearchItems,
    getAlternateHarborSearchQueries,
    getHarborEncyclopediaCategoryId,
    isHarborEncyclopediaSearchItem,
} from '../../../../utils/harbor/harborSearch';
import {trigger} from '../../../../utils/trigger';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {
    HarborFullState,
    HarborInlineRetry,
} from '../components/HarborListStates';
import HarborTopicCard, {harborTopicRowAvatarSize, harborTopicRowInsets} from '../components/HarborTopicCard';
import ControlledActionSheet, {ScrollView as SheetScrollView} from '../../../../components/ControlledActionSheet';
import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import HarborSearchResultCard from './HarborSearchResultCard';

/** 無輸入時疊加顯示的最近搜尋筆數 */
const HISTORY_PREVIEW_LIMIT = 3;
const ORDER_OPTIONS = [
    {key: 'relevance', label: '相關度'},
    {key: 'latest', label: '最新發布'},
    {key: 'likes', label: '最多讚好'},
    {key: 'views', label: '最多瀏覽'},
];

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
    order,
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
    const {isCompact} = useWindowSizeClass();
    const [sorting, setSorting] = useState(false);
    const reducedMotion = useAppReducedMotion();
    const orderOptions = useMemo(() => ORDER_OPTIONS.map(({key, label}) => ({
        key, label: t(label), value: key,
    })), [t]);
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
        selectOrder,
        runSearch,
        handleLoadMore,
        removeHistory,
    } = actions;
    const isUsersTab = resultTab === 'users';
    const isWikiTab = resultTab === 'wiki';
    const encyclopediaCategoryId = getHarborEncyclopediaCategoryId(
        options.categories,
    );
    const showHistoryPreview =
        historyRecords.length > 0 && !query.trim() &&
        (isSearchFocused || !hasSearched);
    const highlightPattern = useMemo(() => {
        const keyword = query.trim();
        if (!keyword) {
            return null;
        }
        const terms = [keyword, ...getAlternateHarborSearchQueries(keyword)];
        return new RegExp('(' + terms.map(escapeRegExp).join('|') + ')', 'i');
    }, [query]);
    const renderSearchText = useCallback(value => {
        if (!highlightPattern || !value) {
            return value;
        }
        return value.split(highlightPattern).map((part, index) => index % 2 ? (
            <Text
                key={index}
                style={{color: theme.accentForeground, backgroundColor: theme.tonal.primary15}}>
                {part}
            </Text>
        ) : part);
    }, [highlightPattern, theme]);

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
        resultTab === 'topics' &&
        !isLoading &&
        !isQueryDirty &&
        !error;
    const hasDiscussion = useMemo(() => filteredItems.some(item =>
        item.kind !== 'groupHeader' && item.kind !== 'user' &&
        !isHarborEncyclopediaSearchItem(item, encyclopediaCategoryId),
    ), [encyclopediaCategoryId, filteredItems]);
    const listData = useMemo(() => {
        if (!showResultsCount || filteredItems[0]?.kind === 'groupHeader') {
            return filteredItems;
        }
        const label = isUsersTab ? '用戶' : hasDiscussion ? '討論' : '方舟百科';
        return [
            {id: 'search-results-header', kind: 'groupHeader', label, count: resultCount},
            ...filteredItems,
        ];
    }, [filteredItems, hasDiscussion, isUsersTab, resultCount, showResultsCount]);
    const stickyHeaders = useMemo(() => listData.reduce((indices, item, index) => {
        if (item.kind === 'groupHeader') {
            indices.push(index);
        }
        return indices;
    }, []), [listData]);

    const renderHistoryChip = record => (
        <View
            key={record.query.toLowerCase()}
            style={[styles.historyChip, {
                backgroundColor: theme.white,
                borderColor: theme.featuresScreen.divider,
            }]}>
            <ScalePressable
                accessibilityRole="button"
                onPress={() => {
                    trigger();
                    logToFirebase('harbor_search_history', {action: 'open'});
                    onCollapseSearch();
                    runSearch({queryOverride: record.query, source: 'history'});
                }}
                style={styles.historyMain}>
                <PhosphorFeatureIcon
                    name="clock-counter-clockwise"
                    size={scale(14)}
                    color={theme.black.third}
                    weight="regular"
                />
                <Text numberOfLines={1} style={[styles.historyText, {color: theme.black.main}]}>
                    {record.query}
                </Text>
            </ScalePressable>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={t('刪除搜尋記錄：{{query}}', {query: record.query})}
                onPress={() => {
                    trigger();
                    logToFirebase('harbor_search_history', {action: 'remove'});
                    removeHistory(record.query);
                }}
                style={styles.historyDeleteButton}>
                <PhosphorFeatureIcon name="x" size={scale(14)} color={theme.black.third} weight="regular" />
            </ScalePressable>
        </View>
    );

    const renderItem = useCallback(
        ({item, index, target}) => {
            if (item.kind === 'groupHeader') {
                return (
                    <View style={[styles.sectionRow, {backgroundColor: theme.bg_color}]}>
                        <Text style={[styles.sectionTitle, {color: theme.black.second}]}>
                            {t(item.label)} · {item.count}
                        </Text>
                        {!isUsersTab && (index === 0 || target === 'StickyHeader') ? (
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={t('排序')}
                                hitSlop={scale(6)}
                                onPress={() => {
                                    trigger('context');
                                    onCollapseSearch();
                                    setSorting(true);
                                }}
                                style={styles.headerAction}>
                                <Text style={[styles.headerText, {color: theme.accentForeground}]}>
                                    {orderOptions.find(option => option.key === order)?.label}
                                </Text>
                                <PhosphorFeatureIcon name="caret-down" size={scale(13)} color={theme.accentForeground} weight="regular" />
                            </ScalePressable>
                        ) : null}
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
                    isRowLayout={isCompact}
                    renderSearchText={renderSearchText}
                    matchedPostNumber={item.postNumber}
                    onPress={() => {
                        const match = highlightPattern && item.excerpt?.match(highlightPattern);
                        onResultPress(item, match?.[0]);
                    }}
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
            onResultPress,
            highlightPattern,
            onCollapseSearch,
            isUsersTab,
            order,
            orderOptions,
            isCompact,
            renderSearchText,
            t,
            theme,
        ],
    );

    const renderComposePrompt = useCallback(
        () => (
            <View style={styles.composePrompt}>
                {resultCount > 0 ? (
                    <Text style={[styles.composePromptText, {color: theme.black.third}]}>
                        {hasDiscussion ? t('沒有找到想要的？') : t('未找到相關討論')}
                    </Text>
                ) : null}
                <SheetActionButton
                    label={t('建立話題')}
                    variant={hasDiscussion ? 'tonal' : 'primary'}
                    compact
                    style={styles.composeButton}
                    onPress={() => {
                        onCollapseSearch();
                        onComposePress();
                    }}
                />
            </View>
        ),
        [hasDiscussion, onCollapseSearch, onComposePress, resultCount, t, theme],
    );

    const listHeader = (
        <>
            {showHistoryPreview ? (
                <>
                    <View style={styles.sectionRow}>
                        <Text style={[styles.sectionTitle, {color: theme.black.second}]}>
                            {t('最近搜尋')}
                        </Text>
                        <ScalePressable
                            accessibilityRole="button"
                            onPress={() => {
                                trigger();
                                onCollapseSearch();
                                onClearHistory();
                            }}
                            style={styles.headerAction}>
                            <Text style={[styles.headerText, {color: theme.accentForeground}]}>
                                {t('清除全部')}
                            </Text>
                        </ScalePressable>
                    </View>
                    <View style={styles.historyChips}>
                        {historyRecords.slice(0, HISTORY_PREVIEW_LIMIT).map(renderHistoryChip)}
                    </View>
                </>
            ) : null}
        </>
    );

    const renderEmptyState = useCallback(() => {
        if (resultCount > 0 || (showHistoryPreview && !hasSearched)) {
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
        if (showComposePrompt) {
            return (
                <View style={styles.emptyPrompt}>
                    <PhosphorFeatureIcon
                        name="messages-square"
                        size={scale(36)}
                        color={theme.themeColor}
                        weight="duotone"
                    />
                    <Text style={[styles.emptyTitle, {color: theme.black.main}]}>
                        {t('未找到相關討論')}
                    </Text>
                    <Text style={[styles.emptyHint, {color: theme.black.third}]}>
                        {t('不如建立話題，問問其他同學？')}
                    </Text>
                    {renderComposePrompt()}
                </View>
            );
        }
        if (hasSearched) {
            return (
                <View style={styles.emptyState}>
                    <HarborFullState
                        icon="search"
                        title={isUsersTab
                            ? t('沒有找到使用者')
                            : t('沒有找到搜尋結果')}
                        description={isUsersTab
                            ? t('試試其他關鍵字。')
                            : t('試試其他關鍵字或調整搜尋篩選。')}
                    />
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
        showHistoryPreview,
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
        <>
            <FlashList
                key={resultTab + order}
                data={listData}
                stickyHeaderIndices={stickyHeaders}
                stickyHeaderConfig={{hideRelatedCell: true}}
                getItemType={item => item.kind}
                keyExtractor={item => item.id}
                renderItem={renderItem}
                ListHeaderComponent={listHeader}
                renderScrollComponent={KeyboardAwareScrollView}
                ItemSeparatorComponent={isCompact && !isUsersTab ? SearchSeparator : undefined}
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
            <ControlledActionSheet
                visible={sorting}
                animated={!reducedMotion}
                gestureEnabled
                useBottomSafeAreaPadding
                onClose={() => setSorting(false)}
                containerStyle={[styles.sortSheet, {backgroundColor: theme.white}]}>
                <View style={styles.sortHeading}>
                    <Text style={[styles.sortTitle, {color: theme.black.main}]}>{t('排序')}</Text>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('關閉')}
                        onPress={() => {
                            trigger();
                            setSorting(false);
                        }}
                        style={styles.closeSort}>
                        <PhosphorFeatureIcon name="x" size={scale(19)} color={theme.black.main} weight="regular" />
                    </ScalePressable>
                </View>
                <View style={styles.sortList}>
                    <FlashList
                        renderScrollComponent={SheetScrollView}
                        data={orderOptions}
                        extraData={order}
                        keyExtractor={item => item.key}
                        renderItem={({item}) => (
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityState={{selected: order === item.key}}
                                style={[styles.sortOption, {borderBottomColor: theme.featuresScreen.divider}]}
                                onPress={() => {
                                    trigger('selection');
                                    setSorting(false);
                                    selectOrder(item.key);
                                }}>
                                <Text style={[styles.sortText, {color: theme.black.main}]}>
                                    {item.label}
                                </Text>
                                {order === item.key ? (
                                    <PhosphorFeatureIcon name="check" size={scale(18)} color={theme.accentForeground} weight="regular" />
                                ) : null}
                            </ScalePressable>
                        )}
                    />
                </View>
            </ControlledActionSheet>
        </>
    );
};

const SearchSeparator = ({leadingItem, trailingItem}) => {
    const {theme} = useTheme();
    if (leadingItem?.kind === 'groupHeader' || trailingItem?.kind === 'groupHeader') {
        return null;
    }
    return <View style={[styles.separator, {backgroundColor: theme.featuresScreen.divider}]} />;
};

const styles = StyleSheet.create({
    sortSheet: {
        borderTopLeftRadius: scale(22),
        borderTopRightRadius: scale(22),
        paddingHorizontal: scale(18),
    },
    sortHeading: {
        minHeight: scale(52),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    sortTitle: {
        ...uiStyle.defaultText,
        fontWeight: '700',
        fontSize: scale(17),
    },
    closeSort: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sortList: {
        height: scale(46) * ORDER_OPTIONS.length,
    },
    sortOption: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: scale(46),
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    sortText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(14),
    },
    listContent: {
        paddingBottom: verticalScale(16),
    },
    separator: {
        height: StyleSheet.hairlineWidth,
        marginLeft: harborTopicRowInsets.paddingHorizontal +
            harborTopicRowAvatarSize + harborTopicRowInsets.gap,
    },
    sectionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: scale(34),
        paddingHorizontal: scale(14),
    },
    sectionTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '600',
        flexShrink: 1,
    },
    headerAction: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(3),
        paddingVertical: scale(8),
    },
    headerText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '500',
    },
    historyChips: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: scale(7),
        marginHorizontal: scale(14),
        marginBottom: scale(8),
    },
    historyChip: {
        flexDirection: 'row',
        alignItems: 'center',
        maxWidth: '100%',
        borderRadius: scale(20),
        borderWidth: StyleSheet.hairlineWidth,
    },
    historyMain: {
        flexDirection: 'row',
        alignItems: 'center',
        flexShrink: 1,
        paddingLeft: scale(10),
        minHeight: scale(34),
        gap: scale(5),
    },
    historyText: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(12),
    },
    historyDeleteButton: {
        width: scale(30),
        height: scale(34),
        alignItems: 'center',
        justifyContent: 'center',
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
    emptyPrompt: {
        alignItems: 'center',
        paddingTop: verticalScale(24),
        paddingHorizontal: scale(16),
    },
    emptyTitle: {
        ...uiStyle.defaultText,
        marginTop: scale(10),
        fontSize: scale(16),
        fontWeight: '600',
        textAlign: 'center',
    },
    emptyHint: {
        ...uiStyle.defaultText,
        marginTop: scale(5),
        fontSize: scale(13),
        textAlign: 'center',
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
        minWidth: scale(140),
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

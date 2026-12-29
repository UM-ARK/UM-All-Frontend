import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {Keyboard} from 'react-native';

import lodash from 'lodash';

import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {logHarborOperation} from '../../../../utils/harbor/harborAnalytics';
import {
    fetchHarborCategories,
    fetchHarborSearch,
    fetchHarborTags,
    readCachedHarborCategories,
    readCachedHarborTags,
    trackHarborSearchTopicClick,
} from '../../../../utils/harbor/harborApi';
import {
    fetchHarborQueryCache,
    readHarborQueryCache,
    setHarborQueryNamespaceLimit,
} from '../../../../utils/harbor/harborQueryCache';
import {
    addHarborSearchHistory,
    buildHarborSearchQuery,
    canRunHarborKeywordSearch,
    clearHarborSearchHistory,
    countHarborSearchContentItems,
    getAlternateHarborSearchQueries,
    getHarborEncyclopediaCategoryId,
    getHarborSearchAfterDate,
    getHarborSearchHistory,
    HARBOR_SEARCH_FALLBACK_THRESHOLD,
    isHarborEncyclopediaSearchItem,
    mergeHarborSearchItems,
    removeHarborSearchHistory,
} from '../../../../utils/harbor/harborSearch';
import {HARBOR_ENCYCLOPEDIA_SLUG} from '../../../../utils/harbor/harborWiki';

/** 輸入停下後才打 API；期間先用本地結果即時篩選 */
const LIVE_SEARCH_DEBOUNCE_MS = 700;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_CACHE_STALE_MS = 10 * 60 * 1000;

setHarborQueryNamespaceLimit('search', 30);

const linkSearchLog = result => result.items.map(item => ({
    ...item,
    searchLogId: item.topicId ? result.searchLogId : null,
}));

const getHarborResultCountBucket = count =>
    count <= 0 ? '0' : count <= 3 ? '1-3' : count <= 10 ? '4-10' : '11+';

const logSearchResults = (search, resultTab) => {
    if (search.logged) {
        return;
    }
    search.logged = true;
    const resultCount = search.counts?.[resultTab] || 0;
    logToFirebase('harbor_search', {
        ...search.params,
        result_tab: resultTab,
        result_count_bucket: getHarborResultCountBucket(resultCount),
        zero_results: resultCount === 0 ? 1 : 0,
        topic_count_bucket: getHarborResultCountBucket(search.counts?.topics || 0),
        wiki_count_bucket: getHarborResultCountBucket(search.counts?.wiki || 0),
        user_count_bucket: getHarborResultCountBucket(search.counts?.users || 0),
    });
};

const fetchSearchWithFallback = async ({
    searchQuery,
    alternateSearchQueries,
    userQuery,
    page,
}) => {
    const cacheKey = [
        'search',
        searchQuery,
        alternateSearchQueries,
        userQuery,
        page,
    ];
    const cachedResult = readHarborQueryCache(cacheKey, {
        namespace: 'search',
        maxAgeMs: SEARCH_CACHE_STALE_MS,
    });
    const request = fetchHarborQueryCache(
        cacheKey,
        async ({signal}) => {
            const originalResult = await fetchHarborSearch({
                query: searchQuery,
                userQuery,
                page,
                signal,
            });
            let result = {...originalResult, items: linkSearchLog(originalResult)};

            if (
                alternateSearchQueries.length > 0 &&
                countHarborSearchContentItems(originalResult.items) <
                    HARBOR_SEARCH_FALLBACK_THRESHOLD
            ) {
                let mergedItems = result.items;
                let hasMore = originalResult.hasMore;

                for (const alternateSearchQuery of alternateSearchQueries) {
                    if (
                        countHarborSearchContentItems(mergedItems) >=
                            HARBOR_SEARCH_FALLBACK_THRESHOLD
                    ) {
                        break;
                    }
                    let alternateResult;

                    try {
                        alternateResult = await fetchHarborSearch({
                            query: alternateSearchQuery,
                            userQuery: '',
                            page,
                            signal,
                        });
                    } catch (error) {
                        if (signal.aborted || error?.code === 'ERR_CANCELED') {
                            throw error;
                        }
                        continue;
                    }

                    mergedItems = mergeHarborSearchItems(
                        mergedItems,
                        linkSearchLog(alternateResult),
                    );
                    hasMore = hasMore || alternateResult.hasMore;
                }

                result = {
                    ...originalResult,
                    items: mergedItems,
                    hasMore,
                    nextPage: hasMore ? page + 1 : null,
                };
            }
            return result;
        },
        {
            namespace: 'search',
            freshMs: SEARCH_CACHE_TTL_MS,
            staleMs: SEARCH_CACHE_STALE_MS,
        },
    );
    return {cachedResult, request};
};

const useHarborSearch = ({initialQuery, onSearchStart}) => {
    const initialQueryText =
        typeof initialQuery === 'string' ? initialQuery : '';
    const controllerRef = useRef(null);
    const requestGenerationRef = useRef(0);
    const activeSearchRef = useRef(null);
    const displayedSearchRef = useRef(null);
    const loadingMoreRef = useRef(false);
    const runSearchRef = useRef(null);
    const debouncedLiveSearchRef = useRef(null);
    const queryRef = useRef(initialQueryText);
    const [query, setQuery] = useState(initialQueryText);
    const [committedQuery, setCommittedQuery] = useState(
        initialQueryText.trim(),
    );
    const [history, setHistory] = useState([]);
    const [items, setItems] = useState([]);
    const cachedCategories = readCachedHarborCategories();
    const cachedTags = readCachedHarborTags();
    const [categories, setCategories] = useState(
        () => cachedCategories?.items || [],
    );
    const [tags, setTags] = useState(() => cachedTags?.items || []);
    // 百科分頁鎖定此分類作 Discourse 查詢，不覆寫話題分頁的手動分類
    const encyclopediaCategory = useMemo(
        () =>
            categories.find(
                category => category?.slug === HARBOR_ENCYCLOPEDIA_SLUG,
            ) || null,
        [categories],
    );
    const [category, setCategory] = useState(null);
    const [tag, setTag] = useState(null);
    const [author, setAuthor] = useState('');
    const [timeRange, setTimeRange] = useState('all');
    const [order, setOrder] = useState('relevance');
    const [resultTab, setResultTab] = useState('topics');
    const [hasSearched, setHasSearched] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [nextPage, setNextPage] = useState(null);
    const [error, setError] = useState(null);
    const [loadMoreError, setLoadMoreError] = useState(null);
    const [filterOptionsError, setFilterOptionsError] = useState(false);
    queryRef.current = query;

    useEffect(() => {
        let active = true;
        getHarborSearchHistory().then(savedHistory => {
            if (active) {
                setHistory(savedHistory);
            }
        });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        Promise.allSettled([
            fetchHarborCategories(),
            fetchHarborTags(),
        ]).then(([categoryResult, tagResult]) => {
            if (controller.signal.aborted) {
                return;
            }
            if (categoryResult.status === 'fulfilled') {
                setCategories(categoryResult.value.items);
            }
            if (tagResult.status === 'fulfilled') {
                setTags(tagResult.value.items);
            }
            const filterFailure = [categoryResult, tagResult].find(result => result.status === 'rejected');
            logHarborOperation('search_filters_load', filterFailure ? 'failure' : 'success', {
                error: filterFailure?.reason,
            });
            setFilterOptionsError(
                categoryResult.status === 'rejected' ||
                    tagResult.status === 'rejected',
            );
        });
        return () => controller.abort();
    }, []);

    const invalidateSearchResults = useCallback(() => {
        debouncedLiveSearchRef.current?.cancel();
        requestGenerationRef.current += 1;
        controllerRef.current?.abort();
        controllerRef.current = null;
        loadingMoreRef.current = false;
        displayedSearchRef.current = null;
        setHasSearched(false);
        setCommittedQuery('');
        setItems([]);
        setIsLoading(false);
        setIsLoadingMore(false);
        setHasMore(false);
        setNextPage(null);
        setError(null);
        setLoadMoreError(null);
    }, []);

    const runSearch = useCallback(
        async ({
            queryOverride,
            authorOverride,
            filters,
            orderOverride,
            resultTabOverride,
            page = 0,
            append = false,
            // 防抖即時搜尋：不收鍵盤、不清空現有結果、不寫入歷史
            silent = false,
            skipHistory = false,
            retry = false,
            source = silent ? 'live' : 'submit',
        } = {}) => {
            const normalizedQuery = (
                queryOverride === undefined ? query : queryOverride
            ).trim();
            const normalizedAuthor = authorOverride ?? filters?.author ?? author;
            const searchCategory = filters ? filters.category : category;
            const searchTag = filters ? filters.tag : tag;
            const searchTimeRange = filters?.timeRange ?? timeRange;
            const normalizedOrder =
                orderOverride === undefined ? order : orderOverride;
            const normalizedResultTab =
                resultTabOverride === undefined
                    ? resultTab
                    : resultTabOverride;
            if (
                normalizedQuery &&
                !canRunHarborKeywordSearch(normalizedQuery)
            ) {
                return;
            }
            // 允許空關鍵字：僅作者／分類等篩選時仍組出有效 Discourse 查詢（如 @username）
            const searchQuery = append
                ? activeSearchRef.current?.searchQuery
                : buildHarborSearchQuery({
                    query: normalizedQuery,
                    category: searchCategory,
                    tag: searchTag,
                    author: normalizedAuthor,
                    after: getHarborSearchAfterDate(searchTimeRange),
                    order: normalizedOrder,
                    resultTab: normalizedResultTab,
                    encyclopediaCategory,
                });
            const alternateUserQueries = append
                ? activeSearchRef.current?.alternateUserQueries
                : getAlternateHarborSearchQueries(normalizedQuery);
            const alternateSearchQueries = append
                ? activeSearchRef.current?.alternateSearchQueries
                : alternateUserQueries.map(alternateUserQuery =>
                      buildHarborSearchQuery({
                        query: alternateUserQuery,
                        category: searchCategory,
                        tag: searchTag,
                        author: normalizedAuthor,
                        after: getHarborSearchAfterDate(searchTimeRange),
                        order: normalizedOrder,
                        resultTab: normalizedResultTab,
                        encyclopediaCategory,
                      }),
                  );
            const userQuery = append
                ? activeSearchRef.current?.userQuery
                : normalizedQuery;
            if (!searchQuery || (append && !activeSearchRef.current)) {
                return;
            }

            if (!silent) {
                Keyboard.dismiss();
                onSearchStart(normalizedQuery);
            }

            if (append) {
                if (loadingMoreRef.current) {
                    return;
                }
                loadingMoreRef.current = true;
                setIsLoadingMore(true);
                setLoadMoreError(null);
            } else {
                controllerRef.current?.abort();
                loadingMoreRef.current = false;
                setHasSearched(true);
                // 手動搜尋立刻對齊；防抖搜尋等結果回來再更新，避免本地篩選閃爍
                if (!silent) {
                    setCommittedQuery(normalizedQuery);
                }
                setIsLoading(true);
                setIsLoadingMore(false);
                if (!retry) {setError(null);}
                setLoadMoreError(null);
                // 保留現有結果，待 cache 或網絡結果返回後一次替換
                setHasMore(false);
                setNextPage(null);
                activeSearchRef.current = {
                    searchQuery,
                    alternateSearchQueries,
                    alternateUserQueries,
                    userQuery,
                };
                queryRef.current = normalizedQuery;
                setQuery(normalizedQuery);
                if (authorOverride !== undefined) {
                    setAuthor(normalizedAuthor);
                }
                if (orderOverride !== undefined) {
                    setOrder(normalizedOrder);
                }
                const historyQuery =
                    normalizedQuery ||
                    (normalizedAuthor
                        ? `@${String(normalizedAuthor)
                              .trim()
                              .replace(/^@+/, '')}`
                        : '');
                if (historyQuery && !skipHistory) {
                    addHarborSearchHistory(historyQuery).then(setHistory);
                }
            }

            const requestGeneration = ++requestGenerationRef.current;
            const controller = new AbortController();
            controllerRef.current = controller;
            const stage = append ? 'more' : source;
            const searchAnalytics = {
                logged: false,
                params: {
                    hasCategory: searchCategory ? 1 : 0,
                    hasTag: searchTag ? 1 : 0,
                    hasAuthor: normalizedAuthor ? 1 : 0,
                    timeRange: searchTimeRange,
                    order: normalizedOrder,
                    silent: silent ? 1 : 0,
                    source,
                },
            };

            try {
                const {cachedResult, request} =
                    await fetchSearchWithFallback({
                        searchQuery,
                        alternateSearchQueries,
                        userQuery,
                        page,
                    });
                const applyResult = result => {
                    if (
                        controller.signal.aborted ||
                        requestGeneration !== requestGenerationRef.current
                    ) {
                        return false;
                    }
                    // 防抖期間若又繼續輸入，丟棄過期回應，等待下一輪
                    if (
                        !append &&
                        userQuery.trim() !== queryRef.current.trim()
                    ) {
                        return false;
                    }
                    if (!append) {
                        setError(null);
                        setCommittedQuery(userQuery);
                        const userCount = result.items.filter(item => item.kind === 'user').length;
                        const encyclopediaCategoryId = getHarborEncyclopediaCategoryId(categories);
                        const wikiCount = result.items.filter(
                            item => item.kind !== 'user' &&
                                isHarborEncyclopediaSearchItem(item, encyclopediaCategoryId),
                        ).length;
                        searchAnalytics.counts = {
                            topics: result.items.length - userCount - wikiCount,
                            users: userCount,
                            wiki: wikiCount,
                        };
                        searchAnalytics.encyclopediaCategoryId = encyclopediaCategoryId;
                        displayedSearchRef.current = searchAnalytics;
                        if (!silent) {
                            logSearchResults(searchAnalytics, normalizedResultTab);
                        }
                    }
                    setItems(currentItems => {
                        if (!append) {
                            return result.items;
                        }
                        return mergeHarborSearchItems(
                            currentItems,
                            result.items,
                        );
                    });
                    setHasMore(result.hasMore);
                    setNextPage(result.nextPage);
                    return true;
                };
                if (cachedResult && !applyResult(cachedResult)) {
                    return;
                }
                const result = await request;
                if (applyResult(result)) {
                    logHarborOperation('search_load', 'success', {stage});
                }
            } catch (requestError) {
                if (!controller.signal.aborted && requestGeneration === requestGenerationRef.current) {
                    logHarborOperation('search_load', 'failure', {stage, error: requestError});
                    if (append) {
                        setLoadMoreError(requestError);
                    } else {
                        setError(requestError);
                    }
                }
            } finally {
                if (requestGeneration === requestGenerationRef.current) {
                    controllerRef.current = null;
                    setIsLoading(false);
                    setIsLoadingMore(false);
                    loadingMoreRef.current = false;
                }
            }
        },
        [
            author,
            categories,
            category,
            encyclopediaCategory,
            onSearchStart,
            order,
            query,
            resultTab,
            tag,
            timeRange,
        ],
    );
    runSearchRef.current = runSearch;

    const trackResultOpen = useCallback(item => {
        const search = displayedSearchRef.current;
        if (search) {
            const isEncyclopedia =
                item.kind !== 'user' &&
                isHarborEncyclopediaSearchItem(
                    item,
                    search.encyclopediaCategoryId,
                );
            const resultType =
                item.kind === 'user'
                    ? 'user'
                    : isEncyclopedia
                        ? 'wiki'
                        : 'topic';
            const normalizedTab =
                resultType === 'user'
                    ? 'users'
                    : resultType === 'wiki'
                        ? 'wiki'
                        : 'topics';
            logSearchResults(search, normalizedTab);
            logToFirebase('harbor_search_result_click', {
                source: search.params.source,
                result_type: resultType,
                result_tab: normalizedTab,
            });
        }
        if (item.topicId) {
            trackHarborSearchTopicClick(item.searchLogId, item.topicId).catch(() => {});
        }
    }, []);

    const debouncedLiveSearch = useMemo(
        () =>
            lodash.debounce(nextQuery => {
                runSearchRef.current?.({
                    queryOverride: nextQuery,
                    silent: true,
                    skipHistory: true,
                });
            }, LIVE_SEARCH_DEBOUNCE_MS),
        [],
    );
    debouncedLiveSearchRef.current = debouncedLiveSearch;

    useEffect(
        () => () => {
            debouncedLiveSearch.cancel();
        },
        [debouncedLiveSearch],
    );

    // 輸入時立即更新 query（供本地篩選）；停下後防抖打 API
    const handleQueryChange = useCallback(
        nextQuery => {
            setQuery(nextQuery);
            debouncedLiveSearch.cancel();
            if (!canRunHarborKeywordSearch(nextQuery)) {
                invalidateSearchResults();
                return;
            }
            debouncedLiveSearch(nextQuery);
        },
        [debouncedLiveSearch, invalidateSearchResults],
    );

    const selectOrder = useCallback(
        nextOrder => {
            if (nextOrder === order) {
                return;
            }
            debouncedLiveSearch.cancel();
            if (hasSearched && activeSearchRef.current) {
                runSearch({orderOverride: nextOrder, source: 'sort'});
                return;
            }
            setOrder(nextOrder);
        },
        [debouncedLiveSearch, hasSearched, order, runSearch],
    );

    const selectResultTab = useCallback(
        nextTab => {
            if (nextTab === resultTab) {
                return;
            }
            logToFirebase('harbor_search_tab', {
                result_tab: nextTab,
                has_searched: hasSearched ? 1 : 0,
            });
            setResultTab(nextTab);
            // 話題／百科分頁查詢範圍不同：已有搜尋結果時切換即重查
            if (
                hasSearched &&
                activeSearchRef.current &&
                (nextTab === 'wiki' || resultTab === 'wiki')
            ) {
                runSearchRef.current?.({
                    resultTabOverride: nextTab,
                    source: 'tab',
                });
            }
        },
        [hasSearched, resultTab],
    );

    const handleLoadMore = useCallback(() => {
        if (
            !hasMore ||
            nextPage == null ||
            isLoading ||
            isLoadingMore ||
            error
        ) {
            return;
        }
        runSearch({
            page: nextPage,
            append: true,
        });
    }, [
        error,
        hasMore,
        isLoading,
        isLoadingMore,
        nextPage,
        runSearch,
    ]);

    const applyFilters = useCallback(filters => {
        debouncedLiveSearch.cancel();
        setCategory(filters.category);
        setTag(filters.tag);
        setAuthor(filters.author);
        setTimeRange(filters.timeRange);
        const hasFilters = filters.category || filters.tag ||
            filters.author.trim() || filters.timeRange !== 'all';
        if (!hasFilters) {
            logToFirebase('harbor_search_filter', { action: 'reset' });
        }
        if (canRunHarborKeywordSearch(query) || (!query.trim() && hasFilters)) {
            runSearch({filters});
        } else {
            invalidateSearchResults();
        }
    }, [debouncedLiveSearch, invalidateSearchResults, query, runSearch]);

    const clearHistory = useCallback(async () => {
        logToFirebase('harbor_search_history', { action: 'clear' });
        setHistory(await clearHarborSearchHistory());
    }, []);

    const removeHistory = useCallback(async queryToRemove => {
        setHistory(await removeHarborSearchHistory(queryToRemove));
    }, []);

    const cancelSearch = useCallback(() => {
        debouncedLiveSearch.cancel();
        requestGenerationRef.current += 1;
        controllerRef.current?.abort();
    }, [debouncedLiveSearch]);

    const runSearchAction = useCallback(
        (options = {}) => {
            debouncedLiveSearch.cancel();
            return runSearch(options);
        },
        [debouncedLiveSearch, runSearch],
    );

    // 排序不計入篩選徽章
    const activeFilterCount =
        Number(Boolean(category)) +
        Number(Boolean(tag)) +
        Number(Boolean(author.trim())) +
        Number(timeRange !== 'all');
    const isQueryDirty = query.trim() !== committedQuery.trim();
    const canSearch =
        canRunHarborKeywordSearch(query) ||
        (!query.trim() && activeFilterCount > 0);

    return {
        criteria: {
            query,
            category,
            tag,
            author,
            timeRange,
            order,
            resultTab,
            activeFilterCount,
            canSearch,
        },
        options: {
            categories,
            tags,
            filterOptionsError,
        },
        results: {
            items,
            hasSearched,
            isLoading,
            isLoadingMore,
            hasMore,
            nextPage,
            error,
            loadMoreError,
            isQueryDirty,
        },
        history: {
            items: history,
        },
        actions: {
            setQuery,
            handleQueryChange,
            applyFilters,
            selectOrder,
            selectResultTab,
            trackResultOpen,
            runSearch: runSearchAction,
            handleLoadMore,
            clearHistory,
            removeHistory,
            cancelSearch,
        },
    };
};

export default useHarborSearch;

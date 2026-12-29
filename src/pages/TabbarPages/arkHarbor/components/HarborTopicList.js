import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    AppState,
    StyleSheet,
    View,
} from 'react-native';

import { useIsFocused } from '@react-navigation/native';
// 用 AnimatedFlashList 讓外層能以原生驅動的 Animated.event 接收滾動偏移
import { AnimatedFlashList } from '@shopify/flash-list';
import { useTranslation } from 'react-i18next';
import { useLiftScrollLock } from 'react-native-lift';
import { scale, verticalScale } from 'react-native-size-matters';
import Toast from 'react-native-toast-message';

import Text from '../../../../components/AppText';
import { TideAnimatedFlashList } from '../../../../components/TideRefresh';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import Skeleton from '../../../../components/Skeleton';
import { useHarborSession } from '../../../../contexts/HarborSessionContext';
import { logHarborOperation } from '../../../../utils/harbor/harborAnalytics';
import { usePublicTopicStats } from '../../../../utils/contentStats';
import { fetchHarborTopicList, harborTopicPrefetch, HARBOR_TOPIC_NOTIFICATION_LEVELS } from '../../../../utils/harbor/harborApi';
import { readManualUnread, useManualUnread } from '../../../../utils/harbor/harborManualUnread';
import {
    fetchHarborQueryCache,
    invalidateHarborQueryCache,
    patchHarborQueryCache,
    readHarborQueryCache,
    setHarborQueryNamespaceLimit,
} from '../../../../utils/harbor/harborQueryCache';
import {
    composeHarborRecommendedFeed,
    fetchHarborRecommendationCandidates,
    isHarborRecommendationCandidate,
    readCachedHarborRecommendationCandidates,
    selectHarborRecommendations,
} from '../../../../utils/harbor/harborRecommendations';
import {
    getHarborRateLimitDelayMs,
    isHarborRateLimited,
} from '../../../../utils/harbor/harborRateLimit';
import {
    getHarborTopicSourceKey,
    invalidateHarborFilteredList,
    isHarborTopicUnseen,
    mergeHarborTopicListItem,
    reconcileHarborTopicListItems,
    subscribeHarborTopicUpdates,
} from '../../../../utils/harbor/harborTopicUpdates';
import { isHarborWikiTopic } from '../../../../utils/harbor/harborWiki';
import {
    HarborFullState,
    HarborInlineRetry,
    HarborTopicSkeleton,
} from './HarborListStates';
import HarborTopicMenu from './HarborTopicMenu';
import {
    HarborTopicSeparator,
    harborTopicRowInsets,
} from './HarborTopicCard';

const SKELETON_ITEMS = ['one', 'two', 'three', 'four'];
const TOPIC_LIST_CACHE_NAMESPACE = 'topic-list';
const TOPIC_LIST_CACHE_FRESH_MS = 30 * 1000;
const TOPIC_LIST_CACHE_STALE_MS = 5 * 60 * 1000;
let sharedRateLimit = null;

setHarborQueryNamespaceLimit(TOPIC_LIST_CACHE_NAMESPACE, 20);

const fetchTopicListPage = async source => {
    const result = await fetchHarborTopicList(source);
    if (source.filter === 'watching') {
        return {
            ...result,
            items: result.items.filter(item => item.notificationLevel === HARBOR_TOPIC_NOTIFICATION_LEVELS.watching),
        };
    }
    if (source.filter !== 'unseen') {
        return result;
    }
    const unseen = result.items.filter(isHarborTopicUnseen);
    if (source.page !== 0) {
        return {...result, items: unseen};
    }
    // 手動標記可能來自熱門或舊帖。按 ID 補取可見的話題，不在裝置保存帖子內容。
    const ids = await readManualUnread(source.userId);
    const byId = new Map(result.items.map(item => [item.id, item]));
    const missing = ids.filter(id => !byId.has(id));
    for (let offset = 0; offset < missing.length; offset += 20) {
        const page = await fetchHarborTopicList({
            topicIds: missing.slice(offset, offset + 20),
            signal: source.signal,
        });
        page.items.forEach(item => byId.set(item.id, item));
    }
    const marked = new Set(ids);
    return {
        ...result,
        items: [
            ...ids.map(id => byId.get(id)).filter(Boolean),
            ...unseen.filter(item => !marked.has(item.id)),
        ],
    };
};

const FeedSeparator = ({ trailingItem }) =>
    trailingItem?.isHarborRecommendation ? null : <HarborTopicSeparator />;

const applyTopicMarkers = (items, markers) => markers.size
    ? items.map(item => markers.has(item.id)
        ? {...item, isNew: markers.get(item.id)} : item)
    : items;

const HarborTopicList = ({
    source,
    deferLoad = false,
    forumBadge,
    navigation,
    ListHeaderComponent,
    contentContainerStyle,
    contentInsetAdjustmentBehavior = 'never',
    automaticallyAdjustsScrollIndicatorInsets = true,
    scrollIndicatorInsets,
    showsVerticalScrollIndicator = true,
    refreshProgressViewOffset = 0,
    onCapabilities,
    isTopicPressAllowed,
    topicPressDelay,
    onScroll,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollEnd,
    emptyTitle,
    emptyDescription,
    onTopicPress,
    isTwoColumn = false,
    isActive = true,
    preserveItemsUntilRefresh = false,
}) => {
    const { theme } = useTheme();
    const isRowLayout = !isTwoColumn;
    const { t } = useTranslation('harbor');
    const { status, login, sessionGeneration, user } = useHarborSession();
    const userId = status === 'signedIn' ? user?.id : null;
    const manualUnread = useManualUnread(userId);
    const scrollEnabled = useLiftScrollLock();
    const activeSwipe = useRef(null);
    const watchingRevision = useRef(0);
    const watchingSwipe = source.filter === 'watching' && userId ? activeSwipe : null;
    const isScreenFocused = useIsFocused();
    const isVisible = isActive && isScreenFocused;
    const isVisibleRef = useRef(isVisible);
    isVisibleRef.current = isVisible;
    const forumBadgeRef = useRef(null);
    forumBadgeRef.current = isVisible ? forumBadge : null;
    const topicMarkers = useRef(new Map());
    const listRef = useRef(null);
    const scrollToNewTopics = useRef(false);
    const controllerRef = useRef(null);
    const requestGenerationRef = useRef(0);
    const firstPageLoadingRef = useRef(false);
    const firstPageErrorRef = useRef(null);
    const loadingMoreRef = useRef(false);
    const loadMoreErrorRef = useRef(null);
    const itemsRef = useRef([]);
    const recommendationItemsRef = useRef([]);
    const activeCacheKeyRef = useRef(null);
    const lastListLoadAtRef = useRef(0);
    const rateLimitRef = useRef(null);
    const sourceRef = useRef(source);
    sourceRef.current = {...source, userId};
    const [items, setItems] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [nextPage, setNextPage] = useState(null);
    const [firstPageError, setFirstPageError] = useState(null);
    const [loadMoreError, setLoadMoreError] = useState(null);
    const [recommendationItems, setRecommendationItems] = useState([]);
    const [rateLimit, setRateLimit] = useState(null);
    const [clock, setClock] = useState(() => Date.now());
    const sourceKey = getHarborTopicSourceKey(source);
    const isSessionReady = !deferLoad && status !== 'restoring' && status !== 'authorizing';
    const pendingBadge = isVisible && isSessionReady && forumBadge?.pending ? forumBadge : null;
    const { onTopicClick, ...topicViewability } = usePublicTopicStats('harbor_list', isActive && isSessionReady);
    const supportsRecommendations =
        status === 'signedIn' &&
        source.view === 'latest' &&
        source.categoryId == null &&
        !source.categorySlug &&
        source.tag == null &&
        source.filter == null;
    const cacheKey = useMemo(
        () => ['topic-list', sourceKey, sessionGeneration],
        [sessionGeneration, sourceKey],
    );

    const replaceItems = useCallback(nextItems => {
        itemsRef.current = nextItems;
        setItems(nextItems);
    }, []);

    const replaceRecommendationItems = useCallback(nextItems => {
        recommendationItemsRef.current = nextItems;
        setRecommendationItems(nextItems);
    }, []);

    const applyRateLimit = useCallback((error, scope) => {
        const now = Date.now();
        const nextRateLimit = {
            error,
            scope,
            until: now + getHarborRateLimitDelayMs(error, now),
        };
        sharedRateLimit = nextRateLimit;
        rateLimitRef.current = nextRateLimit;
        setClock(now);
        setRateLimit(nextRateLimit);
    }, []);

    const clearRateLimit = useCallback(() => {
        if (sharedRateLimit?.until <= Date.now()) {
            sharedRateLimit = null;
        }
        rateLimitRef.current = null;
        setRateLimit(null);
    }, []);

    const getActiveRateLimit = useCallback(() => {
        const localRateLimit = rateLimitRef.current;
        const currentRateLimit =
            (localRateLimit?.until || 0) >= (sharedRateLimit?.until || 0)
                ? localRateLimit
                : sharedRateLimit;
        return currentRateLimit?.until > Date.now() ? currentRateLimit : null;
    }, []);

    const loadFirstPage = useCallback(
        async ({ refresh = false, showIndicator = refresh, forBadge = false } = {}) => {
            const badge = forumBadgeRef.current;
            const errorScope =
                refresh || itemsRef.current.length > 0 ? 'refresh' : 'initial';
            const activeRateLimit = getActiveRateLimit();
            if (activeRateLimit) {
                rateLimitRef.current = activeRateLimit;
                setClock(Date.now());
                setRateLimit(activeRateLimit);
                const nextError = {
                    error: activeRateLimit.error,
                    scope: errorScope,
                };
                firstPageErrorRef.current = nextError;
                setFirstPageError(nextError);
                setIsLoading(false);
                setIsRefreshing(false);
                return;
            }
            if (firstPageLoadingRef.current && !forBadge) {
                if (showIndicator) {
                    setIsRefreshing(true);
                }
                return;
            }

            firstPageLoadingRef.current = true;
            const requestGeneration = ++requestGenerationRef.current;
            const revision = watchingRevision.current;
            controllerRef.current?.abort();
            const controller = new AbortController();
            controllerRef.current = controller;

            if (showIndicator) {
                setIsRefreshing(true);
            }
            // 已確認為空的列表可原地下拉，初載和失敗後重試則顯示骨架。
            if (itemsRef.current.length === 0 && (!showIndicator || firstPageErrorRef.current)) {
                setIsLoading(true);
            }
            firstPageErrorRef.current = null;
            setFirstPageError(null);

            try {
                if (badge?.pending) {
                    // 強制刷新也會共用進行中的請求，先取消進入論壇前發出的舊請求。
                    invalidateHarborQueryCache(activeCacheKeyRef.current, {cancelInFlight: true});
                }
                // 同步開始取推薦，首批只採用已到達的快取，避免稍後插入話題令列表跳動。
                if (supportsRecommendations) {
                    void fetchHarborRecommendationCandidates(sessionGeneration).catch(() => {});
                }
                const result = await fetchHarborQueryCache(
                    activeCacheKeyRef.current,
                    ({signal}) => fetchTopicListPage({
                        ...sourceRef.current,
                        page: 0,
                        signal,
                    }),
                    {
                        force: refresh || !!badge?.pending,
                        freshMs: TOPIC_LIST_CACHE_FRESH_MS,
                        namespace: TOPIC_LIST_CACHE_NAMESPACE,
                        staleMs: TOPIC_LIST_CACHE_STALE_MS,
                    },
                );
                if (
                    controller.signal.aborted ||
                    requestGeneration !== requestGenerationRef.current
                ) {
                    return;
                }
                if (revision !== watchingRevision.current) {
                    // 刷新期間已取消關注，舊回應不能把話題加回來。
                    invalidateHarborFilteredList('watching');
                    return false;
                }
                const localReadItems = [
                    ...itemsRef.current,
                    ...recommendationItemsRef.current,
                ];
                const reconciled = reconcileHarborTopicListItems(
                    result.items,
                    localReadItems,
                );
                const currentBadge = badge && badge === forumBadgeRef.current ? badge : null;
                // 訪客沒有伺服器紅點。已從其他入口看過的帖子亦可能仍在等待 timings 寫入。
                const markers = new Map();
                currentBadge?.guestTopicIds?.forEach(id => markers.set(id, true));
                currentBadge?.readTopicIds?.forEach(id => markers.set(id, false));
                topicMarkers.current = markers;
                const nextItems = applyTopicMarkers(reconciled, markers);
                setFirstPageError(null);
                replaceItems(nextItems);
                lastListLoadAtRef.current = Date.now();
                replaceRecommendationItems(
                    supportsRecommendations
                        ? reconcileHarborTopicListItems(
                            selectHarborRecommendations(
                                readCachedHarborRecommendationCandidates(sessionGeneration)?.items ||
                                    recommendationItemsRef.current,
                                nextItems,
                            ),
                            localReadItems,
                        )
                        : [],
                );
                setHasMore(result.hasMore);
                setNextPage(result.nextPage);
                loadMoreErrorRef.current = null;
                setLoadMoreError(null);
                clearRateLimit();
                onCapabilities?.(result.capabilities);
                if (currentBadge && (refresh || currentBadge.pending || errorScope === 'initial')) {
                    scrollToNewTopics.current = currentBadge.pending;
                    currentBadge.onLatestLoaded(nextItems);
                }
                if (isVisibleRef.current) {
                    logHarborOperation('topic_list_load', 'success', { stage: errorScope });
                }
                return true;
            } catch (error) {
                if (!controller.signal.aborted) {
                    if (isVisibleRef.current) {
                        logHarborOperation('topic_list_load', 'failure', { stage: errorScope, error });
                    }
                    console.warn('Harbor topic list request failed', {
                        code: error?.code,
                        status: error?.response?.status,
                        message: error?.message,
                        source: sourceKey,
                    });
                    if (itemsRef.current.length === 0) {
                        setHasMore(false);
                        setNextPage(null);
                    }
                    const nextScope =
                        itemsRef.current.length > 0 ? 'refresh' : 'initial';
                    const nextError = {
                        error,
                        scope: nextScope,
                    };
                    firstPageErrorRef.current = nextError;
                    setFirstPageError(nextError);
                    if (isHarborRateLimited(error)) {
                        applyRateLimit(error, nextScope);
                    }
                }
                return false;
            } finally {
                if (requestGeneration === requestGenerationRef.current) {
                    firstPageLoadingRef.current = false;
                    setIsLoading(false);
                    setIsRefreshing(false);
                    controllerRef.current = null;
                }
            }
        },
        [
            applyRateLimit,
            clearRateLimit,
            getActiveRateLimit,
            onCapabilities,
            replaceItems,
            replaceRecommendationItems,
            sessionGeneration,
            sourceKey,
            supportsRecommendations,
        ],
    );

    useLayoutEffect(() => {
        if (!isSessionReady) {
            return undefined;
        }

        const freshResult = readHarborQueryCache(cacheKey, {
            namespace: TOPIC_LIST_CACHE_NAMESPACE,
            maxAgeMs: TOPIC_LIST_CACHE_FRESH_MS,
            staleMs: TOPIC_LIST_CACHE_STALE_MS,
        });
        const cachedResult = freshResult || readHarborQueryCache(cacheKey, {
            namespace: TOPIC_LIST_CACHE_NAMESPACE,
            maxAgeMs: TOPIC_LIST_CACHE_STALE_MS,
        });
        const cachedRecommendationResult = supportsRecommendations
            ? readCachedHarborRecommendationCandidates(sessionGeneration)
            : null;
        activeCacheKeyRef.current = cacheKey;
        lastListLoadAtRef.current = cachedResult ? Date.now() : 0;
        firstPageErrorRef.current = null;
        setFirstPageError(null);
        loadMoreErrorRef.current = null;
        setLoadMoreError(null);

        if (cachedResult) {
            replaceItems(cachedResult.items);
            replaceRecommendationItems(
                supportsRecommendations
                    ? selectHarborRecommendations(
                        cachedRecommendationResult?.items,
                        cachedResult.items,
                    )
                    : [],
            );
            setHasMore(cachedResult.hasMore);
            setNextPage(cachedResult.nextPage);
            setIsLoading(false);
            onCapabilities?.(cachedResult.capabilities);
            if (!forumBadgeRef.current?.pending && (
                !freshResult ||
                (supportsRecommendations && !cachedRecommendationResult)
            )) {
                loadFirstPage({
                    refresh: !freshResult,
                    showIndicator: false,
                });
            }
        } else {
            replaceItems([]);
            replaceRecommendationItems([]);
            setHasMore(false);
            setNextPage(null);
            setIsLoading(true);
            if (!forumBadgeRef.current?.pending) {
                loadFirstPage();
            }
        }

        return () => {
            requestGenerationRef.current += 1;
            firstPageLoadingRef.current = false;
            controllerRef.current?.abort();
        };
    }, [
        cacheKey,
        isSessionReady,
        loadFirstPage,
        onCapabilities,
        replaceItems,
        replaceRecommendationItems,
        sessionGeneration,
        supportsRecommendations,
    ]);

    useEffect(() => {
        topicMarkers.current.clear();
        return subscribeHarborTopicUpdates((topicId, patch, generation) => {
            if (generation != null && generation !== sessionGeneration) {
                return;
            }
            if (patch.isNew === false) {
                topicMarkers.current.delete(topicId);
            }
            const { reloadLists, removeFromLists, ...itemPatch } = patch;
            const stopWatching = sourceRef.current.filter === 'watching' &&
                itemPatch.notificationLevel != null &&
                itemPatch.notificationLevel !== HARBOR_TOPIC_NOTIFICATION_LEVELS.watching;
            if (stopWatching && itemsRef.current.some(item => item.id === topicId)) {
                watchingRevision.current += 1;
                // 移除後分頁邊界會前移，下一次從上一頁接續並按 ID 去重。
                setNextPage(page => page == null ? null : Math.max(0, page - 1));
            }
            const updateItems = currentItems => {
                // 已讀後先原地保留，等下次重新拉取列表再移出未讀分頁，避免返回時帖子突然消失
                return stopWatching || (removeFromLists && !preserveItemsUntilRefresh)
                    ? currentItems.filter(item => item.id !== topicId)
                    : currentItems.map(item =>
                        item.id === topicId
                            ? mergeHarborTopicListItem(item, itemPatch)
                            : item,
                    );
            };
            replaceItems(updateItems(itemsRef.current));
            const updatedRecommendations = updateItems(recommendationItemsRef.current);
            replaceRecommendationItems(
                preserveItemsUntilRefresh
                    ? updatedRecommendations
                    : updatedRecommendations.filter(isHarborRecommendationCandidate),
            );
            // 發帖／刪帖等需重排時刷新當前列表；指定保留列表的頁面則等待手動刷新或超時
            if (reloadLists && isVisibleRef.current && !preserveItemsUntilRefresh) {
                loadFirstPage({ refresh: true, showIndicator: false });
            }
        });
    }, [
        sessionGeneration,
        loadFirstPage,
        preserveItemsUntilRefresh,
        replaceItems,
        replaceRecommendationItems,
    ]);

    // 切回曾經載入失敗的分頁時，在畫面顯示前開始重試。
    useLayoutEffect(() => {
        if (pendingBadge) {
            loadFirstPage({ refresh: true, showIndicator: false, forBadge: true });
        } else if (
            isVisible &&
            isSessionReady &&
            (!preserveItemsUntilRefresh ||
                !lastListLoadAtRef.current ||
                Date.now() - lastListLoadAtRef.current >= TOPIC_LIST_CACHE_STALE_MS) &&
            !readHarborQueryCache(cacheKey, {
                namespace: TOPIC_LIST_CACHE_NAMESPACE,
                maxAgeMs: TOPIC_LIST_CACHE_STALE_MS,
            })
        ) {
            loadFirstPage({
                refresh: itemsRef.current.length > 0,
                showIndicator: false,
            });
        }
    }, [
        cacheKey,
        isSessionReady,
        isVisible,
        loadFirstPage,
        pendingBadge,
        preserveItemsUntilRefresh,
    ]);

    useEffect(() => {
        if (scrollToNewTopics.current) {
            scrollToNewTopics.current = false;
            listRef.current?.scrollToOffset({offset: 0, animated: false});
        }
    }, [items]);

    useEffect(() => {
        if (!rateLimit?.until || !isVisible) {
            return undefined;
        }

        const updateClock = () => {
            const nextClock = Date.now();
            setClock(nextClock);
            if (nextClock >= rateLimit.until) {
                rateLimitRef.current = null;
                setRateLimit(null);
            }
        };
        let timer = null;
        const startClock = () => {
            if (timer) {
                return;
            }
            updateClock();
            timer = setInterval(updateClock, 1000);
        };
        const stopClock = () => {
            if (timer) {
                clearInterval(timer);
                timer = null;
            }
        };
        if (AppState.currentState === 'active') {
            startClock();
        }
        const subscription = AppState.addEventListener('change', nextState => {
            if (nextState === 'active') {
                startClock();
            } else {
                stopClock();
            }
        });
        return () => {
            stopClock();
            subscription.remove();
        };
    }, [isVisible, rateLimit?.until]);

    const loadMore = useCallback(
        async ({ manual = false } = {}) => {
            if (loadMoreErrorRef.current && !manual) {
                return;
            }
            // 先確認確實能載入更多，再處理限流；避免空列表／首頁錯誤時被 onEndReached 誤設 loadMoreError
            if (
                (itemsRef.current.length === 0 &&
                    sourceRef.current.filter == null) ||
                isLoading ||
                !hasMore ||
                nextPage == null ||
                firstPageLoadingRef.current ||
                loadingMoreRef.current ||
                isRefreshing
            ) {
                return;
            }
            const activeRateLimit = getActiveRateLimit();
            if (activeRateLimit) {
                rateLimitRef.current = activeRateLimit;
                setClock(Date.now());
                setRateLimit(activeRateLimit);
                loadMoreErrorRef.current = {
                    error: activeRateLimit.error,
                    scope: 'more',
                };
                setLoadMoreError(loadMoreErrorRef.current);
                return;
            }

            loadingMoreRef.current = true;
            const requestGeneration = requestGenerationRef.current;
            const revision = watchingRevision.current;
            const requestedCacheKey = activeCacheKeyRef.current;
            setIsLoadingMore(true);
            loadMoreErrorRef.current = null;
            setLoadMoreError(null);
            try {
                const result = await fetchTopicListPage({
                    ...sourceRef.current,
                    page: nextPage,
                });
                if (
                    requestGeneration !== requestGenerationRef.current ||
                    revision !== watchingRevision.current ||
                    requestedCacheKey !== activeCacheKeyRef.current
                ) {
                    return;
                }
                const seenIds = new Set(itemsRef.current.map(item => item.id));
                const nextItems = [
                    ...itemsRef.current,
                    ...applyTopicMarkers(
                        result.items.filter(item => !seenIds.has(item.id)),
                        topicMarkers.current,
                    ),
                ];
                replaceItems(nextItems);
                setHasMore(result.hasMore);
                setNextPage(result.nextPage);
                patchHarborQueryCache(
                    activeCacheKeyRef.current,
                    current => ({
                        ...current,
                        items: nextItems,
                        hasMore: result.hasMore,
                        nextPage: result.nextPage,
                        capabilities:
                            result.capabilities || current?.capabilities,
                    }),
                    {
                        namespace: TOPIC_LIST_CACHE_NAMESPACE,
                        preserveUpdatedAt: true,
                    },
                );
                clearRateLimit();
                onCapabilities?.(result.capabilities);
                if (isVisibleRef.current) {
                    logHarborOperation('topic_list_load', 'success', { stage: 'more' });
                }
            } catch (error) {
                if (
                    requestGeneration !== requestGenerationRef.current ||
                    requestedCacheKey !== activeCacheKeyRef.current
                ) {
                    return;
                }
                if (isVisibleRef.current) {
                    logHarborOperation('topic_list_load', 'failure', { stage: 'more', error });
                }
                const nextError = { error, scope: 'more' };
                loadMoreErrorRef.current = nextError;
                setLoadMoreError(nextError);
                if (isHarborRateLimited(error)) {
                    applyRateLimit(error, 'more');
                }
            } finally {
                loadingMoreRef.current = false;
                setIsLoadingMore(false);
            }
        },
        [
            applyRateLimit,
            clearRateLimit,
            getActiveRateLimit,
            hasMore,
            isLoading,
            isRefreshing,
            nextPage,
            onCapabilities,
            replaceItems,
        ],
    );

    // 滑到此頁且限流已結束時自動重試，免手動點「重試」
    useEffect(() => {
        if (!isVisible || !isSessionReady) {
            return;
        }
        if (getActiveRateLimit()) {
            return;
        }

        const firstError = firstPageErrorRef.current;
        if (firstError && isHarborRateLimited(firstError.error)) {
            loadFirstPage({
                refresh: itemsRef.current.length > 0,
                showIndicator: false,
            });
            return;
        }

        const moreError = loadMoreErrorRef.current;
        if (moreError && isHarborRateLimited(moreError.error)) {
            if (itemsRef.current.length === 0 || !hasMore || nextPage == null) {
                loadFirstPage({ refresh: itemsRef.current.length > 0 });
                return;
            }
            loadMore({ manual: true });
        }
    }, [
        getActiveRateLimit,
        hasMore,
        isSessionReady,
        isVisible,
        loadFirstPage,
        loadMore,
        nextPage,
    ]);

    const handleTopicPress = useCallback(
        topic => {
            onTopicClick(topic);
            const isWiki = isHarborWikiTopic(topic);
            // 摘要只用來顯示首屏，不作為可操作的帖子或寫入詳情快取。
            const initialPost = !isWiki ? {
                topic_id: topic.id,
                post_number: 1,
                username: topic.author?.username,
                avatar_template: topic.author?.avatarUrl || topic.author?.avatarTemplate,
                excerpt: topic.excerpt,
                created_at: topic.createdAt,
                sessionGeneration,
            } : undefined;
            if (onTopicPress) {
                onTopicPress({ ...topic, initialPost });
                return;
            }
            navigation.navigate('HarborTopicDetail', {
                topicId: topic.id,
                topicTitle: topic.title,
                initialReplyCount: topic.replyCount,
                isWiki,
                initialPost,
            });
        },
        [navigation, onTopicPress, sessionGeneration, onTopicClick],
    );

    const handleAuthorPress = useCallback(
        username => {
            navigation.navigate('HarborProfile', {
                username,
                mode: 'preview',
            });
        },
        [navigation],
    );

    const displayItems = useMemo(
        () =>
            supportsRecommendations
                ? composeHarborRecommendedFeed(items, recommendationItems)
                : items,
        [items, recommendationItems, supportsRecommendations],
    );

    const renderTopic = useCallback(
        ({ item }) => (
            <>
                {item.isHarborRecommendation ? (
                    <View style={[
                        styles.recommendationHeader,
                        isRowLayout && styles.rowRecommendationHeader,
                    ]}>
                        <View
                            style={[
                                styles.recommendationLine,
                                {backgroundColor: theme.disabled},
                            ]}
                        />
                        <Text
                            style={[
                                styles.recommendationLabel,
                                {color: theme.black.third},
                            ]}>
                            {t('你可能錯過')}
                        </Text>
                        <View
                            style={[
                                styles.recommendationLine,
                                {backgroundColor: theme.disabled},
                            ]}
                        />
                    </View>
                ) : null}
                <HarborTopicMenu
                    topic={item}
                    watchingSwipe={watchingSwipe}
                    manualUnread={manualUnread?.has(item.id)}
                    userId={userId}
                    sessionGeneration={sessionGeneration}
                    login={login}
                    prefetch={isSessionReady ? harborTopicPrefetch : undefined}
                    onPress={handleTopicPress}
                    onAuthorPress={handleAuthorPress}
                    isPressAllowed={isTopicPressAllowed}
                    pressDelay={topicPressDelay}
                    isRowLayout={isRowLayout}
                />
            </>
        ),
        [
            handleAuthorPress,
            handleTopicPress,
            login,
            manualUnread,
            userId,
            sessionGeneration,
            watchingSwipe,
            isSessionReady,
            isTopicPressAllowed,
            topicPressDelay,
            isRowLayout,
            t,
            theme.black.third,
            theme.disabled,
        ],
    );

    const cooldownActive = Boolean(rateLimit?.until > clock);
    const cooldownSeconds = cooldownActive
        ? Math.max(1, Math.ceil((rateLimit.until - clock) / 1000))
        : 0;
    const cooldownActionLabel = cooldownActive
        ? t('{{count}} 秒後重試', { count: cooldownSeconds })
        : t('重試');
    const responseStatus = firstPageError?.error?.response?.status;
    const needsLogin =
        (responseStatus === 401 || responseStatus === 403) &&
        status !== 'signedIn';
    const accessDenied = responseStatus === 403 && status === 'signedIn';
    const firstPageRateLimited = isHarborRateLimited(firstPageError?.error);
    const loadMoreRateLimited = isHarborRateLimited(loadMoreError?.error);

    const showRateLimitToast = useCallback(
        activeRateLimit => {
            const now = Date.now();
            rateLimitRef.current = activeRateLimit;
            setClock(now);
            setRateLimit(activeRateLimit);
            const seconds = Math.max(
                1,
                Math.ceil((activeRateLimit.until - now) / 1000),
            );
            Toast.show({
                type: 'info',
                text1: t('請求過於頻繁'),
                text2: t('{{count}} 秒後可重試', { count: seconds }),
            });
        },
        [t],
    );

    const handleRefresh = useCallback(() => {
        const activeRateLimit = getActiveRateLimit();
        if (activeRateLimit) {
            showRateLimitToast(activeRateLimit);
            return;
        }
        return loadFirstPage({ refresh: true });
    }, [getActiveRateLimit, loadFirstPage, showRateLimitToast]);

    const handleLoadMoreRetry = useCallback(() => {
        const activeRateLimit = getActiveRateLimit();
        if (activeRateLimit) {
            showRateLimitToast(activeRateLimit);
            return;
        }
        // 沒有可續載內容時改為重載首頁，避免重試按鈕無反應
        if (itemsRef.current.length === 0 || !hasMore || nextPage == null) {
            loadFirstPage({ refresh: itemsRef.current.length > 0 });
            return;
        }
        loadMore({ manual: true });
    }, [
        getActiveRateLimit,
        hasMore,
        loadFirstPage,
        loadMore,
        nextPage,
        showRateLimitToast,
    ]);

    const header = useMemo(
        () => (
            <>
                {ListHeaderComponent}
                {firstPageError?.scope === 'refresh' && items.length > 0 ? (
                    <HarborInlineRetry
                        message={
                            firstPageRateLimited
                                ? cooldownActive
                                    ? t(
                                        '更新太頻繁，暫時顯示上次內容。{{count}} 秒後可重試。',
                                        { count: cooldownSeconds },
                                    )
                                    : t('更新太頻繁，暫時顯示上次內容。')
                                : t('更新失敗，已保留上次載入的話題')
                        }
                        actionLabel={cooldownActionLabel}
                        disabled={firstPageRateLimited && cooldownActive}
                        onRetry={() => loadFirstPage({ refresh: true })}
                    />
                ) : null}
            </>
        ),
        [
            ListHeaderComponent,
            cooldownActionLabel,
            cooldownActive,
            cooldownSeconds,
            firstPageError?.scope,
            firstPageRateLimited,
            items.length,
            loadFirstPage,
            t,
        ],
    );

    const footer = useMemo(() => {
        // 空列表已由全頁錯誤態處理，避免與底部重試橫幅重複
        if (loadMoreError && items.length > 0) {
            return (
                <HarborInlineRetry
                    message={
                        loadMoreRateLimited
                            ? cooldownActive
                                ? t(
                                    '載入太頻繁，現有話題仍可瀏覽。{{count}} 秒後可重試。',
                                    { count: cooldownSeconds },
                                )
                                : t('載入太頻繁，現有話題仍可瀏覽。')
                            : t('暫時無法載入更多話題')
                    }
                    actionLabel={cooldownActionLabel}
                    disabled={loadMoreRateLimited && cooldownActive}
                    onRetry={handleLoadMoreRetry}
                />
            );
        }
        if (isLoadingMore) {
            return (
                <ActivityIndicator
                    style={styles.footerLoading}
                    color={theme.themeColor}
                />
            );
        }
        return <View style={styles.footerSpace} />;
    }, [
        cooldownActionLabel,
        cooldownActive,
        cooldownSeconds,
        handleLoadMoreRetry,
        isLoadingMore,
        items.length,
        loadMoreError,
        loadMoreRateLimited,
        t,
        theme.themeColor,
    ]);

    const emptyState = firstPageError ? (
        <HarborFullState
            fillList={!ListHeaderComponent}
            icon={needsLogin ? 'lock' : 'warning-circle'}
            title={
                needsLogin
                    ? t('登入後查看此內容')
                    : accessDenied
                        ? t('你沒有權限查看此內容')
                        : firstPageRateLimited
                            ? t('請求過於頻繁')
                            : t('話題載入失敗')
            }
            description={
                needsLogin
                    ? t('這個話題視圖只提供給已登入的 Harbor 會員。')
                    : accessDenied
                        ? t('你的 Harbor 帳號目前沒有這個分類的瀏覽權限。')
                        : firstPageRateLimited
                            ? cooldownActive
                                ? t(
                                    'Harbor 暫時限制更新，請於 {{count}} 秒後再試。',
                                    { count: cooldownSeconds },
                                )
                                : t('現在可以重新載入。')
                            : t('請檢查網絡後再試，公開內容仍可在未登入時瀏覽。')
            }
            actionLabel={
                needsLogin
                    ? t('登入 Harbor')
                    : firstPageRateLimited && cooldownActive
                        ? cooldownActionLabel
                        : t('重新載入')
            }
            actionDisabled={firstPageRateLimited && cooldownActive}
            onAction={
                needsLogin
                    ? () =>
                        login({
                            routeName: 'Tabbar',
                            params: {screen: 'ForumTabbar'},
                        }).catch(() => { })
                    : () => loadFirstPage()
            }
        />
    ) : (
        <HarborFullState
            fillList={!ListHeaderComponent}
            icon="messages-square"
            title={emptyTitle || t('這裡暫時沒有話題')}
            description={
                emptyDescription || t('稍後再來看看，或切換到其他話題視圖。')
            }
        />
    );

    if ((!isSessionReady || isLoading) && items.length === 0) {
        return (
            <Skeleton fullPage style={{ backgroundColor: theme.harbor_bg_color }}>
                <AnimatedFlashList
                    data={SKELETON_ITEMS}
                    numColumns={isTwoColumn ? 2 : 1}
                    masonry={isTwoColumn}
                    keyExtractor={item => `harbor-skeleton-${item}`}
                    renderItem={() => <HarborTopicSkeleton isRowLayout={isRowLayout} />}
                    ItemSeparatorComponent={isRowLayout ? HarborTopicSeparator : undefined}
                    ListHeaderComponent={ListHeaderComponent}
                    contentContainerStyle={contentContainerStyle}
                    contentInsetAdjustmentBehavior={contentInsetAdjustmentBehavior}
                    automaticallyAdjustsScrollIndicatorInsets={automaticallyAdjustsScrollIndicatorInsets}
                    scrollIndicatorInsets={scrollIndicatorInsets}
                    showsVerticalScrollIndicator={showsVerticalScrollIndicator}
                    onScroll={onScroll}
                    onScrollBeginDrag={onScrollBeginDrag}
                    onScrollEndDrag={onScrollEndDrag}
                    onMomentumScrollEnd={onMomentumScrollEnd}
                    scrollEventThrottle={16}
                />
            </Skeleton>
        );
    }

    return (
        <TideAnimatedFlashList
            ref={listRef}
            data={displayItems}
            {...topicViewability}
            scrollEnabled={scrollEnabled}
            numColumns={isTwoColumn ? 2 : 1}
            masonry={isTwoColumn}
            keyExtractor={item =>
                item.isHarborRecommendation
                    ? `harbor-recommendation-${item.id}`
                    : `harbor-topic-${item.id}`
            }
            renderItem={renderTopic}
            ItemSeparatorComponent={isRowLayout ? FeedSeparator : undefined}
            extraData={manualUnread}
            ListHeaderComponent={header}
            ListEmptyComponent={emptyState}
            ListFooterComponent={footer}
            contentContainerStyle={contentContainerStyle}
            contentInsetAdjustmentBehavior={contentInsetAdjustmentBehavior}
            automaticallyAdjustsScrollIndicatorInsets={automaticallyAdjustsScrollIndicatorInsets}
            scrollIndicatorInsets={scrollIndicatorInsets}
            showsVerticalScrollIndicator={showsVerticalScrollIndicator}
            onScroll={onScroll}
            onScrollBeginDrag={event => {
                activeSwipe.current?.close();
                harborTopicPrefetch.cancelUnconfirmed();
                onScrollBeginDrag?.(event);
            }}
            onScrollEndDrag={onScrollEndDrag}
            onMomentumScrollEnd={onMomentumScrollEnd}
            scrollEventThrottle={16}
            refreshing={isRefreshing}
            progressViewOffset={refreshProgressViewOffset}
            onRefresh={handleRefresh}
            onEndReached={() => loadMore()}
            onEndReachedThreshold={0.35}
            drawDistance={700}
        />
    );
};

const styles = StyleSheet.create({
    recommendationHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: scale(14),
        marginBottom: verticalScale(2),
        marginTop: verticalScale(1),
    },
    rowRecommendationHeader: {
        marginHorizontal: harborTopicRowInsets.paddingHorizontal,
    },
    recommendationLine: {
        flex: 1,
        height: StyleSheet.hairlineWidth,
    },
    recommendationLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '600',
        marginHorizontal: scale(8),
    },
    footerLoading: {
        paddingVertical: verticalScale(20),
    },
    footerSpace: {
        height: verticalScale(88),
    },
});

export default HarborTopicList;

import {
    fetchHarborSearch,
    trackHarborSearchTopicClick,
} from '../../../../../utils/harbor/harborApi';
import {
    canRunHarborKeywordSearch,
    countHarborSearchContentItems,
    getAlternateHarborSearchQueries,
    HARBOR_SEARCH_FALLBACK_THRESHOLD,
    mergeHarborSearchItems,
} from '../../../../../utils/harbor/harborSearch';
import {isHarborWikiTopic} from '../../../../../utils/harbor/harborWiki';
import {navigateAfterDismissingModals} from '../../../../../navigation/modalNavigation';

const isPositiveInteger = value => {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0;
};

const isTopicPostItem = item =>
    Boolean(item) &&
    item.kind !== 'user' &&
    isPositiveInteger(item.topicId);

// 沿用 Harbor 搜尋結果的 searchLogId 綁定，供點擊歸因使用。
const linkSearchLog = result =>
    (Array.isArray(result?.items) ? result.items : []).map(item => ({
        ...item,
        searchLogId: item?.topicId
            ? (result?.searchLogId ?? item?.searchLogId ?? null)
            : null,
    }));

// 只保留論壇話題／帖子，依 topicId 去重（同話題多個 post 只留第一筆）
const normalizeCampusHarborItems = items => {
    const seenTopicIds = new Set();
    const normalizedItems = [];

    items.filter(isTopicPostItem).forEach(item => {
        const topicId = Number(item.topicId);
        if (seenTopicIds.has(topicId)) {
            return;
        }
        seenTopicIds.add(topicId);
        normalizedItems.push({
            id: item.id,
            topicId,
            postId: item.postId ?? null,
            title: item.title || '',
            isPublicTopic: item.topic?.isPublicTopic === true,
            excerpt: item.excerpt || '',
            author: item.author || null,
            replyCount: item.topic?.replyCount ?? 0,
            category: item.category || null,
            ...(isHarborWikiTopic(item.topic) ? {isWiki: true} : {}),
            searchLogId: item.searchLogId ?? null,
        });
    });

    return normalizedItems;
};

/**
 * 校園搜尋的論壇結果：只保留話題／帖子並去重；
 * page 由 1 起，複用 Harbor 原生搜尋的簡繁 fallback、權限與取消。
 */
export async function searchCampusHarbor({query, page = 1, signal} = {}) {
    const normalizedQuery = typeof query === 'string' ? query.trim() : '';
    if (!canRunHarborKeywordSearch(normalizedQuery)) {
        return {items: [], hasMore: false};
    }

    const normalizedPage = Math.max(1, Math.floor(Number(page) || 1));
    // Harbor API 頁碼由 0 起。
    const harborPage = Math.max(0, normalizedPage - 1);
    const originalResult = await fetchHarborSearch({
        query: normalizedQuery,
        userQuery: normalizedQuery,
        page: harborPage,
        signal,
    });
    let items = linkSearchLog(originalResult);
    let hasMore = Boolean(originalResult?.hasMore);
    const alternateQueries = getAlternateHarborSearchQueries(normalizedQuery);

    if (
        alternateQueries.length > 0 &&
        countHarborSearchContentItems(originalResult?.items) <
            HARBOR_SEARCH_FALLBACK_THRESHOLD
    ) {
        for (const alternateQuery of alternateQueries) {
            if (
                countHarborSearchContentItems(items) >=
                    HARBOR_SEARCH_FALLBACK_THRESHOLD
            ) {
                break;
            }

            let alternateResult;
            try {
                alternateResult = await fetchHarborSearch({
                    query: alternateQuery,
                    userQuery: '',
                    page: harborPage,
                    signal,
                });
            } catch (error) {
                if (signal?.aborted || error?.code === 'ERR_CANCELED') {
                    throw error;
                }
                continue;
            }

            items = mergeHarborSearchItems(
                items,
                linkSearchLog(alternateResult),
            );
            hasMore = hasMore || Boolean(alternateResult?.hasMore);
        }
    }

    return {
        items: normalizeCampusHarborItems(items),
        hasMore,
    };
}

/** 開啟 Harbor 話題詳情，並沿用原生搜尋的點擊歸因。 */
export function openCampusHarbor(navigation, item) {
    const topicId = Number(item?.topicId);
    if (!isPositiveInteger(topicId)) {
        return;
    }

    if (item?.searchLogId && isPositiveInteger(topicId)) {
        trackHarborSearchTopicClick(
            item.searchLogId,
            Number(topicId),
        ).catch(() => {});
    }

    navigateAfterDismissingModals(navigation, 'HarborTopicDetail', {
        topicId: Number(topicId),
        topicTitle: item?.title || '',
        ...(item?.isWiki ? {isWiki: true} : {}),
    });
}

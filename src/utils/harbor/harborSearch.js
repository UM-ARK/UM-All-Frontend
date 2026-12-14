import * as OpenCC from 'opencc-js';

import {getLocalStorage, setLocalStorage} from '../storageKits';
import {
    HARBOR_ENCYCLOPEDIA_SLUG,
    isHarborEncyclopediaTopic,
} from './harborWiki';

export const HARBOR_SEARCH_HISTORY_STORAGE_KEY =
    'ARK_Harbor_Search_History';
export const HARBOR_SEARCH_HISTORY_LIMIT = 10;
export const HARBOR_SEARCH_FALLBACK_THRESHOLD = 10;

const traditionalToSimplified = OpenCC.Converter({from: 'tw', to: 'cn'});
const simplifiedToTraditional = OpenCC.Converter({from: 'cn', to: 'tw'});
const HAN_CHARACTER_PATTERN = /[\u3400-\u9FFF\uF900-\uFAFF]/;

const SEARCH_RANGE_DAYS = {
    week: 7,
    month: 30,
    year: 365,
};

const normalizeQueryKey = query => query.trim().toLowerCase();

export const canRunHarborKeywordSearch = query =>
    Array.from(typeof query === 'string' ? query.trim() : '').length >= 2;

export const getAlternateHarborSearchQueries = query => {
    const normalizedQuery = typeof query === 'string' ? query.trim() : '';
    if (!normalizedQuery || !HAN_CHARACTER_PATTERN.test(normalizedQuery)) {
        return [];
    }

    return [
        traditionalToSimplified(normalizedQuery),
        simplifiedToTraditional(normalizedQuery),
    ].filter(
        (convertedQuery, index, queries) =>
            convertedQuery !== normalizedQuery &&
            queries.indexOf(convertedQuery) === index,
    );
};

const getHarborSearchItemKey = item => {
    if (item?.postId != null) {
        return `post:${item.postId}`;
    }
    if (item?.topicId != null) {
        return `topic:${item.topicId}`;
    }
    if (item?.kind === 'user') {
        return item.user?.id != null
            ? `user:${item.user.id}`
            : `username:${String(item.user?.username || '').toLowerCase()}`;
    }
    return `item:${item?.id}`;
};

export const mergeHarborSearchItems = (originalItems, convertedItems) => {
    const mergedItems = [];
    const seenKeys = new Set();

    [...(originalItems || []), ...(convertedItems || [])].forEach(item => {
        const itemKey = getHarborSearchItemKey(item);
        if (seenKeys.has(itemKey)) {
            return;
        }
        seenKeys.add(itemKey);
        mergedItems.push(item);
    });

    return mergedItems;
};

export const countHarborSearchContentItems = items =>
    (Array.isArray(items) ? items : []).filter(item => item?.kind !== 'user')
        .length;

const normalizeTimestamp = searchedAt =>
    Number.isFinite(searchedAt) && searchedAt >= 0 ? searchedAt : 0;

const normalizeHistoryRecord = record => {
    if (typeof record === 'string') {
        const query = record.trim();
        return query ? {query, searchedAt: 0} : null;
    }

    if (!record || typeof record !== 'object') {
        return null;
    }

    const query = typeof record.query === 'string' ? record.query.trim() : '';
    if (!query) {
        return null;
    }

    return {
        query,
        searchedAt: normalizeTimestamp(record.searchedAt),
    };
};

export const sanitizeHarborSearchHistory = history => {
    if (!Array.isArray(history)) {
        return [];
    }

    const normalizedHistory = history
        .map((record, index) => {
            const normalizedRecord = normalizeHistoryRecord(record);
            return normalizedRecord
                ? {
                      record: normalizedRecord,
                      index,
                  }
                : null;
        })
        .filter(Boolean)
        .sort(
            (first, second) =>
                second.record.searchedAt - first.record.searchedAt ||
                first.index - second.index,
        );
    const seenQueries = new Set();

    return normalizedHistory
        .filter(({record}) => {
            const queryKey = normalizeQueryKey(record.query);
            if (seenQueries.has(queryKey)) {
                return false;
            }

            seenQueries.add(queryKey);
            return true;
        })
        .slice(0, HARBOR_SEARCH_HISTORY_LIMIT)
        .map(({record}) => record);
};

export const getHarborSearchHistory = async () => {
    const history = await getLocalStorage(HARBOR_SEARCH_HISTORY_STORAGE_KEY);
    return sanitizeHarborSearchHistory(history);
};

export const addHarborSearchHistory = async query => {
    const normalizedQuery = typeof query === 'string' ? query.trim() : '';
    if (!normalizedQuery) {
        return getHarborSearchHistory();
    }

    const history = await getHarborSearchHistory();
    const queryKey = normalizeQueryKey(normalizedQuery);
    const nextHistory = [
        {
            query: normalizedQuery,
            searchedAt: Date.now(),
        },
        ...history.filter(
            record => normalizeQueryKey(record.query) !== queryKey,
        ),
    ].slice(0, HARBOR_SEARCH_HISTORY_LIMIT);

    await setLocalStorage(HARBOR_SEARCH_HISTORY_STORAGE_KEY, nextHistory);
    return nextHistory;
};

export const removeHarborSearchHistory = async query => {
    const normalizedQuery = typeof query === 'string' ? query.trim() : '';
    const history = await getHarborSearchHistory();
    if (!normalizedQuery) {
        return history;
    }

    const queryKey = normalizeQueryKey(normalizedQuery);
    const nextHistory = history.filter(
        record => normalizeQueryKey(record.query) !== queryKey,
    );
    await setLocalStorage(HARBOR_SEARCH_HISTORY_STORAGE_KEY, nextHistory);
    return nextHistory;
};

export const clearHarborSearchHistory = async () => {
    await setLocalStorage(HARBOR_SEARCH_HISTORY_STORAGE_KEY, []);
    return [];
};

const quoteSearchValue = value => {
    const normalizedValue = String(value || '').trim();
    if (!normalizedValue) {
        return '';
    }
    return /\s/.test(normalizedValue)
        ? `"${normalizedValue.replace(/"/g, '\\"')}"`
        : normalizedValue;
};

export const getHarborSearchAfterDate = (range, now = Date.now()) => {
    const days = SEARCH_RANGE_DAYS[range];
    if (!days) {
        return '';
    }

    return new Date(now - days * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
};

export const buildHarborSearchQuery = ({
    query,
    category,
    tag,
    author,
    after,
    order,
    resultTab,
    encyclopediaCategory,
}) => {
    const terms = [typeof query === 'string' ? query.trim() : ''];
    const categoryValue =
        category?.slug || category?.name || category?.id || '';
    const tagValue = tag?.name || tag?.slug || tag || '';
    const authorValue =
        typeof author === 'string' ? author.trim().replace(/^@+/, '') : '';
    const encyclopediaSlug = String(
        encyclopediaCategory?.slug || HARBOR_ENCYCLOPEDIA_SLUG || '',
    ).trim();

    if (resultTab === 'wiki' && encyclopediaSlug) {
        // 百科分頁固定鎖定百科分類，不覆寫話題分頁的手動分類選擇
        terms.push(`#${encyclopediaSlug}`);
    } else if (categoryValue) {
        terms.push(`category:${quoteSearchValue(categoryValue)}`);
    }
    if (tagValue) {
        terms.push(`tags:${quoteSearchValue(tagValue)}`);
    }
    if (authorValue) {
        terms.push(`@${authorValue}`);
    }
    if (after) {
        terms.push(`after:${after}`);
    }
    if (order && order !== 'relevance') {
        terms.push(`order:${order}`);
    }

    return terms.filter(Boolean).join(' ');
};

/** 對已載入的搜尋結果做即時關鍵字篩選（輸入防抖完成前的本地預覽） */
export const filterHarborSearchItems = (items, query) => {
    if (!Array.isArray(items)) {
        return [];
    }
    const normalizedQuery =
        typeof query === 'string' ? query.trim().toLowerCase() : '';
    if (!normalizedQuery) {
        return items;
    }

    return items.filter(item => {
        if (!item || typeof item !== 'object') {
            return false;
        }
        if (item.kind === 'user') {
            const user = item.user || {};
            return [user.username, user.name].some(value =>
                String(value || '')
                    .toLowerCase()
                    .includes(normalizedQuery),
            );
        }

        const topic = item.topic || {};
        const author = item.author || topic.author || {};
        const haystack = [
            item.title,
            item.excerpt,
            topic.title,
            topic.excerpt,
            typeof author === 'string' ? author : author.username,
            typeof author === 'string' ? '' : author.name,
        ]
            .map(value => String(value || '').toLowerCase())
            .join(' ');
        return haystack.includes(normalizedQuery);
    });
};

/** 從分類列表找出方舟百科分類 ID（供搜尋結果分組比對） */
export const getHarborEncyclopediaCategoryId = categories => {
    if (!Array.isArray(categories)) {
        return null;
    }
    const match = categories.find(
        category => category?.slug === HARBOR_ENCYCLOPEDIA_SLUG,
    );
    const id = Number(match?.id);
    return Number.isInteger(id) && id > 0 ? id : null;
};

const readSearchItemCategoryIds = item => {
    const topic = item?.topic || {};
    const candidates = [
        topic.categoryId,
        topic.category_id,
        topic.category?.id,
        topic.category?.category_id,
        item?.categoryId,
        item?.category_id,
        item?.category?.id,
    ];
    return candidates
        .map(candidate => Number(candidate))
        .filter(id => Number.isInteger(id) && id > 0);
};

/** 判斷搜尋結果是否屬於方舟百科（slug／meta 缺失時退回以分類 ID 比對） */
export const isHarborEncyclopediaSearchItem = (
    item,
    encyclopediaCategoryId = null,
) => {
    if (!item || typeof item !== 'object' || item.kind === 'user') {
        return false;
    }
    if (isHarborEncyclopediaTopic(item.topic)) {
        return true;
    }
    // 話題內嵌分類只有 ID 時，item 層仍可能帶有完整 slug
    if (
        item.category?.slug === HARBOR_ENCYCLOPEDIA_SLUG ||
        item.category_slug === HARBOR_ENCYCLOPEDIA_SLUG
    ) {
        return true;
    }
    const wantedId = Number(encyclopediaCategoryId);
    if (!Number.isInteger(wantedId) || wantedId <= 0) {
        return false;
    }
    return readSearchItemCategoryIds(item).includes(wantedId);
};

/** 將話題／貼文搜尋結果分成百科與討論兩組（用戶結果會被略過） */
export const partitionHarborSearchTopicItems = (
    items,
    {encyclopediaCategoryId = null, categories = null} = {},
) => {
    const resolvedId =
        encyclopediaCategoryId ?? getHarborEncyclopediaCategoryId(categories);
    const wikiItems = [];
    const discussionItems = [];
    (Array.isArray(items) ? items : []).forEach(item => {
        if (!item || typeof item !== 'object' || item.kind === 'user') {
            return;
        }
        if (isHarborEncyclopediaSearchItem(item, resolvedId)) {
            wikiItems.push(item);
        } else {
            discussionItems.push(item);
        }
    });
    return {wikiItems, discussionItems};
};

/**
 * 話題分頁：百科置頂並以 groupHeader 分段；百科分頁：只保留百科結果。
 * 只有一組有結果時不加分段標題，保持單一清單。
 */
export const buildGroupedHarborSearchItems = (
    items,
    {encyclopediaCategoryId = null, categories = null, resultTab = 'topics'} = {},
) => {
    const contentItems = (Array.isArray(items) ? items : []).filter(
        item => item && typeof item === 'object' && item.kind !== 'user',
    );
    const resolvedId =
        encyclopediaCategoryId ?? getHarborEncyclopediaCategoryId(categories);
    const wikiItems = contentItems.filter(item =>
        isHarborEncyclopediaSearchItem(item, resolvedId),
    );
    if (resultTab === 'wiki') {
        return wikiItems;
    }
    if (wikiItems.length === 0 || wikiItems.length === contentItems.length) {
        return contentItems;
    }
    const discussionItems = contentItems.filter(
        item => !isHarborEncyclopediaSearchItem(item, resolvedId),
    );
    return [
        {
            id: 'search-group-wiki',
            kind: 'groupHeader',
            group: 'wiki',
            label: '方舟百科',
            count: wikiItems.length,
        },
        ...wikiItems,
        {
            id: 'search-group-discussion',
            kind: 'groupHeader',
            group: 'discussion',
            label: '討論',
            count: discussionItems.length,
        },
        ...discussionItems,
    ];
};

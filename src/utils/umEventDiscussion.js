// 校園活動 × Harbor 討論：活動 ID 解析與討論關聯 API。
import axios from 'axios';
import {isClubEventId} from './eventDiscussionId';

import {UM_EVENT_DISCUSSION_ENV_MISMATCH, UM_EVENTS_API_BASE} from './pathMap';

const REQUEST_TIMEOUT = 15000;
const replyListeners = new Set();

export function subscribeUmEventReplies(listener) {
    replyListeners.add(listener);
    return () => replyListeners.delete(listener);
}

export function publishUmEventReply(reply) {
    replyListeners.forEach(listener => listener(reply));
}
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;
const FEED_ID_PATTERN = /^um:([0-9a-f]{24})$/i;
const EXTERNAL_ID_PATTERN = /^ark-event[:-]([0-9a-f]{24})(?:-[0-9a-f]{8})?$/i;

const normalizeObjectId = value => {
    if (typeof value !== 'string') {
        return null;
    }
    const normalized = value.trim();
    return OBJECT_ID_PATTERN.test(normalized) ? normalized : null;
};

const normalizeDiscussionId = value =>
    isClubEventId(value) ? value.toLowerCase() : normalizeObjectId(value);

const discussionBase = id =>
    isClubEventId(id) ? `${UM_EVENTS_API_BASE}/club/${id}` : `${UM_EVENTS_API_BASE}/${id}`;

export function isArkEventId(value) {
    return normalizeDiscussionId(value) !== null;
}

/** 活動回覆送出前都要向後端確認話題仍在；已刪話題會開新討論，不會把舊帖救回來。 */
export function shouldEnsureUmEventDiscussion({
    isEdit = false,
    isNewTopic = false,
    arkEventId,
} = {}) {
    return !isEdit && !isNewTopic && isArkEventId(arkEventId);
}

/** Harbor 話題 404 時清掉過期的 discussion 關聯，避免繼續回覆已刪話題。 */
export function discussionAfterTopicLoadError(current, topicId, status) {
    if (
        Number(status) === 404 &&
        Number(current?.topic_id) === Number(topicId) &&
        Number(topicId) > 0
    ) {
        return null;
    }
    return current;
}

/** 從路由參數或活動資料解析 24-hex 活動 ID，找不到時回傳 null。 */
export function extractArkEventId(eventData, routeParams) {
    const fromParams = normalizeObjectId(routeParams?.arkEventId);
    if (fromParams) {
        return fromParams;
    }
    const fromData =
        normalizeObjectId(eventData?.ark_event_id) ||
        normalizeObjectId(eventData?.arkEventId);
    if (fromData) {
        return fromData;
    }
    const feedId = eventData?._id;
    if (typeof feedId === 'string') {
        const match = feedId.trim().match(FEED_ID_PATTERN);
        if (match) {
            return match[1];
        }
    }
    return null;
}

/** 解析 Discourse 話題 external_id（`ark-event-<24hex>，兼容舊版冒號`），不符時回傳 null。 */
export function parseArkEventExternalId(externalId) {
    if (typeof externalId !== 'string') {
        return null;
    }
    const clubId = externalId.trim().match(/^ark-club-([0-9a-f-]{36})(?:-(?:[0-9a-f]{4}|[0-9a-f]{8}))?$/i)?.[1];
    if (isClubEventId(clubId)) {
        return clubId.toLowerCase();
    }
    const match = externalId.trim().match(EXTERNAL_ID_PATTERN);
    return match ? match[1] : null;
}

/**
 * 讀取活動詳情及討論關聯；404／斷網時回傳 null，
 * 讓活動詳情頁在沒有討論服務時仍然可讀。
 */
export async function fetchUmEventMeta({arkEventId, itemId} = {}) {
    const normalizedArkEventId = normalizeDiscussionId(arkEventId);
    const normalizedItemId = Number(itemId);
    const hasItemId =
        Number.isInteger(normalizedItemId) && normalizedItemId > 0;
    if (!normalizedArkEventId && !hasItemId) {
        return null;
    }
    const url = normalizedArkEventId
        ? `${discussionBase(normalizedArkEventId)}/`
        : `${UM_EVENTS_API_BASE}/by-item/${encodeURIComponent(String(normalizedItemId))}/`;
    try {
        const response = await axios.get(url, {
            headers: {Accept: 'application/json'},
            timeout: REQUEST_TIMEOUT,
        });
        const data = response?.data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            return null;
        }
        return data;
    } catch {
        return null;
    }
}

const discussionError = (message, code, status) => {
    const error = new Error(message);
    error.code = code;
    if (status != null) {
        error.status = status;
    }
    return error;
};

/**
 * 為活動建立（或取回）Harbor 討論話題。
 * 成功時回傳後端原樣 discussion（含 topic_id）；取消 Composer 不會呼叫此函數，
 * 因此不會產生空話題。
 */
export async function ensureUmEventDiscussion({
    arkEventId,
    userApiKey,
    clientId,
} = {}) {
    const normalizedArkEventId = normalizeDiscussionId(arkEventId);
    if (!normalizedArkEventId) {
        throw discussionError('活動 ID 無效，無法建立討論。', 'INVALID_ARK_EVENT_ID');
    }
    const hasUserApiKey =
        typeof userApiKey === 'string' &&
        userApiKey.trim().length > 0;
    if (UM_EVENT_DISCUSSION_ENV_MISMATCH) {
        throw discussionError(
            '活動與 Harbor 環境不同，請切換至同一環境。',
            'DISCUSSION_CREATE_FAILED',
        );
    }
    if (!hasUserApiKey) {
        throw discussionError(
            '請先登入 Harbor，再發起活動討論。',
            'HARBOR_SIGN_IN_REQUIRED',
        );
    }
    const headers = {
        Accept: 'application/json',
        ...(hasUserApiKey ? {'User-Api-Key': userApiKey} : {}),
        ...(typeof clientId === 'string' && clientId.trim().length > 0
            ? {'User-Api-Client-Id': clientId}
            : {}),
    };
    let response;
    try {
        response = await axios.post(
            `${discussionBase(normalizedArkEventId)}/discussion/`,
            {},
            {
                headers,
                timeout: REQUEST_TIMEOUT,
            },
        );
    } catch (error) {
        const status = error?.response?.status;
        if (status === 401 || status === 403) {
            throw discussionError(
                'Harbor 登入已失效，請重新登入後再試。',
                'HARBOR_UNAUTHORIZED',
                status,
            );
        }
        if (status === 404) {
            throw discussionError(
                '搵唔到呢個校園活動，無法建立討論。',
                'EVENT_NOT_FOUND',
                status,
            );
        }
        const serverMessage =
            error?.response?.data?.error ||
            error?.response?.data?.message;
        throw discussionError(
            typeof serverMessage === 'string' && serverMessage.trim()
                ? serverMessage.trim()
                : '建立討論失敗，請稍後再試。',
            'DISCUSSION_CREATE_FAILED',
            status,
        );
    }
    const topicId = Number(response?.data?.discussion?.topic_id);
    if (!Number.isInteger(topicId) || topicId <= 0) {
        throw discussionError(
            '討論建立結果無效，請稍後再試。',
            'INVALID_DISCUSSION_RESULT',
        );
    }
    return response.data;
}

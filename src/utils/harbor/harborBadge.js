import { getLocalStorage, setLocalStorage } from '../storageKits';

const HARBOR_FORUM_BADGE_STORAGE_KEY = 'ARK_Harbor_Forum_Badge_State';
const HARBOR_FORUM_BADGE_STORAGE_VERSION = 3;
const HARBOR_FORUM_BADGE_MAX_COUNT = 100;
const HARBOR_FORUM_BADGE_MAX_ACCOUNTS = 3;

export const HARBOR_FORUM_BADGE_GUEST_SCOPE = '@guest';

let harborForumBadgeStorageQueue = Promise.resolve();

const normalizeUsername = username =>
    typeof username === 'string' ? username.trim().toLowerCase() : '';

const normalizeTimestamp = value => {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '';
};

const getLatestTimestamp = (...values) => {
    return values.reduce((latest, value) => {
        const normalized = normalizeTimestamp(value);
        if (!normalized) {
            return latest;
        }
        if (!latest || Date.parse(normalized) > Date.parse(latest)) {
            return normalized;
        }
        return latest;
    }, '');
};

const normalizeTopicIds = ids => Array.isArray(ids)
    ? [...new Set(ids.filter(id => Number.isInteger(id) && id > 0))]
        .slice(0, HARBOR_FORUM_BADGE_MAX_COUNT)
    : [];

const isSupportedStorageVersion = version =>
    version === HARBOR_FORUM_BADGE_STORAGE_VERSION ||
    version === 1 || version === 2;

export function formatHarborTabBadge(count) {
    const normalized = Math.max(0, Number(count) || 0);
    if (normalized <= 0) {
        return undefined;
    }
    return normalized > 99 ? '99+' : normalized;
}

export function calculateHarborUnreadTotal(inboxUnreadCount, chatUnreadCount) {
    return (
        Math.max(0, Number(inboxUnreadCount) || 0) +
        Math.max(0, Number(chatUnreadCount) || 0)
    );
}

export function calculateHarborMyTabBadgeTotal(
    inboxUnreadCount,
    chatUnreadCount,
    reviewCount,
) {
    return (
        calculateHarborUnreadTotal(inboxUnreadCount, chatUnreadCount) +
        Math.max(0, Number(reviewCount) || 0)
    );
}

export function createHarborForumBadgeState(username = '') {
    return {
        username,
        acknowledgedAt: '',
        topicIds: [],
        readTopicIds: [],
        loaded: false,
    };
}

export function updateHarborForumBadgeState(
    currentState,
    username,
    snapshot,
) {
    const isSameAccount = currentState.username === username;
    const baseState = isSameAccount
        ? currentState
        : createHarborForumBadgeState(username);
    const read = new Set(baseState.readTopicIds);
    return {
        ...baseState,
        acknowledgedAt: baseState.acknowledgedAt || normalizeTimestamp(snapshot?.latestAt),
        topicIds: baseState.acknowledgedAt
            ? normalizeTopicIds(snapshot?.topicIds).filter(id => !read.has(id))
            : [],
        loaded: true,
    };
}

// 從首頁或通知直達時，較早發出的角標請求仍可能帶回未讀狀態。
export function markHarborForumTopicRead(state, topicId) {
    if (state.readTopicIds.includes(topicId)) {
        return state;
    }
    return {
        ...state,
        topicIds: state.topicIds.filter(id => id !== topicId),
        readTopicIds: [topicId, ...state.readTopicIds].slice(0, HARBOR_FORUM_BADGE_MAX_COUNT),
    };
}

export function acknowledgeHarborForumBadgeState(state, items) {
    // 游標跟隨已載入的最新列表，避免另發請求把尚未顯示的新帖一併確認。
    const acknowledgedAt = getLatestTimestamp(
        state.acknowledgedAt,
        ...items.map(item => item.lastPostedAt || item.createdAt),
    );
    return {
        ...state,
        acknowledgedAt,
        topicIds: [],
        readTopicIds: [],
    };
}

export function getHarborForumBadgeCount(currentState, username) {
    if (currentState.username !== username || !currentState.loaded) {
        return 0;
    }
    return currentState.topicIds.length;
}

export async function loadHarborForumBadgeState(username) {
    const nextState = {
        ...createHarborForumBadgeState(username),
        loaded: true,
    };
    const normalizedUsername = normalizeUsername(username);
    if (!normalizedUsername) {
        return nextState;
    }

    const stored = await getLocalStorage(HARBOR_FORUM_BADGE_STORAGE_KEY);
    if (
        stored instanceof Error ||
        !isSupportedStorageVersion(stored?.version) ||
        !Array.isArray(stored.accounts)
    ) {
        return nextState;
    }

    const account = stored.accounts.find(
        item => normalizeUsername(item?.username) === normalizedUsername,
    );
    if (!account) {
        return nextState;
    }

    return {
        username,
        acknowledgedAt: normalizeTimestamp(account.acknowledgedAt),
        topicIds: normalizeTopicIds(account.topicIds),
        readTopicIds: normalizeTopicIds(account.readTopicIds),
        loaded: true,
    };
}

export function saveHarborForumBadgeState(state) {
    const normalizedUsername = normalizeUsername(state?.username);
    if (!normalizedUsername || !state?.loaded) {
        return Promise.resolve();
    }

    const account = {
        username: state.username,
        acknowledgedAt: normalizeTimestamp(state.acknowledgedAt),
        topicIds: state.topicIds,
        ...(normalizedUsername === HARBOR_FORUM_BADGE_GUEST_SCOPE
            ? {readTopicIds: state.readTopicIds}
            : {}),
        updatedAt: new Date().toISOString(),
    };

    harborForumBadgeStorageQueue = harborForumBadgeStorageQueue
        .catch(() => {})
        .then(async () => {
            const stored = await getLocalStorage(
                HARBOR_FORUM_BADGE_STORAGE_KEY,
            );
            if (stored instanceof Error) {
                throw stored;
            }
            const previousAccounts =
                isSupportedStorageVersion(stored?.version) &&
                Array.isArray(stored.accounts)
                    ? stored.accounts
                    : [];
            let accountCount = 0;
            const accounts = [
                account,
                ...previousAccounts.filter(
                    item =>
                        normalizeUsername(item?.username) !==
                        normalizedUsername,
                ),
            ].filter(item => {
                if (
                    normalizeUsername(item?.username) ===
                    HARBOR_FORUM_BADGE_GUEST_SCOPE
                ) {
                    return true;
                }
                accountCount += 1;
                return accountCount <= HARBOR_FORUM_BADGE_MAX_ACCOUNTS;
            });

            const result = await setLocalStorage(
                HARBOR_FORUM_BADGE_STORAGE_KEY,
                {
                    version: HARBOR_FORUM_BADGE_STORAGE_VERSION,
                    accounts,
                },
            );
            if (result instanceof Error) {
                throw result;
            }
        });

    return harborForumBadgeStorageQueue;
}

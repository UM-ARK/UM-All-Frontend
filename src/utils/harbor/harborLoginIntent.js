import {
    getLocalStorage,
    setLocalStorage,
} from '../storageKits';

import { ARK_HARBOR_LOCAL } from '../pathMap';

const HARBOR_LOGIN_INTENT_KEY = ARK_HARBOR_LOCAL ? 'harbor_login_intent_local' : 'harbor_login_intent';
// 與 Harbor auth pending 時間窗對齊：僅點擊登入後短時間內有效。
const HARBOR_LOGIN_INTENT_TTL = 5 * 60 * 1000;
// login intent params 只可含 eventId，不可含 invite token
const HARBOR_LOGIN_INTENT_ROUTES = new Set([
    'HarborAccountSettings',
    'HarborChatList',
    'HarborComposer',
    'HarborDrafts',
    'HarborReviewQueue',
    'HarborTopicDetail',
    'NotificationSettings',
    'Tabbar',
    'TeamScheduleDetail',
]);

function normalizeHarborLoginIntent(intent) {
    if (
        !intent ||
        typeof intent !== 'object' ||
        !HARBOR_LOGIN_INTENT_ROUTES.has(intent.routeName)
    ) {
        return null;
    }

    const createdAt = Number(intent.createdAt);
    if (
        !Number.isFinite(createdAt) ||
        Date.now() - createdAt > HARBOR_LOGIN_INTENT_TTL
    ) {
        return null;
    }

    return {
        routeName: intent.routeName,
        params:
            intent.params &&
            typeof intent.params === 'object' &&
            !Array.isArray(intent.params)
                ? intent.params
                : undefined,
        createdAt,
    };
}

export async function saveHarborLoginIntent(intent) {
    const nextIntent = normalizeHarborLoginIntent({
        ...intent,
        createdAt: Date.now(),
    });
    await setLocalStorage(HARBOR_LOGIN_INTENT_KEY, nextIntent);
    return nextIntent;
}

export async function loadHarborLoginIntent() {
    const storedIntent = await getLocalStorage(HARBOR_LOGIN_INTENT_KEY);
    const intent = normalizeHarborLoginIntent(storedIntent);
    if (!intent && storedIntent) {
        await clearHarborLoginIntent();
    }
    return intent;
}

export function clearHarborLoginIntent() {
    return setLocalStorage(HARBOR_LOGIN_INTENT_KEY, null);
}

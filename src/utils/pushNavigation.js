function positiveInteger(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^[1-9]\d*$/.test(value))) {
        return null;
    }
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function getNotificationResponseId(response) {
    const identifier = response?.notification?.request?.identifier;
    const actionIdentifier = response?.actionIdentifier;
    if (!identifier) {
        return null;
    }
    return `${identifier}:${actionIdentifier || 'default'}`;
}

export function getCampusPushNavigationTarget(data, body) {
    if (data?.source !== 'activity' || data.type !== 'campus_event' || typeof data.key !== 'string') {
        return null;
    }
    const key = data.key;
    if (/^um:[0-9a-f]{24}$/i.test(key)) {
        return {routeName: 'UMEventDetail', params: {arkEventId: key.slice(3)}, kind: 'um_event'};
    }
    if (key.startsWith('um_bulletin:')) {
        const id = positiveInteger(key.slice('um_bulletin:'.length));
        return id ? {
            routeName: 'BulletinDetail',
            params: {bulletin: {
                id, url: `https://e-bulletin.um.edu.mo/notice/${id}/`,
                ...(typeof body === 'string' && body.trim() ? {titleZh: body.trim()} : {}),
            }},
            kind: 'um_bulletin',
        } : null;
    }
    if (key.startsWith('harbor:')) {
        const topicId = positiveInteger(key.slice(7));
        return topicId ? {routeName: 'HarborTopicDetail', params: {topicId}, kind: 'campus_topic'} : null;
    }
    if (key.startsWith('ark:')) {
        const eventId = key.slice(4);
        if (/^[a-zA-Z0-9_-][a-zA-Z0-9_:-]{0,127}$/.test(eventId)) {
            return {routeName: 'EventDetail', params: {eventId}, kind: 'ark_event'};
        }
    }
    return null;
}

export function getHarborPushNavigationTarget(data, {sessionGeneration, receivedAt} = {}) {
    const target = resolveHarborPushTarget(data);
    if (!target?.params || sessionGeneration == null) {
        return target;
    }
    const userId = positiveInteger(data.harborUserId);
    if (!userId) {
        return {routeName: 'HarborInbox', params: undefined};
    }
    const date = Number(receivedAt);
    return {
        ...target,
        params: {
            ...target.params,
            harborPush: {
                ...target.params,
                kind: target.kind,
                userId,
                sessionGeneration,
                notificationType: positiveInteger(data.notificationType),
                receivedAt: date > 0 ? (date < 1e12 ? date * 1000 : date) : null,
            },
        },
    };
}

function resolveHarborPushTarget(data) {
    if (!data || data.source !== 'harbor') {
        return null;
    }

    if (data.type === 'harbor_topic') {
        const topicId = positiveInteger(data.topicId);
        const postNumber = positiveInteger(data.postNumber);
        if (topicId) {
            return {
                routeName: 'HarborTopicDetail',
                params: {
                    topicId,
                    ...(postNumber ? {postNumber} : {}),
                },
                kind: 'topic',
            };
        }
    }

    if (data.type === 'harbor_review') {
        const reviewableId = positiveInteger(data.reviewableId);
        if (reviewableId) {
            return {routeName: 'HarborReviewDetail', params: {reviewableId}, kind: 'review'};
        }
    }
    if (data.type === 'harbor_chat') {
        const channelId = positiveInteger(data.channelId);
        const messageId = positiveInteger(data.messageId);
        if (channelId && messageId) {
            return {routeName: 'HarborChatChannel', params: {channelId, messageId}, kind: 'chat'};
        }
    }

    return {
        routeName: 'HarborInbox',
        params: undefined,
        kind: data.type === 'harbor_chat' ? 'chat_fallback' : 'inbox',
    };
}

import {fetchHarborNotificationPage, markHarborNotificationRead} from './harborApi';
import {invalidateHarborInboxFirstPages} from './harborInboxQueries';

function matchesPush(item, push) {
    if (item.isRead || !/^[1-9]\d*$/.test(item.id) || !Number.isSafeInteger(Number(item.id))) {
        return false;
    }
    if (push.receivedAt && Date.parse(item.createdAt) > push.receivedAt) {
        return false;
    }
    if (push.kind === 'review') {
        return item.type === 1010 && Number(item.data?.reviewable_id) === push.reviewableId;
    }
    if (!push.notificationType || item.type !== push.notificationType) {
        return false;
    }
    if (push.kind === 'topic') {
        return push.postNumber > 0 && item.topicId === push.topicId && item.postNumber === push.postNumber;
    }
    return push.kind === 'chat' && item.typeName?.startsWith('chat_') &&
        Number(item.data?.chat_channel_id || item.data?.channel_id) === push.channelId &&
        Number(item.data?.chat_message_id || item.data?.message_id) === push.messageId;
}

// 推送只有目標編號。只可用收件匣內唯一對應的通知 ID，不能拿案件或訊息 ID 當通知 ID。
export async function syncHarborPushRead(push, {username, isCurrent, refreshInboxUnreadCount}) {
    if (!isCurrent()) {
        return;
    }
    try {
        const page = await fetchHarborNotificationPage({filter: 'unread', enrichReactions: false});
        const matching = page.items.filter(item => matchesPush(item, push));
        if (isCurrent() && matching.length === 1 && !page.hasMore) {
            await markHarborNotificationRead(matching[0].id);
        }
    } finally {
        // 詳情 API 亦可能已將通知標為已讀，以伺服器為準，避免重複扣減。
        if (isCurrent()) {
            invalidateHarborInboxFirstPages(username);
            await refreshInboxUnreadCount();
        }
    }
}

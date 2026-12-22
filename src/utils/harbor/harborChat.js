import {ARK_HARBOR, ARK_HARBOR_AVATAR_TEMPLATE} from '../pathMap';
import {
    getHarborHtmlAttribute,
    replaceHarborEmojiShortcodes,
} from './harborHtml';
import {getHarborRateLimitDelayMs} from './harborRateLimit';

const decodeHtmlEntities = value =>
    String(value || '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&#39;/gi, "'")
        .replace(/&quot;/gi, '"');

const collapseHarborChatOneboxes = html =>
    String(html || '').replace(
        /<aside\b[^>]*>[\s\S]*?<\/aside>/gi,
        block => {
            const openingTag = block.match(/^<aside\b[^>]*>/i)?.[0] || '';
            const className = getHarborHtmlAttribute(openingTag, 'class');
            if (!className.toLowerCase().split(/\s+/).includes('onebox')) {
                return block;
            }
            const sourceUrl = getHarborHtmlAttribute(
                openingTag,
                'data-onebox-src',
            );
            const anchorTag = block.match(/<a\b[^>]*>/i)?.[0] || '';
            const href = getHarborHtmlAttribute(anchorTag, 'href');
            const url = sourceUrl || href;
            return url ? `\n${url}\n` : block;
        },
    );

export const getHarborChatPlainText = value =>
    replaceHarborEmojiShortcodes(
        decodeHtmlEntities(
            collapseHarborChatOneboxes(value)
                .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, block => {
                    const openingTag = block.match(/^<a\b[^>]*>/i)?.[0] || '';
                    const href = getHarborHtmlAttribute(openingTag, 'href');
                    if (href.startsWith('https://umall.one/app/') || href.startsWith('one.umall://app/')) {
                        return `\n${href}\n`;
                    }
                    // Harbor 會將話題網址改成標題，保留網址才可從純文字氣泡跳回原帖。
                    if (href.startsWith('/t/') || href.startsWith(ARK_HARBOR + '/t/')) {
                        return href.startsWith('/') ? ARK_HARBOR + href : href;
                    }
                    return block;
                })
                .replace(/<img\b[^>]*>/gi, tag => {
                    const className = getHarborHtmlAttribute(tag, 'class');
                    if (!className.split(/\s+/).includes('emoji')) {
                        return '';
                    }
                    return (
                        getHarborHtmlAttribute(tag, 'alt') ||
                        getHarborHtmlAttribute(tag, 'title')
                    );
                })
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<\/p>/gi, '\n')
                .replace(/<[^>]*>/g, ''),
        ),
    )
        .replace(/\n{3,}/g, '\n\n')
        .trim();

// 伺服器有時只在原訊息保留分享標題，其餘訊息仍使用已渲染的文字。
const chatText = (message, preview = false) => {
    const raw = message?.message || '';
    const cooked = message?.cooked || '';
    const appUrl = /(?:https:\/\/umall\.one\/app\/|one\.umall:\/\/app\/)/;
    if (/\n(?:https:\/\/umall\.one\/app\/|one\.umall:\/\/app\/)/.test(raw)) {
        return replaceHarborEmojiShortcodes(raw.trim().replace(/\r\n/g, '\n'));
    }
    if (preview && !appUrl.test(cooked || raw) && !(cooked || raw).includes('/t/') && message?.excerpt) {
        return getHarborChatPlainText(message.excerpt);
    }
    return getHarborChatPlainText(cooked || raw || message?.excerpt);
};

const getTrackingForChannel = (tracking, channelId) => {
    const source = tracking?.channel_tracking || tracking || {};
    return source[channelId] || source[String(channelId)] || {};
};

const normalizeChatUser = user => {
    const avatarTemplate = user?.avatar_template || user?.avatarTemplate || '';
    return {
        id: Number(user?.id) || null,
        username: user?.username || '',
        displayName: user?.name || user?.username || '',
        avatarUrl: avatarTemplate
            ? ARK_HARBOR_AVATAR_TEMPLATE(avatarTemplate)
            : '',
        canChat: user?.can_chat !== false && user?.has_chat_enabled !== false,
    };
};

const hasOwnChatFlag = (value, key) =>
    value != null &&
    typeof value === 'object' &&
    Object.prototype.hasOwnProperty.call(value, key);

// current_user 只回傳已授予的權限，自己的 profile 則有布林值及個人開關。
export const getHarborSessionChatCapability = (currentUser, profile) => {
    if (!currentUser || typeof currentUser !== 'object') {
        return {};
    }
    const capability = {};
    const options = profile?.user_option;
    const allowed = currentUser.can_chat ?? profile?.can_chat;
    const enabled = currentUser.has_chat_enabled ?? options?.chat_enabled;
    if (typeof allowed === 'boolean') {
        capability.canChat = allowed && enabled === true;
        if (allowed && enabled !== true) {
            capability.chatDisabled = true;
        }
    } else if (currentUser.trust_level != null && currentUser.id != null) {
        // 完整 session 沒有 can_chat 即未獲授權，簡略帳號資料則交由 API 判斷。
        capability.canChat = false;
    }
    if (hasOwnChatFlag(currentUser, 'can_direct_message') || capability.canChat) {
        capability.canDirectMessage =
            currentUser.can_direct_message === true ||
            currentUser.admin === true || currentUser.moderator === true;
    }
    if (typeof options?.allow_private_messages === 'boolean') {
        capability.allowPrivateMessages = options.allow_private_messages;
    }
    return capability;
};

const getHarborApiErrorText = error => {
    const data = error?.response?.data;
    const errors = data?.errors;
    const parts = [];
    if (Array.isArray(errors)) {
        parts.push(...errors.filter(Boolean));
    } else if (typeof errors === 'string' && errors) {
        parts.push(errors);
    }
    if (data?.error) {
        parts.push(data.error);
    }
    if (data?.message) {
        parts.push(data.message);
    }
    if (data?.error_type) {
        parts.push(data.error_type);
    }
    return parts.join(' ');
};

// 發起對話與讀取、回覆已有對話是兩種權限。群組只用來解釋原因。
export const getHarborChatAccessReason = (user, start = false) => {
    if (user?.canChat === false) {
        if (user.chatDisabled) {
            return 'disabled';
        }
        return user.isUMer || user.trustLevel >= 1 || user.isAdmin || user.isModerator
            ? 'self'
            : 'eligibility';
    }
    if (start) {
        if (user?.canDirectMessage === false && !user.isAdmin && !user.isModerator) {
            return 'direct';
        }
        if (user?.allowPrivateMessages === false) {
            return 'privacy';
        }
    }
    return null;
};

const HARBOR_CHAT_SELF_ERROR_PATTERN =
    /you cannot send (direct )?messages|you are not permitted|not allowed to create this direct message|invalid_access|[你您](目前)?(無法|无法)(發送|发送|傳送)|沒有權限|無權|无权/i;

const HARBOR_CHAT_PEER_ERROR_PATTERN =
    /not accepting messages|is not accepting|deactivated chat|has chat disabled|not using chat|不接受|不接收|[沒没]有使用聊天|已停用.*chat|未開啟 chat/i;

export const getHarborChatFailureReason = error => {
    if (!error) {
        return null;
    }
    const text = getHarborApiErrorText(error);
    const status = error?.response?.status;
    if (status === 401 || error.response?.data?.error_type === 'not_logged_in' ||
        error.code === 'INVALID_HARBOR_SESSION') {
        return 'login';
    }
    if (status === 429) {
        return 'rate';
    }
    if (status >= 500) {
        return 'server';
    }
    if (error.code === 'ERR_NETWORK') {
        return 'network';
    }
    if (/chosen to prevent users from|阻止(使用者|用户)向/i.test(text)) {
        return 'privacy';
    }
    if (/you are (ignoring|muting)|chosen to prevent .* from|正在忽略|免打擾|免打扰|阻止.+向[你您]/i.test(text)) {
        return 'restricted';
    }
    if (HARBOR_CHAT_PEER_ERROR_PATTERN.test(text)) {
        return 'peer';
    }
    if (status === 403 || HARBOR_CHAT_SELF_ERROR_PATTERN.test(text)) {
        return 'self';
    }
    return 'generic';
};

export const getHarborChatStartFailureReason = (error, sessionUser) =>
    getHarborChatFailureReason(error) || getHarborChatAccessReason(sessionUser, true);

const CHAT_NOTICE = {
    eligibility: 'UMer 或 LV 1 以上的會員可使用私聊。達到 LV 1 需瀏覽 5 個話題、閱讀 30 則帖子，累計閱讀至少 10 分鐘，帳號亦須已註冊 10 分鐘。',
    disabled: '請到 Harbor 網頁版的「偏好設定」重新開啟聊天，再回來更新權限。',
    direct: '你暫時不能發起新對話，仍可查看已有對話。',
    privacy: '請先在「私聊設定」允許其他使用者向你發送私人訊息。',
    restricted: '你的設定限制了與這位用戶的互動。請到 Harbor 網頁版檢查忽略、靜音及私聊設定。',
    peer: '對方目前無法接收新訊息，請稍後再試。',
    self: '請確認你是 UMer 或已達 LV 1，若仍無法使用私聊，請聯絡版主。',
    login: 'Harbor 登入已失效，請重新登入。',
    server: 'Harbor 服務暫時無法使用，請稍後再試。',
    network: '無法連接 Harbor，請檢查網絡後再試。',
    channel: '你目前無法存取這段對話，請返回私聊列表重新整理。',
};

export const getHarborChatNotice = (t, reason, error) => {
    if (reason === 'rate') {
        return t('操作太頻繁，請在 {{count}} 秒後再試。', {
            ns: 'harbor',
            count: Math.ceil(getHarborRateLimitDelayMs(error) / 1000),
        });
    }
    return CHAT_NOTICE[reason] ? t(CHAT_NOTICE[reason], {ns: 'harbor'}) : '';
};

export const getHarborChannelErrorNotice = (t, error) => {
    const reason = getHarborChatFailureReason(error);
    return getHarborChatNotice(
        t,
        reason === 'self' || error?.response?.status === 404 ? 'channel' : reason,
        error,
    );
};

export const normalizeHarborChatChannel = (channel, tracking = {}) => {
    const id = Number(channel?.id);
    if (
        !Number.isInteger(id) ||
        id <= 0 ||
        channel?.chatable_type !== 'DirectMessage'
    ) {
        return null;
    }
    const users = (channel?.chatable?.users || []).map(normalizeChatUser);
    const channelTracking = getTrackingForChannel(tracking, id);
    const lastMessage = channel?.last_message || {};
    const unreadCount = Math.max(
        0,
        Number(
            channelTracking.unread_count ??
            channelTracking.unreadCount ??
            0,
        ) || 0,
    );

    return {
        id,
        title:
            channel?.unicode_title ||
            channel?.title ||
            users.map(user => user.displayName).filter(Boolean).join('、') ||
            'Chat',
        isGroup: Boolean(channel?.chatable?.group || users.length > 1),
        users,
        avatarUrl: users.length === 1 ? users[0].avatarUrl : '',
        lastMessageUsername: lastMessage.user?.username || '',
        lastMessage: lastMessage.id ? chatText(lastMessage, true) : '',
        lastMessageAt: lastMessage.id ? lastMessage.created_at || '' : '',
        lastMessageId: Number(lastMessage.id) || null,
        unreadCount,
        mentionCount: Math.max(
            0,
            Number(
                channelTracking.mention_count ??
                channelTracking.mentionCount ??
                0,
            ) || 0,
        ),
    };
};

export const getHarborChatReadSnapshot = (channels, channelId, messageId) => {
    const channel = channels.find(item => item.id === channelId);
    if (!channel?.lastMessageId || !Number.isSafeInteger(messageId) || messageId < channel.lastMessageId) {
        return null;
    }
    const items = channel.unreadCount || channel.mentionCount
        ? channels.map(item => item === channel ? {...item, unreadCount: 0, mentionCount: 0} : item)
        : channels;
    return {items, unreadCount: items.reduce((total, item) => total + item.unreadCount, 0)};
};

export const normalizeHarborDirectMessageChannels = data => {
    const channels = Array.isArray(data?.direct_message_channels)
        ? data.direct_message_channels
        : [];
    const items = channels
        .map(channel => normalizeHarborChatChannel(channel, data?.tracking))
        .filter(Boolean);

    return {
        items,
        unreadCount: items.reduce(
            (total, channel) => total + channel.unreadCount,
            0,
        ),
    };
};

export const normalizeHarborChatMessage = message => {
    const id = Number(message?.id);
    if (!Number.isInteger(id) || id <= 0) {
        return null;
    }
    const user = normalizeChatUser(message?.user || {});
    return {
        id,
        channelId: Number(message?.chat_channel_id) || null,
        content: chatText(message),
        createdAt: message?.created_at || '',
        deleted: Boolean(message?.deleted_at),
        edited: Boolean(message?.edited),
        user,
    };
};

export const normalizeHarborChatMessages = data => ({
    items: (data?.messages || [])
        .map(normalizeHarborChatMessage)
        .filter(Boolean),
    canLoadMorePast: Boolean(data?.meta?.can_load_more_past),
    canLoadMoreFuture: Boolean(data?.meta?.can_load_more_future),
});

export const mergeHarborChatMessages = (...collections) => {
    const messages = new Map();
    collections.flat().filter(Boolean).forEach(message => {
        messages.set(message.id, message);
    });
    return [...messages.values()].sort((left, right) => {
        const timeDifference =
            (Date.parse(left.createdAt) || 0) -
            (Date.parse(right.createdAt) || 0);
        return timeDifference || left.id - right.id;
    });
};

export const formatHarborChatListTime = (
    value,
    language = 'tc',
    now = new Date(),
) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    const isEnglish = String(language).toLowerCase().startsWith('en');
    const pad = number => String(number).padStart(2, '0');
    const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    const startOfToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
    );
    const startOfDate = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
    );
    const dayDifference = Math.round(
        (startOfToday.getTime() - startOfDate.getTime()) / 86400000,
    );
    if (dayDifference === 0) {
        return time;
    }
    if (dayDifference === 1) {
        return isEnglish ? `Yesterday ${time}` : `昨日 ${time}`;
    }
    if (date.getFullYear() === now.getFullYear()) {
        return isEnglish
            ? `${date.getMonth() + 1}/${date.getDate()}`
            : `${date.getMonth() + 1}月${date.getDate()}日`;
    }
    return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
};

import {
    ARK_APP_LINK,
    ARK_WIKI,
} from './pathMap';
import {shareExcerpt, shareTitle} from './shareText';

const getShareContentType = (payload, url, teamInviteSource) => {
    const explicitContentType = typeof payload.contentType === 'string'
        ? payload.contentType.trim()
        : '';
    if (explicitContentType) {
        return explicitContentType;
    }
    if (teamInviteSource) {
        return 'team_schedule_invite';
    }
    if (url.startsWith(ARK_WIKI)) {
        return 'wiki';
    }
    if (url.startsWith(`${ARK_APP_LINK}/um/event/`)) {
        return 'um_event';
    }
    if (url.startsWith(`${ARK_APP_LINK}/um/news/`)) {
        return 'um_news';
    }
    if (url.startsWith(`${ARK_APP_LINK}/um/bulletin/`)) {
        return 'um_bulletin';
    }
    if (url.startsWith(`${ARK_APP_LINK}/harbor/topic/`) && /[?&]isWiki=1(?:&|$)/.test(url)) {
        return 'wiki';
    }
    if (
        url.startsWith(`${ARK_APP_LINK}/harbor/topic/`) ||
        /\/harbor\/topic\/[^/]+/.test(url) ||
        /\/t\/topic\/[^/]+/.test(url)
    ) {
        return 'harbor_topic';
    }
    if (url.startsWith(`${ARK_APP_LINK}/club/`)) {
        return 'club';
    }
    if (url.startsWith(`${ARK_APP_LINK}/event/`)) {
        return 'event';
    }
    if (url.startsWith(`${ARK_APP_LINK}/course/`)) {
        return 'course';
    }
    return 'other';
};

export function normalizeAppSharePayload(payload) {
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    const title = shareTitle(payload.title);
    const summary = shareExcerpt(payload.summary, title);
    const url = String(payload.url || '').trim();
    const message = String(payload.message || '').trim();
    if (!url && !message) {
        return null;
    }
    const teamInviteSource = payload.teamInviteSource === 'management_sheet' ||
        payload.teamInviteSource === 'detail_header'
        ? payload.teamInviteSource
        : '';
    const contentType = getShareContentType(payload, url, teamInviteSource);
    const originalUrl = typeof payload.originalUrl === 'string' ? payload.originalUrl.trim() : '';
    const explicitSource = typeof payload.source === 'string'
        ? payload.source.trim()
        : '';
    const source = explicitSource || contentType;
    const baseMessage = message || [title, summary].filter(Boolean).join('\n');
    const shareMessage =
        url && !baseMessage.includes(url)
            ? [baseMessage, url].filter(Boolean).join('\n')
            : baseMessage;
    return {
        title,
        ...(summary ? {summary} : {}),
        url,
        ...(originalUrl && originalUrl !== url && contentType.startsWith('um_') &&
            /^https?:\/\/(?:[\w-]+\.)*um\.edu\.mo(?:\/|$)/i.test(originalUrl)
            ? {originalUrl} : {}),
        message: shareMessage,
        contentType,
        source,
        ...(teamInviteSource
            ? {teamInviteSource}
            : {}),
    };
}

export function getRecentAppShareChannels(channels, limit = 8) {
    if (!Array.isArray(channels)) {
        return [];
    }
    return channels
        .filter(channel => channel?.id && !channel.isGroup)
        .map((channel, index) => ({channel, index}))
        .sort((left, right) => {
            const timeDifference =
                (Date.parse(right.channel.lastMessageAt) || 0) -
                (Date.parse(left.channel.lastMessageAt) || 0);
            return timeDifference || left.index - right.index;
        })
        .slice(0, limit)
        .map(entry => entry.channel);
}

export function getHarborAppShareMessage(payload, comment = '') {
    if (!payload?.url) {
        return '';
    }
    // 用可讀的前綴區分摘要及使用者留言，舊訊息的「標題 + 網址」仍可解析。
    const body = payload.title && payload.summary
        ? [payload.title, '↳ ' + payload.summary, payload.url].join('\n')
        : String(payload.message || payload.url).trim();
    return [body, comment.trim()].filter(Boolean).join('\n');
}

export function getSystemAppSharePayload(payload, platform) {
    if (!payload) {
        return null;
    }
    // 部分 iOS 接收端只取一個分享項目，標題、摘要和網址須放在同一段文字。
    if (platform === 'ios') {
        return {message: payload.message};
    }
    return {
        message: payload.message,
        ...(payload.title ? {title: payload.title} : {}),
    };
}

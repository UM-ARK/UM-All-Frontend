import moment from 'moment-timezone';
import { scale } from 'react-native-size-matters';

import {
    getHarborWikiIndexTopicId,
    isHarborEncyclopediaFirstPost,
    isHarborEncyclopediaTopic,
} from '../../../../utils/harbor/harborWiki';
import { getBubblePostText, getBubbleQuoteTarget } from './harborBubbleQuotes';
import { getLikeAction, getNestedReplyCount, isOwnHarborPost } from './harborTopicModels';

// 首帖尚未載入時，只為已知的一般分類顯示氣泡骨架。
export const showBubbleSkeleton = topic => Boolean(
    topic?.id &&
    (topic.category?.slug || topic.category_slug) &&
    !topic.wiki &&
    !isHarborEncyclopediaTopic(topic) &&
    Number(getHarborWikiIndexTopicId(topic.category)) !== Number(topic.id),
);

export const usesHarborBubbles = topic => {
    const first = topic?.post_stream?.posts?.find(post => Number(post?.post_number) === 1);
    return Boolean(
        first &&
        !first.wiki &&
        Number(getHarborWikiIndexTopicId(topic.category)) !== Number(topic.id) &&
        !isHarborEncyclopediaTopic(topic) &&
        !isHarborEncyclopediaFirstPost(first, topic),
    );
};

export const bubbleReplyParams = post => ({
    postNumber: Number(post.post_number),
    username: post.username || post.display_username || post.name || '',
    // 只供回覆欄預覽，毋須把整篇長文帶到編輯頁。
    preview: getBubblePostText(post).slice(0, 200).replace(/\s+/g, ' '),
});

export const bubbleLikeCount = post => Number(
    getLikeAction(post)?.count ??
    post?.like_count ??
    post?.reactions?.find(reaction => reaction.id === 'heart')?.count ??
    0,
);

export const bubbleLikeDisabled = post => {
    const like = getLikeAction(post);
    return like?.acted ? !like.can_undo : !like?.can_act;
};

// 每樓獨立顯示，仍由首則留言控制整串回覆的展開與收起。
export const buildBubbleRows = (posts, topicId, username) => {
    const byNumber = new Map(posts.map(post => [Number(post.post_number), post]));
    const rows = [];
    let root;
    let lastDay;
    posts.forEach((post, index) => {
        const nested = Number(post.__harborNestedDepth) > 0;
        const continues = Number(posts[index + 1]?.__harborNestedDepth) > 0;
        const parent = byNumber.get(Number(getBubbleQuoteTarget(post, topicId)));
        const row = {
            nested,
            continues,
            own: isOwnHarborPost(post, username),
            parent,
            quotingSelf: isOwnHarborPost(parent || post.reply_to_user, username),
        };
        const time = post.created_at ? moment.tz(post.created_at, 'Asia/Macau') : null;
        const day = time?.isValid() ? time.format('YYYY/MM/DD') : '';
        if (!nested) {
            row.date = day !== lastDay ? day : '';
            if (Number(post.post_number) !== 1) {
                lastDay = day;
            }
            root = row;
            if (!continues && post.__harborNestedReplyCount > 0) {
                row.toggle = post;
            }
        } else if (!continues && root && post.__harborNestedTogglePost) {
            const toggle = post.__harborNestedTogglePost;
            const count = Math.max(getNestedReplyCount(toggle), toggle.__harborNestedVisibleReplyCount);
            root.toggle = { ...toggle, __harborNestedReplyCount: count };
            if (toggle.__harborNestedVisibleReplyCount < count) {
                row.more = root.toggle;
            }
        }
        row.time = day ? time.format(nested && day !== lastDay ? 'MM/DD HH:mm' : 'HH:mm') : '';
        rows.push(row);
    });
    return rows;
};

export const bubbleGutter = scale(7);
export const bubbleAvatar = scale(28);
export const bubbleAvatarGap = scale(6);
export const bubblePadding = scale(9);
export const bubbleIndent = bubbleGutter + bubbleAvatar + bubbleAvatarGap;
export const bubbleOppositeGap = scale(38);
export const bubbleChildAvatar = scale(22);
export const bubbleChildIndent = bubbleIndent + bubbleChildAvatar + bubbleAvatarGap;
export const bubbleChildGap = scale(22);

export const bubbleBodyWidth = (width, { nested, own }) => {
    const left = nested ? bubbleChildIndent : own ? bubbleOppositeGap : bubbleIndent;
    const right = own ? bubbleGutter : nested ? bubbleChildGap : bubbleOppositeGap;
    return width - left - right - 2 * bubblePadding;
};

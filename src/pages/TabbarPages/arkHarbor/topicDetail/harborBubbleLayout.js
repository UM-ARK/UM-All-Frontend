import { scale } from 'react-native-size-matters';

import {
    getHarborWikiIndexTopicId,
    isHarborEncyclopediaTopic,
} from '../../../../utils/harbor/harborWiki';

// 首帖尚未載入時，只為已知的一般分類顯示氣泡骨架。
export const showBubbleSkeleton = topic => Boolean(
    topic?.id &&
    (topic.category?.slug || topic.category_slug) &&
    !topic.wiki &&
    !isHarborEncyclopediaTopic(topic) &&
    Number(getHarborWikiIndexTopicId(topic.category)) !== Number(topic.id),
);

export const bubbleGutter = scale(10);
export const bubbleAvatar = scale(29);
export const bubbleAvatarGap = scale(6);
export const bubblePadding = scale(10);
export const bubbleChildAvatar = scale(20);

import { useCallback } from 'react';
import { Platform } from 'react-native';

import { useProgrammeLevel } from '../contexts/ProgrammeLevelContext';
import { openLocalCourse } from '../pages/TabbarPages/course/utils/courseInfoMenu';
import { parseArkAppLink } from '../utils/appLinks';
import { openLink } from '../utils/browser';
import { logToFirebase } from '../utils/firebaseAnalytics';
import { getHarborCourseLinkParams } from '../utils/harbor/harborCourseMentions';
import { parseHarborUrl } from '../utils/harbor/harborNavigation';
import { ARK_HARBOR } from '../utils/pathMap';

const getHarborTarget = url => {
    const target = parseHarborUrl(url, ARK_HARBOR);
    switch (target?.type) {
        case 'topic':
            return {
                routeName: 'HarborTopicDetail',
                params: {
                    topicId: target.topicId,
                    ...(target.postNumber ? { postNumber: target.postNumber } : {}),
                },
            };
        case 'category':
            return {
                routeName: 'HarborCategoryTopics',
                params: { categoryId: target.categoryId, categorySlug: target.categorySlug },
            };
        case 'tag':
            return { routeName: 'HarborTagTopics', params: { tag: target.tag } };
        case 'search':
            return { routeName: 'HarborSearch', params: { query: target.query } };
        case 'user':
            return { routeName: 'HarborProfile', params: { username: target.username, mode: 'preview' } };
        default:
            return null;
    }
};

// 只處理已掛載的原生頁面，外鏈由呼叫端保留原有開啟方式。
export const useOpenAppLink = navigation => {
    const { programmeLevel } = useProgrammeLevel();
    return useCallback(link => {
        if (!navigation) {
            return false;
        }
        // 聊天卡片已先解析過分享網址。
        const target = typeof link === 'string'
            ? parseArkAppLink(link) || getHarborTarget(link)
            : link;
        if (!target) {
            return false;
        }
        if (target.type === 'course') {
            return openLocalCourse({
                navigation,
                params: getHarborCourseLinkParams(target.params, programmeLevel),
            });
        }
        if (Platform.OS === 'web' && !['club', 'event'].includes(target.type)) {
            return false;
        }
        navigation.navigate(target.routeName, target.params);
        return true;
    }, [navigation, programmeLevel]);
};

export const useOpenHarborContentLink = navigation => {
    const openAppLink = useOpenAppLink(navigation);
    return useCallback(url => {
        if (!openAppLink(url)) {
            logToFirebase('funcUse', { funcName: 'harbor_content_link' });
            openLink({ URL: url, mode: 'fullScreen' });
        }
    }, [openAppLink]);
};

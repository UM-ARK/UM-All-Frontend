import { createTabNativeStack } from '../../../navigation/createTabNativeStack';

/**
 * 抽屜只包住首頁，詳情頁的側滑手勢完全交由 Native Stack 處理。
 */
export const createHarborNativeStack = HomeComponent =>
    createTabNativeStack({
        tab: 'ForumTabbar',
        HomeComponent,
        getHomeOptions: ({ isExpanded }) => ({
            headerShown: !isExpanded,
        }),
    });

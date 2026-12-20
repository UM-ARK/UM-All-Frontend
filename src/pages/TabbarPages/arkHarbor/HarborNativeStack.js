import React, { useLayoutEffect } from 'react';

import { useAppReducedMotion } from '../../../contexts/ReducedMotionContext';
import { createTabNativeStack } from '../../../navigation/createTabNativeStack';
import { renderHarborTopicScreens } from '../../../navigation/harborTopicScreens';

// 只跟隨論壇棧的深度，開啟外層頁面或取消側滑返回時不會誤顯示底欄。
const HarborStackLayout = ({ children, drawer, atHome }) => {
    const reducedMotion = useAppReducedMotion();
    const tabs = drawer.getParent();

    useLayoutEffect(() => {
        drawer.setOptions({ swipeEnabled: atHome });
        tabs.setOptions({
            tabBarStyle: { backgroundColor: 'transparent', display: atHome ? 'flex' : 'none' },
            tabBarVisibilityAnimationEnabled: !reducedMotion,
        });
    }, [atHome, drawer, reducedMotion, tabs]);

    return children;
};

/**
 * 論壇內開帖沿用首頁的 UINavigationBar；其他分頁及外部連結仍可從 Root Stack 開帖。
 */
export const createHarborNativeStack = HomeComponent =>
    createTabNativeStack({
        homeRouteName: 'HarborFeedHome',
        HomeComponent,
        renderScreens: renderHarborTopicScreens,
        layout: ({ children, navigation, state }) => (
            <HarborStackLayout drawer={navigation.getParent()} atHome={state.index === 0}>
                {children}
            </HarborStackLayout>
        ),
        getHomeOptions: ({ isExpanded }) => ({
            headerShown: !isExpanded,
        }),
    });

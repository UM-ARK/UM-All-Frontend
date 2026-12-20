import React from 'react';
import { Platform } from 'react-native';
import { getI18n } from 'react-i18next';

import { isLiquidGlassSupported } from '../utils/glassEffect';
import HarborTopicDetail from '../pages/TabbarPages/arkHarbor/HarborTopicDetail';
import HarborComposerPage from '../pages/TabbarPages/arkHarbor/HarborComposerPage';
import { harborTopicMoreItems } from '../pages/TabbarPages/arkHarbor/components/HarborHeaderAction';
import { HarborBubbleTitle } from '../pages/TabbarPages/arkHarbor/topicDetail/useHarborBubbleReading';

export const harborBubbleListOptions = {
    headerTransparent: true,
    headerShadowVisible: false,
    headerBlurEffect: null,
    headerStyle: { backgroundColor: 'transparent' },
};

// UIKit 開始轉場時已需要目的頁的按鈕，不能等首帖請求完成才建立。
const getInitialTopicOptions = ({ route }) => {
    const params = route.params;
    if (params?.focusWikiSection) {
        return {};
    }
    if (!isLiquidGlassSupported) {
        // 氣泡帖已自行預留頂部空間，避免開頁後才切換透明導覽列，令壁紙高度改變。
        return (Platform.OS === 'ios' || Platform.OS === 'android') && (params?.bubbleSkeleton || params?.fromUmEvent === true)
            ? harborBubbleListOptions
            : {};
    }
    if (!params?.bubbleSkeleton || !params.topicTitle) {
        return {};
    }
    return {
        headerTitle: () => (
            <HarborBubbleTitle title={params.topicTitle} count={params.initialReplyCount} />
        ),
        unstable_headerRightItems: harborTopicMoreItems(getI18n().t('harbor:更多')),
    };
};

// 詳情和編輯器須在同一個 Stack，送出後才能 popTo 原來的帖子。
export const renderHarborTopicScreens = Stack => (
    <>
        <Stack.Screen
            name="HarborTopicDetail"
            component={HarborTopicDetail}
            options={getInitialTopicOptions}
        />
        <Stack.Screen
            name="HarborComposer"
            component={HarborComposerPage}
            options={({ route }) =>
                route.params?.mode === 'reply'
                    ? {
                        animation: 'fade',
                        contentStyle: {
                            backgroundColor: 'transparent',
                        },
                        gestureEnabled: false,
                        headerShown: false,
                        presentation: 'transparentModal',
                    }
                    : {
                        // 發佈／編輯話題使用一般堆疊頁，避免 iOS Modal 半屏上推
                        presentation: 'card',
                    }
            }
        />
    </>
);

import React from 'react';
import { Platform } from 'react-native';

import ImmersiveHeaderBackButton from '../components/ImmersiveHeaderBackButton';
import { SHARED_IMAGE_DURATION, withSharedImageBoundary } from '../components/SharedImageTransition';
import { getImmersiveHeroScreenOptions } from './nativeStackOptions';
import ClubDetail from '../pages/TabbarPages/info/club/ClubDetail';
import EventDetail from '../pages/TabbarPages/info/club/EventDetail';
import BulletinDetail from '../pages/TabbarPages/info/news/BulletinDetail';
import NewsDetail from '../pages/TabbarPages/info/news/NewsDetail';
import UMEventDetail from '../pages/TabbarPages/info/news/UMEventDetail';
import ArkEvents from '../pages/TabbarPages/info/ArkEvents';
import CampusFavorites from '../pages/TabbarPages/info/CampusFavorites';

const EventDetailScreen = withSharedImageBoundary(EventDetail);
const UMEventDetailScreen = withSharedImageBoundary(UMEventDetail);

const getImmersiveHeroRouteOptions = (navigation, theme, coverTransitionTag) => ({
    ...getImmersiveHeroScreenOptions({ theme }),
    ...(coverTransitionTag && Platform.OS !== 'ios' ? {
        animation: 'fade',
        animationDuration: SHARED_IMAGE_DURATION,
        animationMatchesGesture: true,
    } : {}),
    // iOS 沿用原生 Regular 液態玻璃返回鈕；僅 Android 用深色圓鈕兼顧深淺海報
    ...(Platform.OS === 'android'
        ? {
            headerLeft: () => (
                <ImmersiveHeaderBackButton navigation={navigation} />
            ),
        }
        : {}),
});

// 各分頁共用同一份詳情頁設定，保留活動和組織的沉浸式封面。
export const renderInfoScreens = (Stack, { theme, t }) => (
    <>
        <Stack.Screen name="ArkEvents" component={ArkEvents} options={{ headerTitle: t('ARK 活動') }} />
        <Stack.Screen name="CampusFavorites" component={CampusFavorites} options={{ headerTitle: t('校園收藏', { ns: 'common' }) }} />
        <Stack.Screen
            name="ClubDetail"
            component={ClubDetail}
            options={({ navigation }) =>
                getImmersiveHeroRouteOptions(navigation, theme)
            }
        />
        <Stack.Screen
            name="EventDetail"
            component={EventDetailScreen}
            options={({ navigation, route }) =>
                getImmersiveHeroRouteOptions(navigation, theme, !route.params?.fromHomeCard && route.params?.coverTransitionTag)
            }
        />
        <Stack.Screen
            name="BulletinDetail"
            component={BulletinDetail}
            options={{ headerTitle: t('公告') }}
        />
        <Stack.Screen
            name="NewsDetail"
            component={NewsDetail}
            options={{ headerTitle: t('澳大新聞') }}
        />
        <Stack.Screen
            name="UMEventDetail"
            component={UMEventDetailScreen}
            options={({ navigation, route }) =>
                getImmersiveHeroRouteOptions(navigation, theme, !route.params?.fromHomeCard && route.params?.coverTransitionTag)
            }
        />
    </>
);

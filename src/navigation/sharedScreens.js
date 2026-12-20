import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import { HeaderBackButton } from '@react-navigation/elements';

import ScalePressable from '../components/ScalePressable';
import { trigger } from '../utils/trigger';
import { renderInfoScreens } from './infoScreens';

import AllEvents from '../pages/TabbarPages/info/club/AllEvents';
import SearchScreen from '../pages/TabbarPages/info/home/search/SearchScreen';
import { renderHarborTopicScreens } from './harborTopicScreens';
import {
    HarborCategoryListPage,
    HarborTagListPage,
} from '../pages/TabbarPages/arkHarbor/HarborDirectoryPage';
import HarborSearchPage from '../pages/TabbarPages/arkHarbor/HarborSearchPage';
import HarborTopicListPage from '../pages/TabbarPages/arkHarbor/HarborTopicListPage';
import HarborDraftsPage from '../pages/TabbarPages/arkHarbor/HarborDraftsPage';
import HarborPendingPostDetailPage from '../pages/TabbarPages/arkHarbor/HarborPendingPostDetailPage';
import HarborPendingPostsPage from '../pages/TabbarPages/arkHarbor/HarborPendingPostsPage';
import HarborChatListPage from '../pages/TabbarPages/arkHarbor/HarborChatListPage';
import HarborChatChannelPage from '../pages/TabbarPages/arkHarbor/HarborChatChannelPage';
import HarborReviewQueuePage from '../pages/TabbarPages/arkHarbor/review/HarborReviewQueuePage';
import HarborAccountSettingsPage from '../pages/TabbarPages/my/pages/HarborAccountSettingsPage';
import HarborProfilePage from '../pages/TabbarPages/my/pages/HarborProfilePage';
import { PROFILE_FADE_DURATION } from '../pages/TabbarPages/my/components/HarborAvatarTransition';
import HarborActivityPage, { isBubbleActivity } from '../pages/TabbarPages/my/pages/HarborActivityPage';
import HarborBadgesPage from '../pages/TabbarPages/my/pages/HarborBadgesPage';
import HarborInboxPage from '../pages/TabbarPages/my/pages/HarborInboxPage';
import TeamScheduleListPage from '../pages/TeamSchedule/TeamScheduleListPage';
import TeamScheduleCreatePage from '../pages/TeamSchedule/TeamScheduleCreatePage';
import TeamScheduleDetailPage from '../pages/TeamSchedule/TeamScheduleDetailPage';
import TeamScheduleEditPage from '../pages/TeamSchedule/TeamScheduleEditPage';
import { LocalCourseSheetScreen } from '../pages/TabbarPages/course/pages/what2Reg/components/LocalCourseSheet';
import Webviewer from '../components/Webviewer';
import Bus from '../pages/Features/Bus';
import CarPark from '../pages/Features/CarPark';
import EatingSchedule from '../pages/Features/EatingSchedule';
import NotificationSettingsPage from '../pages/Features/NotificationSettingsPage';
import ContentPreferencesPage from '../pages/Features/ContentPreferencesPage';
import UMOrg from '../pages/Features/UMOrg';
import SettingPage from '../pages/Features/SettingPage';

const harborBubbleListOptions = {
    headerTransparent: true,
    headerShadowVisible: false,
    headerBlurEffect: null,
    headerStyle: { backgroundColor: 'transparent' },
};

const ModalAndroidBackButton = ({ navigation, tintColor }) => (
    <ScalePressable
        accessibilityRole="button"
        onPress={() => {
            trigger();
            navigation.goBack();
        }}
        style={[
            styles.androidBackButton,
            { backgroundColor: `${tintColor}14` },
        ]}>
        <PhosphorFeatureIcon weight="regular" name="caret-left" size={22} color={tintColor} />
    </ScalePressable>
);

const ModalIosBackButton = ({ navigation, headerBackProps }) => (
    <HeaderBackButton
        {...headerBackProps}
        onPress={() => {
            trigger();
            navigation.goBack();
        }}
        label=""
    />
);

// 首頁卡片展開後沿用相同的二級頁，讓詳情內的導覽保留返回歷史。
export const renderTabStackScreens = (Stack, { theme, t }) => (
    <>
        {/* iPhone 維持 Modal 呈現的二級頁（iPad 與 Android 走 card） */}
        <Stack.Group
            screenOptions={({ navigation }) => ({
                headerTitle: '',
                presentation: Platform.select({
                    android: 'card',
                    ios: Platform.isPad ? 'card' : 'modal',
                }),
                headerLeft:
                    Platform.OS === 'android'
                        ? () => (
                            <ModalAndroidBackButton
                                navigation={navigation}
                                tintColor={theme.black.main}
                            />
                        )
                        : Platform.isPad
                            ? undefined
                            : props => (
                                <ModalIosBackButton
                                    navigation={navigation}
                                    headerBackProps={props}
                                />
                            ),
            })}>
            <Stack.Screen
                name="CarPark"
                component={CarPark}
                options={{ headerTitle: t('車位') }}
            />
            <Stack.Screen
                name="EatingSchedule"
                component={EatingSchedule}
                options={{ headerTitle: t('幹飯時間') }}
            />
            <Stack.Screen
                name="UMOrg"
                component={UMOrg}
                options={{ headerTitle: t('澳大部門') }}
            />
            <Stack.Screen name="AllEvents" component={AllEvents} />
        </Stack.Group>

        {/* 標準左右推入堆疊頁：iOS 一律沿用原生返回鈕（含 Liquid Glass 膠囊） */}
        <Stack.Group
            screenOptions={{
                headerTitle: '',
                presentation: 'card',
            }}>
            {renderInfoScreens(Stack, { theme, t })}
            <Stack.Screen
                name="Bus"
                component={Bus}
                options={{ headerTitle: t('校園巴士') }}
            />
            {renderHarborTopicScreens(Stack)}
            <Stack.Screen
                name="HarborCategoryList"
                component={HarborCategoryListPage}
            />
            <Stack.Screen
                name="HarborCategoryTopics"
                component={HarborTopicListPage}
            />
            <Stack.Screen name="HarborTagList" component={HarborTagListPage} />
            <Stack.Screen
                name="HarborTagTopics"
                component={HarborTopicListPage}
            />
            <Stack.Screen name="HarborSearch" component={HarborSearchPage} />
            <Stack.Screen
                name="HarborUnseenTopics"
                component={HarborTopicListPage}
            />
            <Stack.Screen name="HarborDrafts" component={HarborDraftsPage} />
            <Stack.Screen
                name="HarborPendingPosts"
                component={HarborPendingPostsPage}
            />
            <Stack.Screen
                name="HarborPendingPostDetail"
                component={HarborPendingPostDetailPage}
            />
            <Stack.Screen
                name="LocalCourseSheet"
                component={LocalCourseSheetScreen}
                options={{
                    presentation: 'transparentModal',
                    animation: 'none',
                    headerShown: false,
                    gestureEnabled: false,
                    contentStyle: { backgroundColor: 'transparent' },
                }}
            />
            <Stack.Screen
                name="Search"
                component={SearchScreen}
                options={{ headerTitle: t('搜索') }}
            />
            <Stack.Screen name="Webviewer" component={Webviewer} />
            <Stack.Screen
                name="SettingPage"
                component={SettingPage}
                options={{ headerTitle: t('設置') }}
            />
            <Stack.Screen
                name="ThirdPartyNotices"
                getComponent={() => require('../pages/Features/ThirdPartyNoticesPage').default}
                options={{ headerTitle: t('setting:第三方授權') }}
            />
            {Platform.OS !== 'web' ? (
                <Stack.Screen
                    name="NotificationSettings"
                    component={NotificationSettingsPage}
                    options={{ headerTitle: t('通知設定') }}
                />
            ) : null}
            <Stack.Screen
                name="ContentPreferences"
                component={ContentPreferencesPage}
                options={{ headerTitle: t('內容偏好') }}
            />
            <Stack.Screen
                name="HarborActivity"
                component={HarborActivityPage}
                options={({ route }) => isBubbleActivity(route.params?.kind) ? harborBubbleListOptions : {}}
            />
            <Stack.Screen
                name="HarborRecentReads"
                component={HarborTopicListPage}
            />
            <Stack.Screen name="HarborInbox" component={HarborInboxPage} options={harborBubbleListOptions} />
            <Stack.Screen
                name="HarborChatList"
                component={HarborChatListPage}
            />
            <Stack.Screen
                name="HarborChatChannel"
                component={HarborChatChannelPage}
                options={harborBubbleListOptions}
            />
            <Stack.Screen
                name="HarborReviewQueue"
                component={HarborReviewQueuePage}
                options={harborBubbleListOptions}
            />
            <Stack.Screen
                name="HarborReviewDetail"
                component={HarborReviewQueuePage}
            />
            <Stack.Screen name="HarborBadges" component={HarborBadgesPage} />
            <Stack.Screen
                name="HarborAccountSettings"
                component={HarborAccountSettingsPage}
            />
            <Stack.Screen
                name="HarborProfile"
                component={HarborProfilePage}
                options={({ route }) => route.params?.fromMy ? {
                    animation: 'fade',
                    animationDuration: PROFILE_FADE_DURATION,
                    animationMatchesGesture: true,
                    headerTransparent: true,
                    headerBlurEffect: null,
                    headerStyle: { backgroundColor: 'transparent' },
                } : {}}
            />
            <Stack.Screen
                name="TeamScheduleList"
                component={TeamScheduleListPage}
                options={{ headerTitle: t('全部組隊約時間') }}
            />
            <Stack.Screen
                name="TeamScheduleCreate"
                component={TeamScheduleCreatePage}
                options={{ headerTitle: t('建立組隊') }}
            />
            <Stack.Screen
                name="TeamScheduleDetail"
                component={TeamScheduleDetailPage}
                options={{ headerTitle: t('活動詳情') }}
            />
            <Stack.Screen
                name="TeamScheduleEdit"
                component={TeamScheduleEditPage}
                options={{ headerTitle: t('編輯基本資料') }}
            />
        </Stack.Group>
    </>
);

const styles = StyleSheet.create({
    androidBackButton: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
});

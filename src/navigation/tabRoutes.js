import { StackActions } from '@react-navigation/native';

// 每個手機分頁的第一頁。跨分頁跳轉和底欄顯隱使用相同的路由名。
export const TAB_HOME = {
    NewsTabbar: 'NewsHome',
    ForumTabbar: 'HarborFeedHome',
    CourseTab: 'CourseHome',
    FeaturesTabbar: 'FeaturesHome',
    MyTabbar: 'MyHome',
};

// 只供外部入口選擇分頁。App 內點擊詳情時留在來源分頁，返回原列表。
const entryTabs = {
    Bus: 'FeaturesTabbar',
    CampusMap: 'FeaturesTabbar',
    TeamScheduleDetail: 'MyTabbar',
    HarborTopicDetail: 'ForumTabbar',
    HarborComposer: 'ForumTabbar',
    HarborDrafts: 'ForumTabbar',
    HarborChatList: 'ForumTabbar',
    HarborChatChannel: 'ForumTabbar',
    HarborInbox: 'MyTabbar',
    HarborAccountSettings: 'MyTabbar',
    HarborReviewQueue: 'MyTabbar',
    HarborReviewDetail: 'MyTabbar',
};

export const getEntryTab = routeName => entryTabs[routeName] ?? 'NewsTabbar';

export const navigateToTabHome = (navigation, tab, params) => {
    const home = TAB_HOME[tab];
    if (!home) {
        return;
    }
    navigation.navigate('Tabbar', {
        screen: tab,
        params: {
            screen: home,
            pop: true,
            ...(params === undefined ? {} : { params }),
        },
    }, { pop: true });
};

export const navigateToTabScreen = (navigation, routeName, params) => {
    navigation.navigate('Tabbar', {
        screen: getEntryTab(routeName),
        // 未開過的分頁也要先建立首頁，否則詳情頁沒有返回目標。
        params: { screen: routeName, params, initial: false },
    }, { pop: true });
};

export const navigateToPushTarget = (navigation, routeName, params) => {
    const root = navigation.getRootState();
    const tabs = root.routes.find(route => route.name === 'Tabbar')?.state;
    const tab = getEntryTab(routeName);
    const active = root.routes[root.index]?.name === 'Tabbar' && tabs?.routes[tabs.index]?.name === tab;

    if (routeName === 'HarborTopicDetail' && params?.topicId) {
        const stack = tabs?.routes.find(route => route.name === tab)?.state;
        const current = stack?.routes[stack.index];
        if (stack?.key && current?.name === routeName) {
            // 同帖換頁以套用新樓層及已讀目標，異帖保留返回歷史。切回論壇前先更新其導覽棧。
            const action = Number(current.params?.topicId) === params.topicId
                ? StackActions.replace(routeName, params)
                : StackActions.push(routeName, params);
            navigation.dispatch({ ...action, target: stack.key });
            if (!active) {
                navigation.navigate('Tabbar', { screen: tab }, { pop: true });
            }
            return;
        }
    }

    if (params && active && navigation.getCurrentRoute()?.name === routeName) {
        navigation.dispatch(StackActions.push(routeName, params));
    } else {
        navigateToTabScreen(navigation, routeName, params);
    }
};

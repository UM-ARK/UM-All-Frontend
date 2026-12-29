import { CommonActions, StackActions, StackRouter } from '@react-navigation/native';

import { navigateToPushTarget, navigateToTabHome, navigateToTabScreen, TAB_HOME } from '../tabRoutes';

const stack = routeNames => {
    const router = StackRouter({ initialRouteName: routeNames[0] });
    const options = { routeNames, routeParamList: {}, routeGetIdList: {} };
    let state = router.getInitialState(options);
    const dispatch = action => {
        state = router.getStateForAction(state, action, options);
    };
    return {
        dispatch,
        getState: () => state,
        navigate: (...args) => dispatch(CommonActions.navigate(...args)),
        push: name => dispatch(StackActions.push(name)),
    };
};

describe('手機分頁導航', () => {
    const forumWithTopic = (active = true) => {
        const forum = stack([TAB_HOME.ForumTabbar, 'HarborTopicDetail']);
        forum.navigate('HarborTopicDetail', { topicId: '12', postNumber: 2 });
        const tabs = {
            index: active ? 0 : 1,
            routes: [{ name: 'ForumTabbar', state: forum.getState() }, { name: 'MyTabbar' }],
        };
        const navigation = {
            getRootState: () => ({ index: 0, routes: [{ name: 'Tabbar', state: tabs }] }),
            dispatch: action => {
                expect(action.target).toBe(forum.getState().key);
                forum.dispatch(action);
            },
            navigate: jest.fn(),
        };
        return { forum, navigation };
    };

    it.each([true, false])('同帖通知更新樓層和已讀目標，返回一次即見列表（論壇當前顯示 %s）', active => {
        const { forum, navigation } = forumWithTopic(active);
        const [home, previous] = forum.getState().routes;
        const params = {
            topicId: 12, postNumber: 8,
            harborPush: { topicId: 12, postNumber: 8, notificationType: 1, userId: 5, sessionGeneration: 3 },
        };
        navigateToPushTarget(navigation, 'HarborTopicDetail', params);
        const current = forum.getState().routes[1];
        expect(current.key).not.toBe(previous.key);
        expect(current.params).toEqual(params);
        if (!active) {
            expect(navigation.navigate).toHaveBeenCalledWith('Tabbar', { screen: 'ForumTabbar' }, { pop: true });
        }
        forum.dispatch(StackActions.pop(1));
        expect(forum.getState().routes).toEqual([home]);
    });

    it('另一帖的校園通知保留原帖，首次返回仍可繼續閱讀', () => {
        const { forum, navigation } = forumWithTopic();
        const previous = forum.getState().routes;
        navigateToPushTarget(navigation, 'HarborTopicDetail', { topicId: 35 });
        expect(forum.getState().routes[2].params).toEqual({ topicId: 35 });
        forum.dispatch(StackActions.pop(1));
        expect(forum.getState().routes).toEqual(previous);
    });

    it('跨頁面切回選課時沿用原有 Tabbar 及 CourseHome', () => {
        const root = stack(['Tabbar', 'LocalCourseSheet']);
        const course = stack([TAB_HOME.CourseTab, 'HarborSearch']);
        const tabbarKey = root.getState().routes[0].key;
        const homeKey = course.getState().routes[0].key;
        root.push('LocalCourseSheet');
        course.push('HarborSearch');
        const target = { screen: 'CourseTimetableSegment', params: { check: 'CISC1000' } };
        navigateToTabHome(root, 'CourseTab', target);
        expect(root.getState().routes).toHaveLength(1);
        const tabbar = root.getState().routes[0];
        expect(tabbar.key).toBe(tabbarKey);
        expect(tabbar.params.screen).toBe('CourseTab');
        const { screen, params, pop } = tabbar.params.params;
        course.navigate(screen, params, { pop });
        expect(course.getState().routes).toEqual([
            expect.objectContaining({ key: homeKey, params: target }),
        ]);
    });

    it.each([
        ['EventDetail', 'NewsTabbar'],
        ['HarborTopicDetail', 'ForumTabbar'],
        ['Bus', 'FeaturesTabbar'],
        ['HarborInbox', 'MyTabbar'],
    ])('外部入口 %s 先建立對應分頁首頁', (screen, tab) => {
        const root = stack(['Tabbar']);
        navigateToTabScreen(root, screen, { id: 1 });
        expect(root.getState().routes[0].params).toEqual({
            screen: tab,
            params: { screen, params: { id: 1 }, initial: false },
        });
    });
});

import { CommonActions, StackActions, StackRouter } from '@react-navigation/native';

import { navigateToTabHome, navigateToTabScreen, TAB_HOME } from '../tabRoutes';

const stack = routeNames => {
    const router = StackRouter({ initialRouteName: routeNames[0] });
    const options = { routeNames, routeParamList: {}, routeGetIdList: {} };
    let state = router.getInitialState(options);
    const dispatch = action => {
        state = router.getStateForAction(state, action, options);
    };
    return {
        getState: () => state,
        navigate: (...args) => dispatch(CommonActions.navigate(...args)),
        push: name => dispatch(StackActions.push(name)),
    };
};

describe('手機分頁導航', () => {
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

jest.mock('../firebaseAnalytics', () => ({
    logScreenViewToFirebase: jest.fn(),
}));

import {
    createNavigationScreenTracker,
    DELEGATED_SCREEN_ROUTES,
    INFO_SUBTAB_SCREEN_NAMES,
    resolveRouteScreenName,
    ROUTE_SCREEN_NAME_MAP,
} from '../navigationAnalytics';

describe('navigationAnalytics 頁面追蹤工具', () => {
    describe('resolveRouteScreenName', () => {
        it.each([
            ['HarborFeedHome', 'HarborHome'],
            ['HarborHome', 'HarborHome'],
            ['ForumTabbar', 'HarborHome'],
            ['CourseSearchSegment', 'CourseSearch'],
            ['CourseTimetableSegment', 'CourseTimetable'],
            ['LocalCourseSheet', 'LocalCourse'],
            ['FeatureList', 'FeaturesHome'],
            ['FeaturesTabbar', 'FeaturesHome'],
            ['FeaturesHome', 'FeaturesHome'],
            ['MyTabbar', 'MyHome'],
            ['Search', 'HomeSearch'],
        ])('將 iOS／Android 葉節點路由 %s 正規化為 %s', (routeName, expected) => {
            expect(resolveRouteScreenName({ name: routeName })).toBe(expected);
        });

        it.each(['Tabbar', 'NewsHome', 'NewsTabbar'])(
            '委派容器路由 %s 回傳 null',
            routeName => {
                expect(DELEGATED_SCREEN_ROUTES.has(routeName)).toBe(true);
                expect(resolveRouteScreenName({ name: routeName })).toBeNull();
            },
        );

        it.each(['CourseTab', 'CourseHome'])(
            '課程容器路由 %s 依寬屏與窄屏切換解析結果',
            routeName => {
                expect(
                    resolveRouteScreenName({ name: routeName }, { isLarge: false }),
                ).toBeNull();
                expect(
                    resolveRouteScreenName({ name: routeName }, { isLarge: true }),
                ).toBe('CourseSplit');
            },
        );

        it.each(['Bus', 'HarborTopicDetail', 'TeamScheduleDetail'])(
            '標準 Stack 路由 %s 直接保留原名',
            routeName => {
                expect(resolveRouteScreenName({ name: routeName })).toBe(
                    routeName,
                );
            },
        );

        it('無效路由或空白路由名稱回傳 null', () => {
            expect(resolveRouteScreenName(null)).toBeNull();
            expect(resolveRouteScreenName({})).toBeNull();
            expect(resolveRouteScreenName({ name: '   ' })).toBeNull();
            expect(INFO_SUBTAB_SCREEN_NAMES.home).toBe('InfoHome');
            expect(ROUTE_SCREEN_NAME_MAP.Search).toBe('HomeSearch');
        });
    });

    describe('createNavigationScreenTracker', () => {
        it('相同 route.key 的 setParams 更新不重複上報', () => {
            const logScreenView = jest.fn();
            const tracker = createNavigationScreenTracker(logScreenView);

            expect(
                tracker.trackRoute({ key: 'bus-1', name: 'Bus' }),
            ).toBe('Bus');
            expect(
                tracker.trackRoute({
                    key: 'bus-1',
                    name: 'Bus',
                    params: { routeId: '71' },
                }),
            ).toBeNull();

            expect(logScreenView).toHaveBeenCalledTimes(1);
            expect(logScreenView).toHaveBeenCalledWith('Bus');
        });

        it('連續推入同名但不同 route.key 的詳情頁會分別上報', () => {
            const logScreenView = jest.fn();
            const tracker = createNavigationScreenTracker(logScreenView);

            expect(
                tracker.trackRoute({
                    key: 'topic-1',
                    name: 'HarborTopicDetail',
                }),
            ).toBe('HarborTopicDetail');
            expect(
                tracker.trackRoute({
                    key: 'topic-2',
                    name: 'HarborTopicDetail',
                }),
            ).toBe('HarborTopicDetail');

            expect(logScreenView).toHaveBeenCalledTimes(2);
            expect(logScreenView).toHaveBeenNthCalledWith(
                1,
                'HarborTopicDetail',
            );
            expect(logScreenView).toHaveBeenNthCalledWith(
                2,
                'HarborTopicDetail',
            );
        });

        it('經過委派路由（HarborHome -> NewsHome -> HarborHome）後切回會重新上報', () => {
            const logScreenView = jest.fn();
            const tracker = createNavigationScreenTracker(logScreenView);

            expect(
                tracker.trackRoute({ key: 'harbor-tab', name: 'HarborHome' }),
            ).toBe('HarborHome');
            expect(
                tracker.trackRoute({ key: 'news-tab', name: 'NewsHome' }),
            ).toBeNull();
            expect(
                tracker.trackRoute({ key: 'harbor-tab', name: 'HarborHome' }),
            ).toBe('HarborHome');

            expect(logScreenView).toHaveBeenCalledTimes(2);
            expect(logScreenView).toHaveBeenNthCalledWith(1, 'HarborHome');
            expect(logScreenView).toHaveBeenNthCalledWith(2, 'HarborHome');
        });

        it('CourseHome 從窄屏切換至寬屏（isLarge: false -> true）會上報 CourseSplit', () => {
            const logScreenView = jest.fn();
            const tracker = createNavigationScreenTracker(logScreenView);

            expect(
                tracker.trackRoute(
                    { key: 'course-home', name: 'CourseHome' },
                    { isLarge: false },
                ),
            ).toBeNull();
            expect(
                tracker.trackRoute(
                    { key: 'course-home', name: 'CourseHome' },
                    { isLarge: true },
                ),
            ).toBe('CourseSplit');
            // 寬屏下相同 key 再次觸發應去重
            expect(
                tracker.trackRoute(
                    { key: 'course-home', name: 'CourseHome' },
                    { isLarge: true },
                ),
            ).toBeNull();

            expect(logScreenView).toHaveBeenCalledTimes(1);
            expect(logScreenView).toHaveBeenCalledWith('CourseSplit');
        });

        it('呼叫 reset() 後同一路由可重新上報', () => {
            const logScreenView = jest.fn();
            const tracker = createNavigationScreenTracker(logScreenView);

            expect(
                tracker.trackRoute({ key: 'my-tab', name: 'MyTabbar' }),
            ).toBe('MyHome');
            tracker.reset();
            expect(
                tracker.trackRoute({ key: 'my-tab', name: 'MyTabbar' }),
            ).toBe('MyHome');

            expect(logScreenView).toHaveBeenCalledTimes(2);
        });
    });
});

import { logScreenViewToFirebase } from './firebaseAnalytics';

// 資訊頁（Info）內部子頁對應的標準頁面名稱
export const INFO_SUBTAB_SCREEN_NAMES = {
    club: 'InfoClub',
    home: 'InfoHome',
    event: 'InfoEvent',
    campus: 'InfoCampus',
    news: 'InfoNews',
};

// React Navigation 路由名稱對應到 Firebase screen_view 的標準頁面名稱
export const ROUTE_SCREEN_NAME_MAP = {
    HarborFeedHome: 'HarborHome',
    HarborHome: 'HarborHome',
    ForumTabbar: 'HarborHome',
    CourseStudyPlanSegment: 'CourseStudyPlan',
    CourseSearchSegment: 'CourseSearch',
    CourseTimetableSegment: 'CourseTimetable',
    LocalCourseSheet: 'LocalCourse',
    FeatureList: 'FeaturesHome',
    FeaturesTabbar: 'FeaturesHome',
    FeaturesHome: 'FeaturesHome',
    MyTabbar: 'MyHome',
    Search: 'HomeSearch',
};

// 由子頁面自行上報 screen_view 的容器路由，不在根導覽器重複上報
export const DELEGATED_SCREEN_ROUTES = new Set([
    'Tabbar',
    'NewsHome',
    'NewsTabbar',
]);

// 將目前路由解析為標準化的 Firebase 頁面名稱；若為委派路由則回傳 null
export function resolveRouteScreenName(route, options = {}) {
    const routeName = route?.name;
    if (typeof routeName !== 'string' || !routeName.trim()) {
        return null;
    }

    if (DELEGATED_SCREEN_ROUTES.has(routeName)) {
        return null;
    }

    if (routeName === 'CourseHome' || routeName === 'CourseTab') {
        // 寬屏分欄直接上報 CourseSplit；窄屏交由內部段位路由上報
        return options.isLarge ? 'CourseSplit' : null;
    }

    return ROUTE_SCREEN_NAME_MAP[routeName] ?? routeName;
}

// 建立集中式導覽頁面追蹤器，負責去重與處理委派路由往返
export function createNavigationScreenTracker(
    logScreenView = logScreenViewToFirebase,
) {
    let lastTracked = {
        key: null,
        screenName: null,
    };

    return {
        trackRoute(route, options = {}) {
            if (!route || !route.name) {
                return null;
            }

            const routeKey = route.key || route.name;
            const screenName = resolveRouteScreenName(route, options);

            if (!screenName) {
                // 進入委派路由時清空已記錄的頁面名稱，確保切回原本底部 Tab 時能重新上報
                lastTracked = {
                    key: routeKey,
                    screenName: null,
                };
                return null;
            }

            if (
                lastTracked.key === routeKey &&
                lastTracked.screenName === screenName
            ) {
                return null;
            }

            lastTracked = {
                key: routeKey,
                screenName,
            };
            logScreenView(screenName);
            return screenName;
        },

        reset() {
            lastTracked = {
                key: null,
                screenName: null,
            };
        },
    };
}

// 選課 Tab 的導覽入口。全站只認這一個 helper，路由名調整時不必再掃各處呼叫點。
import { Platform } from 'react-native';
import { isLiquidGlassSupported } from './glassEffect';

/** 底部 Tab 中選課頁的路由名 */
export const COURSE_TAB_ROUTE = 'CourseTab';

/** iOS 選課 Tab 內建 Native Stack 的首頁路由名 */
export const COURSE_HOME_ROUTE = 'CourseHome';

/** 選課頁內各段落（material top tabs）的路由名 */
export const COURSE_STUDY_PLAN_SEGMENT = 'CourseStudyPlanSegment';
export const COURSE_SEARCH_SEGMENT = 'CourseSearchSegment';
export const COURSE_TIMETABLE_SEGMENT = 'CourseTimetableSegment';

/** 記住上次打開的頂欄段落，下次進選課 Tab 還原 */
export const COURSE_TOP_TAB_STORAGE_KEY = 'ARK_Course_TopTab';

const SEGMENT_ROUTES = {
    studyPlan: COURSE_STUDY_PLAN_SEGMENT,
    search: COURSE_SEARCH_SEGMENT,
    timetable: COURSE_TIMETABLE_SEGMENT,
};

/**
 * 是否為合法的選課頂欄段落路由名。
 * @param {unknown} name
 * @returns {name is typeof COURSE_STUDY_PLAN_SEGMENT | typeof COURSE_SEARCH_SEGMENT | typeof COURSE_TIMETABLE_SEGMENT}
 */
export const isCourseSegment = name =>
    name === COURSE_STUDY_PLAN_SEGMENT || name === COURSE_SEARCH_SEGMENT || name === COURSE_TIMETABLE_SEGMENT;

/**
 * 跳轉到選課 Tab 的指定段落。
 *
 * 採用 React Navigation 的 nested navigate（Stack → BottomTab → TopTab），
 * 參數直接落到段落自己的 route.params，容器不需要再解讀一次。
 *
 * @param {object} navigation React Navigation 的 navigation 物件
 * @param {object} [options]
 * @param {'studyPlan'|'search'|'timetable'} [options.segment] 目標段落；未指定時由 courseCode／add 推導，預設為課表
 * @param {string} [options.courseCode] 要查詢的課號，對應課表段落的 check 參數
 * @param {'study_plan'|'course_search'} [options.entrySource] 課程查詢入口
 * @param {object} [options.add] 要直接加入課表的課節資料列
 */
export const navigateToCourseTab = (navigation, options = {}) => {
    if (!navigation) {
        return;
    }

    const { segment, courseCode, add } = options;
    const segmentRoute = SEGMENT_ROUTES[segment] ?? COURSE_TIMETABLE_SEGMENT;

    const segmentParams = {};
    if ((courseCode || add) && ['study_plan', 'course_search'].includes(options.entrySource)) {
        segmentParams.entrySource = options.entrySource;
    }
    if (courseCode) {
        segmentParams.check = courseCode;
    }
    if (add) {
        segmentParams.add = add;
    }

    const topTabTarget = {
        screen: segmentRoute,
        params: segmentParams,
    };

    navigation.navigate('Tabbar', {
        screen: COURSE_TAB_ROUTE,
        // 僅液態玻璃 iOS 掛載內層 CourseNativeStack；非液態玻璃 iOS 直接掛載 CourseTab
        params: Platform.OS === 'ios' && isLiquidGlassSupported
            ? {
                screen: COURSE_HOME_ROUTE,
                params: topTabTarget,
            }
            : topTabTarget,
    });
};

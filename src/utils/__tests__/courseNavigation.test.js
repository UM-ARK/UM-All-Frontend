import { Platform } from 'react-native';

import {
    COURSE_HOME_ROUTE,
    COURSE_SEARCH_SEGMENT,
    COURSE_TAB_ROUTE,
    COURSE_TIMETABLE_SEGMENT,
    navigateToCourseTab,
} from '../courseNavigation';

describe('navigateToCourseTab', () => {
    const originalOS = Platform.OS;

    afterEach(() => {
        Platform.OS = originalOS;
    });

    it.each(['ios', 'android'])('%s 經由 CourseHome 跳轉至指定選課段落並透傳參數', os => {
        Platform.OS = os;
        const navigate = jest.fn();

        navigateToCourseTab(
            { navigate },
            { segment: 'timetable', courseCode: 'CISC1000', add: { id: 1 } },
        );

        expect(navigate).toHaveBeenCalledWith('Tabbar', {
            screen: COURSE_TAB_ROUTE,
            params: {
                screen: COURSE_HOME_ROUTE,
                pop: true,
                params: {
                    screen: COURSE_TIMETABLE_SEGMENT,
                    params: {
                        check: 'CISC1000',
                        add: { id: 1 },
                    },
                },
            },
        }, { pop: true });
    });

    it('Android 回到原有課表時保留要加入的課節', () => {
        Platform.OS = 'android';
        const navigate = jest.fn();

        navigateToCourseTab(
            { navigate },
            { segment: 'timetable', add: { id: 1 } },
        );

        expect(navigate).toHaveBeenCalledWith('Tabbar', {
            screen: COURSE_TAB_ROUTE,
            params: {
                screen: COURSE_HOME_ROUTE,
                pop: true,
                params: {
                    screen: COURSE_TIMETABLE_SEGMENT,
                    params: { add: { id: 1 } },
                },
            },
        }, { pop: true });
    });

    it('Web 維持直接跳轉至選課段落', () => {
        Platform.OS = 'web';
        const navigate = jest.fn();

        navigateToCourseTab({ navigate }, { segment: 'search' });

        expect(navigate).toHaveBeenCalledWith('Tabbar', {
            screen: COURSE_TAB_ROUTE,
            params: {
                screen: COURSE_SEARCH_SEGMENT,
                params: {},
            },
        }, { pop: true });
    });
});

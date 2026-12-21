import { dirname } from 'node:path';
import React, { act } from 'react';
import useCourseSearch from '../hooks/useCourseSearch';
import { buildSearchResults, createCourseSearchIndex, createTimetableMatcher, getSearchMatchRanges } from '../utils/search';
import {
    getCourseDisplayTitle,
    getCourseSectionDisplayTitle,
} from '../utils/courseTitle';

describe('What2Reg 體育課搜尋與顯示', () => {
    const offerCourseList = [
        {
            'Course Code': 'CPED1001',
            'Course Title': 'Physical Education I',
            'Course Title Chi': '體育一',
        },
    ];
    const adddropCourses = [
        {
            'Course Code': 'CPED1001',
            'Course Title': 'Physical Education I - Soccer',
            'Course Title Chi': '體育一-足球',
        },
    ];

    it('可用 Section 的中文項目搜尋體育課', () => {
        const index = createCourseSearchIndex(offerCourseList, { CPED1001: adddropCourses }, adddropCourses);
        const result = buildSearchResults('足球', index);

        expect(result).toHaveLength(1);
        expect(result[0]['Course Code']).toBe('CPED1001');
    });

    it('連續輸入只建立一次班別索引，退回門檻或清空時還原列表，更新目錄後重新搜尋', async () => {
        const { createRoot } = require(require.resolve('test-renderer', {
            paths: [dirname(require.resolve('jest-expo/package.json'))],
        }));
        const previous = global.IS_REACT_ACT_ENVIRONMENT;
        global.IS_REACT_ACT_ENVIRONMENT = true;
        const root = createRoot();
        const readSlots = jest.fn(() => adddropCourses);
        const sections = { get CPED1001() { return readSlots(); } };
        let search;
        function Search({ slots }) {
            search = useCourseSearch({ offerCourseList, sectionsByCourseCode: slots, activeCourseList: offerCourseList });
            return null;
        }
        try {
            await act(async () => root.render(<Search slots={sections} />));
            await act(async () => search.setInputText('CP'));
            expect(search.searchFilterCourse).toBeNull();
            expect(readSlots).not.toHaveBeenCalled();
            await act(async () => search.setInputText('zzz'));
            await act(async () => search.setInputText('zzzz'));
            expect(readSlots).toHaveBeenCalledTimes(1);
            await act(async () => search.setInputText('足'));
            expect(search.searchFilterCourse[0]['Course Code']).toBe('CPED1001');
            await act(async () => root.render(<Search slots={{}} />));
            expect(search.searchFilterCourse).toEqual([]);
            await act(async () => search.setInputText('CP'));
            expect(search.searchFilterCourse).toBeNull();
            await act(async () => search.setInputText('CPED'));
            await act(async () => search.clearInput());
            expect(search.inputText).toBe('');
            expect(search.searchFilterCourse).toBeNull();
        } finally {
            await act(async () => root.unmount());
            global.IS_REACT_ACT_ENVIRONMENT = previous;
        }
    });

    it('以教師搜尋時只回填課程摘要，不帶首個 Section 時間', () => {
        const index = createCourseSearchIndex(
            [],
            { TEST1000: [
                {
                    'Course Code': 'TEST1000',
                    'Course Title': 'Test Course',
                    'Teacher Information': 'Test Teacher',
                    Section: '001',
                    Day: 'MON',
                    'Time From': '10:00',
                },
            ] },
            [
                {
                    'Course Code': 'TEST1000',
                    'Course Title': 'Test Course',
                },
            ],
        );
        const result = buildSearchResults('TEST TEACHER', index);

        expect(result).toEqual([
            {
                'Course Code': 'TEST1000',
                'Course Title': 'Test Course',
                searchMatch: {
                    query: 'TEST TEACHER',
                    keywords: ['TEST TEACHER'],
                    teacher: 'Test Teacher',
                    title: null,
                    titleChi: null,
                },
            },
        ]);
        expect(result[0]).not.toHaveProperty('Section');
        expect(result[0]).not.toHaveProperty('Day');
        expect(result[0]).not.toHaveProperty('Time From');
    });

    it('同一索引保留預選優先、班別搜尋、簡繁高亮和課號排序', () => {
        const offer = { 'Course Code': 'TEST2001', 'Course Title': 'Shared', source: 'pre' };
        const active = { ...offer, source: 'ad' };
        const other = { 'Course Code': 'TEST1001', 'Course Title': 'Shared' };
        const slots = [
            { ...active, 'Teacher Information': '陳老師', Day: 'WED' },
            { ...active, 'Teacher Information': 'LEE', Day: 'MON' },
        ];
        const index = createCourseSearchIndex([offer], { TEST2001: slots, TEST1001: [other] }, [active, other]);
        expect(buildSearchResults('shared', index).map(item => item['Course Code'])).toEqual(['TEST1001', 'TEST2001']);
        expect(buildSearchResults('test2', index)[0].source).toBe('pre');
        expect(buildSearchResults('mon', index)[0].source).toBe('ad');
        const [{ searchMatch }] = buildSearchResults('陈老师', index);
        expect(searchMatch.teacher).toBe('陳老師');
        expect(getSearchMatchRanges(searchMatch.teacher, searchMatch.query, searchMatch.keywords))
            .toEqual([{ start: 0, end: 3 }]);
        expect(buildSearchResults('not found', index)).toEqual([]);
    });

    it('手動加課及平替沿用大小寫、簡繁及空格規則', () => {
        const course = { ...offerCourseList[0], 'Teacher Information': 'LEE', 'Offering Department': 'FST' };
        for (const query of [' cped ', '体育', 'lee', 'fst', 'PHYSICAL']) {
            expect(createTimetableMatcher(query)(course)).toBe(true);
        }
        expect(createTimetableMatcher('MON')({ ...course, Day: 'MON' })).toBe(false);
    });

    it('課程卡不顯示體育課的具體 Section 項目', () => {
        expect(
            getCourseDisplayTitle('CPED1001', 'Physical Education I - Soccer'),
        ).toBe('Physical Education I');
        expect(getCourseDisplayTitle('CPED1001', '體育一-足球')).toBe('體育一');
    });

    it('Section 卡片只顯示代表的運動項目', () => {
        expect(
            getCourseSectionDisplayTitle(
                'CPED1002',
                'Physical Education II - Rock Climbing',
            ),
        ).toBe('Rock Climbing');
        expect(
            getCourseSectionDisplayTitle('CPED1002', '體育二-攀岩'),
        ).toBe('攀岩');
    });

    it('其他課程標題保持不變', () => {
        expect(
            getCourseDisplayTitle('HIST1001', 'History - An Introduction'),
        ).toBe('History - An Introduction');
        expect(
            getCourseSectionDisplayTitle(
                'HIST1001',
                'History - An Introduction',
            ),
        ).toBe('History - An Introduction');
    });
});

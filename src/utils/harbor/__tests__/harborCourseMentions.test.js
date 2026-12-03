import {
    attachTimetableStatus,
    buildCourseMentionIndex,
    extractCourseMentionCandidates,
    getCachedCourseMentionIndex,
    loadCourseMentionIndex,
    resetCourseMentionIndexCache,
    resolveCourseMentions,
} from '../harborCourseMentions';
import {
    getCourseCatalogs,
    getCourseCatalogUpdateVersion,
    getPostgraduateCatalog,
} from '../../checkCoursesKits';
import { getLocalStorage } from '../../storageKits';
import {
    getCoursePlanStorageKey,
    PROGRAMME_LEVELS,
} from '../../courseProgramme';

jest.mock('../../checkCoursesKits', () => ({
    getCourseCatalogs: jest.fn(),
    getCourseCatalogUpdateVersion: jest.fn(() => 0),
    getPostgraduateCatalog: jest.fn(),
}));

jest.mock('../../storageKits', () => ({
    getLocalStorage: jest.fn(),
}));

const MOCK_ADDDROP = {
    Courses: [
        {
            'Course Code': 'GELH1000',
            'Course Title': 'Chinese History and Culture',
            'Course Title Chi': '中國歷史與文化',
            'Offering Unit': 'GE',
            'Offering Department': '',
            Section: '009',
            'Teacher Information': 'WANG SHAN',
        },
        {
            'Course Code': 'GEST1004',
            'Course Title': 'Quantitative Reasoning for Business',
            'Course Title Chi': '商業定量推理',
            'Offering Unit': 'GE',
            'Offering Department': '',
            Section: '001',
            'Teacher Information': 'CHENG CHI MAN RAYMOND',
        },
    ],
};

const MOCK_PREENROLL = {
    Courses: [
        {
            'Course Code': 'GELH1000',
            'Course Title': 'Chinese History and Culture',
            'Course Title Chi': '中國歷史與文化',
            'Offering Unit': 'GE',
            'Offering Department': '',
            'Credit Units': '3.0',
        },
        {
            'Course Code': 'ACCT2000',
            'Course Title': 'Management Accounting I',
            'Course Title Chi': '管理會計I',
            'Offering Unit': 'FBA',
            'Offering Department': 'AIM',
            'Credit Units': '3.0',
        },
        {
            'Course Code': 'TLL1002C',
            'Course Title': 'Portuguese I',
            'Course Title Chi': '葡語I',
            'Offering Unit': 'FAH',
            'Offering Department': 'DPT',
            'Credit Units': '3.0',
        },
    ],
};

const MOCK_PG = {
    Courses: [
        {
            'Course Code': 'CISC7201',
            'Course Title': 'Introduction to Data Science Programming',
            'Course Title Chi': '數據科學編程導論',
            'Offering Unit': 'FST',
            'Offering Department': 'CIS',
            Section: '001',
            'Teacher Information': 'PROF LIN',
        },
    ],
};

describe('harborCourseMentions', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        resetCourseMentionIndexCache();
    });

    it('從標題與正文精準提取課號與班別，並保持標題優先與去重', () => {
        const candidates = extractCourseMentionCandidates({
            title: '求 GEST1004-01 final 同 gelh1000',
            cooked: '<p>想知道 GELH1000-009 王珊老師和 TLL1002C 點樣？</p>',
            tags: ['CISC7201'],
        });

        expect(candidates).toEqual([
            { courseCode: 'GEST1004', section: '001' },
            { courseCode: 'GELH1000', section: '009' },
            { courseCode: 'TLL1002C', section: null },
            { courseCode: 'CISC7201', section: null },
        ]);
    });

    it('忽略引用區塊、普通 URL 雜訊與數字量詞，保留 ARK 課程深鏈接', () => {
        const candidates = extractCourseMentionCandidates({
            title: '澳大春節放假安排',
            cooked:
                '<blockquote><p>求 ACCT2000</p></blockquote>' +
                '<p>睇下 https://example.com/files/HTTP4040/img.png 同 https://umall.one/course/GELH1000，GELH1000 3學分好唔好？</p>',
        });

        expect(candidates).toEqual([
            { courseCode: 'GELH1000', section: null },
        ]);
    });

    it('無課號帖子直接回傳空陣列', () => {
        const candidates = extractCourseMentionCandidates({
            title: '想換室友',
            cooked: '<p>請問 1月30號係咪開始放假？</p>',
        });

        expect(candidates).toEqual([]);
    });

    it('依目錄白名單過濾假課號，並支援 adddrop（UG/PG）、preenroll 與班別教師匹配', () => {
        const indexMap = buildCourseMentionIndex({
            adddropCatalog: MOCK_ADDDROP,
            preenrollCatalog: MOCK_PREENROLL,
            postgraduateCatalog: MOCK_PG,
        });

        const resolved = resolveCourseMentions(
            [
                { courseCode: 'HTTP4040', section: null },
                { courseCode: 'GELH1000', section: '009' },
                { courseCode: 'ACCT2000', section: null },
                { courseCode: 'CISC7201', section: '001' },
            ],
            indexMap,
            { preferredProgrammeLevel: PROGRAMME_LEVELS.undergraduate },
        );

        expect(resolved).toHaveLength(3);
        expect(resolved[0]).toMatchObject({
            courseCode: 'GELH1000',
            titleChi: '中國歷史與文化',
            creditUnits: '3.0',
            source: 'adddrop',
            programmeLevel: PROGRAMME_LEVELS.undergraduate,
            mentionedSection: '009',
            matchedSection: '009',
            sectionTeachers: ['WANG SHAN'],
        });
        expect(resolved[1]).toMatchObject({
            courseCode: 'ACCT2000',
            source: 'preenroll',
            programmeLevel: PROGRAMME_LEVELS.undergraduate,
            matchedSection: null,
        });
        expect(resolved[2]).toMatchObject({
            courseCode: 'CISC7201',
            source: 'adddrop',
            programmeLevel: PROGRAMME_LEVELS.postgraduate,
            matchedSection: '001',
            sectionTeachers: ['PROF LIN'],
        });
    });

    it('快取索引在目錄未更新時只讀取一次，雲端更新版本號遞增後立即失效重建', async () => {
        let mockCatalogVersion = 0;
        getCourseCatalogUpdateVersion.mockImplementation(
            () => mockCatalogVersion,
        );
        getCourseCatalogs.mockResolvedValue({
            adddropCatalog: MOCK_ADDDROP,
            preenrollCatalog: MOCK_PREENROLL,
            metadata: {
                adddrop: { revision: 'rev-ad-1' },
                preenroll: { revision: 'rev-pre-1' },
            },
        });
        getPostgraduateCatalog.mockResolvedValue({
            catalog: MOCK_PG,
            metadata: {
                postgraduate: { revision: 'rev-pg-1' },
            },
        });

        const firstIndex = await loadCourseMentionIndex();
        const secondIndex = await loadCourseMentionIndex();

        expect(firstIndex).toBe(secondIndex);
        expect(getCachedCourseMentionIndex()).toBe(firstIndex);
        expect(getCourseCatalogs).toHaveBeenCalledTimes(1);
        expect(getPostgraduateCatalog).toHaveBeenCalledTimes(1);

        // 模擬 App 啟動或選課頁完成雲端刷新
        mockCatalogVersion = 1;
        expect(getCachedCourseMentionIndex()).toBeNull();

        const refreshedIndex = await loadCourseMentionIndex();
        expect(refreshedIndex).not.toBe(firstIndex);
        expect(getCourseCatalogs).toHaveBeenCalledTimes(2);
        expect(getPostgraduateCatalog).toHaveBeenCalledTimes(2);
    });

    it('正確標註已在模擬課表的課程與班別', async () => {
        getLocalStorage.mockImplementation(async key => {
            if (key === getCoursePlanStorageKey(PROGRAMME_LEVELS.undergraduate)) {
                return [
                    { 'Course Code': 'GELH1000', Section: '009' },
                    { 'Course Code': 'GELH1000', Section: '009' },
                ];
            }
            return [];
        });

        const indexMap = buildCourseMentionIndex({
            adddropCatalog: MOCK_ADDDROP,
            preenrollCatalog: MOCK_PREENROLL,
            postgraduateCatalog: MOCK_PG,
        });
        const resolved = resolveCourseMentions(
            [
                { courseCode: 'GELH1000', section: '009' },
                { courseCode: 'GEST1004', section: '001' },
            ],
            indexMap,
        );

        const withPlan = await attachTimetableStatus(resolved);
        expect(withPlan[0]).toMatchObject({
            courseCode: 'GELH1000',
            isInTimetable: true,
            timetableSections: ['009'],
        });
        expect(withPlan[1]).toMatchObject({
            courseCode: 'GEST1004',
            isInTimetable: false,
            timetableSections: [],
        });
    });
});

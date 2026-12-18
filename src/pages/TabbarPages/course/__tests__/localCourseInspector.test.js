import {
    focusInspectorWindow,
    normalizeLocalCourseParams,
    removeInspectorWindow,
    upsertInspectorWindow,
} from '../context/LocalCourseInspectorContext';

jest.mock('../../../../utils/firebaseAnalytics', () => ({logToFirebase: jest.fn()}));

describe('normalizeLocalCourseParams', () => {
    test('字串參數轉成大寫 courseCode', () => {
        expect(normalizeLocalCourseParams('econ3010')).toEqual({
            courseCode: 'ECON3010',
        });
    });

    test('物件參數保留其餘欄位並正規化 courseCode', () => {
        expect(
            normalizeLocalCourseParams({
                courseCode: 'econ3010',
                programmeLevel: 'undergraduate',
            }),
        ).toEqual({
            courseCode: 'ECON3010',
            programmeLevel: 'undergraduate',
        });
    });
});

describe('inspector windows', () => {
    test('開第二門課會並存，再開已開的課只提到最前', () => {
        const first = upsertInspectorWindow([], {courseCode: 'chll1004'});
        const second = upsertInspectorWindow(first, {courseCode: 'chll1000'});
        expect(second.map(pane => pane.courseCode)).toEqual([
            'CHLL1004',
            'CHLL1000',
        ]);
        expect(second[1].z).toBeGreaterThan(second[0].z);
        expect(second[1].cascadeIndex).toBe(1);

        const focused = upsertInspectorWindow(second, {courseCode: 'chll1004'});
        expect(focused).toHaveLength(2);
        expect(focused[0].z).toBeGreaterThan(focused[1].z);
        expect(focused[0].cascadeIndex).toBe(0);
    });

    test('關閉其中一扇，其餘位置不變', () => {
        const two = upsertInspectorWindow(
            upsertInspectorWindow([], 'chll1004'),
            'chll1000',
        );
        const left = removeInspectorWindow(two, 'CHLL1004');
        expect(left).toEqual([
            expect.objectContaining({
                courseCode: 'CHLL1000',
                cascadeIndex: 1,
            }),
        ]);
    });

    test('focus 已在最前時不改陣列', () => {
        const two = upsertInspectorWindow(
            upsertInspectorWindow([], 'chll1004'),
            'chll1000',
        );
        expect(focusInspectorWindow(two, 'CHLL1000')).toBe(two);
        const focused = focusInspectorWindow(two, 'CHLL1004');
        expect(focused[0].z).toBeGreaterThan(focused[1].z);
    });
});

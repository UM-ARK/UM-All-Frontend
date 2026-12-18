import { getStudyPlanProgress } from '../studyPlanProgress';

const elective = {
    title: 'GE - Science and Technology (Electives)',
    required: { credits: 3, courses: 1 },
};
const plan = {
    courses: { GEST1004: { title: 'Quantitative Reasoning', credits: 3, status: 'Complete' } },
    credits: { GE: { required: 12, earned: 3 } },
    years: [{
        type: 'GE',
        required: { courses: 2 },
        earned: { credits: 3, courses: 1 },
        children: [{ children: [elective, { code: 'GEST1004' }] }],
    }],
};
const sections = {
    GEST1006: [{ 'Course Type': 'GE Course', 'Course Title': 'Logic and Reasoning for Business', 'Credit Units': '3.0' }],
    GEST1007: [{ 'Course Type': 'GE Course', 'Course Title': 'Science', 'Credit Units': '3.0' }],
};
const activeCredits = {
    codes: new Set(['GEST1006', 'GEST1007']),
    unitsByCode: new Map([['GEST1006', 3], ['GEST1007', 3]]),
};

test('只將一門在修 GE 加入對應的選修空位', () => {
    const expanded = getStudyPlanProgress(plan, new Set(), activeCredits, sections);

    expect(expanded.courses.GEST1006).toMatchObject({ credits: 3, status: null, projectedElective: true });
    expect(expanded.courses.GEST1007).toBeUndefined();
    expect(expanded.years[0].children[0].children[0].children).toEqual([{ code: 'GEST1006' }]);
    expect(elective.children).toBeUndefined();
    expect(expanded.projectedUnits).toBe(3);
    expect(expanded.inProgress.units).toBe(6);
});

test('同範疇的明確課號優先使用剩餘門數', () => {
    const listed = {
        ...plan,
        courses: { ...plan.courses, GEST1007: { title: 'Science', credits: 3, status: null } },
        years: [{
            ...plan.years[0],
            children: [{ children: [elective, { code: 'GEST1004' }, { code: 'GEST1007' }] }],
        }],
    };

    const explicit = getStudyPlanProgress(listed, new Set(), activeCredits, sections);
    expect(explicit.courses.GEST1006).toBeUndefined();
    expect(explicit.projectedUnits).toBe(3);
    const manual = getStudyPlanProgress(listed, new Set(['GEST1007']), activeCredits, sections);
    expect(manual.courses.GEST1006).toBeUndefined();
    expect(manual.projectedUnits).toBe(0);
});

test('歷史課表、非通識課、其他範疇或已滿的通識要求不補入課程', () => {
    expect(getStudyPlanProgress(plan, new Set(), null, sections)).toBe(plan);
    const other = { codes: new Set(['GEGA1001', 'GEST1006']), unitsByCode: new Map([['GEGA1001', 3], ['GEST1006', 3]]) };
    const rows = { GEGA1001: sections.GEST1006, GEST1006: [{ 'Course Type': '' }] };
    expect(getStudyPlanProgress(plan, new Set(), other, rows).projectedUnits).toBe(0);
    const full = { ...plan, credits: { GE: { required: 6, earned: 6 } } };
    expect(getStudyPlanProgress(full, new Set(), activeCredits, sections).projectedUnits).toBe(0);
});

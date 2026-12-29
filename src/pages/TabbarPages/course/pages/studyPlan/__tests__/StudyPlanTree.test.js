import { dirname } from 'node:path';
import React, { act } from 'react';

import { getBundledCourseOfferings, loadCourseOfferings } from '../../../../../../utils/courseOfferings';
import { openLink } from '../../../../../../utils/browser';
import { openLocalCourse, handleCourseInfoMenuAction } from '../../../utils/courseInfoMenu';
import StudyPlanTree from '../StudyPlanTree';
import useCourseOfferings from '../../../hooks/useCourseOfferings';
import { alignStudyPlanCredits, getStudyPlanHistoryPeriod } from '../studyPlanCourseCodes';
import { getStudyPlanProgress } from '../studyPlanProgress';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

let mockCoursePlan;
let mockMenus;
let mockButtons;
let mockSheet;
let mockRows;
const mockHideSheet = jest.fn();

jest.mock('@react-navigation/native', () => ({
    useIsFocused: () => true,
    useNavigation: () => ({}),
}));
jest.mock('@shopify/flash-list', () => ({
    FlashList: ({ data, renderItem, ListHeaderComponent }) => {
        if (data[0]?.cells) {
            return [ListHeaderComponent, ...data.map(item => renderItem({ item }))].map((element, key) =>
                jest.requireActual('react').cloneElement(element, { key }));
        }
        mockRows = data;
        return data.map(item => jest.requireActual('react').cloneElement(renderItem({ item }), { key: item.path }));
    },
}));
jest.mock('@react-native-menu/menu', () => ({
    MenuView: props => {
        mockMenus.set(props.children.props.accessibilityLabel.split(' · ')[0], props);
        return props.children;
    },
}));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key, values) => key.replace(/{{(\w+)}}/g, (token, name) => values?.[name] ?? token),
    }),
}));
jest.mock('phosphor-react-native/src/icons/CaretDown', () => ({ CaretDown: () => null }));
jest.mock('phosphor-react-native/src/icons/CaretRight', () => ({ CaretRight: () => null }));
jest.mock('phosphor-react-native/src/icons/Check', () => ({ Check: () => null }));
jest.mock('../../../../../../components/AppText', () => 'Text');
jest.mock('../../../../../../components/ScalePressable', () => props => {
    if (props.accessibilityRole === 'checkbox') {
        mockButtons.set(props.accessibilityLabel, props);
    } else if (props.accessibilityRole === 'button' && props.accessibilityLabel) {
        mockButtons.set(props.accessibilityLabel, props);
    }
    return props.children;
});
jest.mock('../../../../../../components/ControlledActionSheet', () => ({
    __esModule: true,
    default: jest.requireActual('react').forwardRef((props, ref) => {
        mockSheet = props;
        jest.requireActual('react').useImperativeHandle(ref, () => ({ hide: mockHideSheet }));
        return props.visible ? props.children : null;
    }),
    ScrollView: 'ScrollView',
}));
jest.mock('../../../../../../components/ThemeContext', () => ({
    uiStyle: { defaultText: {} },
    useTheme: () => ({
        theme: {
            black: {},
            tonal: {},
            featuresScreen: {},
            featureIconTones: { green: {}, orange: {} },
        },
    }),
}));
jest.mock('../../../../../../contexts/ReducedMotionContext', () => ({ useAppReducedMotion: () => false }));
jest.mock('../../../../../../utils/trigger', () => ({ trigger: jest.fn() }));
jest.mock('../../../../../../utils/firebaseAnalytics', () => ({ logToFirebase: jest.fn() }));
jest.mock('../../../../../../utils/checkCoursesKits', () => ({ getBundledCourseOfferings: jest.fn() }));
jest.mock('../../../../../../utils/storageKits', () => ({}));
jest.mock('../../../../../../utils/pathMap', () => ({ WHAT_2_REG: 'https://umeh.top' }));
jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../../../../utils/courseOfferings', () => {
    const actual = jest.requireActual('../../../../../../utils/courseOfferings');
    return { ...actual, getBundledCourseOfferings: jest.fn(), loadCourseOfferings: jest.fn() };
});
jest.mock('../../../context/CoursePlanContext', () => ({ useCoursePlan: () => mockCoursePlan }));
jest.mock('../../../context/LocalCourseInspectorContext', () => ({ useLocalCourseInspector: () => null }));
jest.mock('../../../../../../utils/browser', () => ({ openLink: jest.fn() }));
jest.mock('../../../utils/courseInfoMenu', () => ({
    ...jest.requireActual('../../../utils/courseInfoMenu'),
    handleCourseInfoMenuAction: jest.fn(),
    openLocalCourse: jest.fn(),
}));

const codes = ['COMP1000', 'COMP2000', 'COMP3000', 'COMP4000'];
const plan = { courses: Object.fromEntries(codes.map(code => [code, {}])), years: codes.map(code => ({ code })) };
const current = { year: 2026, sem: '1', id: 'current', isHistorical: false };
const previous = { year: 2025, sem: '2', id: '2025-2', isHistorical: true };
const index = {
    schemaVersion: 1,
    updatedAt: '2026-09-01',
    periods: Array.from({ length: 17 }, (_, i) => `${2018 + Math.floor(i / 2)}-${i % 2 + 1}`),
    courses: {
        UG: { COMP1000: [15], COMP2001: [1, 14, 15, 16], COMP3000: [4] },
        PG: {},
        unclassified: {},
    },
    aliases: { COMP2000: 'COMP2001' },
};
const originalActEnvironment = global.IS_REACT_ACT_ENVIRONMENT;

let root;
let onToggle;

function Tree({ selectedCodes = new Set(), currentCodes = new Set() }) {
    const { programmeLevel, planCredits } = mockCoursePlan;
    const historyPeriod = getStudyPlanHistoryPeriod(mockCoursePlan);
    const { offeringIndex } = useCourseOfferings(historyPeriod);
    const alignedCredits = alignStudyPlanCredits(plan, selectedCodes, planCredits, offeringIndex, programmeLevel);
    return <StudyPlanTree plan={plan} selectedCodes={selectedCodes} currentCodes={currentCodes}
        alignedCredits={alignedCredits} offeringIndex={offeringIndex} historyPeriod={historyPeriod} onToggle={onToggle} />;
}

const mount = () => act(async () => {
    root.render(<Tree />);
});
const label = code => mockMenus.get(code).children.props.accessibilityLabel;
const actions = code => mockMenus.get(code).actions.map(action => action.id)
    .filter(id => ['section', 'previous-section', 'offering-history'].includes(id));
const pressMenu = (code, action) => act(async () => {
    mockMenus.get(code).onPressAction({ nativeEvent: { event: action } });
});

beforeEach(() => {
    jest.clearAllMocks();
    global.IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot();
    onToggle = jest.fn();
    mockMenus = new Map();
    mockButtons = new Map();
    mockSheet = null;
    mockCoursePlan = {
        programmeLevel: 'undergraduate',
        courseMode: 'ad',
        sectionsByCourseCode: { COMP1000: [{ Section: '001' }] },
        activeCoursePeriod: current,
        previousCoursePeriod: previous,
        catalogReady: true,
        historicalCatalogStatus: 'idle',
        planCredits: { codes: new Set(), unitsByCode: new Map() },
    };
    getBundledCourseOfferings.mockReturnValue(index);
    loadCourseOfferings.mockResolvedValue(index);
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
});

test('上課時段改變時沿用已攤開的列，切換篩選後重新計算', async () => {
    const props = { plan, selectedCodes: new Set(), alignedCredits: mockCoursePlan.planCredits, offeringIndex: index };
    await act(async () => root.render(<StudyPlanTree {...props} currentCodes={new Set()} />));
    const rows = mockRows;
    expect(rows).toHaveLength(codes.length);
    await act(async () => root.render(<StudyPlanTree {...props} currentCodes={new Set(['COMP1000'])} />));
    expect(mockRows).toBe(rows);
    await act(async () => root.render(<StudyPlanTree {...props} filter="已修" currentCodes={new Set()} />));
    expect(mockRows).toEqual([]);
});

test('本學期開課優先，簡短標籤保留上學期實際課號的班別入口', async () => {
    await mount();

    expect(loadCourseOfferings).toHaveBeenCalledWith(current, expect.any(Function), false);
    expect(label('COMP1000')).toBe('COMP1000 · 開課');
    expect(label('COMP2000')).toBe('COMP2000 · 不定期');
    expect(label('COMP3000')).toBe('COMP3000 · 多年未開');
    expect(label('COMP4000')).toBe('COMP4000 · 無紀錄');
    expect(actions('COMP1000')).toEqual(['section', 'offering-history']);
    expect(actions('COMP2000')).toEqual(['previous-section', 'offering-history']);
    expect(openLocalCourse).not.toHaveBeenCalled();

    await pressMenu('COMP1000', 'section');
    expect(handleCourseInfoMenuAction).toHaveBeenCalledWith(expect.objectContaining({
        actionId: 'section', course: { 'Course Code': 'COMP1000' }, activeCoursePeriod: current,
    }));

    await pressMenu('COMP2000', 'previous-section');
    expect(openLocalCourse).toHaveBeenCalledWith(expect.objectContaining({
        params: {
            courseCode: 'COMP2001',
            programmeLevel: 'undergraduate',
            historicalPeriod: { ...previous, academicYear: '25/26' },
            referenceOnly: true,
            entrySource: 'study_plan',
        },
    }));

    await act(async () => mockButtons.get('COMP2000').onPress());
    expect(onToggle).toHaveBeenCalledWith('COMP2000');
});

test('保留計劃課號，以改名後的課號對應在修、上課時段和班別', async () => {
    mockCoursePlan.sectionsByCourseCode.COMP2001 = [{ Section: '001' }];
    mockCoursePlan.planCredits.codes.add('COMP2001');
    await act(async () => root.render(<Tree currentCodes={new Set(['COMP2001'])} />));
    expect(label('COMP2000')).toBe('COMP2000 · 在修 · 上課時段 · 開課');
    await pressMenu('COMP2000', 'section');
    expect(handleCourseInfoMenuAction).toHaveBeenCalledWith(expect.objectContaining({
        course: { 'Course Code': 'COMP2001' }, activeCoursePeriod: current,
    }));
    await pressMenu('COMP2000', 'offering-history');
    const selected = mockButtons.get('26/27 第1學期 · 所選學期');
    expect(selected.accessibilityHint).toBe('查看 COMP2001 班別');
    await act(async () => selected.onPress());
    await act(async () => mockSheet.onClose());
    expect(handleCourseInfoMenuAction).toHaveBeenCalledTimes(2);
    expect(handleCourseInfoMenuAction).toHaveBeenLastCalledWith(expect.objectContaining({
        course: { 'Course Code': 'COMP2001' }, activeCoursePeriod: current,
    }));
});

test('新舊課號同時排課只計一次，已勾選的舊課號不再抵扣，研究生不套用本科別名', () => {
    const source = {
        courses: { COMP2000: { credits: 3 } },
        years: [{ type: 'CM', children: [{ code: 'COMP2000' }] }],
        credits: { CM: { required: 6, earned: 0 } },
    };
    const timetable = {
        codes: new Set(['COMP2001', 'COMP2000', 'TEST1000']),
        unitsByCode: new Map([['COMP2001', 2], ['COMP2000', 3], ['TEST1000', 1]]),
    };
    const aligned = alignStudyPlanCredits(source, new Set(), timetable, index, 'undergraduate');
    const progress = getStudyPlanProgress(source, new Set(), aligned);
    expect(progress.inProgress).toMatchObject({ count: 2, units: 4 });
    expect(progress.projectedUnits).toBe(3);
    expect(getStudyPlanProgress(source, new Set(['COMP2000']), aligned).projectedUnits).toBe(0);
    expect(alignStudyPlanCredits(source, new Set(), timetable, index, 'postgraduate').codes).toEqual(timetable.codes);
});

test('修讀計劃沿用歷年課號查評價，等面板收起才開啟選咩課', async () => {
    await mount();
    await pressMenu('COMP2000', 'offering-history');
    await act(async () => mockButtons.get('用 COMP2001 查選咩課').onPress());
    expect(mockHideSheet).toHaveBeenCalledTimes(1);
    expect(openLink).not.toHaveBeenCalled();
    await act(async () => mockSheet.onClose());
    expect(openLink).toHaveBeenCalledWith('https://umeh.top/course/COMP2001');
    expect(openLocalCourse).not.toHaveBeenCalled();
});

test('以三個完整學年判斷常開學期，已完成的課仍可查看班別', async () => {
    const regular = {
        ...index,
        courses: { ...index.courses, UG: { COMP2000: [10, 14], COMP3000: [9, 11, 15], COMP4000: [10, 13, 14] } },
    };
    getBundledCourseOfferings.mockReturnValue(regular);
    loadCourseOfferings.mockResolvedValue(regular);
    await mount();
    expect(label('COMP2000')).toBe('COMP2000 · 通常Sem1');
    expect(label('COMP3000')).toBe('COMP3000 · 通常Sem2');
    expect(label('COMP4000')).toBe('COMP4000 · 不定期');
    await act(async () => root.render(<Tree selectedCodes={new Set(['COMP1000'])} />));
    expect(label('COMP1000')).toBe('COMP1000 · 已完成');
    expect(actions('COMP1000')).toEqual(['section', 'offering-history']);
});

test('歷史模式只列所選學期之前的紀錄，選學期後待清單收起再查班別', async () => {
    mockCoursePlan.activeCoursePeriod = previous;
    mockCoursePlan.previousCoursePeriod = null;
    await mount();

    expect(loadCourseOfferings).toHaveBeenCalledWith(previous, expect.any(Function), false);
    expect(label('COMP1000')).toBe('COMP1000 · 該學期開課');
    expect(label('COMP2000')).toBe('COMP2000 · 不定期');
    await pressMenu('COMP2000', 'offering-history');
    expect(mockSheet.visible).toBe(true);
    expect([...mockButtons.keys()].filter(key => key.includes('學期'))).toEqual(['25/26 第1學期 · 開課', '18/19 第2學期 · 開課']);
    expect(openLocalCourse).not.toHaveBeenCalled();

    await act(async () => mockButtons.get('18/19 第2學期 · 開課').onPress());
    expect(mockHideSheet).toHaveBeenCalledTimes(1);
    expect(openLocalCourse).not.toHaveBeenCalled();

    await act(async () => mockSheet.onClose());
    expect(openLocalCourse).toHaveBeenCalledWith(expect.objectContaining({
        params: {
            courseCode: 'COMP2001',
            programmeLevel: 'undergraduate',
            historicalPeriod: { year: 2018, sem: '2', id: '2018-2', academicYear: '18/19', isHistorical: true },
            referenceOnly: true,
            entrySource: 'study_plan',
        },
    }));
});

test('索引未齊而背景更新失敗時，保留已知紀錄及避免顯示零開課', async () => {
    getBundledCourseOfferings.mockReturnValue({
        ...index,
        periods: index.periods.slice(0, 15),
        courses: { UG: { COMP2001: [14], COMP3000: [4] }, PG: {}, unclassified: {} },
    });
    loadCourseOfferings.mockRejectedValue(new Error('offline'));
    await mount();

    expect(label('COMP2000')).toBe('COMP2000');
    expect(label('COMP4000')).toBe('COMP4000');
    expect(actions('COMP4000')).toEqual(['offering-history']);
    await pressMenu('COMP2000', 'offering-history');
    expect(mockButtons.has('25/26 第1學期 · 開課')).toBe(true);
});

test('本科預選保留原有選單界限', async () => {
    mockCoursePlan.courseMode = 'preEnroll';
    await mount();

    expect(label('COMP1000')).toBe('COMP1000');
    expect(actions('COMP1000')).toEqual([]);
    expect(actions('COMP2000')).toEqual([]);
    expect(loadCourseOfferings).not.toHaveBeenCalled();
});

import { dirname } from 'node:path';
import React, { act } from 'react';

import { getBundledCourseOfferings, loadCourseOfferings } from '../../../../../../utils/courseOfferings';
import { openLocalCourse, handleCourseInfoMenuAction } from '../../../utils/courseInfoMenu';
import StudyPlanTree from '../StudyPlanTree';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

let mockCoursePlan;
let mockMenus;
let mockButtons;
let mockSheet;
const mockHideSheet = jest.fn();

jest.mock('@react-navigation/native', () => ({
    useIsFocused: () => true,
    useNavigation: () => ({}),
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
    } else if (Array.isArray(props.children) && typeof props.children[0]?.props?.children === 'string') {
        mockButtons.set(props.children[0].props.children, props);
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
            featuresScreen: {},
            featureIconTones: { green: {}, orange: {} },
        },
    }),
}));
jest.mock('../../../../../../contexts/ReducedMotionContext', () => ({ useAppReducedMotion: () => false }));
jest.mock('../../../../../../utils/trigger', () => ({ trigger: jest.fn() }));
jest.mock('../../../../../../utils/checkCoursesKits', () => ({ getBundledCourseOfferings: jest.fn() }));
jest.mock('../../../../../../utils/storageKits', () => ({}));
jest.mock('../../../../../../utils/pathMap', () => ({}));
jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../../../../utils/courseOfferings', () => {
    const { getCourseOfferingHistory } = jest.requireActual('../../../../../../utils/courseOfferings');
    return { getCourseOfferingHistory, getBundledCourseOfferings: jest.fn(), loadCourseOfferings: jest.fn() };
});
jest.mock('../../../context/CoursePlanContext', () => ({ useCoursePlan: () => mockCoursePlan }));
jest.mock('../../../context/LocalCourseInspectorContext', () => ({ useLocalCourseInspector: () => null }));
jest.mock('../../../utils/courseInfoMenu', () => ({
    getCourseInfoMenuActions: ({ includeSection, previousSemester }) => includeSection
        ? [{ id: previousSemester ? 'previous-section' : 'section' }]
        : [],
    handleCourseInfoMenuAction: jest.fn(),
    openLocalCourse: jest.fn(),
}));

const codes = ['COMP1000', 'COMP2000', 'COMP3000', 'COMP4000'];
const plan = { courses: {}, years: codes.map(code => ({ code })) };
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

const mount = () => act(async () => {
    root.render(<StudyPlanTree plan={plan} selectedCodes={new Set()} currentCodes={new Set()} onToggle={onToggle} />);
});
const label = code => mockMenus.get(code).children.props.accessibilityLabel;
const actions = code => mockMenus.get(code).actions.map(action => action.id);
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
        planCredits: { codes: new Set() },
    };
    getBundledCourseOfferings.mockReturnValue(index);
    loadCourseOfferings.mockResolvedValue(index);
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
});

test('本學期及上學期標籤優先，按需用實際課號開啟上學期班別', async () => {
    await mount();

    expect(loadCourseOfferings).toHaveBeenCalledWith(current, expect.any(Function));
    expect(label('COMP1000')).toBe('COMP1000 · 開課');
    expect(label('COMP2000')).toBe('COMP2000 · 上學期開課');
    expect(label('COMP3000')).toBe('COMP3000 · 最近開課 20/21 第1學期');
    expect(label('COMP4000')).toBe('COMP4000 · 暫無開課紀錄');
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
        },
    }));

    await act(async () => mockButtons.get('COMP2000').onPress());
    expect(onToggle).toHaveBeenCalledWith('COMP2000');
});

test('歷史模式只列所選學期之前的紀錄，選學期後待清單收起再查班別', async () => {
    mockCoursePlan.activeCoursePeriod = previous;
    mockCoursePlan.previousCoursePeriod = null;
    await mount();

    expect(loadCourseOfferings).toHaveBeenCalledWith(previous, expect.any(Function));
    expect(label('COMP1000')).toBe('COMP1000 · 該學期開課');
    expect(label('COMP2000')).toBe('COMP2000 · 最近開課 25/26 第1學期');
    await pressMenu('COMP2000', 'offering-history');
    expect(mockSheet.visible).toBe(true);
    expect([...mockButtons.keys()].filter(key => key.includes('學期'))).toEqual(['25/26 第1學期', '18/19 第2學期']);
    expect(openLocalCourse).not.toHaveBeenCalled();

    await act(async () => mockButtons.get('18/19 第2學期').onPress());
    expect(mockHideSheet).toHaveBeenCalledTimes(1);
    expect(openLocalCourse).not.toHaveBeenCalled();

    await act(async () => mockSheet.onClose());
    expect(openLocalCourse).toHaveBeenCalledWith(expect.objectContaining({
        params: {
            courseCode: 'COMP2001',
            programmeLevel: 'undergraduate',
            historicalPeriod: { year: 2018, sem: '2', id: '2018-2', academicYear: '18/19', isHistorical: true },
            referenceOnly: true,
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

    expect(label('COMP2000')).toBe('COMP2000 · 已知開課 25/26 第1學期');
    expect(label('COMP4000')).toBe('COMP4000');
    expect(actions('COMP4000')).toEqual(['offering-history']);
    await pressMenu('COMP2000', 'offering-history');
    expect(mockButtons.has('25/26 第1學期')).toBe(true);
});

test('本科預選保留原有選單界限', async () => {
    mockCoursePlan.courseMode = 'preEnroll';
    await mount();

    expect(label('COMP1000')).toBe('COMP1000');
    expect(actions('COMP1000')).toEqual([]);
    expect(loadCourseOfferings).not.toHaveBeenCalled();
});

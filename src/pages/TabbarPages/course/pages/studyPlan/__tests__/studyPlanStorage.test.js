import { dirname } from 'node:path';
import React, { act } from 'react';
import { Alert } from 'react-native';

import { getLocalStorage, setLocalStorage } from '../../../../../../utils/storageKits';
import StudyPlan from '../index';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));
const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
let mockCoursePlan;
let mockTree;
let mockImport;
let mockRetry;
let root;

jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('@react-navigation/bottom-tabs', () => ({
    BottomTabBarHeightContext: jest.requireActual('react').createContext(0),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
jest.mock('phosphor-react-native/src/icons/Info', () => ({ Info: () => null }));
jest.mock('../../../../../../components/ThemeContext', () => ({
    uiStyle: { defaultText: {} },
    useTheme: () => ({ theme: { black: {}, tonal: {}, featureIconTones: { orange: {} } } }),
}));
jest.mock('../../../../../../components/AppText', () => 'Text');
jest.mock('../../../../../../components/SheetActionButton', () => 'SheetButton');
jest.mock('../../../../../../components/ScalePressable', () => props => {
    if (props.children.props?.children === '重試') mockRetry = props.onPress;
    return props.children;
});
jest.mock('../../../../../../components/SegmentedTabControl', () => () => null);
jest.mock('../../../../../../contexts/ProgrammeLevelContext', () => ({
    useProgrammeLevel: () => ({ programmeLevel: mockCoursePlan.programmeLevel }),
}));
jest.mock('../../../../../../utils/windowSizeClass', () => ({ WIDE_CONTENT_MAX_WIDTH: 960 }));
jest.mock('../../../../../../utils/storageKits', () => ({ getLocalStorage: jest.fn(), setLocalStorage: jest.fn() }));
jest.mock('../../../../../../utils/firebaseAnalytics', () => ({ logToFirebase: jest.fn() }));
jest.mock('../../../../../../utils/trigger', () => ({ trigger: jest.fn() }));
jest.mock('../../../../../../utils/checkCoursesKits', () => ({}));
jest.mock('../../../../../../utils/pathMap', () => ({}));
jest.mock('../../../context/CourseChromeContext', () => ({ useCourseChrome: () => ({ topChromeHeight: 0 }) }));
jest.mock('../../../context/CoursePlanContext', () => ({ useCoursePlan: () => mockCoursePlan }));
jest.mock('../useStudyPlanOfferings', () => () => ({}));
jest.mock('../StudyPlanCredits', () => () => null);
jest.mock('../StudyPlanImport', () => props => { mockImport = props; return null; });
jest.mock('../StudyPlanTree', () => props => { mockTree = props; return null; });

const record = {
    plan: { undergraduate: true, major: 'FST-TEST', courses: { CISC1000: { credits: 3 } }, years: [], credits: {} },
    selected: [],
};
const render = () => act(async () => root.render(<StudyPlan />));

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    global.IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot();
    mockTree = mockImport = mockRetry = null;
    mockCoursePlan = {
        programmeLevel: 'undergraduate', catalogReady: true, planReady: true, planSlots: [],
        planCredits: { codes: new Set(['CISC1000']), unitsByCode: new Map([['CISC1000', 3]]) },
    };
    getLocalStorage.mockImplementation(async key => key === 'ARK_StudyPlan_v1' ? record : undefined);
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalAct;
    jest.restoreAllMocks();
});

test('澳門時間每半分鐘更新，課節不變時沿用集合，結束時移除上課標記', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-21T01:00:00Z') });
    try {
        mockCoursePlan.planSlots = [{
            'Course Code': 'CISC1000', Day: 'MON', 'Time From': '09:00', 'Time To': '09:01',
        }];
        await render();
        const current = mockTree.currentCodes;
        expect([...current]).toEqual(['CISC1000']);
        await act(async () => { jest.advanceTimersByTime(30000); });
        expect(mockTree.currentCodes).toBe(current);
        await act(async () => { jest.advanceTimersByTime(30000); });
        expect(mockTree.currentCodes.size).toBe(0);
    } finally {
        jest.useRealTimers();
    }
});

test('讀取失敗禁止首次匯入覆蓋舊記錄，重試後可讀回', async () => {
    getLocalStorage.mockResolvedValueOnce(new Error('read'));
    await render();
    expect(mockImport).toBeNull();
    await act(async () => mockRetry());
    expect(mockTree.plan.major).toBe('FST-TEST');
    expect(setLocalStorage).not.toHaveBeenCalled();
});

test.each([{ programmeLevel: 'postgraduate' }, { planReady: false, planLoadError: new Error('read') }])(
    '錯誤學制或讀取失敗時不計入在修學分 %p', async options => {
        Object.assign(mockCoursePlan, options);
        await render();
        expect(mockTree.alignedCredits.codes.size).toBe(0);
        expect(mockTree.plan.inProgress).toBeUndefined();
    },
);

test('同學制能對應在修課程，勾選寫入失敗時保留舊狀態', async () => {
    await render();
    expect(mockTree.alignedCredits.codes.has('CISC1000')).toBe(true);
    setLocalStorage.mockResolvedValueOnce(new Error('write'));
    await act(async () => { await mockTree.onToggle('CISC1000'); });
    expect(mockTree.selectedCodes.has('CISC1000')).toBe(false);
    expect(Alert.alert).toHaveBeenCalledWith('study plan', '未能儲存變更，請再試一次。');
});

import { dirname } from 'node:path';
import React, { act } from 'react';
import { Alert, StyleSheet } from 'react-native';

import CourseMoreMenu from '../components/CourseMoreMenu';
import { CourseChromeProvider } from '../context/CourseChromeContext';
import { TimetableDifferences, TimetableReimport } from '../components/TimetableImportReview';
import { getTimetableDifferences } from '../utils/importedTimetable';
import { parseTimetableImport } from '../utils/parseImportData';
import { trigger } from '../../../../utils/trigger';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

let mockPlan;
let root;
const previousAct = global.IS_REACT_ACT_ENVIRONMENT;
const onClose = jest.fn();
const term = { year: 2026, sem: '2' };
const input = '08:30-09:45, CSCI2005-001 (Lecture) -- E22-G012';
const course = {
    'Course Code': 'CSCI2005', Section: '001', 'Lecture / Lab': 'Lecture',
    Day: 'MON', 'Time From': '08:30', 'Time To': '09:45', Classroom: 'E22-G010',
};

jest.mock('@shopify/flash-list', () => ({
    FlashList: ({ data, renderItem, keyExtractor, ListHeaderComponent, ListFooterComponent }) => (
        <>
            {ListHeaderComponent}
            {data.map(item => jest.requireActual('react').cloneElement(renderItem({ item }), { key: keyExtractor(item) }))}
            {ListFooterComponent}
        </>
    ),
}));
jest.mock('react-native-keyboard-controller', () => ({ KeyboardAwareScrollView: 'ScrollView' }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('../components/TimetableShareSheet', () => () => null);
jest.mock('../components/TimetableGuide', () => () => null);
jest.mock('../../../../components/ControlledActionSheet', () => ({ visible, children }) => visible ? children : null);
jest.mock('../../../../contexts/ReducedMotionContext', () => ({ useAppReducedMotion: () => false }));
jest.mock('../../../../utils/courseNavigation', () => ({ COURSE_TIMETABLE_SEGMENT: 'timetable' }));
jest.mock('../../../../utils/storageKits', () => ({ getLocalStorage: async () => true }));
jest.mock('phosphor-react-native/src/icons/ArrowsClockwise', () => ({ ArrowsClockwise: () => null }));
jest.mock('phosphor-react-native/src/icons/Books', () => ({ Books: () => null }));
jest.mock('phosphor-react-native/src/icons/CalendarBlank', () => ({ CalendarBlank: () => null }));
jest.mock('phosphor-react-native/src/icons/CalendarDot', () => ({ CalendarDot: () => null }));
jest.mock('phosphor-react-native/src/icons/CalendarDots', () => ({ CalendarDots: () => null }));
jest.mock('phosphor-react-native/src/icons/Check', () => ({ Check: () => null }));
jest.mock('phosphor-react-native/src/icons/CheckCircle', () => ({ CheckCircle: () => null }));
jest.mock('phosphor-react-native/src/icons/PlusCircle', () => ({ PlusCircle: () => null }));
jest.mock('phosphor-react-native/src/icons/CaretRight', () => ({ CaretRight: () => null }));
jest.mock('phosphor-react-native/src/icons/ClipboardText', () => ({ ClipboardText: () => null }));
jest.mock('phosphor-react-native/src/icons/Cloud', () => ({ Cloud: () => null }));
jest.mock('phosphor-react-native/src/icons/DotsThree', () => ({ DotsThree: () => null }));
jest.mock('phosphor-react-native/src/icons/Export', () => ({ Export: () => null }));
jest.mock('phosphor-react-native/src/icons/Info', () => ({ Info: () => null }));
jest.mock('phosphor-react-native/src/icons/Trash', () => ({ Trash: () => null }));
jest.mock('phosphor-react-native/src/icons/X', () => ({ X: () => null }));
jest.mock('expo-clipboard', () => ({}));
jest.mock('react-native-simple-toast', () => ({ show: jest.fn() }));
jest.mock('i18next', () => ({ t: key => key }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key, values) => key.replace(/{{(\w+)}}/g, (token, name) => values?.[name] ?? token),
    }),
}));
jest.mock('../../../../components/AppText', () => 'Text');
jest.mock('../../../../components/AppTextInput', () => 'TextInput');
jest.mock('../../../../components/AnimatedActionIcon', () => () => null);
jest.mock('../../../../components/IconMotion', () => ({ children }) => children);
jest.mock('../../../../components/SegmentedTabControl', () => 'SegmentedTabControl');
jest.mock('../../../../components/ScalePressable', () => 'Button');
jest.mock('../../../../components/ThemeContext', () => ({
    uiStyle: { defaultText: {} },
    useTheme: () => ({ theme: { black: {}, tonal: {}, featuresScreen: {}, unread: 'red' } }),
}));
jest.mock('../../../../utils/browser', () => ({}));
jest.mock('../../../../utils/pathMap', () => ({}));
jest.mock('../../../../utils/firebaseAnalytics', () => ({ logToFirebase: jest.fn() }));
jest.mock('../../../../utils/trigger', () => ({ trigger: jest.fn() }));
jest.mock('../context/CoursePlanContext', () => ({ useCoursePlan: () => mockPlan }));

const textContent = node => typeof node === 'string' ? node : node.children.map(textContent).join('');
const labels = () => root.container.queryAll(node => node.type === 'Text').map(textContent);
const highlighted = () => root.container.queryAll(node =>
    node.type === 'Text' && StyleSheet.flatten(node.props.style)?.color === 'red',
).map(textContent);
const field = () => root.container.queryAll(node => node.type === 'TextInput')[0].props;
const submit = () => root.container.queryAll(node => node.type === 'Button' && node.props.accessibilityLabel === '確認替換課表')[0].props;

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    root = createRoot();
    mockPlan = {
        activeCoursePeriod: term, planScope: 'test', catalogMetadata: { active: { updateTime: '2026-12-16' } },
        storedPlanItems: [{ 'Course Code': 'CSCI3000', Section: '002' }],
        sectionsByCourseCode: { CSCI2005: [course] },
        importFromISW: jest.fn(),
    };
});

afterEach(async () => {
    await act(async () => root.unmount());
    jest.restoreAllMocks();
    global.IS_REACT_ACT_ENVIRONMENT = previousAct;
});

test.each([true, false])('課表提示打開差異明細，再切換到重新導入，原生頂欄 %s', async nativeHeader => {
    const moreMenuRef = React.createRef();
    const props = { canClear: true, segment: 'timetable', programmeLevel: 'undergraduate' };
    mockPlan.timetableDifferences = getTimetableDifferences(parseTimetableImport(input, term).items, [course]);
    await act(async () => root.render(nativeHeader ? (
        <CourseMoreMenu {...props} ref={moreMenuRef} hideTrigger />
    ) : (
        <CourseChromeProvider moreMenuRef={moreMenuRef}>
            <CourseMoreMenu {...props} />
        </CourseChromeProvider>
    )));
    await act(async () => moreMenuRef.current.openDifferences());
    expect(labels()).toEqual(expect.arrayContaining([
        '課室不同', '手動檢查課表數據更新', '檢查官方SharePoint版本', '重新導入課表',
    ]));
    const reimport = root.container.queryAll(node => node.type === 'Text' && node.children[0] === '重新導入課表')[0];
    await act(async () => reimport.parent.parent.props.onPress());
    expect(field().value).toBe('');
    expect(submit().disabled).toBe(true);
});

test('差異明細顯示兩邊的課室，SIAPP 不指定星期', async () => {
    mockPlan.timetableDifferences = getTimetableDifferences(parseTimetableImport(input, term).items, [course]);
    await act(async () => root.render(<TimetableDifferences onClose={onClose} />));
    expect(labels()).toEqual(expect.arrayContaining([
        '課室不同', '08:30–09:45  E22-G012', '08:30–09:45  E22-G010',
        '部分課節未能辨認星期，只比對時間和課室。',
    ]));
    expect(highlighted()).toEqual(['E22-G012', 'E22-G010']);
});

test('同一班別逐節標紅，保留相同的星期、上課時間及課室原色', async () => {
    const web = [
        'TimeDay\tMon\tTue\tWed\tThur\tFri\tSat\tSun',
        '8:30\t08:30-09:45 CSCI2005(001)\nE22-G012\n(Lecture)\t-\t08:30-10:00 CSCI2005(001)\nE22-G010\n(Lecture)\t-\t-\t-\t-',
    ].join('\n');
    mockPlan.timetableDifferences = getTimetableDifferences(
        parseTimetableImport(web, term).items, [course, { ...course, Day: 'WED' }],
    );
    await act(async () => root.render(<TimetableDifferences onClose={onClose} />));
    expect(highlighted()).toEqual(['E22-G012', '10:00', 'E22-G010', '09:45']);
});

test('重新導入阻止無效課表，確認前預告移除項目，寫入失敗保留文字並可重試', async () => {
    await act(async () => root.render(<TimetableReimport onClose={onClose} />));
    for (const value of ['?', 'NONE1000(001)', 'Class Timetable (1st Semester of Academic Year 2026/2027) CSCI2005(001)']) {
        await act(async () => field().onChangeText(value));
        expect(submit().disabled).toBe(true);
    }
    await act(async () => field().onChangeText(input));
    expect(labels()).toContain('將移除：CSCI3000 (002)');
    expect(submit().disabled).toBe(false);
    expect(mockPlan.importFromISW).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
    mockPlan.importFromISW.mockResolvedValueOnce('failed').mockResolvedValueOnce('saved');
    await act(async () => submit().onPress());
    expect(field().value).toBe(input);
    expect(Alert.alert).toHaveBeenCalledWith('', '未能儲存課表，請再試一次。');
    expect(trigger.mock.calls).toEqual([['error']]);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => submit().onPress());
    expect(mockPlan.importFromISW).toHaveBeenCalledWith(input);
    expect(trigger.mock.calls).toEqual([['error'], ['success']]);
    expect(onClose).toHaveBeenCalledTimes(1);
});

test('完整匯入才通知上層在收起面板後安排評價邀請', async () => {
    const onSaved = jest.fn();
    await act(async () => root.render(<TimetableReimport onClose={onClose} onSaved={onSaved} initialText={input} />));
    mockPlan.importFromISW.mockResolvedValueOnce('saved');
    await act(async () => submit().onPress());
    expect(onSaved).toHaveBeenCalledTimes(1);
});

test.each(['partial', 'wrongPeriod', 'unmatched', 'unavailable'])('匯入結果為 %s 時只顯示提示，不震動', async status => {
    const onSaved = jest.fn();
    await act(async () => root.render(<TimetableReimport onClose={onClose} onSaved={onSaved} initialText={input} />));
    mockPlan.importFromISW.mockResolvedValueOnce(status);
    await act(async () => submit().onPress());
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
});

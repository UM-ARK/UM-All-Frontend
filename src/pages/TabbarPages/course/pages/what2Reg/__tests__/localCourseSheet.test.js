import { dirname } from 'node:path';
import React, { act } from 'react';

import CourseCard from '../components/CourseCard';
import FilterPanel from '../components/FilterPanel';
import { adpeMap, modeENStr, CMGEList, dayList } from '../constants/options';
import LocalCourseSheet from '../components/LocalCourseSheet';
import { logToFirebase, logScreenViewToFirebase } from '../../../../../../utils/firebaseAnalytics';
import { navigateToCourseTab } from '../../../../../../utils/courseNavigation';
import { openLink } from '../../../../../../utils/browser';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

const mockHide = jest.fn();
const mockCourse = {
    'Course Code': 'GEGA1000', 'Course Title': 'Macao and Chinese Civilization',
    'Teacher Information': 'LEE', Section: '002', Day: 'MON', 'Time From': '11:30', 'Time To': '12:45',
};
const navigation = { navigate: jest.fn(), isFocused: () => true };
const params = { courseCode: 'GEGA1000', programmeLevel: 'undergraduate', entrySource: 'course_search' };

jest.mock('../../../components/CourseTimeRangePicker', () => () => null);
jest.mock('../../../../../../components/TouchableScale', () => 'Button');
jest.mock('i18next', () => ({ t: key => key }));
jest.mock('@react-navigation/native', () => ({
    useFocusEffect: callback => jest.requireActual('react').useEffect(callback, [callback]),
}));
jest.mock('@react-navigation/elements', () => ({ HeaderHeightContext: jest.requireActual('react').createContext(0) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('react-native-reanimated', () => ({
    __esModule: true, default: { View: 'AnimatedView' },
    useAnimatedStyle: () => ({}), useSharedValue: value => ({ value }), withSpring: value => value,
    Easing: { bezier: jest.fn() }, ReduceMotion: { System: 'system' },
}));
jest.mock('@react-native-menu/menu', () => ({ MenuView: 'Menu' }));
jest.mock('@shopify/flash-list', () => ({
    FlashList: ({ data, renderItem, keyExtractor, ListHeaderComponent }) => (
        <>
            {ListHeaderComponent}
            {data.map((item, index) => jest.requireActual('react').cloneElement(renderItem({ item, index }), { key: keyExtractor(item) }))}
        </>
    ),
}));
jest.mock('../../../../../../components/ControlledActionSheet', () => ({
    __esModule: true,
    default: ({ ref, onOpen, onClose, children }) => {
        jest.requireActual('react').useImperativeHandle(ref, () => ({ hide: mockHide }));
        return jest.requireActual('react').createElement('SheetHost', { onOpen, onClose }, children);
    },
    ScrollView: 'ScrollView',
}));
jest.mock('../../../../../../components/AppText', () => 'Text');
jest.mock('../../../../../../components/DeepLinkShareButton', () => 'Share');
jest.mock('../../../../../../components/ScalePressable', () => 'Button');
jest.mock('../../../../../../components/SegmentedTabControl', () => 'Segments');
jest.mock('../../../../../../components/NativeHeaderSegmentControl', () => 'NativeSegments');
jest.mock('../../../../../../components/ThemeContext', () => ({
    uiStyle: { defaultText: {} }, useTheme: () => ({ theme: { black: {}, tonal: {} } }),
}));
jest.mock('../../../../info/home/search/components/PhosphorFeatureIcon', () => 'Icon');
jest.mock('../../../../../../contexts/AppShareContext', () => ({ useAppShare: () => ({}) }));
jest.mock('../../../../../../contexts/ProgrammeLevelContext', () => ({ useProgrammeLevel: () => ({ programmeLevel: 'undergraduate' }) }));
jest.mock('../../../../../../contexts/ReducedMotionContext', () => ({ useAppReducedMotion: () => true }));
jest.mock('../../../../../../utils/trigger', () => ({ trigger: jest.fn() }));
jest.mock('../../../../../../utils/glassEffect', () => ({ isLiquidGlassSupported: false }));
jest.mock('../../../../../../utils/storageKits', () => ({ getLocalStorage: async () => [] }));
jest.mock('../../../../../../utils/firebaseAnalytics', () => ({ logToFirebase: jest.fn(), logScreenViewToFirebase: jest.fn() }));
jest.mock('../../../../../../utils/browser', () => ({ openLink: jest.fn() }));
jest.mock('../../../../../../utils/courseNavigation', () => ({ navigateToCourseTab: jest.fn(), COURSE_SEARCH_SEGMENT: 'CourseSearchSegment' }));
jest.mock('../../../../../../utils/pathMap', () => ({ WHAT_2_REG: 'https://umeh.top', getOfficialCourseSearchUrl: code => code }));
jest.mock('../../../../../../utils/checkCoursesKits', () => ({ getCourseCatalog: async () => ({ Courses: [mockCourse] }) }));
jest.mock('../../../../../../static/UMCourses/courseCatalogs', () => ({}));
jest.mock('../../../../../../utils/featureSearch', () => ({ getUmWebSearchUrl: name => name }));

const previousAct = global.IS_REACT_ACT_ENVIRONMENT;
let root;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    root = createRoot();
});
afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = previousAct;
});

const find = (type, label) => root.container.queryAll(node => node.type === type &&
    (!label || node.props.accessibilityLabel === label))[0]?.props;
const open = async (options = {}) => act(async () => root.render(
    <LocalCourseSheet navigation={navigation} params={{ ...params, ...options }} onClose={jest.fn()} />,
));
const finishClosing = () => act(async () => find('SheetHost').onClose());

test('並排的選課階段和課程類型仍傳回原有篩選欄位和埋點類型', async () => {
    const onUpdateFilterOptions = jest.fn();
    const filterOptions = { mode: 'ad', option: 'CMRE', facultyName: 'FAH', depaName: 'DHIST' };
    await act(async () => root.render(
        <FilterPanel
            theme={{ black: {}, tonal: {} }}
            programmeLevel={params.programmeLevel}
            courseMode="ad"
            filterOptions={filterOptions}
            offerFacultyList={['FAH']}
            offerFacultyDepaListObj={{ FAH: ['DHIST'] }}
            unitMap={{}}
            depaMap={{}}
            adpeMap={adpeMap}
            modeENStr={modeENStr}
            CMGEList={CMGEList}
            dayList={dayList}
            onUpdateFilterOptions={onUpdateFilterOptions}
            trigger={jest.fn()}
        />,
    ));
    for (const label of ['Pre Enroll', 'GE']) {
        const button = root.container.queryAll(node => node.type === 'Button' && node.props.children?.props?.children === label)[0];
        button.props.onPress();
    }
    expect(onUpdateFilterOptions.mock.calls).toEqual([
        [{ ...filterOptions, mode: 'preEnroll' }, 'mode'],
        [{ ...filterOptions, option: 'GE' }, 'category'],
    ]);
});

test('點課程卡直接開詳情，保留搜尋來源、歷史學期和班別提示', async () => {
    const onResultClick = jest.fn();
    const historicalPeriod = { year: 2025, sem: 2 };
    const statuses = { '002': 'match' };
    await act(async () => root.render(
        <CourseCard
            item={{ ...mockCourse, searchMatch: { query: 'GEGA' } }}
            programmeLevel={params.programmeLevel}
            historicalPeriod={historicalPeriod}
            sectionInfo={{ statuses }}
            onResultClick={onResultClick}
        />,
    ));
    expect(find('Menu')).toBeUndefined();
    find('Button').onPress();
    expect(onResultClick).toHaveBeenCalledWith(true, { ...params, historicalPeriod, sectionStatuses: statuses });
});

test('面板沿用原有 LocalCourse 瀏覽，重複開啟回呼不多算', async () => {
    await open();
    find('SheetHost').onOpen();
    find('SheetHost').onOpen();
    await finishClosing();
    expect(logScreenViewToFirebase.mock.calls).toEqual([['LocalCourse'], ['CourseSearch']]);
});

test.each(['section', 'teacher'])('點 %s 列開選單，查看班別不直接加課', async variant => {
    await open();
    if (variant === 'teacher') await act(async () => find('Segments').onChange(1));
    const menu = find('Menu');
    expect(menu.shouldOpenOnLongPress).toBe(false);
    menu.onOpenMenu();
    expect(logToFirebase).toHaveBeenCalledWith('course_section_view', expect.objectContaining({
        source: `${variant}_menu`, section_code: 'Section 002', entry_source: 'course_search',
    }));
    expect(mockHide).not.toHaveBeenCalled();
    expect(navigateToCourseTab).not.toHaveBeenCalled();
    menu.onPressAction({ nativeEvent: { event: `${variant}-what2reg` } });
    expect(openLink).not.toHaveBeenCalled();
    await finishClosing();
    expect(openLink).toHaveBeenCalledWith('https://umeh.top/reviews/GEGA1000/LEE');
    expect(logToFirebase).toHaveBeenCalledWith('checkCourse', { courseCode: 'GEGA1000', teacher_lookup: 1, action: 'what2reg' });
});

test.each(['選單', '加號'])('%s 沿用同一加課入口，面板關閉後只傳一次班別', async method => {
    await open();
    if (method === '加號') find('Button', '添加至模擬課表 · Section 002').onPress();
    else find('Menu').onPressAction({ nativeEvent: { event: 'section-add-coursesim' } });
    expect(mockHide).toHaveBeenCalledTimes(1);
    expect(navigateToCourseTab).not.toHaveBeenCalled();
    await finishClosing();
    expect(navigateToCourseTab).toHaveBeenCalledTimes(1);
    expect(navigateToCourseTab).toHaveBeenCalledWith(navigation, { segment: 'timetable', entrySource: 'course_search', add: mockCourse });
    expect(logToFirebase.mock.calls.map(([name]) => name)).toEqual(['course_detail_view']);
});

test.each([
    ['選咩課', 'what2reg'], ['官方', 'official'], ['討論', 'harbor-discuss'], ['模擬課表預覽', 'coursesim'],
])('課程快捷操作「%s」保留 checkCourse 動作', async (label, action) => {
    await open();
    find('Button', label).onPress();
    await finishClosing();
    expect(logToFirebase).toHaveBeenCalledWith('checkCourse', { courseCode: 'GEGA1000', action });
    if (action === 'coursesim') {
        expect(navigateToCourseTab).toHaveBeenCalledWith(navigation, { segment: 'timetable', entrySource: 'course_search', courseCode: 'GEGA1000' });
    }
});

test('預選課保留課程入口，不顯示班別和排課', async () => {
    await open({ catalogSource: 'preenroll' });
    expect(find('Button', '官方')).toBeDefined();
    expect(find('Menu')).toBeUndefined();
    expect(find('Button', '模擬課表預覽')).toBeUndefined();
    expect(logToFirebase).toHaveBeenCalledWith('course_detail_view', expect.objectContaining({ catalog_source: 'preenroll' }));
});

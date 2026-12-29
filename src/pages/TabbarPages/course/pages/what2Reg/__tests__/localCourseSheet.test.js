import { dirname } from 'node:path';
import React, { act } from 'react';
import { StyleSheet } from 'react-native';

import What2Reg from '../index';
import CourseCard from '../components/CourseCard';
import FilterPanel from '../components/FilterPanel';
import { adpeMap, modeENStr, CMGEList, dayList } from '../constants/options';
import LocalCourseSheet, { LocalCourseSheetScreen } from '../components/LocalCourseSheet';
import LocalCourse from '../pages/LocalCourse';
import { getCourseInfoMenuActions, handleCourseInfoMenuAction, openLocalCourse } from '../../../utils/courseInfoMenu';
import { getOfferingHistoryRows, loadCourseOfferings } from '../../../../../../utils/courseOfferings';
import { logToFirebase, logScreenViewToFirebase } from '../../../../../../utils/firebaseAnalytics';
import { navigateToCourseTab } from '../../../../../../utils/courseNavigation';
import { openLink } from '../../../../../../utils/browser';
import CoursePlanContext from '../../../context/CoursePlanContext';
import { getCourseCatalogs, getHistoricalCourseCatalog } from '../../../../../../utils/checkCoursesKits';
import { getLocalStorage } from '../../../../../../utils/storageKits';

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
const mockIndex = {
    schemaVersion: 1, updatedAt: '2026-12-01',
    periods: Array.from({ length: 17 }, (_, i) => `${2018 + Math.floor(i / 2)}-${i % 2 + 1}`),
    courses: { UG: { GEGA1000: [16], HSCI1003: [14, 15] }, PG: { GEGA1000: [15] }, unclassified: {} },
    aliases: { HSCI1003: 'BMSC1003' },
};

jest.mock('../../../components/CourseTimeRangePicker', () => () => null);
jest.mock('../../../components/PlanCapsule', () => () => null);
jest.mock('../components/SearchBarSection', () => 'SearchInput');
jest.mock('../../../../../../components/TopScrollEdgeBackdrop', () => ({
    ScrollEdgeContent: ({ children }) => children,
}));
jest.mock('react-native-keyboard-controller', () => ({ KeyboardToolbar: 'Toolbar', KeyboardAwareScrollView: 'Scroll' }));
jest.mock('@react-navigation/bottom-tabs', () => ({
    BottomTabBarHeightContext: jest.requireActual('react').createContext(0),
}));
jest.mock('../../../../../../components/TouchableScale', () => 'Button');
jest.mock('i18next', () => ({ t: key => key }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key, values) => key.replace(/{{(\w+)}}/g, (token, name) => values?.[name] ?? token) }),
}));
jest.mock('phosphor-react-native/src/icons/CaretLeft', () => ({ CaretLeft: 'CaretLeft' }));
jest.mock('phosphor-react-native/src/icons/CaretRight', () => ({ CaretRight: 'Caret' }));
jest.mock('phosphor-react-native/src/icons/Calendar', () => ({ Calendar: 'Calendar' }));
jest.mock('phosphor-react-native/src/icons/CloudSlash', () => ({ CloudSlash: 'CloudSlash' }));
jest.mock('../../../../../../components/PageState', () => 'PageState');
jest.mock('../../../../../../components/Skeleton', () => ({ __esModule: true, default: 'Skeleton', SkeletonBone: 'Bone' }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: 'GestureRoot' }));
jest.mock('@react-navigation/native', () => ({
    useIsFocused: () => true,
    useNavigation: () => ({ isFocused: () => true }),
    NavigationContainerRefContext: jest.requireActual('react').createContext(null),
    StackActions: { pop: count => ({ type: 'POP', payload: { count } }) },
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
    FlashList: ({ data, renderItem, keyExtractor, ListHeaderComponent, onLoad }) => {
        const React = jest.requireActual('react');
        return React.createElement('ListHost', { onLoad, data }, ListHeaderComponent,
            data.map((item, index) => React.cloneElement(renderItem({ item, index }), { key: keyExtractor(item) })));
    },
}));
jest.mock('../../../../../../components/ControlledActionSheet', () => ({
    __esModule: true,
    default: ({ ref, onOpen, onClose, children, isModal, initialSnapIndex, snapPoints }) => {
        jest.requireActual('react').useImperativeHandle(ref, () => ({ hide: mockHide }));
        return jest.requireActual('react').createElement('SheetHost', { onOpen, onClose, isModal, initialSnapIndex, snapPoints }, children);
    },
    ScrollView: 'ScrollView',
}));
jest.mock('../../../../../../components/AppText', () => 'Text');
jest.mock('../../../../../../components/DeepLinkShareButton', () => ({
    __esModule: true, default: 'Share', getDeepLinkShareHeaderOptions: () => ({}),
}));
jest.mock('../../../../../../components/ScalePressable', () => 'Button');
jest.mock('../../../../../../components/SegmentedTabControl', () => 'Segments');
jest.mock('../../../../../../components/NativeHeaderSegmentControl', () => 'NativeSegments');
jest.mock('../../../../../../components/ThemeContext', () => ({
    uiStyle: { defaultText: {} }, useTheme: () => ({ theme: { black: {}, tonal: {}, featureIconTones: { orange: {} }, featuresScreen: {} } }),
}));
jest.mock('../../../../info/home/search/components/PhosphorFeatureIcon', () => 'Icon');
jest.mock('../../../../../../contexts/AppShareContext', () => ({ useAppShare: () => ({}) }));
jest.mock('../../../../../../contexts/ProgrammeLevelContext', () => ({ useProgrammeLevel: () => ({ programmeLevel: 'undergraduate' }) }));
jest.mock('../../../../../../contexts/ReducedMotionContext', () => ({ useAppReducedMotion: () => true }));
jest.mock('../../../../../../utils/trigger', () => ({ trigger: jest.fn() }));
jest.mock('../../../../../../utils/glassEffect', () => ({ isLiquidGlassSupported: false }));
jest.mock('../../../context/CoursePlanContext', () => {
    const React = jest.requireActual('react');
    const context = React.createContext(null);
    return { __esModule: true, default: context, useCoursePlan: () => React.useContext(context) };
});
jest.mock('../../../../../../utils/storageKits', () => ({ getLocalStorage: jest.fn(async () => []) }));
jest.mock('../../../../../../utils/firebaseAnalytics', () => ({ logToFirebase: jest.fn(), logScreenViewToFirebase: jest.fn() }));
jest.mock('../../../../../../utils/browser', () => ({ openLink: jest.fn() }));
jest.mock('../../../../../../utils/courseNavigation', () => ({ navigateToCourseTab: jest.fn(), COURSE_SEARCH_SEGMENT: 'CourseSearchSegment' }));
jest.mock('../../../../../../utils/pathMap', () => ({
    WHAT_2_REG: 'https://umeh.top', getOfficialCourseSearchUrl: code => code, ARK_COURSE_SHARE_URL: code => code,
}));
jest.mock('../../../../../../utils/appUpdateKits', () => ({}));
jest.mock('../../../../../../utils/courseOfferings', () => {
    const actual = jest.requireActual('../../../../../../utils/courseOfferings');
    return {
        ...actual,
        getBundledCourseOfferings: () => mockIndex,
        getOfferingHistoryRows: jest.fn(actual.getOfferingHistoryRows),
        loadCourseOfferings: jest.fn(async () => mockIndex),
        getCourseOfferingsRefreshDelay: () => 0,
    };
});
jest.mock('../../../../../../utils/checkCoursesKits', () => ({
    getRecentCoursePeriods: jest.requireActual('../../../../../../utils/checkCoursesKits').getRecentCoursePeriods,
    getCourseCatalogs: jest.fn(async () => ({
        adddropCatalog: { Courses: [mockCourse], academicYear: '26/27', sem: '1' },
        preenrollCatalog: { Courses: [mockCourse], academicYear: '26/27', sem: '2' },
    })),
    getHistoricalCourseCatalog: jest.fn(async () => ({ catalog: { Courses: [mockCourse] } })),
}));
// 讓停靠高度和字體縮放使用同一部 390 × 844 手機。
jest.mock('../../../../../../utils/windowSizeClass', () => ({ useWindowSizeClass: () => ({ width: 390, height: 844 }) }));
jest.mock('react-native-size-matters', () => ({
    scale: value => value * 390 / 350,
    verticalScale: value => value * 844 / 680,
    moderateScale: value => value,
}));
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

test('課名下只顯示狀態，點按才建立表格，可原地返回或從班別選單重開', async () => {
    await open();
    expect(getOfferingHistoryRows).not.toHaveBeenCalled();
    expect(loadCourseOfferings).toHaveBeenCalledWith(expect.objectContaining({ year: 2026, sem: '1' }), expect.any(Function), false);
    await act(async () => find('Button', '首次開課 · 歷年開課紀錄').onPress());
    expect(getOfferingHistoryRows).toHaveBeenCalledTimes(1);
    expect(root.container.queryAll(node => node.props?.children === '首次開課，選咩課可能暫無評價。')).toHaveLength(1);
    expect(find('Menu')).toBeUndefined();
    await act(async () => find('Button', '返回').onPress());
    const menu = find('Menu');
    expect(menu.actions).toContainEqual(expect.objectContaining({ id: 'offering-history', title: '歷年開課紀錄' }));
    await act(async () => menu.onPressAction({ nativeEvent: { event: 'offering-history' } }));
    expect(find('Button', '返回')).toBeDefined();
    expect(mockHide).not.toHaveBeenCalled();
});

test('預選按預選學期查詢，點歷年班別等課程面板關閉後才開唯讀頁', async () => {
    await open({ catalogSource: 'preenroll' });
    await act(async () => find('Button', '近期新開 · 曾開 1 次').onPress());
    expect(find('Button', '26/27 第2學期 · 所選學期')).toBeDefined();
    find('Button', '26/27 第1學期 · 開課').onPress();
    expect(mockHide).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).not.toHaveBeenCalled();
    await finishClosing();
    expect(navigation.navigate).toHaveBeenCalledWith('LocalCourseSheet', expect.objectContaining({
        courseCode: 'GEGA1000', referenceOnly: true,
        historicalPeriod: expect.objectContaining({ id: '2026-1', isHistorical: true }),
    }));
});

test('沿用容器索引，改號課可以在收起面板後用原課號查選咩課', async () => {
    const course = { ...mockCourse, 'Course Code': 'BMSC1003' };
    const shared = {
        programmeLevel: params.programmeLevel, catalogReady: true, offeringIndex: mockIndex,
        activeCoursePeriod: { year: 2026, sem: '1' }, sectionsByCourseCode: { BMSC1003: [course] },
    };
    await act(async () => root.render(
        <CoursePlanContext.Provider value={shared}>
            <LocalCourseSheet navigation={navigation} params={{ ...params, courseCode: 'BMSC1003' }} onClose={jest.fn()} />
        </CoursePlanContext.Provider>,
    ));
    expect(loadCourseOfferings).not.toHaveBeenCalled();
    await act(async () => find('Button', '原 HSCI1003 · 曾開 2 次').onPress());
    expect(find('Button', '25/26 第2學期 · 開課').accessibilityHint).toBe('查看 HSCI1003 班別');
    find('Button', '用 HSCI1003 查選咩課').onPress();
    expect(openLink).not.toHaveBeenCalled();
    await finishClosing();
    expect(openLink).toHaveBeenCalledWith('https://umeh.top/course/HSCI1003');
    expect(logToFirebase).toHaveBeenCalledWith('funcUse', { funcName: 'course_alias_reviews' });
});

test('共用查詢選單按需加入歷年紀錄，保留研究生及指定歷史學期', async () => {
    const options = { t: key => key, includeSection: false };
    const hasHistory = actions => actions.some(action => action.id === 'offering-history');
    expect(hasHistory(getCourseInfoMenuActions(options))).toBe(false);
    expect(hasHistory(getCourseInfoMenuActions({ ...options, includeOfferingHistory: true }))).toBe(true);
    const activeCoursePeriod = { year: 2025, sem: '2', id: '2025-2', isHistorical: true };
    handleCourseInfoMenuAction({
        actionId: 'offering-history', navigation, course: mockCourse, programmeLevel: 'postgraduate', activeCoursePeriod,
    });
    const [, next] = navigation.navigate.mock.calls[0];
    expect(next).toMatchObject({ initialView: 'history', programmeLevel: 'postgraduate', historicalPeriod: activeCoursePeriod });
    await open(next);
    expect(find('SheetHost').snapPoints).toEqual([100]);
    expect(find('Button', '返回')).toBeDefined();
    expect(find('Button', '25/26 第2學期 · 所選學期')).toBeDefined();
    await act(async () => find('Button', '返回').onPress());
    expect(find('Button', '首次開課 · 歷年開課紀錄')).toBeDefined();
});

test('獨立詳情頁在頂欄提供返回按鈕', async () => {
    const stack = { ...navigation, setOptions: jest.fn() };
    await act(async () => root.render(<LocalCourse navigation={stack} route={{ params }} />));
    await act(async () => find('Button', '首次開課 · 歷年開課紀錄').onPress());
    const back = stack.setOptions.mock.calls.at(-1)[0].headerRight();
    expect(back.props.accessibilityLabel).toBe('返回');
    await act(async () => back.props.onPress());
    expect(find('Menu')).toBeDefined();
});

test('研究生只讀取同學位的紀錄，索引未齊時保留中性入口', async () => {
    const shared = {
        programmeLevel: 'postgraduate', catalogReady: true, offeringIndex: mockIndex,
        activeCoursePeriod: { year: 2026, sem: '1' }, sectionsByCourseCode: { GEGA1000: [mockCourse] },
    };
    const render = index => act(async () => root.render(
        <CoursePlanContext.Provider value={{ ...shared, offeringIndex: index }}>
            <LocalCourseSheet navigation={navigation} params={{ ...params, programmeLevel: 'postgraduate' }} onClose={jest.fn()} />
        </CoursePlanContext.Provider>,
    ));
    await render(mockIndex);
    expect(find('Button', '近期新開 · 曾開 1 次')).toBeDefined();
    await render({ ...mockIndex, periods: [], courses: { UG: {}, PG: {}, unclassified: {} } });
    expect(find('Button', '首次開課 · 歷年開課紀錄')).toBeUndefined();
    await act(async () => find('Button', '歷年開課紀錄').onPress());
    expect(root.container.queryAll(node => node.props?.children === '部分學期的開課資料未能確認')).toHaveLength(1);
});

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

test('搵課同行卡片自然等高，搜尋、點選及關閉面板後仍保留搜尋文字', async () => {
    const courses = ['TEST1000', 'TEST2000'].map((code, index) => ({
        ...mockCourse, 'Course Code': code, 'Offering Unit': 'FST',
        'Course Title': index ? 'This title needs more space' : 'Short',
    }));
    const shared = {
        programmeLevel: params.programmeLevel, catalogReady: true, planReady: true, courseMode: 'ad',
        adddropCourseList: courses, activeCourseList: courses, activeCatalog: { Courses: courses },
        sectionsByCourseCode: { TEST1000: [courses[0]], TEST2000: [courses[1]] },
        storedPlanItems: [], planSlots: [], planCourseCodes: [], coursePeriodOptions: [],
        catalogMetadata: { adddrop: { updateTime: '2026-12-20' } },
    };
    getLocalStorage.mockResolvedValueOnce(undefined);
    await act(async () => root.render(
        <CoursePlanContext.Provider value={shared}>
            <What2Reg />
        </CoursePlanContext.Provider>,
    ));
    const grid = root.container.queryAll(node => node.type === 'ListHost')[0].parent;
    await act(async () => grid.props.onLayout({ nativeEvent: { layout: { width: 390 } } }));
    const cards = () => root.container.queryAll(node => node.parent?.type === 'Button' && StyleSheet.flatten(node.props.style)?.flexGrow === 1);
    expect(cards()).toHaveLength(2);
    const [first, second] = cards();
    expect(first.parent.parent).toBe(second.parent.parent);
    expect(first.parent.parent.props.style.alignItems).toBe('stretch');
    expect(first.props.onLayout).toBeUndefined();
    expect(StyleSheet.flatten(first.props.style).width).toBe(StyleSheet.flatten(second.props.style).width);
    await act(async () => find('SearchInput').onChangeText('TEST2'));
    expect(cards()).toHaveLength(1);
    await act(async () => cards()[0].parent.props.onPress());
    expect(find('SheetHost').snapPoints).toEqual([56, 100]);
    expect(getCourseCatalogs).not.toHaveBeenCalled();
    await finishClosing();
    expect(find('SearchInput').inputText).toBe('TEST2');
    expect(cards()).toHaveLength(1);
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

test('搵課面板沿用當前目錄索引和排課，保留衝突提示及班別操作', async () => {
    const existing = { ...mockCourse, 'Course Code': 'CISC1000' };
    const readCourses = jest.fn(() => [mockCourse, existing]);
    const shared = {
        programmeLevel: params.programmeLevel, catalogReady: true, planReady: true,
        activeCatalog: { get Courses() { return readCourses(); } },
        sectionsByCourseCode: { GEGA1000: [mockCourse] },
        storedPlanItems: [existing], planSlots: [existing],
    };
    await act(async () => root.render(
        <CoursePlanContext.Provider value={shared}>
            <LocalCourseSheet navigation={navigation} params={params} onClose={jest.fn()} />
        </CoursePlanContext.Provider>,
    ));
    expect(find('Menu')).toBeDefined();
    expect(find('Button', '添加至模擬課表 · Section 002')).toBeDefined();
    expect(root.container.queryAll(node => node.type === 'Text' &&
        node.props.children === '與 {{sections}} 衝突')).toHaveLength(1);
    expect(getCourseCatalogs).not.toHaveBeenCalled();
    expect(readCourses).not.toHaveBeenCalled();
    expect(getLocalStorage.mock.calls).toEqual([['ARK_StudyPlan_v1']]);
});

test('不同學期的班別不可使用當前目錄', async () => {
    const shared = {
        programmeLevel: params.programmeLevel, catalogReady: true, planReady: true,
        isHistoricalPeriod: true, activeCoursePeriod: { year: 2025, sem: '1' },
        sectionsByCourseCode: { GEGA1000: [{ ...mockCourse, Section: '003' }] },
    };
    await act(async () => root.render(
        <CoursePlanContext.Provider value={shared}>
            <LocalCourseSheet navigation={navigation} params={{ ...params, historicalPeriod: { year: 2025, sem: '2' } }} onClose={jest.fn()} />
        </CoursePlanContext.Provider>,
    ));
    expect(getHistoricalCourseCatalog).toHaveBeenCalledTimes(1);
    expect(find('Button', '添加至模擬課表 · Section 002')).toBeDefined();
});

test('面板沿用原有 LocalCourse 瀏覽，重複開啟回呼不多算', async () => {
    await open();
    expect(getCourseCatalogs).toHaveBeenCalledTimes(1);
    find('SheetHost').onOpen();
    find('SheetHost').onOpen();
    await finishClosing();
    expect(logScreenViewToFirebase.mock.calls).toEqual([['LocalCourse'], ['CourseSearch']]);
});

test('App 內課程連結保留指定班別，面板由導覽器記錄瀏覽及返回', async () => {
    getCourseCatalogs.mockResolvedValueOnce({
        adddropCatalog: { Courses: [{ ...mockCourse, Section: '001' }, mockCourse, { ...mockCourse, Section: '003' }] },
    });
    const stack = { ...navigation, goBack: jest.fn() };
    openLocalCourse({ navigation: stack, params: { courseCode: 'gega1000', focusSection: '2' } });
    expect(stack.navigate).toHaveBeenCalledWith('LocalCourseSheet', { courseCode: 'GEGA1000', focusSection: '2' });
    const route = { params: stack.navigate.mock.calls[0][1] };
    await act(async () => root.render(<LocalCourseSheetScreen navigation={stack} route={route} />));
    expect(find('SheetHost').isModal).toBe(false);
    find('SheetHost').onOpen();
    find('ListHost').onLoad();
    find('ListHost').onLoad();
    expect(find('ListHost').data.map(row => row.section)).toEqual(['002', '001', '003']);
    expect(logToFirebase.mock.calls.filter(([event]) => event === 'course_section_view')).toHaveLength(1);
    expect(logToFirebase).toHaveBeenCalledWith('course_section_view', expect.objectContaining({
        source: 'focused_section', section_code: 'Section 002',
    }));
    await finishClosing();
    expect(stack.goBack).toHaveBeenCalledTimes(1);
    expect(logScreenViewToFirebase).not.toHaveBeenCalled();
});

test('歷年開課唯讀面板不提供加課或模擬課表預覽', async () => {
    await open({ entrySource: 'study_plan', historicalPeriod: { year: 2025, sem: 2 }, referenceOnly: true });
    expect(find('Button', '模擬課表預覽')).toBeUndefined();
    expect(find('Button', '添加至模擬課表 · Section 002')).toBeUndefined();
    expect(find('Menu').actions.map(action => action.id)).toEqual([
        'section-harbor-discuss', 'section-what2reg', 'offering-history', 'section-search-teacher',
    ]);
    expect(logToFirebase).toHaveBeenCalledWith('course_detail_view', expect.objectContaining({
        catalog_source: 'historical', entry_source: 'study_plan',
    }));
});

test('計劃修讀的快捷預覽保留來源，關閉跨頁面板後才導航', async () => {
    const stack = {
        ...navigation,
        getState: () => ({ routes: [{ name: 'Tabbar' }, { name: 'LocalCourseSheet' }], index: 1 }),
        dispatch: jest.fn(),
    };
    const route = { params: { ...params, entrySource: 'study_plan' } };
    await act(async () => root.render(<LocalCourseSheetScreen navigation={stack} route={route} />));
    find('Button', '模擬課表預覽').onPress();
    expect(stack.dispatch).not.toHaveBeenCalled();
    jest.useFakeTimers();
    try {
        await finishClosing();
        expect(stack.dispatch).toHaveBeenCalledWith({ type: 'POP', payload: { count: 1 } });
        expect(navigateToCourseTab).not.toHaveBeenCalled();
        jest.runOnlyPendingTimers();
        expect(navigateToCourseTab).toHaveBeenCalledWith(stack, {
            segment: 'timetable', entrySource: 'study_plan', courseCode: 'GEGA1000',
        });
    } finally {
        jest.useRealTimers();
    }
});

test.each([[1, [56, 100]], [2, [66, 100]], [3, [100]]])('按 %i 個班別決定面板停靠高度', async (sectionCount, snapPoints) => {
    await open({ sectionCount });
    expect(find('SheetHost').snapPoints).toEqual(snapPoints);
    expect(find('SheetHost').initialSnapIndex).toBe(0);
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

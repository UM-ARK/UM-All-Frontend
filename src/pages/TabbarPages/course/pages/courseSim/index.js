import React, {
    useState,
    useEffect,
    useLayoutEffect,
    useRef,
    useCallback,
    useContext,
    useMemo,
} from 'react';
import {
    Animated,
    View,
    TouchableOpacity,
    Alert,
    StyleSheet,
    Keyboard,
    Platform,
    useWindowDimensions,
    LayoutAnimation,
} from 'react-native';

import { scale, verticalScale } from 'react-native-size-matters';
import { ClipboardText } from 'phosphor-react-native/src/icons/ClipboardText';
import { CalendarDots } from 'phosphor-react-native/src/icons/CalendarDots';
import { DownloadSimple } from 'phosphor-react-native/src/icons/DownloadSimple';
import { Warning } from 'phosphor-react-native/src/icons/Warning';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import moment from 'moment';
import Toast from 'react-native-simple-toast';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from 'i18next';
import {
    BottomSheetTextInput,
    BottomSheetScrollView,
    useBottomSheetScrollableCreator,
} from '@gorhom/bottom-sheet';
import { FlashList } from '@shopify/flash-list';
import { ScrollView } from 'react-native-gesture-handler';
import lodash from 'lodash';
import * as OpenCC from 'opencc-js';
import { useFocusEffect } from '@react-navigation/native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import {
    cancelAnimation,
    Easing,
    ReduceMotion,
    useSharedValue,
    withDelay,
    withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import PhosphorFeatureIcon from '../../../info/home/search/components/PhosphorFeatureIcon';
import Text from '../../../../../components/AppText';
import ScalePressable from '../../../../../components/ScalePressable';
import TextInput from '../../../../../components/AppTextInput';
import searchFieldStyles, {
    SEARCH_FIELD_CLEAR_ICON_SIZE,
    SEARCH_FIELD_ICON_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
} from '../../../../../components/searchFieldStyles';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../contexts/ReducedMotionContext';
import { openLink } from '../../../../../utils/browser';
import { overlayTabBarOffset } from '../../../../../utils/tabBarLayout';
import { UM_ISW, UM_ISW_NEW } from '../../../../../utils/pathMap';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { trigger } from '../../../../../utils/trigger';
import {
    getLocalStorage,
    setLocalStorage,
} from '../../../../../utils/storageKits';
import TouchableScale from '../../../../../components/TouchableScale';
import CustomBottomSheet from '../../../../../utils/BottomSheet';
import { useCourseChrome } from '../../context/CourseChromeContext';
import { useCoursePlan } from '../../context/CoursePlanContext';
import TopScrollEdgeBackdrop, {
    SCROLL_EDGE_FADE_HEIGHT,
} from '../../../../../components/TopScrollEdgeBackdrop';
import {
    getSectionFilterStatus,
    getSlotKey,
} from '../../hooks/useConflict';
import { normalizeImportText } from '../../utils/parseImportData';
import { importTimetable, showPlanError } from './utils/importTimetable';
import AddCourseFab from '../../components/AddCourseFab';
import CourseActionMenuCard from '../../components/CourseActionMenuCard';
import CourseTimeRangePicker from '../../components/CourseTimeRangePicker';
import { TIME_RANGE_PRESETS } from '../../constants';
import {
    getCourseInfoMenuActions,
    handleCourseInfoMenuAction,
} from '../../utils/courseInfoMenu';
import { useLocalCourseInspector } from '../../context/LocalCourseInspectorContext';
import courseImportStyles from '../../components/courseImportStyles';
import SegmentedTabControl from '../../../../../components/SegmentedTabControl';
import { COURSE_SEARCH_SEGMENT } from '../../../../../utils/courseNavigation';
import {
    getCourseDisplayTitle,
    getCourseSectionDisplayTitle,
} from '../what2Reg/utils/courseTitle';
import { getReplacementCourses } from './utils/replacementCourses';
import { getTimetableSectionLabel } from './utils/timetableLabels';
import useTimetableCourseChange from './utils/useTimetableCourseChange';
import {
    computeOverviewCourseFrames,
    resolveOverviewCanvasSize,
} from './utils/overviewLayout';
import {
    OVERVIEW_ALIGNMENT_MINUTES,
    OVERVIEW_COURSE_H_GAP,
    OVERVIEW_COURSE_H_PADDING,
    OVERVIEW_COURSE_V_GAP,
    OVERVIEW_HOUR_HEIGHT,
    OVERVIEW_MAX_COURSE_HEIGHT,
    OVERVIEW_MIN_COURSE_HEIGHT,
    OVERVIEW_RESERVED_HEIGHT,
} from './utils/overviewConfig';
import OverviewCourseCardContent from './components/OverviewCourseCardContent';
import TimetableCourseCard, { DepartingCourseCard, getTimetableParticlesPerCard } from './components/TimetableCourseCard';

const converter = OpenCC.Converter({ from: 'cn', to: 'tw' }); // 簡體轉繁體

/** 課表單一星期欄寬 */
const DAY_COLUMN_WIDTH = scale(135);
/** 課程卡片左右邊距 */
const COURSE_CARD_MARGIN = scale(5);
const COURSE_CARD_WIDTH = DAY_COLUMN_WIDTH - COURSE_CARD_MARGIN * 2;
const dayList = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const timeFrom = '00:00';
const timeTo = '23:59';
const TIMETABLE_VIEW_STORAGE_KEY = 'ARK_Course_TimetableView';
const COURSE_REMOVAL_DURATION = 290;
const COURSE_PARTICLE_DELAY = 50;
const COURSE_ACTION_SHEET_COLLAPSE = { duration: 180, easing: Easing.bezier(0.23, 1, 0.32, 1) };

// 將 HH:mm 時間轉為Date對象，用於排序
function toDateTime(time) {
    var [hours, minutes] = time.split(':');
    return new Date(0, 0, 0, hours, minutes); // 使用一个固定的日期
}

/** 將 HH:mm 轉成當日分鐘數。 */
function toMinutes(time) {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
}

const daySorter = {
    MON: 1,
    TUE: 2,
    WED: 3,
    THU: 4,
    FRI: 5,
    SAT: 6,
    SUN: 7,
};
// 按星期一到星期天排序
const daySort = objArr => {
    return lodash.sortBy(objArr, item => daySorter[item.Day]);
};

const isTimetableView = value =>
    value === 'detail' || value === 'overview';

/** 課表欄內使用的固定尺寸課程卡片選單。 */
function TimetableCourseMenuCard({
    actions,
    onPressAction,
    onPress,
    backgroundColor,
    cardMotion,
    children,
}) {
    return (
        <TimetableCourseCard
            actions={actions}
            onPressAction={onPressAction}
            onOpen={onPress}
            {...cardMotion}
            menuStyle={{
                alignSelf: 'center',
                width: COURSE_CARD_WIDTH,
                margin: COURSE_CARD_MARGIN,
            }}
            cardStyle={{
                width: COURSE_CARD_WIDTH,
                backgroundColor,
                borderRadius: scale(12),
                paddingHorizontal: scale(8),
                paddingVertical: verticalScale(7),
                alignItems: 'center',
                justifyContent: 'center',
            }}>
            {children}
        </TimetableCourseCard>
    );
}

/**
 * 課表段落。
 *
 * @param {object} route 段落路由；分屏時由 course/index.js 拆出嵌套參數後傳入，形狀相同
 * @param {object} navigation 段落導航；分屏時 setParams 由容器代理
 * @param {boolean} [isSplitPane] 是否與搵課左右分屏：搵課就在左欄，FAB 不再提供「切到搵課」
 */
function CourseSim({ route, navigation, isSplitPane = false }) {
    const inspector = useLocalCourseInspector();
    // 課程資料與排課狀態一律來自 CoursePlanProvider，本段落不再自行持有
    const {
        catalogMetadata,
        programmeLevel,
        planScope: timetableScope,
        activeCoursePeriod,
        isHistoricalPeriod,
        courseTimeList,
        activeCourseList,
        planList,
        planSlots,
        planCourseCodes,
        commitPlan,
        addCourse,
        addAllSections,
        dropCourse,
        dropAllSections,
        conflictSlotKeys,
        timetableDifferences,
        importFromISW,
    } = useCoursePlan();

    const academicYear = catalogMetadata?.active?.academicYear;
    const semester = catalogMetadata?.active?.sem;
    const searchEntry = useRef(null);
    const logAddedCourseSections = useCallback((courseCode, nextSlots, source, entrySource) => {
        const origin = source === 'navigation' ? entrySource
            : searchEntry.current?.code === courseCode ? searchEntry.current.entrySource : undefined;
        const selectedSections = new Set(planList
            .filter(item => item['Course Code'] === courseCode)
            .map(item => item.Section));
        for (const slot of nextSlots) {
            const section = slot.Section;
            if (slot['Course Code'] !== courseCode || !section || selectedSections.has(section)) {
                continue;
            }
            selectedSections.add(section);
            logToFirebase('course_timetable_add', {
                course_code: courseCode,
                programme_level: programmeLevel,
                ...(academicYear ? { academic_year: academicYear } : {}),
                ...(semester ? { semester: String(semester) } : {}),
                // 保留 001 等班別代碼的前導零，避免 GA4 當成數字。
                section_code: `Section ${section}`,
                section_count: 1,
                source,
                ...(['study_plan', 'course_search'].includes(origin) && { entry_source: origin }),
            });
        }
    }, [academicYear, planList, programmeLevel, semester]);

    const addCourseToTimetable = useCallback(async (courseRow, source, entrySource) => {
        const result = await addCourse(courseRow);
        if (result.status === 'saved') {
            logAddedCourseSections(courseRow['Course Code'], result.slots, source, entrySource);
        }
        return result;
    }, [addCourse, logAddedCourseSections]);

    // 首次 lazy 掛載若已帶 check，必須用初始 index 打開 sheet。
    // snapToIndex 在 layout 未完成時會被 gorhom 直接忽略。
    const initialCheckCode =
        typeof route.params?.check === 'string' && route.params.check.length > 0
            ? route.params.check
            : null;

    // state
    const [importTimeTableText, setImportTimeTableText] = useState(''); // 空課表引導的貼上導入
    const [useSIWeb, setUseSIWeb] = useState(true);
    // 必須是字串：web 的 <input> 收到 value={null} 會報錯並退化成非受控
    const [searchText, setSearchText] = useState(initialCheckCode ?? '');
    const [perSearchText, setPerSearchText] = useState(null);

    const [dayFilterChoice, setDayFilterChoice] = useState(null);
    const [timeFilterFrom, setTimeFilterFrom] = useState(timeFrom);
    const [timeFilterTo, setTimeFilterTo] = useState(timeTo);
    const [showTimePicker, setShowTimePicker] = useState(false);
    // null：尚未讀完上次具體／概覽；讀完前不渲染課表，避免先閃 detail
    const [timetableView, setTimetableView] = useState(null);
    const [courseRemoval, setCourseRemoval] = useState(null);
    const removalProgress = useSharedValue(0);
    const reducedMotion = useAppReducedMotion();
    const courseChange = useTimetableCourseChange({
        scope: timetableScope,
        view: timetableView,
        planSlots,
        planCourseCodes,
        conflictSlotKeys,
        reducedMotion,
        startDelay: COURSE_PARTICLE_DELAY,
    });
    const { play: playTimetableCourseChange } = courseChange;
    const playCourseChange = useCallback(async (updatePlan, options) => {
        const started = await playTimetableCourseChange(async () => {
            const result = await updatePlan();
            if (result.status !== 'saved') {
                showPlanError(result.status);
                return null;
            }
            return result.slots;
        }, options);
        if (started) {
            setCourseRemoval(null);
        }
        return started !== null;
    }, [playTimetableCourseChange]);
    const visibleRemoval = courseRemoval?.scope === timetableScope ? courseRemoval : null;
    const visibleSnapshot = visibleRemoval ?? courseChange.snapshot;
    const visiblePlanSlots = visibleSnapshot?.planSlots ?? planSlots;
    const visiblePlanCourseCodes = visibleSnapshot?.planCourseCodes ?? planCourseCodes;
    const visibleConflictSlotKeys = visibleSnapshot?.conflictSlotKeys ?? conflictSlotKeys;
    const visibleSlotsByDay = useMemo(() => lodash.groupBy(visiblePlanSlots, 'Day'), [visiblePlanSlots]);
    const planCourseCounts = useMemo(() => lodash.countBy(planList, 'Course Code'), [planList]);
    const particleCardCount = visibleRemoval?.slotKeys.size ??
        (courseChange.arrivals?.size ?? 0) + courseChange.departingCards.length;
    const particlesPerCard = reducedMotion ? 0 : getTimetableParticlesPerCard(particleCardCount);

    const [hasOpenCourseSearch, setHasOpenCourseSearch] = useState(
        !!initialCheckCode,
    );
    // 與 CustomBottomSheet 的 index 同步；關閉時須回到 -1，避免 prop 殘留把 sheet 拉回
    const [sheetIndex, setSheetIndex] = useState(initialCheckCode ? 1 : -1);
    // 已掛載後再帶 check 時 bump key remount，交給 animateOnMount 等 layout
    const [sheetKey, setSheetKey] = useState(0);
    // 每次開啟重掛平替列表，避免沿用上一輪超出內容範圍的 offset
    const [replacementListKey, setReplacementListKey] = useState(0);
    // 首次掛載已用初始 index 打開時，focus 清參不必再 remount
    const appliedInitialCheckRef = useRef(!!initialCheckCode);
    const [bottomSheetMode, setBottomSheetMode] = useState('search');
    const [replacementTarget, setReplacementTarget] = useState(null);
    const [replacementCourseCode, setReplacementCourseCode] = useState(null);
    const [replacementSearchText, setReplacementSearchText] = useState('');
    const [overviewViewportHeight, setOverviewViewportHeight] = useState(0);
    // 量自身寬度而非窗口：分屏時本段落只佔右欄，概覽的星期欄要按欄寬均分
    const [overviewViewportWidth, setOverviewViewportWidth] = useState(0);
    const [overviewWeekdayHeight, setOverviewWeekdayHeight] = useState(0);
    const [overviewReminderHeight, setOverviewReminderHeight] = useState(0);
    const [noticeHeight, setNoticeHeight] = useState(0);
    const differenceCount = new Set(timetableDifferences.map(item => item.code)).size;
    const [viewSwitcherHeight, setViewSwitcherHeight] = useState(0);

    useEffect(() => {
        let cancelled = false;

        getLocalStorage(TIMETABLE_VIEW_STORAGE_KEY).then(storedView => {
            if (cancelled) {
                return;
            }
            setTimetableView(
                isTimetableView(storedView) ? storedView : 'detail',
            );
        });

        return () => {
            cancelled = true;
        };
    }, []);

    useLayoutEffect(() => {
        if (!visibleRemoval) {
            if (courseRemoval) {
                setCourseRemoval(null);
            }
            return;
        }

        let cancelled = false;
        const finish = () => {
            if (!cancelled) {
                setCourseRemoval(null);
                visibleRemoval.onComplete();
            }
        };

        removalProgress.set(0);
        const animation = withTiming(1, {
            duration: reducedMotion ? 120 : COURSE_REMOVAL_DURATION,
            easing: Easing.linear,
            reduceMotion: ReduceMotion.Never,
        }, finished => {
            if (finished) {
                scheduleOnRN(finish);
            }
        });
        const delay = Math.max(0, visibleRemoval.startAt - Date.now());
        removalProgress.set(delay ? withDelay(delay, animation, ReduceMotion.Never) : animation);

        return () => {
            cancelled = true;
            cancelAnimation(removalProgress);
        };
    }, [courseRemoval, visibleRemoval, removalProgress, reducedMotion]);

    // ref
    const verScroll = useRef();
    // 導入框在引導頁底部，沿用原本的捲動位置會看不到新出現的差異提示。
    const differenceImportTime = timetableDifferences[0]?.importedAt;
    useEffect(() => {
        if (differenceImportTime) {
            verScroll.current?.scrollTo({ y: 0, animated: false });
        }
    }, [differenceImportTime]);

    const textSearchRef = useRef();
    const bottomSheetRef = useRef();
    const replacementListScrollable = useBottomSheetScrollableCreator({
        focusHook: useFocusEffect,
    });

    const { theme } = useTheme();
    const {
        themeColor,
        themeColorUltraLight,
        tonal,
        black,
        white,
        bg_color,
        unread,
        success,
        warning,
        TIME_TABLE_COLOR,
        featuresScreen,
        isLight,
    } = theme;

    const insets = useSafeAreaInsets();
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    const { topChromeHeight, useNativeLiquidGlassHeader, moreMenuRef } = useCourseChrome();
    const courseSimTopInset = topChromeHeight;
    const scrollY = useRef(new Animated.Value(0)).current;
    const handleTopScroll = useCallback(event => {
        scrollY.setValue(event.nativeEvent.contentOffset.y);
    }, [scrollY]);
    const tabBarHeight = useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    // iOS 原生 Tab 疊在場景上（含非液態玻璃）；Android JS Tab 已把內容推到 Tab 上方
    const floatingBottom = overlayTabBarOffset(tabBarHeight) + verticalScale(10);

    const s = StyleSheet.create({
        differenceNotice: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: scale(8),
            padding: scale(10),
            borderRadius: scale(12),
            backgroundColor: `${warning}18`,
        },
        differenceLabel: {
            ...uiStyle.defaultText,
            flex: 1,
            fontSize: scale(13),
            color: black.main,
        },
        firstUseText: {
            ...uiStyle.defaultText,
            color: black.third,
            fontWeight: 'bold',
            fontSize: scale(20),
            textAlign: 'center',
        },
        buttonContainer: {
            backgroundColor: themeColor,
            borderRadius: scale(10),
            padding: scale(10),
            margin: scale(10),
        },
        // 引導頁面樣式
        ...courseImportStyles({ black, white, themeColor, themeColorUltraLight, tonal }),
        footerText: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: scale(11),
            textAlign: 'center',
        },
        // 與搵課 FilterPanel classItmStyle 對齊
        filterButtonContainer: {
            borderRadius: scale(10),
            borderColor: black.third,
            marginHorizontal: scale(2),
        },
        searchResultText: {
            ...uiStyle.defaultText,
            color: black.third,
            textAlign: 'center',
        },
        courseCard: {
            margin: scale(3),
            padding: scale(5),
            borderRadius: scale(6),
            backgroundColor: tonal.primary15,
            borderWidth: 1,
            borderColor: themeColorUltraLight,
        },
        // 衝突：紅底 + 紅框，比單色邊框更易辨識
        conflictCourseCard: {
            backgroundColor: tonal.unread15,
            borderColor: unread,
        },
        // 可選：綠底 + 綠框，對應無衝突 Section
        successCourseCard: {
            backgroundColor: tonal.success15,
            borderColor: success,
        },
        sectionSearchCard: {
            width: '45%',
        },
    });

    const replacementResult = useMemo(
        () =>
            getReplacementCourses({
                targetSlot: replacementTarget,
                planSlots,
                planList,
                courseTimeList,
                adddropCourseList: activeCourseList,
            }),
        [
            replacementTarget,
            planSlots,
            planList,
            courseTimeList,
            activeCourseList,
        ],
    );
    const overviewRows = useMemo(() => {
        const rows = [];
        lodash
            .sortBy(visiblePlanSlots, course => toMinutes(course['Time From']))
            .forEach(course => {
                const start = toMinutes(course['Time From']);
                const currentRow = rows[rows.length - 1];

                if (
                    !currentRow ||
                    start - currentRow.start > OVERVIEW_ALIGNMENT_MINUTES
                ) {
                    rows.push({
                        start,
                        end: start,
                        courses: [course],
                    });
                    return;
                }

                currentRow.end = start;
                currentRow.courses.push(course);
            });

        return rows.map(row => ({
            start: row.start,
            end: row.end,
            coursesByDay: lodash.groupBy(row.courses, 'Day'),
        }));
    }, [visiblePlanSlots]);
    const overviewDays = useMemo(() => {
        const lastCourseDayIndex = lodash.max(
            visiblePlanSlots.map(course => daySorter[course.Day] - 1),
        );
        return dayList.slice(0, Math.max(lastCourseDayIndex ?? 4, 4) + 1);
    }, [visiblePlanSlots]);
    const overviewDayColumnWidth =
        (overviewViewportWidth || windowWidth) / overviewDays.length;
    const overviewStart = overviewRows[0]?.start ?? 0;
    const overviewEnd =
        lodash.max(visiblePlanSlots.map(course => toMinutes(course['Time To']))) ??
        overviewStart;
    const overviewDuration = Math.max(overviewEnd - overviewStart, 60);
    const measuredOverviewMaxHeight =
        overviewViewportHeight > 0 &&
            overviewWeekdayHeight > 0 &&
            overviewReminderHeight > 0 &&
            viewSwitcherHeight > 0
            ? overviewViewportHeight -
            courseSimTopInset -
            overviewWeekdayHeight -
            overviewReminderHeight -
            (differenceCount ? noticeHeight : 0) -
            floatingBottom -
            viewSwitcherHeight -
            scale(5) -
            verticalScale(10)
            : null;
    const overviewMaxHeight = Math.max(
        OVERVIEW_HOUR_HEIGHT,
        measuredOverviewMaxHeight ??
        windowHeight -
        (courseSimTopInset || insets.top) -
        overlayTabBarOffset(tabBarHeight) -
        OVERVIEW_RESERVED_HEIGHT,
    );
    // 預扣貼底擴展墊：最後一節矮卡可向下伸展，且總高仍落入可視區（無需翻頁）
    const { overviewHourHeight, overviewHeight } = resolveOverviewCanvasSize({
        courses: visiblePlanSlots,
        overviewStart,
        overviewEnd,
        overviewDuration,
        overviewMaxHeight,
        hourHeightCap: OVERVIEW_HOUR_HEIGHT,
        vGap: OVERVIEW_COURSE_V_GAP,
        maxCourseHeight: OVERVIEW_MAX_COURSE_HEIGHT,
        minCourseHeight: OVERVIEW_MIN_COURSE_HEIGHT,
    });
    const overviewFramesByDay = useMemo(() => {
        const framesByDay = {};
        overviewDays.forEach(day => {
            framesByDay[day] = computeOverviewCourseFrames({
                courses: visibleSlotsByDay[day] || [],
                overviewStart,
                hourHeight: overviewHourHeight,
                dayWidth: overviewDayColumnWidth,
                hPadding: OVERVIEW_COURSE_H_PADDING,
                hGap: OVERVIEW_COURSE_H_GAP,
                vGap: OVERVIEW_COURSE_V_GAP,
                maxHeight: OVERVIEW_MAX_COURSE_HEIGHT,
                minHeight: OVERVIEW_MIN_COURSE_HEIGHT,
                canvasBottom: overviewHeight,
            });
        });
        return framesByDay;
    }, [
        visibleSlotsByDay,
        overviewDays,
        overviewStart,
        overviewHourHeight,
        overviewDayColumnWidth,
        overviewHeight,
    ]);

    // 頁面是否聚焦監聽
    useFocusEffect(
        useCallback(() => {
            // 當頁面聚焦時執行，如存在add課傳參
            if (route.params?.add) {
                const { add, entrySource } = route.params;
                trigger();
                playCourseChange(() => addCourseToTimetable(add, 'navigation', entrySource));
                // 執行任務後，重置參數
                navigation.setParams({ add: undefined, entrySource: undefined });
            }

            // 如果有check傳參（頁面已掛載後再次帶入；首次掛載靠初始 sheetIndex）
            if (route.params?.check) {
                const { check, entrySource } = route.params;
                searchEntry.current = { code: check, entrySource };
                setBottomSheetMode('search');
                setReplacementTarget(null);
                setReplacementCourseCode(null);
                if (check.length > 0) {
                    setSearchText(check);
                }
                setHasOpenCourseSearch(true);
                // 執行任務後，重置參數
                navigation.setParams({ check: undefined, entrySource: undefined });

                if (appliedInitialCheckRef.current) {
                    // 首次掛載已用 index=1 交給 animateOnMount，勿再 remount
                    appliedInitialCheckRef.current = false;
                } else {
                    // 已掛載過：bump key 讓 sheet 以 index=1 重新掛載並等 layout
                    setSheetIndex(1);
                    setSheetKey(key => key + 1);
                }
            }

            return undefined;
        }, [route, navigation, addCourseToTimetable, playCourseChange]),
    );

    const collapseCourseSearch = () => {
        if (Keyboard.isVisible()) {
            Keyboard.dismiss();
        }
        setSheetIndex(0);
        bottomSheetRef.current?.snapToIndex(0, COURSE_ACTION_SHEET_COLLAPSE);
    };

    /** 立即更新排課資料，保留原卡位與顏色直到刪除動畫結束。 */
    const handleDropCourse = async (courseCode, section = null, fromSearch = false) => {
        trigger();
        courseChange.cancel();

        const removesAllSections = section === null;
        const slotKeys = new Set(
            planSlots.filter(course =>
                course['Course Code'] === courseCode &&
                (removesAllSections || course.Section === section),
            ).map(getSlotKey),
        );
        const onComplete = () => {
            if (removesAllSections) {
                verScroll.current?.scrollTo({ y: 0 });
            } else {
                Toast.show(t('已刪除課程', { ns: 'timetable', code: courseCode, section }));
            }
        };

        const result = removesAllSections
            ? await dropAllSections(courseCode)
            : await dropCourse({ 'Course Code': courseCode, Section: section });
        if (result.status !== 'saved') {
            showPlanError(result.status);
            return;
        }
        const startAt = Date.now() + COURSE_PARTICLE_DELAY;

        if (slotKeys.size === 0 || !timetableView) {
            onComplete();
            return;
        }

        if (fromSearch) {
            collapseCourseSearch();
        }
        setCourseRemoval({
            scope: timetableScope,
            slotKeys,
            planSlots,
            planCourseCodes,
            conflictSlotKeys,
            startAt,
            onComplete,
        });
    };

    const getCardColor = (course, courseCodes, conflictKeys) =>
        conflictKeys.has(getSlotKey(course))
            ? unread
            : TIME_TABLE_COLOR[lodash.indexOf(courseCodes, course['Course Code']) % TIME_TABLE_COLOR.length];

    const getTimetableCardMotion = slotKey => {
        const isRemoving = visibleRemoval?.slotKeys.has(slotKey);
        const changeMode = courseChange.sweeps?.has(slotKey)
            ? 'sweep'
            : courseChange.arrivals?.has(slotKey) ? 'arrive' : undefined;
        return {
            slotKey,
            registerCard: courseChange.registerCard,
            removalProgress: isRemoving ? removalProgress : undefined,
            changeMode,
            changeProgress: changeMode ? courseChange.progress : undefined,
            arrivalStart: courseChange.arrivalStart,
            sweepColor: black.main,
            particleCount: isRemoving || changeMode ? particlesPerCard : 0,
        };
    };

    const getDisplayedCourse = (course, slotKey) =>
        courseChange.revealNewSection ? course : courseChange.sweeps?.get(slotKey) ?? course;

    const renderDepartingCards = borderRadius => courseChange.departingCards.map(({ key, slot, frame, handoff }) => {
        const { planCourseCodes: previousCodes, conflictSlotKeys: previousConflicts } = courseChange.departingSnapshot;
        return (
            <DepartingCourseCard
                key={`departing-${key}`}
                frame={frame}
                color={getCardColor(slot, previousCodes, previousConflicts)}
                borderRadius={borderRadius}
                progress={courseChange.progress}
                handoff={handoff}
                particleCount={particlesPerCard}
            />
        );
    });

    const departingWidth = lodash.max(courseChange.departingCards.map(({ frame }) => frame.left + frame.width));
    const departingHeight = lodash.max(courseChange.departingCards.map(({ frame }) => frame.top + frame.height));

    // 渲染一列（一天）的課表
    const renderDay = day => {
        // 獲取該天所有的課程數據
        const courses = visibleSlotsByDay[day];

        if (courses?.length > 0) {
            // 按上課時間Time From排序
            const dayCourseList = [...courses].sort((a, b) => {
                return toDateTime(a['Time From']) - toDateTime(b['Time From']);
            });

            // 例如今天星期五，FRI
            // 用於高亮當天的Day文字
            let todayText = moment()
                .format('dddd')
                .substring(0, 3)
                .toUpperCase();

            return (
                <View
                    key={day}
                    style={{
                        width: DAY_COLUMN_WIDTH,
                        marginBottom:
                            dayCourseList.length < 4
                                ? (4 - dayCourseList.length) * scale(140)
                                : null,
                    }}>
                    {/* 星期幾 */}
                    <View
                        style={{
                            alignSelf: 'center',
                            paddingHorizontal: scale(10),
                            paddingVertical: verticalScale(2),
                            marginBottom: verticalScale(2),
                            borderRadius: scale(999),
                            backgroundColor: todayText === day ? tonal.primary15 : 'transparent',
                        }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: todayText === day ? themeColor : black.third,
                                fontSize: scale(14),
                                fontWeight: 'bold',
                            }}>
                            {day}
                        </Text>
                    </View>

                    {/* 渲染單一課程卡片 */}
                    <View style={{ flexDirection: 'column' }}>
                        {dayCourseList.map((course, idx) =>
                            renderCourse(course, dayCourseList, idx),
                        )}
                    </View>
                </View>
            );
        }

        return null;
    };

    /** 建立具體與概覽課程卡片共用的選單互動。 */
    const getTimetableCourseMenuProps = course => {
        const hasDuplicate = planCourseCounts[course['Course Code']] > 1;
        const actions = [
            ...getCourseInfoMenuActions({
                t,
                themeColor,
                secondaryColor: black.third,
            }),
            {
                id: 'replacement',
                title: t('查看平替', { ns: 'timetable' }),
                image: Platform.select({
                    ios: 'arrow.triangle.2.circlepath',
                    android: 'ic_menu_rotate',
                }),
                imageColor: themeColor,
                titleColor: themeColor,
            },
            ...(hasDuplicate
                ? [
                    {
                        id: 'del-all-sections',
                        title: `${t('刪除所有', { ns: 'timetable' })} ${course['Course Code']}`,
                        image: Platform.select({
                            ios: 'trash',
                            android: 'ic_menu_delete',
                        }),
                        // iOS 26 液態玻璃選單中，destructive 項的模板圖示不會自動渲染，
                        // 故顯式指定紅色 imageColor 以 alwaysOriginal 模式強制顯示垃圾桶。
                        imageColor: unread,
                        attributes: { destructive: true },
                    },
                ]
                : []),
            {
                id: 'drop-section',
                title: `${t('刪除', { ns: 'timetable' })} ${course['Course Code']}-${course.Section}`,
                image: Platform.select({
                    ios: 'trash',
                    android: 'ic_menu_delete',
                }),
                // iOS 26 液態玻璃選單中，destructive 項的模板圖示不會自動渲染，
                // 故顯式指定紅色 imageColor 以 alwaysOriginal 模式強制顯示垃圾桶。
                imageColor: unread,
                attributes: { destructive: true },
            },
        ];

        return {
            actions,
            onOpen: () => {
                trigger('context');
                if (hasOpenCourseSearch) {
                    bottomSheetRef?.current?.snapToIndex(0);
                }
            },
            onPressAction: event => {
                trigger();
                const actionId = event.nativeEvent.event;
                if (handleCourseInfoMenuAction({
                    actionId,
                    programmeLevel,
                    activeCoursePeriod,
                    course,
                    navigation,
                    inspector,
                })) {
                    return;
                }

                switch (actionId) {
                    case 'replacement':
                        openReplacementSearch(course);
                        break;
                    case 'del-all-sections': {
                        const message = t('刪除所有Section確認', {
                            ns: 'timetable',
                            code: course['Course Code'],
                        });
                        const onConfirm = () => handleDropCourse(course['Course Code']);
                        if (Platform.OS === 'web') {
                            if (window.confirm(message)) {
                                onConfirm();
                            }
                            break;
                        }
                        Alert.alert(
                            '',
                            message,
                            [
                                {
                                    text: 'No',
                                    style: 'cancel',
                                },
                                {
                                    text: 'Yes',
                                    onPress: onConfirm,
                                    style: 'destructive',
                                },
                            ],
                            { cancelable: true },
                        );
                        break;
                    }
                    case 'drop-section': {
                        const title = t('刪除Section確認', {
                            ns: 'timetable',
                            code: course['Course Code'],
                            section: course.Section,
                        });
                        const message = `還會再見嗎燕子，再見的時候你要PASS！`;
                        const onConfirm = () => handleDropCourse(course['Course Code'], course.Section);
                        if (Platform.OS === 'web') {
                            if (window.confirm(`${title}\n\n${message}`)) {
                                onConfirm();
                            }
                            break;
                        }
                        Alert.alert(
                            title,
                            message,
                            [
                                {
                                    text: t('取消', { ns: 'timetable' }),
                                    style: 'cancel',
                                },
                                {
                                    text: 'Drop',
                                    onPress: onConfirm,
                                    style: 'destructive',
                                },
                            ],
                            { cancelable: true },
                        );
                        break;
                    }
                    default:
                        break;
                }
            },
        };
    };

    /**
     * 渲染單個課表卡片
     *
     * @param {Object} course 單個課程對象，包含Course Code, Section, Time From, Time To等信息
     *
     * @param {Array} dayCourseList 當天的所有課程列表，用於計算休息時間
     *
     * @param {number} idx 當天課程列表中的索引，用於計算時間差
     */
    const renderCourse = (slot, dayCourseList, idx) => {
        let timeDiffReminder = null;
        let afternoonReminder = null;
        const slotKey = getSlotKey(slot);
        const course = getDisplayedCourse(slot, slotKey);
        // 衝突判斷交給共享層：同一天兩兩配對比較，能抓到被中間課節隔開的跨越式重疊
        const timeWarning = visibleConflictSlotKeys.has(slotKey);

        if (timeWarning) {
            timeDiffReminder = (
                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginTop: verticalScale(4),
                        marginBottom: verticalScale(2),
                    }}>
                    <PhosphorFeatureIcon
                        name="warning-circle"
                        weight="fill"
                        size={scale(12)}
                        color={unread}
                        style={{ marginRight: scale(3) }}
                    />
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: unread,
                            fontSize: scale(11),
                            fontWeight: 'bold',
                        }}>
                        {t('課程衝突', { ns: 'timetable' })}
                    </Text>
                </View>
            );
        } else if (idx > 0) {
            // 未衝突才有休息時間可言，負數間隔一律由上面的衝突提示接手
            const lastEnd = moment(dayCourseList[idx - 1]['Time To'], 'HH:mm');
            const courseBegin = moment(course['Time From'], 'HH:mm');
            const minuteDiff = courseBegin.diff(lastEnd, 'minutes');
            const hourDiff = (minuteDiff / 60).toFixed(2);

            timeDiffReminder = (
                <Text
                    style={{
                        ...uiStyle.defaultText,
                        alignSelf: 'center',
                        color: black.third,
                        fontSize: scale(11),
                        marginVertical: verticalScale(2),
                        textAlign: 'center',
                    }}>
                    {t('休息', { ns: 'timetable' })}
                    <Text
                        style={{
                            fontWeight: 'bold',
                            color: themeColor,
                        }}>
                        {hourDiff >= 1 ? `${hourDiff}` : `${minuteDiff}`}
                    </Text>
                    {hourDiff >= 1
                        ? t('小時後', { ns: 'timetable' })
                        : t('分鐘後', { ns: 'timetable' })}
                </Text>
            );
        }

        // 判斷是否下午／晚上
        let timeHH = moment(course['Time From'], 'HH').format('HH');
        let timePeriod = null;
        if (timeHH > 12) {
            timePeriod = timeHH >= 18
                ? { icon: 'moon', label: t('晚上', { ns: 'timetable' }) }
                : { icon: 'sun', label: t('下午', { ns: 'timetable' }) };
        }

        if (timeHH > 12 && dayCourseList.length > 1 && idx > 0) {
            let preTimeHH = moment(
                dayCourseList[idx - 1]['Time From'],
                'HH',
            ).format('HH');
            if (preTimeHH >= 18 && timeHH >= 18) {
                timePeriod = null;
            }
            if (preTimeHH > 12 && preTimeHH < 18 && timeHH < 18) {
                timePeriod = null;
            }
        }

        afternoonReminder = timePeriod ? (
            <View
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginTop: verticalScale(6),
                    marginBottom: verticalScale(2),
                }}>
                <PhosphorFeatureIcon
                    name={timePeriod.icon}
                    weight="regular"
                    size={scale(12)}
                    color={black.third}
                    style={{ marginRight: scale(3) }}
                />
                <Text
                    style={{
                        ...uiStyle.defaultText,
                        color: black.third,
                        fontWeight: '600',
                        fontSize: scale(11),
                    }}>
                    {timePeriod.label}
                </Text>
            </View>
        ) : null;

        const courseMenuProps = getTimetableCourseMenuProps(slot);

        return (
            <View key={slotKey}>
                {afternoonReminder}
                {timeDiffReminder}

                <TimetableCourseMenuCard
                    actions={courseMenuProps.actions}
                    onPressAction={courseMenuProps.onPressAction}
                    onPress={courseMenuProps.onOpen}
                    cardMotion={getTimetableCardMotion(slotKey)}
                    backgroundColor={getCardColor(slot, visiblePlanCourseCodes, visibleConflictSlotKeys)}>
                    {/* 課號 */}
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: black.main,
                            fontSize: scale(18),
                            lineHeight: scale(20),
                            textAlign: 'center',
                            fontWeight: '700',
                        }}>
                        {course['Course Code'].substring(0, 4) + '\n'}
                        <Text
                            style={{
                                fontSize: scale(18),
                                fontWeight: 'bold',
                            }}>
                            {course['Course Code'].substring(4, 8)}
                        </Text>
                    </Text>

                    {/* Section */}
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: black.third,
                            fontSize: scale(11),
                            fontWeight: '600',
                            marginTop: verticalScale(1),
                        }}>
                        {getTimetableSectionLabel(course)}
                    </Text>

                    {/* Prof */}
                    {course['Teacher Information']?.trim?.() ? (
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: black.third,
                                textAlign: 'center',
                                alignSelf: 'stretch',
                                fontSize: scale(10),
                                marginTop: verticalScale(2),
                            }}>
                            {course['Teacher Information']}
                        </Text>
                    ) : null}

                    {/* 課程名稱 */}
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: black.second,
                            textAlign: 'center',
                            fontSize: scale(11.5),
                            lineHeight: scale(15),
                            marginVertical: verticalScale(2),
                        }}
                        numberOfLines={4}>
                        {course['Course Title']}
                    </Text>

                    {/* 教室 */}
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: black.main,
                            fontSize: scale(11),
                            fontWeight: 'bold',
                        }}>
                        {course.Classroom}
                    </Text>

                    {/* 上課時間 */}
                    <View
                        style={{
                            flexDirection: 'row',
                            justifyContent: 'center',
                            alignItems: 'center',
                            marginTop: verticalScale(2),
                        }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: black.second,
                                fontSize: scale(11),
                                fontWeight: '600',
                            }}>
                            {course['Time From']}
                        </Text>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: black.third,
                                fontSize: scale(11),
                                marginHorizontal: scale(3),
                            }}>
                            {'–'}
                        </Text>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: black.second,
                                fontSize: scale(11),
                                fontWeight: '600',
                            }}>
                            {course['Time To']}
                        </Text>
                    </View>
                </TimetableCourseMenuCard>
            </View>
        );
    };

    /** 開啟加課 sheet；空課表時直接展開到最大，讓搜尋結果一次看完 */
    const openCourseSearch = () => {
        if (Keyboard.isVisible()) {
            Keyboard.dismiss();
        }

        setBottomSheetMode('search');
        setReplacementTarget(null);
        setReplacementCourseCode(null);
        setReplacementSearchText('');

        if (planSlots.length > 0) {
            setSheetIndex(1);
            bottomSheetRef.current?.snapToIndex(1);
        } else {
            setSheetIndex(3);
            bottomSheetRef.current?.expand();
        }

        setHasOpenCourseSearch(true);
        verScroll.current?.scrollTo({ y: 0 });
    };

    /** 從課程卡片開啟平替課程 sheet。 */
    const openReplacementSearch = course => {
        if (Keyboard.isVisible()) {
            Keyboard.dismiss();
        }

        setBottomSheetMode('replacement');
        setReplacementTarget(course);
        setReplacementCourseCode(null);
        setReplacementSearchText('');
        setReplacementListKey(key => key + 1);
        setHasOpenCourseSearch(true);
        setSheetIndex(3);
        bottomSheetRef.current?.expand();
        verScroll.current?.scrollTo({ y: 0 });

        logToFirebase('checkCourseReplacement', {
            courseCode: course['Course Code'],
            section: course.Section,
            day: course.Day,
        });
    };

    const closeCourseSearch = () => {
        trigger();
        if (Keyboard.isVisible()) {
            Keyboard.dismiss();
        }
        bottomSheetRef.current?.close();
    };

    const showAddedCourses = async updatePlan => {
        if (await playCourseChange(updatePlan)) collapseCourseSearch();
    };

    /**
     * 確認後以候選 Section 替換原 Section。
     *
     * @param {Object} courseOption 候選課程
     * @param {Object} sectionOption 候選 Section 與完整課節
     */
    const confirmReplacement = (courseOption, sectionOption) => {
        const courseInfo = sectionOption.slots[0];
        if (!replacementTarget || !courseInfo) {
            return;
        }

        const title = t('替換課程', { ns: 'timetable' });
        const message = t('替換課程確認', {
            ns: 'timetable',
            fromCode: replacementTarget['Course Code'],
            fromSection: replacementTarget.Section,
            toCode: courseOption['Course Code'],
            toSection: sectionOption.section,
        });
        const onConfirm = async () => {
            trigger();
            const replaceSection = () => commitPlan(currentPlan => [
                ...lodash.filter(
                    currentPlan,
                    item =>
                        !(
                            item['Course Code'] ===
                            replacementTarget['Course Code'] &&
                            item.Section === replacementTarget.Section
                        ),
                ),
                {
                    'Course Code': courseInfo['Course Code'],
                    Section: courseInfo.Section,
                },
            ]);
            const saved = await playCourseChange(replaceSection, {
                onComplete: () => Toast.show(
                    t('已替換課程', {
                        ns: 'timetable',
                        fromCode: replacementTarget['Course Code'],
                        toCode: courseOption['Course Code'],
                        section: sectionOption.section,
                    }),
                ),
            });
            if (!saved) return;
            logToFirebase('replaceCourse', {
                fromCourseCode: replacementTarget['Course Code'],
                fromSection: replacementTarget.Section,
                toCourseCode: courseOption['Course Code'],
                toSection: sectionOption.section,
            });
            setBottomSheetMode('search');
            setReplacementTarget(null);
            setReplacementCourseCode(null);
            collapseCourseSearch();
        };

        if (Platform.OS === 'web') {
            if (window.confirm(`${title}\n\n${message}`)) {
                onConfirm();
            }
            return;
        }

        Alert.alert(
            title,
            message,
            [
                {
                    text: t('取消', { ns: 'timetable' }),
                    style: 'cancel',
                },
                {
                    text: t('替換', { ns: 'timetable' }),
                    // 主要確認操作：系統藍（對應危險操作用 destructive 顯示紅色）
                    style: 'default',
                    isPreferred: true,
                    onPress: onConfirm,
                },
            ],
            { cancelable: true },
        );
    };

    /**
     * 空課表引導的一鍵導入。
     * 優先用輸入框文字；若為空則自動讀取剪貼簿（方便用戶只複製、不手動貼上）。
     */
    const importCourseData = async () => {
        trigger();
        Keyboard.dismiss();

        await importTimetable(importTimeTableText, setImportTimeTableText, importFromISW);
    };

    // 渲染首次使用引導頁面
    const renderFirstUse = () => {
        const canImport = importTimeTableText.length > 0;

        return (
            <View
                style={{ paddingHorizontal: scale(16), paddingTop: scale(16) }}>
                {/* 頁面標題 */}
                <Text style={s.guideTitle}>
                    {t('如何開始使用模擬課表？', { ns: 'timetable' })}
                </Text>

                {/* 方法一卡片：手動添加 */}
                <View style={s.methodCard}>
                    <View
                        style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            marginBottom: scale(10),
                        }}>
                        <View style={s.stepBadge}>
                            <Text style={s.stepBadgeText}>
                                {t('方法', { ns: 'timetable' })} 1
                            </Text>
                        </View>
                    </View>
                    <View
                        style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <PhosphorFeatureIcon
                            name="plus-circle"
                            size={scale(28)}
                            color={themeColor}
                        />
                        <Text style={s.cardDescription}>
                            {t('右下角按鈕手動加課！', { ns: 'timetable' })}
                        </Text>
                    </View>

                    <View style={s.guideDivider} />

                    <TouchableScale
                        style={s.stepButton}
                        onPress={() => {
                            trigger();
                            openCourseSearch();
                        }}>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}>
                            <PhosphorFeatureIcon
                                name="plus"
                                weight="regular"
                                size={scale(16)}
                                color={themeColor}
                                style={{ marginRight: scale(6) }}
                            />
                            <Text style={s.stepButtonText}>
                                {t('加課', { ns: 'timetable' })}
                            </Text>
                        </View>
                    </TouchableScale>
                </View>

                {/* 方法二卡片：ISW 導入（保留輸入框，讓用戶知道要複製什麼） */}
                <View style={s.methodCard}>
                    <View
                        style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            marginBottom: scale(10),
                        }}>
                        <View style={s.stepBadge}>
                            <Text style={s.stepBadgeText}>
                                {t('方法', { ns: 'timetable' })} 2
                            </Text>
                        </View>
                    </View>
                    <View
                        style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            marginBottom: scale(12),
                        }}>
                        <ClipboardText
                            weight="duotone"
                            size={scale(28)}
                            color={themeColor}
                        />
                        <Text style={s.cardDescription}>
                            {t('從 ISW 複製整週課表', { ns: 'timetable' })}
                        </Text>
                    </View>

                    {/* Step 2.1: 跳轉 ISW；已貼上內容時收起，減少干擾 */}
                    {canImport ? null : (
                        <View style={{ marginBottom: scale(10) }}>
                            <SegmentedTabControl
                                options={[
                                    { key: 'siapp', label: 'SIAPP' },
                                    { key: 'siweb', label: 'SIWeb' },
                                ]}
                                selectedIndex={useSIWeb ? 1 : 0}
                                onChange={index => {
                                    if ((index === 1) === useSIWeb) return;
                                    trigger('selection');
                                    setUseSIWeb(index === 1);
                                }}
                                inset
                                medium
                                fullWidth
                            />
                            {useSIWeb && (
                                <Text style={[s.inputLabel, { marginTop: scale(10), marginBottom: 0 }]}>
                                    {t('SIWeb 只限澳大內網登入，校外請用 SIAPP。', { ns: 'timetable' })}
                                </Text>
                            )}
                        </View>
                    )}
                    {canImport ? null : (
                        <TouchableScale
                            style={s.stepButton}
                            onPress={() => {
                                trigger();
                                logToFirebase('funcUse', { funcName: 'timetable_isw' });
                                openLink(useSIWeb ? UM_ISW : UM_ISW_NEW);
                            }}>
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}>
                                <PhosphorFeatureIcon
                                    name="arrow-square-out"
                                    weight="regular"
                                    size={scale(16)}
                                    color={themeColor}
                                    style={{ marginRight: scale(6) }}
                                />
                                <Text style={s.stepButtonText}>
                                    {`2.1 ${t(useSIWeb ? '登入 SIWeb' : '登入 SIAPP', { ns: 'timetable' })}`}
                                </Text>
                            </View>
                        </TouchableScale>
                    )}

                    <View style={s.guideDivider} />

                    {canImport ? null : (
                        <>
                            <Text style={s.inputLabel}>
                                {`2.2 ${t('複製課表', { ns: 'timetable' })}`}
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                {useSIWeb ? (
                                    <ClipboardText weight="duotone" size={scale(28)} color={themeColor} />
                                ) : (
                                    <CalendarDots weight="duotone" size={scale(28)} color={themeColor} />
                                )}
                                <Text style={s.cardDescription}>
                                    {t(useSIWeb
                                        ? '登入後，點擊左側選單的「Timetable」，全選並複製課表。'
                                        : '開啟 Timetable Calendar，點擊周視圖，全選並複製課表。', { ns: 'timetable' })}
                                </Text>
                            </View>
                            <View style={s.guideDivider} />
                        </>
                    )}

                    <Text style={s.inputLabel}>
                        {`2.3 ${t('貼上課表', { ns: 'timetable' })}`}
                    </Text>
                    <TextInput
                        selectTextOnFocus
                        multiline
                        numberOfLines={6}
                        onChangeText={text =>
                            setImportTimeTableText(normalizeImportText(text))
                        }
                        placeholder={t('在這裏貼上複製的課表', { ns: 'timetable' })}
                        placeholderTextColor={black.third}
                        value={importTimeTableText}
                        style={s.guideTextInput}
                        returnKeyType="done"
                        blurOnSubmit
                        onSubmitEditing={importCourseData}
                        clearButtonMode="always"
                    />

                    <Text style={s.inputHint}>
                        {t('請先貼上課表，再點選導入。', {
                            ns: 'timetable',
                        })}
                    </Text>

                    {/* 一鍵導入：輸入框有內容直接導入；空則自動讀剪貼簿 */}
                    <TouchableScale
                        style={{
                            ...s.importButton,
                            backgroundColor: canImport
                                ? tonal.success30
                                : tonal.primary30,
                        }}
                        onPress={importCourseData}>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}>
                            <DownloadSimple
                                weight="duotone"
                                size={scale(18)}
                                color={canImport ? success : themeColor}
                                style={{ marginRight: scale(6) }}
                            />
                            <Text
                                style={{
                                    ...s.importButtonText,
                                    color: canImport ? success : themeColor,
                                }}>
                                {t('一鍵導入到模擬課表', { ns: 'timetable' })}
                            </Text>
                        </View>
                    </TouchableScale>
                </View>

                {/* 聯絡資訊與致敬 */}
                <View
                    style={{
                        alignItems: 'center',
                        marginTop: scale(20),
                        marginBottom: scale(30),
                    }}>
                    <Text style={s.footerText}>
                        {'如有問題，立即聯繫 umacark@gmail.com'}
                    </Text>
                    <Text style={{ ...s.footerText, marginTop: scale(8) }}>
                        {
                            '靈感源自 kchomacau, Raywong 前輩的\n"課表模擬"開源倉庫！'
                        }
                    </Text>
                </View>
            </View>
        );
    };

    const renderDayFilter = () => {
        return (
            <View
                style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginVertical: verticalScale(5),
                }}>
                {dayFilterChoice ? (
                    <TouchableScale
                        style={{
                            ...s.filterButtonContainer,
                            paddingHorizontal: scale(4),
                            paddingVertical: scale(3),
                            backgroundColor: tonal.primary15,
                            marginRight: scale(2),
                        }}
                        onPress={() => {
                            trigger();
                            LayoutAnimation.configureNext(
                                LayoutAnimation.Presets.spring,
                            );
                            // 清空星期與時段，隱藏下方時段篩選列
                            setDayFilterChoice(null);
                            setTimeFilterFrom(timeFrom);
                            setTimeFilterTo(timeTo);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={t('清除', { ns: 'timetable' })}>
                        <PhosphorFeatureIcon
                            name="x"
                            weight="regular"
                            size={scale(14)}
                            color={themeColor}
                        />
                    </TouchableScale>
                ) : null}
                {dayList.map(day => {
                    const isSelected = day === dayFilterChoice;

                    return (
                        <TouchableScale
                            key={day}
                            style={{
                                ...s.filterButtonContainer,
                                paddingHorizontal: scale(5),
                                paddingVertical: scale(3),
                                backgroundColor: isSelected
                                    ? tonal.primary15
                                    : null,
                            }}
                            onPress={() => {
                                trigger();
                                LayoutAnimation.configureNext(
                                    LayoutAnimation.Presets.spring,
                                );
                                if (isSelected) {
                                    // 取消星期時一併還原時段
                                    setDayFilterChoice(null);
                                    setTimeFilterFrom(timeFrom);
                                    setTimeFilterTo(timeTo);
                                } else {
                                    setDayFilterChoice(day);
                                }
                            }}>
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    color: isSelected
                                        ? themeColor
                                        : black.third,
                                    fontWeight: isSelected ? '900' : 'normal',
                                    fontSize: scale(12),
                                }}>
                                {day}
                            </Text>
                        </TouchableScale>
                    );
                })}
            </View>
        );
    };

    const renderTimeFilter = () => {
        const isTimeRangeDefault =
            timeFilterFrom === timeFrom && timeFilterTo === timeTo;

        const renderTimeButton = mode => {
            const isDefault =
                mode === 'from'
                    ? timeFilterFrom === timeFrom
                    : timeFilterTo === timeTo;

            return (
                <TouchableScale
                    style={{
                        ...s.filterButtonContainer,
                        paddingHorizontal: scale(8),
                        paddingVertical: scale(3),
                        backgroundColor: isDefault
                            ? tonal.primary15
                            : tonal.primary30,
                    }}
                    onPress={() => {
                        trigger();
                        setShowTimePicker(true);
                    }}>
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: isDefault ? black.third : themeColor,
                            fontWeight: isDefault ? 'normal' : '900',
                            fontSize: scale(12),
                        }}>
                        {mode === 'from' ? timeFilterFrom : timeFilterTo}
                    </Text>
                </TouchableScale>
            );
        };

        return (
            <View style={{ alignItems: 'center' }}>
                {/* 預設上午／下午／晚上 */}
                <View
                    style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: verticalScale(4),
                    }}>
                    {TIME_RANGE_PRESETS.map(preset => {
                        const isSelected =
                            timeFilterFrom === preset.from &&
                            timeFilterTo === preset.to;
                        return (
                            <TouchableScale
                                key={preset.id}
                                style={{
                                    ...s.filterButtonContainer,
                                    paddingHorizontal: scale(8),
                                    paddingVertical: scale(3),
                                    backgroundColor: isSelected
                                        ? tonal.primary30
                                        : tonal.primary15,
                                    marginHorizontal: scale(3),
                                }}
                                onPress={() => {
                                    trigger();
                                    // 再次點擊已選預設 → 取消，還原全天
                                    if (isSelected) {
                                        setTimeFilterFrom(timeFrom);
                                        setTimeFilterTo(timeTo);
                                    } else {
                                        setTimeFilterFrom(preset.from);
                                        setTimeFilterTo(preset.to);
                                    }
                                }}>
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        color: isSelected
                                            ? themeColor
                                            : black.third,
                                        fontWeight: isSelected
                                            ? '900'
                                            : 'normal',
                                        fontSize: scale(12),
                                    }}>
                                    {t(preset.labelKey, { ns: 'timetable' })}
                                </Text>
                            </TouchableScale>
                        );
                    })}
                </View>

                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}>
                    {isTimeRangeDefault ? null : (
                        <TouchableScale
                            style={{
                                ...s.filterButtonContainer,
                                paddingHorizontal: scale(4),
                                paddingVertical: scale(3),
                                backgroundColor: tonal.primary15,
                                marginRight: scale(4),
                            }}
                            onPress={() => {
                                trigger();
                                setTimeFilterFrom(timeFrom);
                                setTimeFilterTo(timeTo);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={t('清除', {
                                ns: 'timetable',
                            })}>
                            <PhosphorFeatureIcon
                                name="x"
                                weight="regular"
                                size={scale(14)}
                                color={themeColor}
                            />
                        </TouchableScale>
                    )}

                    {renderTimeButton('from')}
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: black.third,
                            fontSize: scale(12),
                        }}>
                        {' - '}
                    </Text>
                    {renderTimeButton('to')}
                </View>

                <CourseTimeRangePicker
                    visible={showTimePicker}
                    from={timeFilterFrom}
                    to={timeFilterTo}
                    onConfirm={({ from, to }) => {
                        setTimeFilterFrom(from);
                        setTimeFilterTo(to);
                        setShowTimePicker(false);
                    }}
                    onCancel={() => setShowTimePicker(false)}
                />
            </View>
        );
    };

    /**
     * 一般加課與查看平替共用的 BottomSheet 搜索列。
     * 視覺對齊 Harbor／ClubSearchBar：灰底膠囊 + 內建清除；關閉用「取消」文字避免與清除混淆。
     *
     * @param {Object} options 搜索列設定
     * @returns {React.ReactElement} 搜索列
     */
    const renderBottomSheetSearchBar = ({
        inputRef,
        value,
        onChangeText,
        placeholder,
        showBack = false,
        onBackPress,
        showClose = true,
    }) => {
        // 對齊 Harbor／ClubSearchBar／iOS UISearchBar 常見底色（ThemeContext 無對應語義 token）
        const searchFieldBg = isLight ? '#E5E5EA' : '#3A3A3C';
        const hasQuery = Boolean(value?.length);

        return (
            <View
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    width: '100%',
                }}>
                {showBack ? (
                    <TouchableScale
                        accessibilityRole="button"
                        accessibilityLabel={t('返回', {
                            ns: 'timetable',
                        })}
                        hitSlop={scale(8)}
                        style={{
                            marginRight: scale(4),
                            padding: scale(4),
                        }}
                        onPress={() => {
                            trigger();
                            onBackPress?.();
                        }}>
                        <PhosphorFeatureIcon
                            name="caret-left"
                            weight="regular"
                            size={scale(20)}
                            color={themeColor}
                        />
                    </TouchableScale>
                ) : null}
                <View
                    style={[
                        searchFieldStyles.field,
                        {
                            flex: 1,
                            minWidth: 0,
                            backgroundColor: searchFieldBg,
                        },
                    ]}>
                    <PhosphorFeatureIcon
                        name="search"
                        weight="regular"
                        size={SEARCH_FIELD_ICON_SIZE}
                        color={black.third}
                    />
                    <BottomSheetTextInput
                        ref={inputRef}
                        style={[
                            searchFieldStyles.text,
                            searchFieldStyles.input,
                            { color: black.main },
                        ]}
                        onChangeText={onChangeText}
                        value={value ?? ''}
                        selectTextOnFocus
                        placeholder={placeholder}
                        placeholderTextColor={black.third}
                        maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                        returnKeyType="search"
                        selectionColor={themeColor}
                        blurOnSubmit
                        onSubmitEditing={() => Keyboard.dismiss()}
                        clearButtonMode="never"
                        autoCapitalize="characters"
                    />
                    {hasQuery ? (
                        <TouchableScale
                            accessibilityRole="button"
                            accessibilityLabel={t('清除搜尋內容', {
                                ns: 'timetable',
                            })}
                            hitSlop={scale(8)}
                            onPress={() => {
                                trigger();
                                onChangeText?.('');
                            }}
                            style={searchFieldStyles.clearButton}>
                            <PhosphorFeatureIcon
                                name="x-circle"
                                weight="fill"
                                size={SEARCH_FIELD_CLEAR_ICON_SIZE}
                                color={black.third}
                            />
                        </TouchableScale>
                    ) : null}
                </View>
                {showClose ? (
                    <TouchableScale
                        accessibilityRole="button"
                        accessibilityLabel={t('取消', {
                            ns: 'timetable',
                        })}
                        hitSlop={scale(6)}
                        style={{
                            paddingVertical: scale(6),
                            paddingLeft: scale(10),
                            paddingRight: scale(2),
                        }}
                        onPress={() => {
                            trigger();
                            closeCourseSearch();
                        }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: themeColor,
                                fontSize: verticalScale(14),
                                textAlign: 'center',
                            }}>
                            {t('取消', { ns: 'timetable' })}
                        </Text>
                    </TouchableScale>
                ) : null}
            </View>
        );
    };

    /** 渲染由課程卡片開啟的平替課程列表。 */
    const renderReplacementSearch = () => {
        // 平替候選已按 Course Code 排序；二次搜尋後再排一次，避免篩選後順序漂移
        const filteredCourses = lodash.sortBy(
            replacementSearchText.trim()
                ? replacementResult.courses.filter(course =>
                    courseMatchesSearch(course, replacementSearchText),
                )
                : replacementResult.courses,
            ['Course Code'],
        );
        const selectedCourse = replacementResult.courses.find(
            item => item['Course Code'] === replacementCourseCode,
        );
        const listData = selectedCourse
            ? selectedCourse.sections
            : filteredCourses;

        const renderReplacementItem = ({ item }) => {
            if (!selectedCourse) {
                return (
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={`${item['Course Code']} ${t('個可選Section', {
                            ns: 'timetable',
                            count: item.sections.length,
                        })}`}
                        style={[
                            s.courseCard,
                            {
                                marginHorizontal: scale(10),
                                padding: scale(12),
                                backgroundColor: tonal.primary15,
                            },
                        ]}
                        onPress={() => {
                            trigger();
                            setReplacementCourseCode(item['Course Code']);
                        }}>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                            }}>
                            <View style={{ flex: 1 }}>
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        color: themeColor,
                                        fontSize: scale(16),
                                        fontWeight: 'bold',
                                    }}>
                                    {item['Course Code']}
                                </Text>
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        color: black.second,
                                        fontSize: scale(13),
                                    }}>
                                    {getCourseDisplayTitle(
                                        item['Course Code'],
                                        item['Course Title'],
                                    )}
                                </Text>
                                {item['Course Title Chi'] ? (
                                    <Text
                                        style={{
                                            ...uiStyle.defaultText,
                                            color: black.third,
                                            fontSize: scale(12),
                                        }}>
                                        {getCourseDisplayTitle(
                                            item['Course Code'],
                                            item['Course Title Chi'],
                                        )}
                                    </Text>
                                ) : null}
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        color: themeColor,
                                        fontSize: scale(12),
                                        marginTop: verticalScale(4),
                                    }}>
                                    {t('個可選Section', {
                                        ns: 'timetable',
                                        count: item.sections.length,
                                    })}
                                </Text>
                            </View>
                            <PhosphorFeatureIcon
                                name="caret-right"
                                weight="regular"
                                color={black.third}
                                size={scale(18)}
                            />
                        </View>
                    </ScalePressable>
                );
            }

            const sortedSlots = daySort(item.slots);
            const courseInfo = item.slots[0];
            const replacementMenuActions = [
                ...getCourseInfoMenuActions({
                    t,
                    themeColor,
                    secondaryColor: black.third,
                }),
                {
                    id: 'replace-course',
                    title: `${t('替換', { ns: 'timetable' })} ${selectedCourse['Course Code']}-${item.section}`,
                    image: Platform.select({
                        ios: 'arrow.left.arrow.right',
                        android: 'ic_menu_rotate',
                    }),
                    imageColor: themeColor,
                    titleColor: themeColor,
                },
            ];

            return (
                <CourseActionMenuCard
                    accessibilityLabel={`${selectedCourse['Course Code']}-${item.section}`}
                    actions={replacementMenuActions}
                    onOpen={() => trigger('context')}
                    onPressAction={event => {
                        trigger();
                        const actionId = event.nativeEvent.event;
                        if (handleCourseInfoMenuAction({
                            actionId,
                            programmeLevel,
                            activeCoursePeriod,
                            course: courseInfo,
                            navigation,
                            inspector,
                        })) {
                            return;
                        }
                        if (actionId === 'replace-course') {
                            confirmReplacement(selectedCourse, item);
                        }
                    }}
                    menuStyle={{
                        alignSelf: 'stretch',
                        marginHorizontal: scale(10),
                        marginVertical: scale(3),
                    }}
                    cardStyle={[
                        s.courseCard,
                        {
                            margin: 0,
                            padding: scale(12),
                            backgroundColor: tonal.primary15,
                        },
                    ]}>
                    <View
                        style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                        }}>
                        <View style={{ flex: 1 }}>
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    color: themeColor,
                                    fontSize: scale(16),
                                    fontWeight: 'bold',
                                }}>
                                {`${selectedCourse['Course Code']}-${item.section}`}
                            </Text>
                            {/* CPED 各 Section 課名不同，平替列表需標出中英文標題 */}
                            {String(
                                selectedCourse['Course Code'] || '',
                            ).startsWith('CPED') ? (
                                <>
                                    {courseInfo?.['Course Title'] ? (
                                        <Text
                                            style={{
                                                ...uiStyle.defaultText,
                                                color: black.second,
                                                fontSize: scale(13),
                                            }}>
                                            {getCourseSectionDisplayTitle(
                                                selectedCourse['Course Code'],
                                                courseInfo['Course Title'],
                                            )}
                                        </Text>
                                    ) : null}
                                    {courseInfo?.['Course Title Chi'] ? (
                                        <Text
                                            style={{
                                                ...uiStyle.defaultText,
                                                color: black.third,
                                                fontSize: scale(12),
                                            }}>
                                            {getCourseSectionDisplayTitle(
                                                selectedCourse['Course Code'],
                                                courseInfo['Course Title Chi'],
                                            )}
                                        </Text>
                                    ) : null}
                                </>
                            ) : null}
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    color: black.second,
                                    fontSize: scale(13),
                                    marginBottom: verticalScale(4),
                                }}>
                                {item.slots[0]?.['Teacher Information']}
                            </Text>
                            {sortedSlots.map(slot => (
                                <Text
                                    key={getSlotKey(slot)}
                                    style={{
                                        ...uiStyle.defaultText,
                                        color:
                                            slot.Day ===
                                                replacementResult.window?.day
                                                ? themeColor
                                                : black.third,
                                        fontSize: scale(12),
                                        fontWeight:
                                            slot.Day ===
                                                replacementResult.window?.day
                                                ? 'bold'
                                                : 'normal',
                                    }}>
                                    {`${slot.Day} ${slot['Time From']} ~ ${slot['Time To']}`}
                                </Text>
                            ))}
                        </View>
                        <PhosphorFeatureIcon
                            name="arrow-left-right"
                            color={themeColor}
                            size={scale(20)}
                        />
                    </View>
                </CourseActionMenuCard>
            );
        };

        return (
            <View style={{ width: '100%', height: '100%' }}>
                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: scale(10),
                        paddingBottom: verticalScale(8),
                    }}>
                    {selectedCourse ? (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('返回平替課程', {
                                ns: 'timetable',
                            })}
                            hitSlop={scale(8)}
                            style={{
                                backgroundColor: tonal.primary15,
                                borderRadius: scale(8),
                                padding: scale(7),
                            }}
                            onPress={() => {
                                trigger();
                                setReplacementCourseCode(null);
                            }}>
                            <PhosphorFeatureIcon
                                name="caret-left"
                                weight="regular"
                                size={scale(18)}
                                color={themeColor}
                            />
                        </ScalePressable>
                    ) : null}

                    <View
                        style={{
                            flex: 1,
                            alignItems: 'center',
                            paddingHorizontal: scale(8),
                        }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: black.main,
                                fontSize: scale(16),
                                fontWeight: 'bold',
                                textAlign: 'center',
                            }}>
                            {selectedCourse
                                ? selectedCourse['Course Code']
                                : t('查看平替', { ns: 'timetable' })}
                        </Text>
                        {replacementTarget && replacementResult.window ? (
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    color: black.third,
                                    fontSize: scale(11),
                                    textAlign: 'center',
                                }}>
                                {`${replacementTarget['Course Code']}-${replacementTarget.Section} · ${replacementResult.window.day} ${replacementResult.window.from} ~ ${replacementResult.window.to}`}
                            </Text>
                        ) : null}
                    </View>

                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('取消', {
                            ns: 'timetable',
                        })}
                        hitSlop={scale(8)}
                        style={{
                            backgroundColor: tonal.primary15,
                            borderRadius: scale(8),
                            padding: scale(7),
                        }}
                        onPress={closeCourseSearch}>
                        <PhosphorFeatureIcon
                            name="x"
                            weight="regular"
                            size={scale(18)}
                            color={themeColor}
                        />
                    </ScalePressable>
                </View>

                {!selectedCourse ? (
                    <View
                        style={{
                            paddingHorizontal: scale(10),
                            paddingBottom: verticalScale(8),
                        }}>
                        {renderBottomSheetSearchBar({
                            value: replacementSearchText,
                            onChangeText: setReplacementSearchText,
                            placeholder: t('搜索平替課程', {
                                ns: 'timetable',
                            }),
                            showClose: false,
                        })}
                    </View>
                ) : null}

                <FlashList
                    key={
                        selectedCourse
                            ? `replacement-${replacementListKey}-${selectedCourse['Course Code']}`
                            : `replacement-courses-${replacementListKey}`
                    }
                    data={listData}
                    keyExtractor={item =>
                        selectedCourse
                            ? item.section
                            : item['Course Code']
                    }
                    renderItem={renderReplacementItem}
                    renderScrollComponent={replacementListScrollable}
                    contentContainerStyle={{
                        paddingBottom:
                            Math.max(insets.bottom, verticalScale(16)) +
                            verticalScale(24),
                    }}
                    ListEmptyComponent={
                        <View
                            style={{
                                paddingHorizontal: scale(24),
                                paddingVertical: verticalScale(30),
                            }}>
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    color: black.third,
                                    fontSize: scale(13),
                                    textAlign: 'center',
                                }}>
                                {replacementSearchText.trim()
                                    ? t('沒有符合搜索的平替課程', {
                                        ns: 'timetable',
                                    })
                                    : t('沒有可用的平替課程', {
                                        ns: 'timetable',
                                    })}
                            </Text>
                        </View>
                    }
                />
            </View>
        );
    };

    /**
     * 渲染課程搜索界面
     */
    const renderCourseSearch = () => {
        const filterCourseList = searchText
            ? handleSearchFilterCourse(searchText)
            : [];
        // 必須是布林：'' && ... 會把空字串當文字節點塞進 View，web 會報錯
        const haveSearchResult =
            Boolean(searchText) && filterCourseList.length > 0;
        const activeTimeFilter = {
            day: dayFilterChoice,
            from: timeFilterFrom,
            to: timeFilterTo,
        };
        const allSectionsConflict = sectionStatusObj => {
            const sectionStatuses = Object.values(sectionStatusObj);
            return (
                sectionStatuses.length > 0 &&
                sectionStatuses.every(status => status === 'conflict')
            );
        };

        // 整理所有候選課程的 Section
        const courseCodeObj = {};
        const courseSectionStatusObj = {};
        if (haveSearchResult) {
            filterCourseList.forEach(i => {
                const codeRes = courseTimeList.filter(itm =>
                    itm['Course Code'].toUpperCase() === i['Course Code'].toUpperCase(),
                );
                const sectionObj = lodash.groupBy(codeRes, 'Section');
                courseCodeObj[i['Course Code']] = sectionObj;
                courseSectionStatusObj[i['Course Code']] = lodash.mapValues(
                    sectionObj,
                    sectionSlots =>
                        getSectionFilterStatus({
                            sectionSlots,
                            planSlots,
                            timeFilter: activeTimeFilter,
                        }),
                );
            });
        }

        return (
            <View style={{ width: '100%', padding: scale(10) }}>
                {/* 搜索列：膠囊輸入 +「取消」關閉 sheet */}
                {renderBottomSheetSearchBar({
                    inputRef: textSearchRef,
                    value: searchText,
                    onChangeText: text => {
                        searchEntry.current = null;
                        setSearchText(text);
                        if (text.length === 0) {
                            setPerSearchText(null);
                        }
                    },
                    placeholder: t('搜索課程：ECE, 電氣, AIM...', {
                        ns: 'timetable',
                    }),
                    showBack: Boolean(perSearchText),
                    onBackPress: () => {
                        setSearchText(perSearchText ?? '');
                        setPerSearchText(null);
                    },
                })}

                <BottomSheetScrollView
                    contentContainerStyle={{
                        paddingBottom:
                            Math.max(insets.bottom, verticalScale(16)) +
                            verticalScale(24),
                    }}>
                    {/* 篩選條件（星期與時間） */}
                    {renderDayFilter()}
                    {dayFilterChoice && renderTimeFilter()}

                    {/* 搜索結果（勿在 ScrollView 內嵌 VirtualizedList） */}
                    {haveSearchResult && filterCourseList.length > 1 && (
                        <View
                            style={{
                                marginTop: scale(5),
                                marginLeft: scale(10),
                                flexDirection: 'row',
                                flexWrap: 'wrap',
                            }}>
                            {filterCourseList.map(item => {
                                const sectionStatusObj =
                                    courseSectionStatusObj[
                                    item['Course Code']
                                    ];
                                const hasCourseConflict =
                                    allSectionsConflict(sectionStatusObj);
                                let dayInFilter = true;

                                if (dayFilterChoice) {
                                    dayInFilter = Object.values(
                                        sectionStatusObj,
                                    ).some(Boolean);
                                }

                                if (!dayInFilter) {
                                    return null;
                                }

                                return (
                                    <TouchableOpacity
                                        key={item['Course Code']}
                                        style={[
                                            s.courseCard,
                                            hasCourseConflict
                                                ? s.conflictCourseCard
                                                : s.successCourseCard,
                                        ]}
                                        onPress={() => {
                                            trigger();
                                            setPerSearchText(searchText);
                                            setSearchText(item['Course Code']);
                                            verScroll.current?.scrollTo({
                                                y: 0,
                                            });
                                        }}>
                                        <Text
                                            style={{
                                                ...s.searchResultText,
                                                fontSize: scale(15),
                                                color: hasCourseConflict
                                                    ? unread
                                                    : success,
                                                fontWeight: 'bold',
                                            }}>
                                            {item['Course Code']}
                                        </Text>
                                        <Text style={s.searchResultText}>
                                            {getCourseDisplayTitle(
                                                item['Course Code'],
                                                item['Course Title'],
                                            )}
                                        </Text>
                                        <Text style={s.searchResultText}>
                                            {getCourseDisplayTitle(
                                                item['Course Code'],
                                                item['Course Title Chi'],
                                            )}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    )}

                    {/* 單一課程詳細 Section 顯示 */}
                    {haveSearchResult &&
                        filterCourseList.length === 1 &&
                        filterCourseList.map(i => {
                            const sectionObj = courseCodeObj[i['Course Code']];
                            const sectionStatusObj =
                                courseSectionStatusObj[i['Course Code']];
                            const hasCourseConflict =
                                allSectionsConflict(sectionStatusObj);
                            return (
                                <View
                                    style={{
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: '100%',
                                    }}>
                                    {/* 刪除該課程所有 Section */}
                                    <TouchableOpacity
                                        style={{
                                            ...s.buttonContainer,
                                            backgroundColor: tonal.unread30,
                                            borderRadius: scale(5),
                                            padding: scale(3),
                                        }}
                                        onPress={() => handleDropCourse(i['Course Code'], null, true)}>
                                        <Text
                                            style={{
                                                ...s.searchResultText,
                                                color: unread,
                                                fontWeight: 'bold',
                                            }}>
                                            {`${t('刪除所有', { ns: 'timetable' })} ${i['Course Code']}`}
                                        </Text>
                                    </TouchableOpacity>

                                    <Text
                                        style={{
                                            ...s.searchResultText,
                                            fontWeight: 'bold',
                                        }}>{`↓ ${t('全部放入課表', { ns: 'timetable' })}`}</Text>

                                    <TouchableOpacity
                                        style={[
                                            s.courseCard,
                                            hasCourseConflict
                                                ? s.conflictCourseCard
                                                : s.successCourseCard,
                                        ]}
                                        onPress={() => {
                                            trigger();
                                            showAddedCourses(async () => {
                                                const courseCode = i['Course Code'];
                                                const result = await addAllSections(courseCode, sectionObj);
                                                if (result.status === 'saved') {
                                                    logAddedCourseSections(courseCode, result.slots, 'timetable_add_all');
                                                }
                                                return result;
                                            });
                                            setSearchText(i['Course Code']);
                                            verScroll.current?.scrollTo({
                                                y: 0,
                                            });
                                        }}>
                                        <Text
                                            style={{
                                                ...s.searchResultText,
                                                fontSize: scale(15),
                                                color: hasCourseConflict
                                                    ? unread
                                                    : success,
                                                fontWeight: 'bold',
                                            }}>
                                            {i['Course Code']}
                                        </Text>
                                        <Text style={s.searchResultText}>
                                            {getCourseDisplayTitle(
                                                i['Course Code'],
                                                i['Course Title'],
                                            )}
                                        </Text>
                                        <Text style={s.searchResultText}>
                                            {getCourseDisplayTitle(
                                                i['Course Code'],
                                                i['Course Title Chi'],
                                            )}
                                        </Text>
                                    </TouchableOpacity>

                                    <Text
                                        style={{
                                            ...s.searchResultText,
                                            fontWeight: 'bold',
                                        }}>{`↓ ${t('選取單節', { ns: 'timetable' })}`}</Text>
                                    <View
                                        style={{
                                            marginTop: scale(5),
                                            width: '100%',
                                            ...(Object.keys(sectionObj)
                                                .length > 1
                                                ? {
                                                    flexDirection: 'row',
                                                    flexWrap: 'wrap',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                }
                                                : null),
                                        }}>
                                        {Object.keys(sectionObj)
                                            .sort()
                                            .map(sectionKey => {
                                                const courseInfo =
                                                    sectionObj[sectionKey][0];
                                                const sectionStatus =
                                                    sectionStatusObj[
                                                    sectionKey
                                                    ];
                                                const hasSectionConflict =
                                                    sectionStatus ===
                                                    'conflict';
                                                const sortedSection = daySort(
                                                    sectionObj[sectionKey],
                                                );

                                                const dayInFilter =
                                                    !dayFilterChoice ||
                                                    Boolean(sectionStatus);

                                                if (!dayInFilter) {
                                                    return null;
                                                }

                                                return (
                                                    <TouchableOpacity
                                                        key={sectionKey}
                                                        style={[
                                                            s.courseCard,
                                                            s.sectionSearchCard,
                                                            hasSectionConflict
                                                                ? s.conflictCourseCard
                                                                : s.successCourseCard,
                                                        ]}
                                                        onPress={() => {
                                                            trigger();
                                                            showAddedCourses(() => addCourseToTimetable(courseInfo, 'timetable_search'));
                                                        }}>
                                                        {courseInfo[
                                                            'Course Code'
                                                        ]?.startsWith(
                                                            'CPED',
                                                        ) && (
                                                                <>
                                                                    <Text
                                                                        style={
                                                                            s.searchResultText
                                                                        }>
                                                                        {getCourseSectionDisplayTitle(
                                                                            courseInfo[
                                                                                'Course Code'
                                                                            ],
                                                                            courseInfo[
                                                                                'Course Title'
                                                                            ],
                                                                        )}
                                                                    </Text>
                                                                    <Text
                                                                        style={
                                                                            s.searchResultText
                                                                        }>
                                                                        {getCourseSectionDisplayTitle(
                                                                            courseInfo[
                                                                                'Course Code'
                                                                            ],
                                                                            courseInfo[
                                                                                'Course Title Chi'
                                                                            ],
                                                                        )}
                                                                    </Text>
                                                                </>
                                                            )}
                                                        <Text
                                                            style={{
                                                                ...s.searchResultText,
                                                                color: hasSectionConflict
                                                                    ? unread
                                                                    : success,
                                                                fontSize:
                                                                    scale(15),
                                                                fontWeight:
                                                                    'bold',
                                                            }}>
                                                            {sectionKey}
                                                        </Text>
                                                        <Text
                                                            style={{
                                                                ...s.searchResultText,
                                                                color: themeColor,
                                                            }}>
                                                            {
                                                                courseInfo[
                                                                'Teacher Information'
                                                                ]
                                                            }
                                                        </Text>
                                                        {sortedSection.map(
                                                            itm => (
                                                                <Text
                                                                    key={`${itm.Day}-${itm['Time From']}-${itm['Time To']}`}
                                                                    style={
                                                                        s.searchResultText
                                                                    }>
                                                                    {`${itm.Day} ${itm['Time From']} ~ ${itm['Time To']}`}
                                                                </Text>
                                                            ),
                                                        )}
                                                    </TouchableOpacity>
                                                );
                                            })}
                                    </View>
                                </View>
                            );
                        })}
                </BottomSheetScrollView>
            </View>
        );
    };

    /**
     * 一般加課與平替列表共用的課程文字匹配。
     *
     * @param {Object} course 課程摘要
     * @param {string} inputText 搜索文字
     * @returns {boolean} 是否符合搜索
     */
    function courseMatchesSearch(course, inputText) {
        const normalizedText = inputText?.trim();
        if (!normalizedText) {
            return true;
        }

        const upperInputText = normalizedText.toUpperCase();
        const traditionalInputText = converter(normalizedText);

        return (
            String(course?.['Course Code'] || '')
                .toUpperCase()
                .includes(upperInputText) ||
            String(course?.['Course Title'] || '')
                .toUpperCase()
                .includes(upperInputText) ||
            String(course?.['Course Title Chi'] || '').includes(
                normalizedText,
            ) ||
            String(course?.['Course Title Chi'] || '').includes(
                traditionalInputText,
            ) ||
            String(course?.['Teacher Information'] || '')
                .toUpperCase()
                .includes(upperInputText) ||
            String(course?.['Offering Department'] || '')
                .toUpperCase()
                .includes(upperInputText)
        );
    }

    /**
     * 返回搜索候選所需的課程列表
     *
     * @param {string} inputText - 用戶輸入的搜索文本
     *
     * @returns {Array} - 符合搜索條件的課程列表
     */
    function handleSearchFilterCourse(inputText) {
        return lodash.sortBy(
            lodash.filter(activeCourseList, course =>
                courseMatchesSearch(course, inputText),
            ),
            ['Course Code'],
        );
    }

    const handleTimetableViewChange = useCallback(index => {
        const nextView = index === 0 ? 'detail' : 'overview';
        trigger('selection');
        setTimetableView(nextView);
        setLocalStorage(TIMETABLE_VIEW_STORAGE_KEY, nextView);
    }, []);

    /** 底部具體／概覽切換；絕對定位，bottom 見 floatingBottom。 */
    const renderViewSwitcher = () => {
        const viewOptions = [
            { key: 'detail', label: t('具體', { ns: 'timetable' }) },
            { key: 'overview', label: t('概覽', { ns: 'timetable' }) },
        ];

        return (
            <View
                onLayout={({ nativeEvent }) =>
                    setViewSwitcherHeight(nativeEvent.layout.height)
                }
                style={{
                    position: 'absolute',
                    bottom: floatingBottom,
                    alignSelf: 'center',
                    zIndex: 10,
                }}>
                <SegmentedTabControl
                    options={viewOptions}
                    selectedIndex={timetableView === 'overview' ? 1 : 0}
                    onChange={handleTimetableViewChange}
                    compact
                />
            </View>
        );
    };

    /** 渲染概覽模式的精簡課程卡片。 */
    const renderOverviewCourse = (course, frame) => {
        if (!frame || frame.height <= 0 || frame.width <= 0) {
            return null;
        }

        const slotKey = getSlotKey(course);
        const courseMenuProps = getTimetableCourseMenuProps(course);
        const displayedCourse = getDisplayedCourse(course, slotKey);
        const compact =
            frame.laneCount > 1 ||
            frame.width < scale(48) ||
            frame.height < verticalScale(52);

        return (
            <TimetableCourseCard
                key={slotKey}
                accessibilityLabel={`${displayedCourse['Course Code']}-${getTimetableSectionLabel(displayedCourse)}`}
                actions={courseMenuProps.actions}
                onOpen={courseMenuProps.onOpen}
                onPressAction={courseMenuProps.onPressAction}
                {...getTimetableCardMotion(slotKey)}
                menuStyle={{
                    position: 'absolute',
                    top: frame.top,
                    left: frame.left,
                    width: frame.width,
                    height: frame.height,
                    zIndex: frame.laneCount > 1 ? 2 : 1,
                }}
                cardStyle={{
                    height: '100%',
                    width: '100%',
                    overflow: 'hidden',
                    backgroundColor: getCardColor(course, visiblePlanCourseCodes, visibleConflictSlotKeys),
                    borderRadius: scale(8),
                    paddingHorizontal: scale(compact ? 2 : 3),
                    paddingVertical: verticalScale(compact ? 1 : 3),
                    alignItems: 'center',
                    justifyContent: 'center',
                }}>
                <OverviewCourseCardContent course={displayedCourse} frame={frame} />
            </TimetableCourseCard>
        );
    };

    /** 依共用時間軸排列各天課節，讓開始位置與課程長度跨欄對齊。 */
    const renderOverview = () => {
        const todayText = moment()
            .format('dddd')
            .substring(0, 3)
            .toUpperCase();

        return (
            <View>
                <View
                    onLayout={({ nativeEvent }) =>
                        setOverviewWeekdayHeight(nativeEvent.layout.height)
                    }
                    style={{ flexDirection: 'row' }}>
                    {overviewDays.map(day => (
                        <View
                            key={day}
                            style={{
                                width: overviewDayColumnWidth,
                                paddingVertical: verticalScale(4),
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}>
                            <View
                                style={{
                                    paddingHorizontal: scale(8),
                                    paddingVertical: verticalScale(2),
                                    borderRadius: scale(999),
                                    backgroundColor:
                                        todayText === day
                                            ? tonal.primary15
                                            : 'transparent',
                                }}>
                                <Text
                                    style={{
                                        ...uiStyle.defaultText,
                                        color:
                                            todayText === day
                                                ? themeColor
                                                : black.third,
                                        fontSize: scale(11),
                                        fontWeight: 'bold',
                                        textAlign: 'center',
                                    }}>
                                    {day}
                                </Text>
                            </View>
                        </View>
                    ))}
                </View>
                <View
                    ref={courseChange.canvasRef}
                    collapsable={false}
                    style={{ flexDirection: 'row', minHeight: departingHeight }}>
                    {overviewDays.map(day => (
                        <View
                            key={day}
                            style={{
                                width: overviewDayColumnWidth,
                                height: overviewHeight,
                                borderLeftWidth:
                                    day === overviewDays[0]
                                        ? 0
                                        : StyleSheet.hairlineWidth,
                                borderColor: featuresScreen.divider,
                            }}>
                            {overviewRows.map(row => (
                                <View
                                    key={row.start}
                                    style={{
                                        position: 'absolute',
                                        top:
                                            ((row.start - overviewStart) /
                                                60) *
                                            overviewHourHeight,
                                        width: '100%',
                                        borderTopWidth:
                                            StyleSheet.hairlineWidth,
                                        borderColor: featuresScreen.divider,
                                    }}
                                />
                            ))}
                            {(visibleSlotsByDay[day] || []).map(
                                course =>
                                    renderOverviewCourse(
                                        course,
                                        overviewFramesByDay[day]?.get(
                                            getSlotKey(course),
                                        ),
                                    ),
                            )}
                        </View>
                    ))}
                    {renderDepartingCards(scale(8))}
                </View>
            </View>
        );
    };

    const renderReminder = () => {
        return (
            <View
                onLayout={({ nativeEvent }) =>
                    setOverviewReminderHeight(nativeEvent.layout.height)
                }
                style={{
                    width: '100%',
                    alignItems: 'center',
                    marginTop: verticalScale(5),
                    marginBottom: scale(5),
                }}>
                {isHistoricalPeriod ? (
                    <View style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        borderWidth: 1,
                        borderColor: warning,
                        borderRadius: scale(999),
                        backgroundColor: `${warning}15`,
                        paddingHorizontal: scale(8),
                        paddingVertical: verticalScale(3),
                        marginBottom: verticalScale(3),
                    }}>
                        <PhosphorFeatureIcon
                            name="clock"
                            size={scale(13)}
                            color={warning}
                            style={{ marginRight: scale(4) }}
                        />
                        <Text style={{
                            ...uiStyle.defaultText,
                            fontSize: verticalScale(10),
                            color: warning,
                            fontWeight: '900',
                        }}>
                            {`${t('{{academicYear}} 第{{sem}}學期', {
                                ns: 'catalog',
                                academicYear: activeCoursePeriod.academicYear,
                                sem: activeCoursePeriod.sem,
                            })} · ${t('歷史課表', { ns: 'catalog' })}`}
                        </Text>
                    </View>
                ) : null}
                <Text
                    style={{
                        ...uiStyle.defaultText,
                        fontSize: verticalScale(10),
                        color: black.third,
                        textAlign: 'center',
                    }}>
                    {isHistoricalPeriod
                        ? t('本機緩存日期：{{date}}', {
                            ns: 'catalog',
                            date: catalogMetadata.active.updateTime,
                        })
                        : `Timetable Version: ${catalogMetadata.active.updateTime}`}
                </Text>
                <Text
                    style={{
                        ...uiStyle.defaultText,
                        fontSize: verticalScale(10),
                        color: black.third,
                        textAlign: 'center',
                    }}>
                    {t('僅作模擬!', { ns: 'timetable' })}
                </Text>
            </View>
        );
    };

    return (
        // 頂部安全區與切換欄浮於頁面之上，實際預留高度由 CourseChromeContext 的 topChromeHeight 提供
        <View
            onLayout={({ nativeEvent }) => {
                setOverviewViewportHeight(nativeEvent.layout.height);
                setOverviewViewportWidth(nativeEvent.layout.width);
            }}
            style={{
                flex: 1,
                backgroundColor: bg_color,
            }}>
            <ScrollView
                ref={verScroll}
                keyboardDismissMode="on-drag"
                contentInsetAdjustmentBehavior="never"
                scrollIndicatorInsets={{
                    top: topChromeHeight,
                    bottom: floatingBottom,
                }}
                scrollEventThrottle={16}
                onScroll={handleTopScroll}
                contentContainerStyle={{
                    paddingTop: courseSimTopInset,
                    // 預留底部分段切換器；iOS 原生 Tab 疊層已計入 floatingBottom
                    paddingBottom: floatingBottom + verticalScale(50),
                }}>
                {/* 渲染課表或首次使用提示 */}
                <View style={{ flex: 1 }}>
                    {differenceCount > 0 && (
                        <View
                            onLayout={event => setNoticeHeight(event.nativeEvent.layout.height)}
                            style={{ paddingHorizontal: scale(10), paddingVertical: verticalScale(5) }}>
                            <ScalePressable
                                accessibilityRole="button"
                                style={s.differenceNotice}
                                onPress={() => moreMenuRef.current?.openDifferences()}>
                                <Warning size={scale(20)} color={warning} weight="duotone" />
                                <Text style={s.differenceLabel}>
                                    {t('有 {{num}} 門課與導入的課表不一致', { ns: 'timetable', num: differenceCount })}
                                </Text>
                                <CaretRight size={scale(14)} color={black.third} weight="regular" />
                            </ScalePressable>
                        </View>
                    )}
                    {isHistoricalPeriod && visiblePlanSlots.length === 0
                        ? renderReminder()
                        : null}
                    {visiblePlanSlots.length > 0 ? (
                        timetableView ? (
                            <>
                                {timetableView === 'overview' ? (
                                    renderOverview()
                                ) : (
                                    <ScrollView
                                        horizontal
                                        showsHorizontalScrollIndicator={false}>
                                        <View
                                            ref={courseChange.canvasRef}
                                            collapsable={false}
                                            style={{ flexDirection: 'row', minWidth: departingWidth, minHeight: departingHeight }}>
                                            {dayList.map(day => renderDay(day))}
                                            {renderDepartingCards(scale(10))}
                                        </View>
                                    </ScrollView>
                                )}
                                {renderReminder()}
                            </>
                        ) : null
                    ) : (
                        renderFirstUse()
                    )}
                </View>
            </ScrollView>

            {useNativeLiquidGlassHeader ? null : (
                <TopScrollEdgeBackdrop
                    headerHeight={topChromeHeight}
                    fadeHeight={SCROLL_EDGE_FADE_HEIGHT}
                    scrollY={scrollY}
                    zIndex={2}
                />
            )}

            {/* 有排課時才顯示具體／概覽切換；與 FAB 同層，bottom 見 floatingBottom */}
            {visiblePlanSlots.length > 0 &&
                timetableView &&
                !hasOpenCourseSearch
                ? renderViewSwitcher()
                : null}

            {/* sheet 展開時淡出 FAB；關閉動畫開始即淡入，避免等 onClose 才突然出現 */}
            <AddCourseFab
                bottom={floatingBottom}
                visible={!hasOpenCourseSearch}
                onAddPress={openCourseSearch}
                onSearchPress={
                    isSplitPane
                        ? undefined
                        : () => navigation.navigate(COURSE_SEARCH_SEGMENT)
                }
            />

            <CustomBottomSheet
                key={sheetKey}
                ref={bottomSheetRef}
                page={'courseSim'}
                index={sheetIndex}
                topInset={topChromeHeight > 0 ? topChromeHeight + verticalScale(6) : undefined}
                // Tab 已隱藏，sheet 需延伸至螢幕底部
                bottomInset={0}
                onAnimate={(fromIndex, toIndex) => {
                    // 開始關閉時即顯示 FAB，與 sheet 下滑並行淡入
                    if (toIndex === -1 && hasOpenCourseSearch) {
                        setHasOpenCourseSearch(false);
                        setSheetIndex(-1);
                    }
                }}
                setHasOpenFalse={() => {
                    searchEntry.current = null;
                    if (hasOpenCourseSearch) {
                        setHasOpenCourseSearch(false);
                    }
                    setSheetIndex(-1);
                    setReplacementCourseCode(null);
                }}>
                {bottomSheetMode === 'replacement'
                    ? renderReplacementSearch()
                    : renderCourseSearch()}
            </CustomBottomSheet>
        </View>
    );
}

export default CourseSim;

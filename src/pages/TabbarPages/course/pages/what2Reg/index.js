import React, {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { Alert, Animated, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardToolbar } from 'react-native-keyboard-controller';
import { useNavigation } from '@react-navigation/native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';
import { t } from 'i18next';
import lodash from 'lodash';

import Text from '../../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { trigger } from '../../../../../utils/trigger';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { openLink } from '../../../../../utils/browser';
import { getLocalStorage, setLocalStorage } from '../../../../../utils/storageKits';
import { USER_AGREE, getOfficialCourseSearchUrl, WHAT_2_REG } from '../../../../../utils/pathMap';
import { COURSE_TIMETABLE_SEGMENT } from '../../../../../utils/courseNavigation';
import { navigateToWikiSearch } from '../../../../../utils/wikiNavigation';
import {
    WINDOW_BREAKPOINTS,
    useWindowSizeClass,
} from '../../../../../utils/windowSizeClass';
import { useCourseChrome } from '../../context/CourseChromeContext';
import { useCoursePlan } from '../../context/CoursePlanContext';
import PlanCapsule from '../../components/PlanCapsule';
import TopScrollEdgeBackdrop, {
    SCROLL_EDGE_FADE_HEIGHT,
} from '../../../../../components/TopScrollEdgeBackdrop';

import CourseCard from './components/CourseCard';
import useCourseFiltering, {
    getSectionFilterStatus,
} from './hooks/useCourseFiltering';
import useCourseSearch from './hooks/useCourseSearch';
import useFirstLetterNav from './hooks/useFirstLetterNav';
import FilterPanel from './components/FilterPanel';
import SearchBarSection from './components/SearchBarSection';
import {
    SEARCH_FIELD_MIN_HEIGHT,
    TOP_SEGMENT_SEARCH_GAP,
} from '../../../../../components/searchFieldStyles';
import FirstLetterNav from './components/FirstLetterNav';
import { unitMap, depaMap, geClassMap } from './constants/maps';
import { adpeMap, CMGEList, dayList, defaultFilterOptions, defaultTimeFilter, modeENStr } from './constants/options';
import {
    LANE_COLUMN_COUNT,
    getCourseCardWidth,
    getLaneCount,
    groupCourseCardsByRow,
} from './utils/courseGrid';
import TouchableScale from '../../../../../components/TouchableScale';
import {
    getCourseFilterStorageKey,
    PROGRAMME_LEVELS,
} from '../../../../../utils/courseProgramme';

const itemHeight = scale(75);
const COURSE_CARD_GAP = scale(10);
const COURSE_GRID_HORIZONTAL_PADDING = scale(10);
/** 捲動探測線：卡片頂端越過「浮層底邊 + 此距離」即視為已捲到該字母 */
const LETTER_PROBE_MARGIN = scale(24);
/** 點字母觸發的程式捲動期間鎖住 scroll-spy，避免高亮被中途區段覆寫 */
const PROGRAMMATIC_SCROLL_LOCK_MS = 700;
/** 寬屏左欄寬度：固定一台手機的寬度，讓篩選面板沿用手機排版 */
const FILTER_PANE_WIDTH = 360;

const CourseCardRow = ({
    entries,
    availableWidth,
    columnCount,
    programmeLevel,
    courseMode,
    isHistoricalPeriod,
    sectionStatusesByCourseCode,
    letterShakeTarget,
    onMeasureRow,
}) => {
    const [measuredHeights, setMeasuredHeights] = useState({});
    const isRowMeasured = entries.every(entry => measuredHeights[entry.key] > 0);
    const rowHeight = isRowMeasured
        ? Math.max(...entries.map(entry => measuredHeights[entry.key]))
        : undefined;

    const handleMeasureHeight = useCallback((key, height) => {
        setMeasuredHeights(currentHeights => {
            if (Math.abs((currentHeights[key] || 0) - height) <= 0.5) {
                return currentHeights;
            }
            return { ...currentHeights, [key]: height };
        });
    }, []);

    return (
        <View
            onLayout={event => onMeasureRow?.(entries, event.nativeEvent.layout.y)}
            style={{ flexDirection: 'row', alignItems: 'flex-start', columnGap: COURSE_CARD_GAP }}
        >
            {entries.map(entry => {
                const courseCode = entry.item['Course Code'] || entry.item.New_code;
                return (
                    <CourseCard
                        key={entry.key}
                        item={entry.item}
                        mode={'json'}
                        programmeLevel={programmeLevel}
                        courseMode={courseMode}
                        isHistoricalPeriod={isHistoricalPeriod}
                        cardWidth={getCourseCardWidth(entry.span, availableWidth, COURSE_CARD_GAP, columnCount)}
                        cardHeight={rowHeight}
                        onMeasureHeight={height => handleMeasureHeight(entry.key, height)}
                        sectionStatuses={
                            sectionStatusesByCourseCode?.[courseCode]
                        }
                        shakeNonce={
                            letterShakeTarget?.courseCode === courseCode
                                ? letterShakeTarget.nonce
                                : undefined
                        }
                    />
                );
            })}
        </View>
    );
};

/**
 * 搵課段落。
 *
 * @param {boolean} [isSplitPane] 是否與課表左右分屏（course/index.js 寬屏殼子）：
 *   課表就在旁邊，不再顯示「切到課表」的排課膠囊
 */
const What2Reg = ({ isSplitPane = false }) => {
    const { theme } = useTheme();
    // 選咩課搜尋網址
    const searchHost = WHAT_2_REG + '/search/course/';
    const { themeColor, black, bg_color } = theme;
    const navigation = useNavigation();
    // 達到 Material 3 expanded（≥ 840）即左右分欄；內容組件兩種殼子共用。
    // 量自身寬度而非窗口：與課表分屏時本段落只佔左欄，窗口寬度會誤判
    const { isExpanded: isWindowExpanded } = useWindowSizeClass();
    const [paneWidth, setPaneWidth] = useState(0);
    const isExpanded =
        paneWidth > 0
            ? paneWidth >= WINDOW_BREAKPOINTS.expanded
            : isWindowExpanded;

    const [filterOptions, setFilterOptions] = useState(defaultFilterOptions);
    // 星期／時段篩選不持久化：若寫入 ARK_Courses_filterOptions，下次開 APP 會殘留看不見的條件而顯示空列表
    const [timeFilter, setTimeFilter] = useState(defaultTimeFilter);
    const [recommendationOnly, setRecommendationOnly] = useState(false);
    const [courseGridWidth, setCourseGridWidth] = useState(0);
    // 可用寬度每 440px 開一條「車道」，卡片仍維持手機上的 1/3、1/2、全寬三檔
    const courseGridColumnCount = getLaneCount(courseGridWidth) * LANE_COLUMN_COUNT;
    const [loadedFilterStorageKey, setLoadedFilterStorageKey] = useState(null);
    // 右側首字母跳轉後，讓該字母第一張課程卡短抖一次（nonce 可重複點同一字母）
    const [letterShakeTarget, setLetterShakeTarget] = useState(null);
    const letterShakeTimerRef = useRef(null);

    const textInputRef = useRef(null);
    const scrollViewRef = useRef(null);
    const scrollY = useRef(new Animated.Value(0)).current;
    const rightScrollY = useRef(new Animated.Value(0)).current;
    // 側邊字母導航的 scroll-spy：逐行量測實際位置，字母高亮跟住捲動走
    const [activeLetter, setActiveLetter] = useState(null);
    const activeLetterRef = useRef(null);
    const rowLayoutRef = useRef(new Map());
    const renderedRowIdsRef = useRef(new Set());
    const letterAnchorsRef = useRef(null);
    const gridTopRef = useRef(0);
    const gridParentTopRef = useRef(0);
    const lastScrollRef = useRef({ offsetY: 0, headerInset: 0 });
    const isProgrammaticScrollRef = useRef(false);
    const programmaticScrollTimerRef = useRef(null);
    const [searchHeaderHeight, setSearchHeaderHeight] = useState(SEARCH_FIELD_MIN_HEIGHT + TOP_SEGMENT_SEARCH_GAP);
    const { topChromeHeight, useNativeLiquidGlassHeader } = useCourseChrome();
    const totalSearchHeaderHeight = topChromeHeight + searchHeaderHeight;

    const insets = useSafeAreaInsets();
    // 與課表頁一致：優先讀 Tab Bar 實際高度，否則回退 safe area + 預設高度
    const tabBarHeight =
        useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    // Android：JS Bottom Tab 與內容分欄，場景底邊已在 Tab Bar 上方，勿再扣 tabBarHeight
    // iOS：原生 Tab 多為半透明疊層，內容延伸至螢幕底，需扣 tabBarHeight 才不會被擋住
    const floatingBottom =
        Platform.OS === 'android'
            ? verticalScale(10)
            : tabBarHeight + verticalScale(10);
    // 頂部安全區與切換欄浮於頁面之上，實際預留高度由 CourseChromeContext 的 topChromeHeight 提供

    // 課程資料、模擬課表與衝突狀態一律取自容器的 CoursePlanProvider，
    // 段落不再自行持有 useCourseData，避免與課表段落各自抓一份而不同步
    const {
        programmeLevel,
        courseMode,
        setCourseMode,
        preenrollCatalog,
        adddropCourseList,
        postgraduateCourseList,
        activeCourseList,
        courseTimeList,
        catalogMetadata,
        coursePeriodOptions,
        activeCoursePeriod,
        isHistoricalPeriod,
        historicalCatalogStatus,
        selectCoursePeriod,
        planCourseCodes,
        planSlots,
    } = useCoursePlan();
    const isPostgraduate = programmeLevel === PROGRAMME_LEVELS.postgraduate;
    const activeCoursePeriodLabel = activeCoursePeriod
        ? t('{{academicYear}} 第{{sem}}學期', {
            ns: 'catalog',
            academicYear: activeCoursePeriod.academicYear,
            sem: activeCoursePeriod.sem,
        })
        : '';
    const filterStorageKey = getCourseFilterStorageKey(programmeLevel);

    const {
        offerCourseList,
        offerFacultyList,
        offerGEList,
        offerFacultyDepaListObj,
        normalizedFilterOptions,
        filterCourseList,
        isTimeFilterActive,
        isRecommendationFilterActive,
    } = useCourseFiltering({
        courseMode,
        programmeLevel,
        preenrollCatalog,
        adddropCourseList,
        postgraduateCourseList,
        filterOptions,
        courseTimeList,
        timeFilter,
        recommendationOnly,
        planCourseCodes,
        planSlots,
    });

    const sectionStatusesByCourseCode = useMemo(() => {
        if (!isTimeFilterActive && !isRecommendationFilterActive) {
            return {};
        }

        const slotsByCourseCode = lodash.groupBy(
            courseTimeList,
            'Course Code',
        );
        return filterCourseList.reduce((result, course) => {
            const courseCode = course['Course Code'];
            const courseSlots = slotsByCourseCode[courseCode] || [];
            result[courseCode] = Object.fromEntries(
                Object.entries(lodash.groupBy(courseSlots, 'Section'))
                    .map(([section, sectionSlots]) => {
                        const status = getSectionFilterStatus({
                            sectionSlots,
                            planSlots,
                            timeFilter: isTimeFilterActive
                                ? timeFilter
                                : defaultTimeFilter,
                        });

                        if (!status) {
                            return null;
                        }
                        if (
                            status === 'time' &&
                            isRecommendationFilterActive
                        ) {
                            return null;
                        }
                        return [
                            section,
                            status === 'conflict'
                                ? 'conflict'
                                : isRecommendationFilterActive
                                    ? 'recommended'
                                    : 'time',
                        ];
                    })
                    .filter(Boolean),
            );
            return result;
        }, {});
    }, [
        courseTimeList,
        filterCourseList,
        isRecommendationFilterActive,
        isTimeFilterActive,
        planSlots,
        timeFilter,
    ]);

    const {
        inputText,
        inputOK,
        setInputText,
        clearInput,
        searchFilterCourse,
    } = useCourseSearch({
        offerCourseList,
        adddropCourses: courseTimeList,
        adddropCourseList: activeCourseList,
    });

    const visibleCourseList = searchFilterCourse?.length > 0 ? searchFilterCourse : filterCourseList;
    const { firstLetterList, scrollData } = useFirstLetterNav({
        courseList: visibleCourseList,
        itemHeight,
    });

    /** 字母 → 捲動內容座標（只計目前仍渲染中的行），有快取，避免每幀重算 */
    const getLetterAnchors = useCallback(() => {
        if (letterAnchorsRef.current) {
            return letterAnchorsRef.current;
        }

        const anchors = {};
        renderedRowIdsRef.current.forEach(rowId => {
            const row = rowLayoutRef.current.get(rowId);
            if (!row) {
                return;
            }
            const absoluteY = gridParentTopRef.current + gridTopRef.current + row.y;
            row.letters.forEach(letter => {
                if (anchors[letter] === undefined || absoluteY < anchors[letter]) {
                    anchors[letter] = absoluteY;
                }
            });
        });
        letterAnchorsRef.current = anchors;
        return anchors;
    }, []);

    const invalidateLetterAnchors = useCallback(() => {
        letterAnchorsRef.current = null;
    }, []);

    /** 依捲動偏移推算目前捲到哪個字母，更新側邊導航高亮 */
    const updateActiveLetter = useCallback((offsetY, headerInset) => {
        if (isProgrammaticScrollRef.current || firstLetterList.length === 0) {
            return;
        }

        const anchors = getLetterAnchors();
        const probeOffset = offsetY + headerInset + LETTER_PROBE_MARGIN;
        let nextLetter = firstLetterList[0];
        firstLetterList.forEach(letter => {
            const anchorY = anchors[letter];
            if (typeof anchorY === 'number' && anchorY <= probeOffset) {
                nextLetter = letter;
            }
        });

        if (nextLetter !== activeLetterRef.current) {
            activeLetterRef.current = nextLetter;
            setActiveLetter(nextLetter);
        }
    }, [firstLetterList, getLetterAnchors]);

    /** 記錄每行卡片在網格內的 y 與該行出現的字母 */
    const handleMeasureRow = useCallback((entries, y) => {
        const rowId = entries.map(entry => entry.key).join('_');
        rowLayoutRef.current.set(rowId, {
            y,
            letters: entries
                .map(entry => (entry.item['Course Code'] || entry.item.New_code)?.[0])
                .filter(Boolean),
        });
        // 量測完成即時重算：換篩選／換寬度後唔使等下次捲動先修正高亮
        invalidateLetterAnchors();
        updateActiveLetter(
            lastScrollRef.current.offsetY,
            lastScrollRef.current.headerInset,
        );
    }, [invalidateLetterAnchors, updateActiveLetter]);

    const finishProgrammaticScroll = useCallback(() => {
        if (programmaticScrollTimerRef.current) {
            clearTimeout(programmaticScrollTimerRef.current);
            programmaticScrollTimerRef.current = null;
        }
        isProgrammaticScrollRef.current = false;
    }, []);

    const armProgrammaticScroll = useCallback(() => {
        isProgrammaticScrollRef.current = true;
        if (programmaticScrollTimerRef.current) {
            clearTimeout(programmaticScrollTimerRef.current);
        }
        // 部分平台 animated scrollTo 未必觸發 momentum end，逾時後恢復 scroll-spy
        programmaticScrollTimerRef.current = setTimeout(
            finishProgrammaticScroll,
            PROGRAMMATIC_SCROLL_LOCK_MS,
        );
    }, [finishProgrammaticScroll]);

    // 清單或量測結果變動後，用最後一次捲動位置重算高亮
    useEffect(() => {
        updateActiveLetter(
            lastScrollRef.current.offsetY,
            lastScrollRef.current.headerInset,
        );
    }, [firstLetterList, updateActiveLetter]);

    useEffect(() => {
        if (isExpanded) {
            // 寬屏：網格直接掛在捲動內容下，沒有外層包裝可扣
            gridParentTopRef.current = 0;
            invalidateLetterAnchors();
        }
    }, [invalidateLetterAnchors, isExpanded]);

    useEffect(() => () => {
        if (programmaticScrollTimerRef.current) {
            clearTimeout(programmaticScrollTimerRef.current);
        }
    }, []);

    /**
     * 更新篩選選項並同步到本地緩存
     */
    const updateFilterOptions = useCallback(async nextOptions => {
        if (lodash.isEqual(nextOptions, filterOptions)) {
            return;
        }
        setFilterOptions(nextOptions);
        await setLocalStorage(filterStorageKey, nextOptions);
    }, [filterOptions, filterStorageKey]);

    const updateTimeFilter = useCallback(nextTimeFilter => {
        setTimeFilter(nextTimeFilter);
    }, []);

    // 課程資料的載入與版本同步已上移到容器，此處只還原本段落自己的篩選條件
    useEffect(() => {
        let cancelled = false;

        setLoadedFilterStorageKey(null);
        setFilterOptions(defaultFilterOptions);
        getLocalStorage(filterStorageKey).then(storedFilterOptions => {
            if (cancelled) {
                return;
            }
            setFilterOptions(storedFilterOptions || defaultFilterOptions);
            setLoadedFilterStorageKey(filterStorageKey);
        });

        return () => {
            cancelled = true;
        };
    }, [filterStorageKey]);

    /**
     * 當資料版本更新導致篩選值失效時，
     * 自動修正為合法值並回寫緩存，避免空列表卡死。
     */
    useEffect(() => {
        if (loadedFilterStorageKey !== filterStorageKey) {
            return;
        }
        if (!lodash.isEqual(filterOptions, normalizedFilterOptions)) {
            setFilterOptions(normalizedFilterOptions);
            setLocalStorage(filterStorageKey, normalizedFilterOptions);
        }
    }, [filterOptions, filterStorageKey, loadedFilterStorageKey, normalizedFilterOptions]);

    // 預選課沒有上課時間資料，切到該模式時清空星期／時段，避免留下不可見卻仍在生效的篩選
    useEffect(() => {
        if (!isPostgraduate && courseMode === 'preEnroll') {
            setTimeFilter(currentTimeFilter => (
                lodash.isEqual(currentTimeFilter, defaultTimeFilter)
                    ? currentTimeFilter
                    : defaultTimeFilter
            ));
            setRecommendationOnly(false);
        }
    }, [courseMode, isPostgraduate]);

    const onPressSearchAction = useCallback(eventId => {
        trigger();
        const normalizedCode = inputText.trim().toUpperCase();
        const catalogCourse = [activeCourseList, preenrollCatalog?.Courses]
            .some(rows => rows?.some(item =>
                (item['Course Code'] || item.New_code) === normalizedCode,
            ));
        const courseParams = catalogCourse ? { courseCode: normalizedCode } : {};
        switch (eventId) {
            case 'harbor-discuss': {
                logToFirebase('checkCourse', {
                    ...courseParams,
                    action: 'harbor-discuss',
                });
                navigation.navigate('HarborSearch', { query: inputText });
                break;
            }
            case 'wiki': {
                logToFirebase('checkCourse', {
                    ...courseParams,
                    action: 'ark-wiki',
                });
                navigateToWikiSearch(navigation, inputText, { autoOpenUnique: true });
                break;
            }
            case 'what2reg': {
                logToFirebase('checkCourse', { ...courseParams, action: 'what2reg' });
                openLink(`${searchHost}${encodeURIComponent(inputText)}`);
                break;
            }
            case 'official': {
                const courseCode = encodeURIComponent(inputText);
                const uri = getOfficialCourseSearchUrl(courseCode, isPostgraduate);
                logToFirebase('checkCourse', { ...courseParams, action: 'official' });
                openLink(uri);
                break;
            }
            default:
                break;
        }
    }, [activeCourseList, inputText, isPostgraduate, navigation, preenrollCatalog, searchHost]);

    const onClearInput = useCallback(() => {
        trigger();
        clearInput();
        setTimeout(() => {
            textInputRef.current?.focus();
        }, 0);
    }, [clearInput]);

    const handleUserAgreePress = useCallback(() => {
        trigger();
        openLink(USER_AGREE);
    }, []);

    const handleOpenTimetable = useCallback(() => {
        trigger();
        navigation.navigate(COURSE_TIMETABLE_SEGMENT);
    }, [navigation]);

    const handleSelectCoursePeriod = useCallback(async periodId => {
        try {
            await selectCoursePeriod(periodId);
        } catch {
            Alert.alert(
                t('無法載入歷史課表', { ns: 'catalog' }),
                t('請檢查網絡後再試；已下載的歷史課表仍可離線使用。', { ns: 'catalog' }),
            );
        }
    }, [selectCoursePeriod]);

    useEffect(() => () => {
        if (letterShakeTimerRef.current) {
            clearTimeout(letterShakeTimerRef.current);
        }
    }, []);

    const onScrollToLetter = useCallback(letter => {
        trigger();
        // 優先用實際量到的位置（卡片高度不一，估算值會跳錯位），量不到才回退估算
        const anchorY = getLetterAnchors()[letter];
        const headerInset = isExpanded ? topChromeHeight : totalSearchHeaderHeight;
        const offsetY = typeof anchorY === 'number'
            ? Math.max(0, anchorY - headerInset)
            : scrollData[letter];
        // 先高亮目標字母，並鎖住 scroll-spy，避免捲動途中被中途區段覆寫
        activeLetterRef.current = letter;
        setActiveLetter(letter);
        armProgrammaticScroll();
        if (typeof offsetY === 'number') {
            scrollViewRef.current?.scrollTo({ y: offsetY, animated: true });
        }
        const firstCourse = (visibleCourseList || []).find(
            itm => itm['Course Code']?.[0] === letter,
        );
        const courseCode = firstCourse?.['Course Code'] || firstCourse?.New_code;
        if (!courseCode) {
            return;
        }
        // 等滾動動畫大致到位後再抖，避免動畫在螢幕外播完
        if (letterShakeTimerRef.current) {
            clearTimeout(letterShakeTimerRef.current);
        }
        letterShakeTimerRef.current = setTimeout(() => {
            letterShakeTimerRef.current = null;
            setLetterShakeTarget({ courseCode, nonce: Date.now() });
        }, 320);
    }, [armProgrammaticScroll, getLetterAnchors, isExpanded, scrollData, topChromeHeight, totalSearchHeaderHeight, visibleCourseList]);

    /**
     * 課程卡片以 flexWrap 容器渲染（非 FlatList）。
     * 先按課名視覺長度分配全寬、1/2 或 1/3，再把卡片分組成實際行。
     * 每行量測所有卡片的自然高度後統一使用最大值，避免 Expo MenuView
     * 的 SwiftUI Host 無法繼承 React Native Flexbox 拉伸高度。
     */
    const renderCourseCards = useCallback((list, showSectionStatuses = false) => {
        const rows = courseGridWidth > 0
            ? groupCourseCardsByRow(list, courseGridColumnCount)
            : [];
        // 供 scroll-spy 過濾已唔再渲染的行
        renderedRowIdsRef.current = new Set(
            rows.map(entries => entries.map(entry => entry.key).join('_')),
        );
        invalidateLetterAnchors();

        return (
            <View
                style={{
                    rowGap: COURSE_CARD_GAP,
                    paddingHorizontal: COURSE_GRID_HORIZONTAL_PADDING,
                }}
                // 量測網格自身而非整頁：寬屏時網格只佔右欄，iPad 側欄／分屏也不必另外扣寬度
                onLayout={({ nativeEvent }) => {
                    const availableWidth = nativeEvent.layout.width - COURSE_GRID_HORIZONTAL_PADDING * 2;
                    setCourseGridWidth(currentWidth => (
                        Math.abs(currentWidth - availableWidth) > 0.5
                            ? availableWidth
                            : currentWidth
                    ));
                    gridTopRef.current = nativeEvent.layout.y;
                    invalidateLetterAnchors();
                }}>
                {rows.map(entries => (
                    <CourseCardRow
                        key={`${programmeLevel}-${courseMode}-${activeCoursePeriod?.id}-${entries[0]?.item.searchMatch?.query || ''}-${Math.round(courseGridWidth)}-${entries.map(entry => `${entry.key}:${entry.span}`).join('_')}`}
                        entries={entries}
                        availableWidth={courseGridWidth}
                        columnCount={courseGridColumnCount}
                        programmeLevel={programmeLevel}
                        courseMode={courseMode}
                        isHistoricalPeriod={isHistoricalPeriod}
                        sectionStatusesByCourseCode={
                            showSectionStatuses
                                ? sectionStatusesByCourseCode
                                : null
                        }
                        letterShakeTarget={letterShakeTarget}
                        onMeasureRow={handleMeasureRow}
                    />
                ))}
            </View>
        );
    }, [activeCoursePeriod?.id, courseGridColumnCount, courseGridWidth, courseMode, handleMeasureRow, invalidateLetterAnchors, isHistoricalPeriod, letterShakeTarget, programmeLevel, sectionStatusesByCourseCode]);

    // 搜尋結果不套用星期／時段篩選：此時 FilterPanel 不渲染，使用者既看不到也無法清除該篩選
    const hasSearchResult = searchFilterCourse?.length > 0;

    const handleSearchChromeScroll = useCallback(event => {
        const offsetY = event.nativeEvent.contentOffset.y;
        scrollY.setValue(offsetY);
        // 寬屏時呢個 handler 掛在左欄篩選面板上，唔係課程網格，唔參與 scroll-spy
        if (isExpanded) {
            return;
        }
        lastScrollRef.current = { offsetY, headerInset: totalSearchHeaderHeight };
        updateActiveLetter(offsetY, totalSearchHeaderHeight);
    }, [isExpanded, scrollY, totalSearchHeaderHeight, updateActiveLetter]);

    const handleRightGridScroll = useCallback(event => {
        const offsetY = event.nativeEvent.contentOffset.y;
        rightScrollY.setValue(offsetY);
        lastScrollRef.current = { offsetY, headerInset: topChromeHeight };
        updateActiveLetter(offsetY, topChromeHeight);
    }, [rightScrollY, topChromeHeight, updateActiveLetter]);

    const handleSearchHeaderLayout = useCallback(event => {
        const nextHeight = event.nativeEvent.layout.height;
        setSearchHeaderHeight(current => (
            Math.abs(current - nextHeight) > 0.5 ? nextHeight : current
        ));
    }, []);

    // 頂部 sticky 區域統一涵蓋狀態列、切換欄與搜尋欄：上滑時毛玻璃與底緣 Scroll Edge 柔和顯現
    const searchBar = (
        <View
            pointerEvents="box-none"
            style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                zIndex: 2,
            }}
        >
            {useNativeLiquidGlassHeader ? null : (
                <TopScrollEdgeBackdrop
                    headerHeight={totalSearchHeaderHeight}
                    fadeHeight={SCROLL_EDGE_FADE_HEIGHT}
                    scrollY={scrollY}
                />
            )}
            <View
                pointerEvents="box-none"
                style={{ paddingTop: topChromeHeight, zIndex: 2 }}
            >
                <View pointerEvents="box-none" onLayout={handleSearchHeaderLayout}>
                    <SearchBarSection
                        theme={theme}
                        inputText={inputText}
                        inputOK={inputOK}
                        textInputRef={textInputRef}
                        onChangeText={setInputText}
                        onClear={onClearInput}
                        onPressAction={onPressSearchAction}
                        liquidGlass={useNativeLiquidGlassHeader}
                        trigger={trigger}
                    />
                </View>
            </View>
        </View>
    );

    const filterOrHint = hasSearchResult ? (
        <View style={{ alignSelf: 'center' }}>
            <Text style={{ ...uiStyle.defaultText, fontSize: verticalScale(10), color: black.third }}>
                燕子，答應我，要好好上課
            </Text>
        </View>
    ) : (
        <FilterPanel
            theme={theme}
            programmeLevel={programmeLevel}
            courseMode={courseMode}
            filterOptions={filterOptions}
            offerFacultyList={offerFacultyList}
            offerGEList={offerGEList}
            offerFacultyDepaListObj={offerFacultyDepaListObj}
            unitMap={unitMap}
            depaMap={depaMap}
            geClassMap={geClassMap}
            adpeMap={adpeMap}
            modeENStr={modeENStr}
            CMGEList={CMGEList}
            dayList={dayList}
            timeFilter={timeFilter}
            recommendationOnly={recommendationOnly}
            coursePeriodOptions={coursePeriodOptions}
            activeCoursePeriod={activeCoursePeriod}
            catalogMetadata={catalogMetadata}
            isHistoricalPeriod={isHistoricalPeriod}
            historicalCatalogStatus={historicalCatalogStatus}
            onUpdateFilterOptions={updateFilterOptions}
            onUpdateTimeFilter={updateTimeFilter}
            onToggleRecommendation={value => {
                setRecommendationOnly(value);
            }}
            onSetCourseMode={setCourseMode}
            onSelectCoursePeriod={handleSelectCoursePeriod}
            onPressProgrammeLevel={() => {
                navigation.navigate('SettingPage');
            }}
            trigger={trigger}
        />
    );

    const courseGrid = hasSearchResult ? renderCourseCards(searchFilterCourse) : (
        <>
            {filterCourseList?.length > 0
                ? renderCourseCards(
                    filterCourseList,
                    isTimeFilterActive ||
                    isRecommendationFilterActive,
                )
                : null}

            {(isTimeFilterActive || isRecommendationFilterActive) &&
                filterCourseList?.length === 0 ? (
                <View style={{ paddingHorizontal: scale(20), paddingVertical: scale(20) }}>
                    <Text style={{
                        ...uiStyle.defaultText,
                        fontSize: scale(12),
                        color: black.third,
                        textAlign: 'center',
                    }}>
                        {isRecommendationFilterActive
                            ? t('目前沒有可排入且不衝突的課程，可調整篩選或已排課表。', { ns: 'catalog' })
                            : t('該時段沒有符合的課程，可調整或清除星期與時段篩選。', { ns: 'catalog' })}
                    </Text>
                </View>
            ) : null}
        </>
    );

    const footer = (
        <>
            <View style={{ marginTop: scale(10), alignItems: 'center' }}>
                <Text style={{ ...uiStyle.defaultText, fontSize: scale(10), color: black.third }}>
                    {`${isPostgraduate
                        ? '研究生'
                        : courseMode === 'ad'
                            ? '開設'
                            : '預選'}課程:`}
                </Text>
                <Text style={{ ...uiStyle.defaultText, fontSize: scale(9), color: black.third }}>
                    {isHistoricalPeriod
                        ? `${activeCoursePeriodLabel} · ${t('歷史課表', { ns: 'catalog' })}`
                        : `數據日期版本: ${isPostgraduate
                            ? catalogMetadata.postgraduate.updateTime
                            : courseMode === 'ad'
                                ? catalogMetadata.adddrop.updateTime
                                : catalogMetadata.pre.updateTime}`}
                </Text>
                {isHistoricalPeriod ? (
                    <Text style={{ ...uiStyle.defaultText, fontSize: scale(9), color: theme.warning, textAlign: 'center' }}>
                        {t('歷史開課資料按最新課程目錄辨認本科／研究生，僅供規劃參考。', { ns: 'catalog' })}
                    </Text>
                ) : null}
            </View>

            <View style={{ margin: scale(10), padding: scale(10), alignItems: 'center' }}>
                <Text style={{ ...uiStyle.defaultText, color: black.third, fontSize: scale(12) }}>
                    知識無價，評論只供參考
                </Text>
                <Text style={{ ...uiStyle.defaultText, color: black.third, fontSize: scale(12) }}>
                    選咩課與ARK ALL是兩個獨立項目
                </Text>
            </View>

            <TouchableScale style={{ marginTop: scale(10), alignItems: 'center' }} onPress={handleUserAgreePress}>
                <Text style={{ ...uiStyle.defaultText, color: themeColor, fontSize: scale(10) }}>
                    ARK ALL 隱私政策 & 用戶協議
                </Text>
            </TouchableScale>
        </>
    );

    // 兩種殼子共用的滾動行為；scrollViewRef 必須掛在承載網格的那個滾動視圖上，字母索引才跳得到
    const courseScrollProps = {
        scrollIndicatorInsets: { bottom: floatingBottom },
        keyboardDismissMode: 'on-drag',
        contentInsetAdjustmentBehavior: 'never',
        bottomOffset: 50,
    };

    return (
        <View
            onLayout={({ nativeEvent }) => setPaneWidth(nativeEvent.layout.width)}
            style={{
                flex: 1,
                backgroundColor: bg_color,
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            {isExpanded ? (
                // 寬屏：左欄固定手機寬度放搜尋與篩選；右欄結果網格隨寬度增加車道
                <View style={{ flex: 1, flexDirection: 'row', width: '100%' }}>
                    <View
                        style={{
                            width: FILTER_PANE_WIDTH,
                            borderRightWidth: StyleSheet.hairlineWidth,
                            borderRightColor: black.third + '33',
                        }}>
                        <ScrollView
                            style={{ flex: 1 }}
                            scrollIndicatorInsets={{
                                top: totalSearchHeaderHeight,
                                bottom: floatingBottom,
                            }}
                            contentContainerStyle={{
                                paddingTop: totalSearchHeaderHeight + COURSE_CARD_GAP,
                                paddingBottom: floatingBottom + verticalScale(20),
                            }}
                            keyboardDismissMode="on-drag"
                            scrollEventThrottle={16}
                            onScroll={handleSearchChromeScroll}>
                            {filterOrHint}
                        </ScrollView>
                        {searchBar}
                    </View>
                    <View style={{ flex: 1 }}>
                        <KeyboardAwareScrollView
                            {...courseScrollProps}
                            scrollIndicatorInsets={{
                                top: topChromeHeight,
                                bottom: floatingBottom,
                            }}
                            ref={scrollViewRef}
                            style={{ flex: 1 }}
                            contentContainerStyle={{
                                paddingTop: topChromeHeight + COURSE_CARD_GAP,
                                paddingBottom: floatingBottom + verticalScale(50),
                            }}
                            scrollEventThrottle={16}
                            onScroll={handleRightGridScroll}
                            onScrollBeginDrag={finishProgrammaticScroll}
                        >
                            {courseGrid}
                            {footer}
                        </KeyboardAwareScrollView>
                        {useNativeLiquidGlassHeader ? null : (
                            <TopScrollEdgeBackdrop
                                headerHeight={topChromeHeight}
                                fadeHeight={SCROLL_EDGE_FADE_HEIGHT}
                                scrollY={rightScrollY}
                                zIndex={2}
                            />
                        )}
                    </View>
                </View>
            ) : (
                <View style={{ width: '100%', flex: 1 }}>
                    <KeyboardAwareScrollView
                        {...courseScrollProps}
                        scrollIndicatorInsets={{
                            top: totalSearchHeaderHeight,
                            bottom: floatingBottom,
                        }}
                        ref={scrollViewRef}
                        style={{ flex: 1 }}
                        contentContainerStyle={{
                            paddingTop: totalSearchHeaderHeight + COURSE_CARD_GAP,
                            paddingBottom: floatingBottom + verticalScale(50),
                        }}
                        scrollEventThrottle={16}
                        onScroll={handleSearchChromeScroll}
                        onScrollBeginDrag={finishProgrammaticScroll}
                    >
                        <View
                            style={{ rowGap: COURSE_CARD_GAP }}
                            // 窄屏：網格喺篩選面板之下，量埋呢層包裝先可以換算成捲動內容座標
                            onLayout={({ nativeEvent }) => {
                                gridParentTopRef.current = nativeEvent.layout.y;
                                invalidateLetterAnchors();
                            }}>
                            {filterOrHint}
                            {courseGrid}
                        </View>
                        {footer}
                    </KeyboardAwareScrollView>
                    {searchBar}
                </View>
            )}

            <KeyboardToolbar />

            <FirstLetterNav
                firstLetterList={firstLetterList}
                scrollData={scrollData}
                activeLetter={activeLetter}
                theme={theme}
                onScrollTo={onScrollToLetter}
                topInset={totalSearchHeaderHeight}
                bottom={floatingBottom}
            />

            {/* 已排課程數與衝突提示，點擊切到課表段落；分屏時課表就在右欄，不需要 */}
            {isSplitPane ? null : (
                <PlanCapsule
                    bottom={floatingBottom}
                    onPress={handleOpenTimetable}
                />
            )}

        </View>
    );
};

export default What2Reg;

import React, {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { Alert, Animated, Keyboard, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { KeyboardAwareScrollView, KeyboardToolbar } from 'react-native-keyboard-controller';
import { useNavigation } from '@react-navigation/native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';
import i18n, { t } from 'i18next';
import lodash from 'lodash';

import Text from '../../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { openLink } from '../../../../../utils/browser';
import { overlayTabBarOffset } from '../../../../../utils/tabBarLayout';
import { HARBOR_POLICY_LINKS, getOfficialCourseSearchUrl, WHAT_2_REG } from '../../../../../utils/pathMap';
import { COURSE_TIMETABLE_SEGMENT } from '../../../../../utils/courseNavigation';
import {
    WINDOW_BREAKPOINTS,
    useWindowSizeClass,
} from '../../../../../utils/windowSizeClass';
import { useCourseChrome } from '../../context/CourseChromeContext';
import { useCoursePlan } from '../../context/CoursePlanContext';
import PlanCapsule from '../../components/PlanCapsule';
import { ScrollEdgeContent } from '../../../../../components/TopScrollEdgeBackdrop';
import { useAndroidScrollIndicator } from '../../../../../components/AndroidScrollIndicator';
import { isLiquidGlassSupported } from '../../../../../utils/glassEffect';

import CourseCard from './components/CourseCard';
import LocalCourseSheet from './components/LocalCourseSheet';
import { useLocalCourseInspector } from '../../context/LocalCourseInspectorContext';
import { openLocalCourse } from '../../utils/courseInfoMenu';
import useCourseFiltering, {
    getSectionFilterStatus,
} from './hooks/useCourseFiltering';
import useCourseFilterStorage from './hooks/useCourseFilterStorage';
import useCourseSearch from './hooks/useCourseSearch';
import FilterPanel from './components/FilterPanel';
import SearchBarSection from './components/SearchBarSection';
import {
    SEARCH_FIELD_MIN_HEIGHT,
    TOP_SEGMENT_SEARCH_GAP,
} from '../../../../../components/searchFieldStyles';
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

const COURSE_CARD_GAP = scale(7);
const COURSE_HEADER_GAP = scale(10);
const COURSE_GRID_HORIZONTAL_PADDING = scale(10);
/** 寬屏左欄寬度：固定一台手機的寬度，讓篩選面板沿用手機排版 */
const FILTER_PANE_WIDTH = 360;

const CourseRowSeparator = () => <View style={{ height: COURSE_CARD_GAP }} />;
const getRowKey = entries => entries[0].key;

// 同行卡片對齊最高的一張。
const CourseCardRow = ({
    entries,
    availableWidth,
    columnCount,
    programmeLevel,
    courseMode,
    historicalPeriod,
    sectionInfoByCode,
    facultyFilter,
    onResultClick,
}) => {
    return (
        <View style={{
            flexDirection: 'row',
            alignItems: 'stretch',
            columnGap: COURSE_CARD_GAP,
            paddingHorizontal: COURSE_GRID_HORIZONTAL_PADDING,
        }}>
            {entries.map(entry => {
                const courseCode = entry.item['Course Code'] || entry.item.New_code;
                return (
                    <CourseCard
                        key={entry.key}
                        item={entry.item}
                        mode={'json'}
                        programmeLevel={programmeLevel}
                        courseMode={courseMode}
                        historicalPeriod={historicalPeriod}
                        cardWidth={getCourseCardWidth(entry.span, availableWidth, COURSE_CARD_GAP, columnCount)}
                        sectionInfo={sectionInfoByCode.get(courseCode)}
                        facultyFilter={facultyFilter}
                        onResultClick={onResultClick}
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

    // 星期／時段篩選不持久化：若寫入 ARK_Courses_filterOptions，下次開 APP 會殘留看不見的條件而顯示空列表
    const [timeFilter, setTimeFilter] = useState(defaultTimeFilter);
    const [recommendationOnly, setRecommendationOnly] = useState(false);
    const [courseGridWidth, setCourseGridWidth] = useState(0);
    // 可用寬度每 440px 開一條「車道」，卡片仍維持手機上的 1/3、1/2、全寬三檔
    const courseGridColumnCount = getLaneCount(courseGridWidth) * LANE_COLUMN_COUNT;

    const textInputRef = useRef(null);
    const scrollY = useRef(new Animated.Value(0)).current;
    const rightScrollY = useRef(new Animated.Value(0)).current;
    const [searchHeaderHeight, setSearchHeaderHeight] = useState(SEARCH_FIELD_MIN_HEIGHT + TOP_SEGMENT_SEARCH_GAP);
    const { topChromeHeight, useNativeLiquidGlassHeader } = useCourseChrome();
    const totalSearchHeaderHeight = topChromeHeight + searchHeaderHeight;

    const insets = useSafeAreaInsets();
    // 與課表頁一致：優先讀 Tab Bar 實際高度，否則回退 safe area + 預設高度
    const tabBarHeight =
        useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    // iOS 原生 Tab 疊在場景上（含非液態玻璃）；Android JS Tab 已把內容推到 Tab 上方
    const tabBarOverlay = overlayTabBarOffset(tabBarHeight);
    const floatingBottom = tabBarOverlay + verticalScale(10);
    const scrollIndicatorBottom = isLiquidGlassSupported ? tabBarHeight : 0;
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
        sectionsByCourseCode,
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
    const { options: filterOptions, save: saveFilters } = useCourseFilterStorage(filterStorageKey, defaultFilterOptions);

    const {
        offerCourseList,
        offerFacultyList,
        offerGEList,
        offerFacultyDepaListObj,
        normalizedFilterOptions,
        slotsByCourseCode,
        planCourseCodeSet,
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
        sectionsByCourseCode,
        timeFilter,
        recommendationOnly,
        planCourseCodes,
        planSlots,
    });

    const {
        inputText,
        inputOK,
        canSearch: meetsSearchThreshold,
        setInputText,
        clearInput,
        searchFilterCourse,
    } = useCourseSearch({
        offerCourseList,
        sectionsByCourseCode,
        activeCourseList,
    });

    // 搜尋時隱藏篩選面板，不套用星期／時段及推薦篩選。
    const hasSearchResult = searchFilterCourse?.length > 0;
    // 只記錄達到搜尋門檻的輸入。快速點開結果時提前上報，同一輪輸入只計一次。
    const pendingSearch = useRef(null);
    const flushSearch = useCallback(() => {
        if (pendingSearch.current === null) {
            return;
        }
        clearTimeout(pendingSearch.current);
        pendingSearch.current = null;
        logToFirebase('course_search');
    }, []);
    const canSearch = meetsSearchThreshold && inputText.trim().length > 0;
    useEffect(() => {
        if (!canSearch) {
            return;
        }
        pendingSearch.current = setTimeout(flushSearch, 500);
        return () => {
            clearTimeout(pendingSearch.current);
            pendingSearch.current = null;
        };
    }, [canSearch, flushSearch, inputText]);

    // 搜尋結果獨立於分類列表，清空搜尋後沿用本次主動篩選的來源。
    const hasManualFilter = useRef(false);
    const trackFilter = useCallback(filterType => {
        hasManualFilter.current = true;
        logToFirebase('course_filter', { filter_type: filterType });
    }, []);
    const inspector = useLocalCourseInspector();
    const [detailParams, setDetailParams] = useState(null);
    const closeDetail = useCallback(() => setDetailParams(null), []);
    const onResultClick = useCallback((fromSearch, params) => {
        if (fromSearch) {
            flushSearch();
        }
        logToFirebase('course_result_click', {
            result_source: fromSearch ? 'search' : hasManualFilter.current ? 'filter' : 'default',
        });
        // 預選搜尋亦可能命中只在增退選開設的課程。
        const detail = fromSearch && params.catalogSource === 'preenroll' &&
            !preenrollCatalog?.Courses?.some(item => item['Course Code'] === params.courseCode)
            ? { ...params, catalogSource: 'adddrop' }
            : params;
        if (detail.catalogSource !== 'preenroll') {
            logToFirebase('checkCourse', { courseCode: params.courseCode, action: 'section' });
        }
        if (Platform.OS === 'web') {
            openLocalCourse({ navigation, inspector, params: detail });
            return;
        }
        Keyboard.dismiss();
        // 詳情會列出全部班別，同一班的多個上課時段只計一次。
        const slots = detail.catalogSource === 'preenroll' ? [] : slotsByCourseCode[detail.courseCode] || [];
        setDetailParams({ ...detail, sectionCount: new Set(slots.map(slot => slot.Section)).size });
    }, [flushSearch, inspector, navigation, preenrollCatalog, slotsByCourseCode]);

    const visibleCourseList = hasSearchResult ? searchFilterCourse : filterCourseList;
    const showSectionStatuses = !hasSearchResult && (isTimeFilterActive || isRecommendationFilterActive);
    const facultyFilter = !hasSearchResult && normalizedFilterOptions.option === 'CMRE'
        ? normalizedFilterOptions
        : null;
    const sectionInfoByCode = useMemo(() => {
        const result = new Map();
        if (!isPostgraduate && courseMode !== 'ad') {
            return result;
        }

        const filterByTime = !hasSearchResult && isTimeFilterActive;
        const onlyRecommended = !hasSearchResult && isRecommendationFilterActive;
        for (const course of visibleCourseList || []) {
            const code = course['Course Code'] || course.New_code;
            const planned = planCourseCodeSet.has(code);
            const sections = lodash.groupBy(
                (slotsByCourseCode[code] || []).filter(slot => slot.Section),
                'Section',
            );
            const statuses = showSectionStatuses ? {} : undefined;
            const comparePlan = !planned && (planSlots.length > 0 || onlyRecommended);
            let total = 0;
            let matches = 0;
            let incomplete = false;
            for (const [section, sectionSlots] of Object.entries(sections)) {
                if (!comparePlan && !showSectionStatuses) {
                    total += 1;
                    continue;
                }
                const status = getSectionFilterStatus({
                    sectionSlots,
                    planSlots,
                    timeFilter: filterByTime ? timeFilter : defaultTimeFilter,
                });
                if (!status) {
                    continue;
                }
                total += 1;
                if (status === 'match') {
                    matches += 1;
                } else if (status === 'time') {
                    incomplete = true;
                }
                if (statuses && !(onlyRecommended && status === 'time')) {
                    statuses[section] = status === 'conflict'
                        ? 'conflict'
                        : onlyRecommended ? 'recommended' : 'time';
                }
            }
            // 時間未齊時只列班數，避免把未確定的班別當成衝突。
            result.set(code, { planned, total, matches: comparePlan && !incomplete ? matches : null, statuses });
        }
        return result;
    }, [
        courseMode, hasSearchResult, isPostgraduate, isRecommendationFilterActive,
        isTimeFilterActive, planCourseCodeSet, planSlots, showSectionStatuses,
        slotsByCourseCode, timeFilter, visibleCourseList,
    ]);
    const gridReady = courseGridWidth > 0;
    const rows = useMemo(() => (
        gridReady ? groupCourseCardsByRow(visibleCourseList || [], courseGridColumnCount) : []
    ), [courseGridColumnCount, gridReady, visibleCourseList]);
    const headerInset = isExpanded ? topChromeHeight : totalSearchHeaderHeight;
    const { indicator: gridIndicator, updateIndicator: updateGrid } = useAndroidScrollIndicator(headerInset);
    const { indicator: filterIndicator, updateIndicator: updateFilter } = useAndroidScrollIndicator(totalSearchHeaderHeight);

    /**
     * 更新篩選選項並同步到本地緩存
     */
    const updateFilterOptions = useCallback(async (nextOptions, filterType) => {
        if (filterType === 'mode' ? nextOptions.mode === courseMode : lodash.isEqual(nextOptions, normalizedFilterOptions)) {
            return;
        }
        const result = await saveFilters(nextOptions);
        if (result === 'cancelled') return;
        if (result !== 'saved') {
            Alert.alert('', t(result === 'retry'
                ? '篩選設定尚未就緒，請稍後再試。'
                : '未能儲存篩選設定，請再試一次。', { ns: 'catalog' }));
            return;
        }
        if (filterType === 'mode') setCourseMode(nextOptions.mode);
        trackFilter(filterType);
    }, [courseMode, normalizedFilterOptions, saveFilters, setCourseMode, trackFilter]);

    const updateTimeFilter = useCallback(nextTimeFilter => {
        if (!lodash.isEqual(nextTimeFilter, timeFilter)) {
            trackFilter(nextTimeFilter.day !== timeFilter.day ? 'weekday' : 'time');
        }
        setTimeFilter(nextTimeFilter);
    }, [timeFilter, trackFilter]);

    // 只將正規化結果用於畫面，避免目錄未載入或切換歷史學期時覆蓋原有篩選。
    useEffect(() => {
        hasManualFilter.current = false;
    }, [filterStorageKey]);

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
        clearInput();
        setTimeout(() => {
            textInputRef.current?.focus();
        }, 0);
    }, [clearInput]);

    const handleUserAgreePress = useCallback(kind => {
        logToFirebase('funcUse', { funcName: kind === 'terms' ? 'course_terms' : 'course_privacy', source: 'what2reg' });
        openLink(HARBOR_POLICY_LINKS[kind] + (i18n.language === 'en' ? '?language=en-US' : ''));
    }, []);

    const handleOpenTimetable = useCallback(() => {
        navigation.navigate(COURSE_TIMETABLE_SEGMENT);
    }, [navigation]);

    const handleSelectCoursePeriod = useCallback(async periodId => {
        try {
            await selectCoursePeriod(periodId);
            if (periodId !== activeCoursePeriod?.id) {
                trackFilter('period');
            }
        } catch {
            Alert.alert(
                t('無法載入歷史課表', { ns: 'catalog' }),
                t('請檢查網絡後再試；已下載的歷史課表仍可離線使用。', { ns: 'catalog' }),
            );
        }
    }, [activeCoursePeriod, selectCoursePeriod, trackFilter]);

    const handleGridLayout = useCallback(({ nativeEvent }) => {
        const availableWidth = nativeEvent.layout.width - COURSE_GRID_HORIZONTAL_PADDING * 2;
        setCourseGridWidth(currentWidth => (
            Math.abs(currentWidth - availableWidth) > 0.5 ? availableWidth : currentWidth
        ));
    }, []);

    const renderCourseRow = useCallback(({ item: entries }) => {
        return (
            <CourseCardRow
                entries={entries}
                availableWidth={courseGridWidth}
                columnCount={courseGridColumnCount}
                programmeLevel={programmeLevel}
                courseMode={courseMode}
                historicalPeriod={isHistoricalPeriod ? activeCoursePeriod : undefined}
                sectionInfoByCode={sectionInfoByCode}
                facultyFilter={facultyFilter}
                onResultClick={onResultClick}
            />
        );
    }, [activeCoursePeriod, courseGridColumnCount, courseGridWidth, courseMode, isHistoricalPeriod, onResultClick, programmeLevel, sectionInfoByCode, facultyFilter]);

    const handleSearchChromeScroll = useCallback(event => {
        scrollY.setValue(event.nativeEvent.contentOffset.y);
        updateFilter(event.nativeEvent);
    }, [scrollY, updateFilter]);

    const handleGridScroll = useCallback(event => {
        const offset = isExpanded ? rightScrollY : scrollY;
        offset.setValue(event.nativeEvent.contentOffset.y);
        updateGrid(event.nativeEvent);
    }, [isExpanded, rightScrollY, scrollY, updateGrid]);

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
            filterOptions={normalizedFilterOptions}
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
                if (value !== recommendationOnly) {
                    trackFilter('available_only');
                }
                setRecommendationOnly(value);
            }}
            onSelectCoursePeriod={handleSelectCoursePeriod}
            onPressProgrammeLevel={() => {
                navigation.navigate('SettingPage');
            }}
        />
    );

    const emptyResult = showSectionStatuses && filterCourseList?.length === 0 ? (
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
    ) : null;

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

            <View style={{ marginTop: scale(10), flexDirection: 'row', justifyContent: 'center', gap: scale(12) }}>
                {['privacy', 'terms'].map(kind => (
                    <TouchableScale key={kind} onPress={() => handleUserAgreePress(kind)}>
                        <Text style={{ ...uiStyle.defaultText, color: themeColor, fontSize: scale(10) }}>
                            {t(kind === 'privacy' ? 'ARK ALL 私隱政策' : 'ARK ALL 服務條款', { ns: 'common' })}
                        </Text>
                    </TouchableScale>
                ))}
            </View>
        </>
    );

    const courseGrid = (
        <FlashList
            data={rows}
            keyExtractor={getRowKey}
            renderItem={renderCourseRow}
            ItemSeparatorComponent={CourseRowSeparator}
            ListHeaderComponent={isExpanded ? null : filterOrHint}
            ListHeaderComponentStyle={{ paddingBottom: isExpanded ? 0 : COURSE_CARD_GAP }}
            ListEmptyComponent={emptyResult}
            ListFooterComponent={footer}
            renderScrollComponent={KeyboardAwareScrollView}
            bottomOffset={50}
            keyboardDismissMode="on-drag"
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustsScrollIndicatorInsets={false}
            showsVerticalScrollIndicator={!gridIndicator}
            scrollIndicatorInsets={{ top: headerInset, bottom: scrollIndicatorBottom, right: 1 }}
            contentContainerStyle={{
                paddingTop: headerInset + COURSE_HEADER_GAP,
                paddingBottom: floatingBottom + verticalScale(50),
            }}
            scrollEventThrottle={16}
            onScroll={handleGridScroll}
        />
    );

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
                        <ScrollEdgeContent headerHeight={totalSearchHeaderHeight} scrollY={scrollY}>
                        <ScrollView
                            style={{ flex: 1 }}
                            contentInsetAdjustmentBehavior="never"
                            automaticallyAdjustsScrollIndicatorInsets={false}
                            showsVerticalScrollIndicator={!filterIndicator}
                            scrollIndicatorInsets={{
                                top: totalSearchHeaderHeight,
                                bottom: scrollIndicatorBottom,
                                right: 1,
                            }}
                            contentContainerStyle={{
                                paddingTop: totalSearchHeaderHeight + COURSE_HEADER_GAP,
                                paddingBottom: floatingBottom + verticalScale(20),
                            }}
                            keyboardDismissMode="on-drag"
                            scrollEventThrottle={16}
                            onScroll={handleSearchChromeScroll}>
                            {filterOrHint}
                        </ScrollView>
                        {filterIndicator}
                        </ScrollEdgeContent>
                        {searchBar}
                    </View>
                    <View style={{ flex: 1 }} onLayout={handleGridLayout}>
                        <ScrollEdgeContent headerHeight={topChromeHeight} scrollY={rightScrollY} zIndex={2}>
                            {courseGrid}
                            {gridIndicator}
                        </ScrollEdgeContent>
                    </View>
                </View>
            ) : (
                <View style={{ width: '100%', flex: 1 }} onLayout={handleGridLayout}>
                    <ScrollEdgeContent headerHeight={totalSearchHeaderHeight} scrollY={scrollY}>
                        {courseGrid}
                        {gridIndicator}
                    </ScrollEdgeContent>
                    {searchBar}
                </View>
            )}

            <KeyboardToolbar />

            {detailParams ? (
                <LocalCourseSheet
                    params={detailParams}
                    isSplitPane={isSplitPane}
                    navigation={navigation}
                    onClose={closeDetail}
                />
            ) : null}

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

import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useContext } from 'react';
import { View, ScrollView, FlatList, Alert, Platform } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFocusEffect } from '@react-navigation/native';
import { HeaderHeightContext } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from 'i18next';

import Text from '../../../../../../components/AppText';
import ScalePressable from '../../../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../../../components/ThemeContext';
import { getDeepLinkShareHeaderOptions } from '../../../../../../components/DeepLinkShareButton';
import { useAppShare } from '../../../../../../contexts/AppShareContext';
import { useAppReducedMotion } from '../../../../../../contexts/ReducedMotionContext';
import { SheetGestureBlocker } from '../../../../../../components/ControlledActionSheet';
import SheetScrollView from '../components/CourseSheetScrollView';
import SegmentedTabControl from '../../../../../../components/SegmentedTabControl';
import NativeHeaderSegmentControl from '../../../../../../components/NativeHeaderSegmentControl';
import {
    ARK_COURSE_SHARE_URL,
    ARK_WIKI_SEARCH,
    getOfficialCourseSearchUrl,
    WHAT_2_REG,
} from '../../../../../../utils/pathMap';
import { openLink } from '../../../../../../utils/browser';
import { trigger } from '../../../../../../utils/trigger';
import { logToFirebase } from '../../../../../../utils/firebaseAnalytics';
import CoursePlanContext from '../../../context/CoursePlanContext';
import { hasTimetableSlot, resolveCoursePlan } from '../../../utils/resolveCoursePlan';
import { getConflictLabels } from '../../courseSim/utils/manualCourseResults';
import { isLiquidGlassSupported } from '../../../../../../utils/glassEffect';
import {
    getCourseCatalogs,
    getHistoricalCourseCatalog,
    getPostgraduateCatalog,
    getUnclassifiedCourseReference,
} from '../../../../../../utils/checkCoursesKits';
import { getLocalStorage } from '../../../../../../utils/storageKits';
import {
    adddropCatalog,
    postgraduateCatalog,
    preenrollCatalog,
} from '../../../../../../static/UMCourses/courseCatalogs';
import PhosphorFeatureIcon from '../../../../info/home/search/components/PhosphorFeatureIcon';
import { useProgrammeLevel } from '../../../../../../contexts/ProgrammeLevelContext';
import {
    getCoursePlanStorageKey,
    isProgrammeLevel,
    PROGRAMME_LEVELS,
} from '../../../../../../utils/courseProgramme';

import { scale, verticalScale } from 'react-native-size-matters';
import groupBy from 'lodash/groupBy';
import lodash from 'lodash';

import CourseQuickActions from '../components/CourseQuickActions';
import LocalCourseOfferingMenuCard from '../components/LocalCourseOfferingMenuCard';
import { getCourseDisplayTitle } from '../utils/courseTitle';
import { canSearchTeacher, getTeacherNames, openTeacherSearch } from '../utils/teacherSearch';

/** 與 ClubPage Section 標題列對齊的左右內距 */
const LOCAL_SECTION_HORIZONTAL_PADDING = scale(10);

/** 載入骨架重複班別卡數量，填滿首屏 */
const LOCAL_COURSE_SKELETON_SECTION_COUNT = 3;

/** 單條課表時段佔位（日／教室／時間） */
const LocalCourseSkeletonScheduleCol = ({ tonal }) => (
    <View style={{ width: '50%', paddingVertical: scale(5), alignItems: 'center' }}>
        <View
            style={{
                height: verticalScale(10),
                width: '42%',
                borderRadius: scale(4),
                backgroundColor: tonal.primary08,
                marginBottom: verticalScale(4),
            }}
        />
        <View
            style={{
                height: verticalScale(10),
                width: '58%',
                borderRadius: scale(4),
                backgroundColor: tonal.primary08,
                marginBottom: verticalScale(4),
            }}
        />
        <View
            style={{
                height: verticalScale(10),
                width: '72%',
                borderRadius: scale(4),
                backgroundColor: tonal.primary08,
            }}
        />
    </View>
);

/** 單一班別：Section 標題列 + offering 卡片骨架 */
const LocalCourseSkeletonSection = ({ themeColor, white, tonal, isFirst }) => (
    <View>
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingTop: isFirst ? scale(6) : scale(18),
                paddingBottom: scale(8),
            }}>
            <View
                style={{
                    width: scale(3),
                    height: verticalScale(15),
                    borderRadius: scale(2),
                    backgroundColor: themeColor,
                    marginRight: scale(10),
                }}
            />
            <View
                style={{
                    height: verticalScale(14),
                    width: '48%',
                    borderRadius: scale(4),
                    backgroundColor: tonal.primary15,
                }}
            />
        </View>
        <View style={{ alignItems: 'center' }}>
            <View
                style={{
                    width: '100%',
                    backgroundColor: white,
                    borderRadius: scale(16),
                    paddingVertical: scale(8),
                    paddingHorizontal: scale(8),
                    alignItems: 'center',
                    marginVertical: scale(5),
                }}>
                <View
                    style={{
                        height: verticalScale(13),
                        width: '36%',
                        borderRadius: scale(4),
                        backgroundColor: tonal.primary15,
                        marginBottom: scale(4),
                    }}
                />
                <View
                    style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        justifyContent: 'center',
                        width: '100%',
                    }}>
                    <LocalCourseSkeletonScheduleCol tonal={tonal} />
                    <LocalCourseSkeletonScheduleCol tonal={tonal} />
                </View>
            </View>
        </View>
    </View>
);

/** 本地課程頁載入骨架：標題、Group By、班別列表 */
const LocalCourseSkeleton = ({ bg_color, white, tonal, themeColor, insets, topInset }) => (
    <ScrollView
        style={{ flex: 1, backgroundColor: bg_color }}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
            paddingTop: topInset,
            paddingHorizontal: LOCAL_SECTION_HORIZONTAL_PADDING,
            paddingBottom: insets.bottom + scale(16),
        }}
        showsVerticalScrollIndicator={false}
        scrollEnabled={false}>
        {/* 課程標題與 metadata */}
        <View style={{ alignItems: 'center', paddingTop: scale(4) }}>
            <View
                style={{
                    height: verticalScale(13),
                    width: '78%',
                    borderRadius: scale(4),
                    backgroundColor: tonal.primary15,
                    marginBottom: verticalScale(6),
                }}
            />
            <View
                style={{
                    height: verticalScale(13),
                    width: '62%',
                    borderRadius: scale(4),
                    backgroundColor: tonal.primary08,
                    marginBottom: verticalScale(6),
                }}
            />
            <View
                style={{
                    height: verticalScale(10),
                    width: '28%',
                    borderRadius: scale(4),
                    backgroundColor: tonal.primary08,
                    marginBottom: verticalScale(4),
                }}
            />
            <View
                style={{
                    height: verticalScale(10),
                    width: '22%',
                    borderRadius: scale(4),
                    backgroundColor: tonal.primary08,
                }}
            />
        </View>

        {/* Group By 分段控制 */}
        <View
            style={{
                alignSelf: 'center',
                flexDirection: 'row',
                alignItems: 'center',
                marginVertical: scale(12),
            }}>
            <View
                style={{
                    height: verticalScale(12),
                    width: scale(56),
                    borderRadius: scale(4),
                    backgroundColor: tonal.primary08,
                    marginRight: scale(10),
                }}
            />
            <View
                style={{
                    height: verticalScale(28),
                    width: scale(160),
                    borderRadius: scale(20),
                    backgroundColor: tonal.primary08,
                }}
            />
        </View>

        {Array.from({ length: LOCAL_COURSE_SKELETON_SECTION_COUNT }).map((_, index) => (
            <LocalCourseSkeletonSection
                key={`local-course-skel-${index}`}
                themeColor={themeColor}
                white={white}
                tonal={tonal}
                isFirst={index === 0}
            />
        ))}
    </ScrollView>
);

const daySorter = {
    'MON': 1,
    'TUE': 2,
    'WED': 3,
    'THU': 4,
    'FRI': 5,
    'SAT': 6,
    'SUN': 7,
};

// 按星期一到星期天排序
const daySort = (objArr) => {
    return lodash.sortBy(objArr, item => daySorter[item.Day]);
};

const LocalCourse = (props) => {
    const { theme } = useTheme();
    const { openShare } = useAppShare();
    const reducedMotion = useAppReducedMotion();
    const {
        themeColor,
        secondThemeColor,
        black,
        bg_color,
        white,
        tonal,
        viewShadow,
    } = theme;
    const insets = useSafeAreaInsets();
    const headerHeight = useContext(HeaderHeightContext) ?? 0;
    const { navigation, embedded = false, onClose, afterClose, renderSheet, timetable } = props;
    const overlayHeaderHeight = embedded || !isLiquidGlassSupported
        ? 0
        : headerHeight;
    const { programmeLevel: preferredProgrammeLevel } = useProgrammeLevel();
    const [paneWidth, setPaneWidth] = useState(0);
    const scrollViewRef = useRef(null);
    const [atTop, setAtTop] = useState(true);
    const handleSheetScroll = useCallback(({ nativeEvent }) => {
        setAtTop(nativeEvent.contentOffset.y <= 0);
    }, []);
    const onSheetScroll = renderSheet ? handleSheetScroll : undefined;
    const hasScrolledToFocusRef = useRef(false);
    const courseViewLoggedRef = useRef(false);

    // 狀態管理
    const routeParams = props.route.params;
    const entrySource = ['study_plan', 'course_search'].includes(routeParams?.entrySource)
        ? routeParams.entrySource : undefined;
    const selectedProgrammeLevel = isProgrammeLevel(routeParams?.programmeLevel)
        ? routeParams.programmeLevel
        : preferredProgrammeLevel;
    const DetailScrollView = afterClose ? SheetScrollView : ScrollView;
    const bottomInset = embedded && !renderSheet ? 0 : insets.bottom;
    const requestedCatalogSource = routeParams?.catalogSource;
    const historicalPeriod = routeParams?.historicalPeriod;
    const referenceOnly = Boolean(historicalPeriod && routeParams?.referenceOnly);
    const planStorageKey = getCoursePlanStorageKey(selectedProgrammeLevel, historicalPeriod);
    const [courseCode] = useState(() => {
        const rawCode =
            typeof routeParams === 'string'
                ? routeParams
                : routeParams?.courseCode;
        return String(rawCode || '').trim().toUpperCase();
    });
    const focusSection = useMemo(() => {
        const raw = String(routeParams?.focusSection || '').trim();
        if (!raw) {
            return '';
        }
        return /^\d{1,3}$/.test(raw) ? raw.padStart(3, '0') : raw;
    }, [routeParams?.focusSection]);
    const sectionStatuses = useMemo(
        () => routeParams?.sectionStatuses &&
            typeof routeParams.sectionStatuses === 'object'
            ? routeParams.sectionStatuses
            : {},
        [routeParams],
    );
    // 跨頁連結未必在選課容器內。只沿用相同學位、學期的已載入資料。
    const plan = useContext(CoursePlanContext);
    const shareCatalog = Boolean(plan?.catalogReady && plan.programmeLevel === selectedProgrammeLevel &&
        !referenceOnly && (historicalPeriod
            ? plan.isHistoricalPeriod && historicalPeriod.year === plan.activeCoursePeriod.year &&
                String(historicalPeriod.sem) === String(plan.activeCoursePeriod.sem)
            : !plan.isHistoricalPeriod));
    const sharedSlots = shareCatalog ? plan.sectionsByCourseCode[courseCode] : null;
    const sharePlan = shareCatalog && plan.planReady;
    const sharedPlanSlots = sharePlan ? plan.planSlots : null;
    const [loading, setIsLoading] = useState(!timetable);
    const isLoading = !shareCatalog && loading;
    const [loadedCatalog, setLocalAdddropCatalog] = useState(
        timetable?.catalog ?? (selectedProgrammeLevel === PROGRAMME_LEVELS.postgraduate
            ? postgraduateCatalog
            : adddropCatalog),
    );
    const [loadedPreenroll, setLocalPreenrollCatalog] = useState(
        preenrollCatalog,
    );
    const localAdddropCatalog = shareCatalog ? plan.activeCatalog : loadedCatalog;
    const localPreenrollCatalog = shareCatalog ? plan.preenrollCatalog : loadedPreenroll;
    const [groupChoice, setGroupChoice] = useState('section');
    const relateList = useMemo(() => {
        if (isLoading || (!historicalPeriod && requestedCatalogSource === 'preenroll')) return [];
        if (sharedSlots) return sharedSlots;
        return (localAdddropCatalog?.Courses || []).filter(itm =>
            String(itm['Course Code'] || '').trim().toUpperCase() === courseCode,
        );
    }, [isLoading, sharedSlots, localAdddropCatalog, courseCode, historicalPeriod, requestedCatalogSource]);
    const courseInfo = relateList[0];
    const preenrollCourseInfo = useMemo(() => {
        if (isLoading || courseInfo || historicalPeriod || selectedProgrammeLevel === PROGRAMME_LEVELS.postgraduate) {
            return null;
        }
        return localPreenrollCatalog?.Courses?.find(itm =>
            String(itm['Course Code'] || '').trim().toUpperCase() === courseCode,
        ) || null;
    }, [isLoading, courseInfo, courseCode, historicalPeriod, localPreenrollCatalog, selectedProgrammeLevel]);
    const relateSectionObj = useMemo(() => (
        relateList.length ? groupBy(relateList, 'Section') : null
    ), [relateList]);
    const relateTeacherObj = useMemo(() => {
        if (groupChoice !== 'teacher' || !relateSectionObj) return null;
        const teachers = Object.create(null);
        Object.entries(relateSectionObj).forEach(([section, slots]) => {
            const names = getTeacherNames(slots);
            for (const name of names.length ? names : ['']) {
                if (!teachers[name]) {teachers[name] = [];}
                teachers[name].push(section);
            }
        });
        return teachers;
    }, [groupChoice, relateSectionObj]);
    const [loadedPlan, setSavedPlan] = useState(null);
    const sharedItems = sharePlan ? plan.storedPlanItems : null;
    const savedPlan = useMemo(() => sharedItems
        ? { scope: planStorageKey, items: sharedItems }
        : loadedPlan, [sharedItems, planStorageKey, loadedPlan]);
    const [studyPlan, setStudyPlan] = useState(null);
    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            getLocalStorage('ARK_StudyPlan_v1').then(record => {
                const plan = record?.plan;
                if (!cancelled) {
                    setStudyPlan(plan?.major ? { major: plan.major, year: plan.year } : null);
                }
            });
            return () => { cancelled = true; };
        }, []),
    );
    const selectedSections = useMemo(() => {
        if (referenceOnly || savedPlan?.scope !== planStorageKey) return [];
        return lodash
            .chain(savedPlan.items)
            .filter(item => item['Course Code'] === courseCode)
            .map('Section')
            .uniq()
            .sortBy()
            .filter(section => relateSectionObj?.[section]?.some(hasTimetableSlot))
            .value();
    }, [courseCode, planStorageKey, referenceOnly, savedPlan, relateSectionObj]);

    const conflictsBySlot = useMemo(() => {
        if (!embedded || referenceOnly || !relateSectionObj || savedPlan?.scope !== planStorageKey || !savedPlan.items.length) {
            return null;
        }
        const planSlots = sharedPlanSlots ?? resolveCoursePlan(
            savedPlan, planStorageKey, groupBy(localAdddropCatalog?.Courses, 'Course Code'),
        ).planSlots;
        // 單班加課會替換同科舊班別，已加入的班別則按現有課表比較。
        const otherCourses = planSlots.filter(slot => slot['Course Code'] !== courseCode);
        const conflicts = new Map();
        for (const [section, slots] of Object.entries(relateSectionObj)) {
            const comparedSlots = selectedSections.includes(section) ? planSlots : otherCourses;
            for (const slot of slots) {
                if (!hasTimetableSlot(slot)) continue;
                const labels = getConflictLabels({ slots: [slot] }, comparedSlots);
                if (labels) conflicts.set(slot, labels);
            }
        }
        return conflicts;
    }, [embedded, referenceOnly, relateSectionObj, savedPlan, planStorageKey, localAdddropCatalog, courseCode, selectedSections, sharedPlanSlots]);

    const logSectionView = useCallback((section, source) => {
        if (!section || !relateSectionObj?.[section]?.length) {
            return;
        }
        const { academicYear, sem } = localAdddropCatalog || {};
        logToFirebase('course_section_view', {
            course_code: courseCode,
            programme_level: selectedProgrammeLevel,
            ...(academicYear ? { academic_year: academicYear } : {}),
            ...(sem ? { semester: String(sem) } : {}),
            section_code: `Section ${section}`,
            source,
            ...(entrySource && { entry_source: entrySource }),
        });
    }, [courseCode, localAdddropCatalog, relateSectionObj, selectedProgrammeLevel, entrySource]);

    useEffect(() => {
        if (courseViewLoggedRef.current === (entrySource || 'other') || (!courseInfo && !preenrollCourseInfo)) {
            return;
        }
        courseViewLoggedRef.current = entrySource || 'other';
        logToFirebase('course_detail_view', {
            course_code: courseCode,
            programme_level: selectedProgrammeLevel,
            ...(entrySource && { entry_source: entrySource }),
            catalog_source: historicalPeriod ? 'historical' : preenrollCourseInfo ? 'preenroll' : 'add_drop',
        });
    }, [courseCode, courseInfo, historicalPeriod, preenrollCourseInfo, selectedProgrammeLevel, entrySource]);

    useFocusEffect(
        useCallback(() => {
            if (referenceOnly || sharePlan) {
                setSavedPlan(null);
                return;
            }
            let cancelled = false;

            getLocalStorage(planStorageKey).then(planList => {
                if (cancelled) {return;}
                setSavedPlan({ scope: planStorageKey, items: Array.isArray(planList) ? planList : [] });
            });

            return () => {
                cancelled = true;
            };
        }, [courseCode, planStorageKey, referenceOnly, sharePlan]),
    );

    const selectedSectionSummary = useMemo(
        () => selectedSections.map(section => {
            const teachers = lodash
                .chain(relateSectionObj?.[section] || [])
                .map('Teacher Information')
                .filter(Boolean)
                .uniq()
                .value();
            return `Section ${section}${teachers.length > 0
                ? ` · ${teachers.join('／')}`
                : ''}`;
        }).join('、'),
        [relateSectionObj, selectedSections],
    );

    const shareCourse = useCallback(() => {
        const url = ARK_COURSE_SHARE_URL(courseCode);
        openShare({
            title: courseCode,
            url,
        });
    }, [courseCode, openShare]);

    useLayoutEffect(() => {
        if (embedded || !courseCode) {return;}
        navigation.setOptions({
            headerTitle: courseCode,
            ...getDeepLinkShareHeaderOptions({
                accessibilityLabel: t('分享'),
                onPress: shareCourse,
                themeColor: black.main,
            }),
        });
    }, [black.main, courseCode, embedded, navigation, shareCourse]);

    useEffect(() => {
        // 課格來自已載入的學期目錄，直接沿用，避免再請求歷史課表。
        if (timetable || shareCatalog) return;
        let cancelled = false;
        const init = async () => {
            if (historicalPeriod) {
                try {
                    const loadCatalog = referenceOnly && historicalPeriod.unclassified
                        ? getUnclassifiedCourseReference
                        : getHistoricalCourseCatalog;
                    const { catalog } = await loadCatalog({
                        courseCode,
                        programmeLevel: selectedProgrammeLevel,
                        year: historicalPeriod.year,
                        sem: historicalPeriod.sem,
                    });
                    if (cancelled) {return;}
                    setLocalAdddropCatalog(catalog);
                } catch {
                    if (cancelled) {return;}
                    setLocalAdddropCatalog(null);
                }
                setIsLoading(false);
                return;
            }
            try {
                if (selectedProgrammeLevel === PROGRAMME_LEVELS.postgraduate) {
                    const pgCatalog = (await getPostgraduateCatalog()).catalog;
                    if (!cancelled) setLocalAdddropCatalog(pgCatalog);
                } else {
                    const catalogs = await getCourseCatalogs();
                    if (cancelled) return;
                    setLocalAdddropCatalog(catalogs.adddropCatalog);
                    setLocalPreenrollCatalog(catalogs.preenrollCatalog);
                }
            } catch (error) {
                if (!cancelled) Alert.alert(JSON.stringify(error));
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        };

        init();
        return () => { cancelled = true; };
    }, [courseCode, historicalPeriod, referenceOnly, selectedProgrammeLevel, timetable, shareCatalog]);

    useEffect(() => {
        if (isLoading || courseInfo || preenrollCourseInfo || historicalPeriod) return;
        const URL = ARK_WIKI_SEARCH + encodeURIComponent(courseCode);
        if (afterClose) {
            afterClose(() => openLink(URL));
            return;
        }
        setIsLoading(true);
        if (embedded) {
            onClose?.();
        } else if (navigation.canGoBack()) {
            navigation.goBack();
        }
        openLink(URL);
    }, [courseInfo, historicalPeriod, preenrollCourseInfo, isLoading, courseCode, embedded, navigation, onClose, afterClose]);

    // ClubPage 風格區塊標題（左側主題色豎條 + 粗體標題）
    const renderClubStyleSectionHeader = (title, isFirstSection) => (
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 0,
                paddingTop: isFirstSection ? scale(4) : scale(10),
                paddingBottom: scale(4),
                backgroundColor: bg_color,
            }}>
            <View
                style={{
                    width: scale(3),
                    height: verticalScale(15),
                    borderRadius: scale(2),
                    backgroundColor: themeColor,
                    marginRight: scale(10),
                }}
            />
            <Text
                style={{
                    ...uiStyle.defaultText,
                    flexShrink: 1,
                    color: black.second,
                    fontSize: scale(15),
                    fontWeight: '700',
                    letterSpacing: -0.25,
                }}
                numberOfLines={2}>
                {title || t('教師待定', { ns: 'catalog' })}
            </Text>
            {canSearchTeacher(title) && (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('在澳大網頁搜索「{{name}}」', { ns: 'catalog', name: title })}
                    hitSlop={8}
                    style={{ paddingHorizontal: scale(8), paddingVertical: scale(4) }}
                    onPress={() => {
                        trigger();
                        if (afterClose) afterClose(() => openTeacherSearch(title));
                        else openTeacherSearch(title);
                    }}>
                    <PhosphorFeatureIcon name="search" size={scale(17)} color={themeColor} />
                </ScalePressable>
            )}
        </View>
    );

    // 渲染可選 section；班別與授課語言收進卡片，減少重複區塊的垂直留白
    const renderSchedules = (schedulesObj) => {
        const schedulesArr = Object.keys(schedulesObj);
        return (
            <>
                {schedulesArr.map(itm => {
                    const slots = daySort([...(schedulesObj[itm] ?? [])]);
                    const isFocusedSection = Boolean(focusSection) && focusSection === itm;
                    return (
                        <View
                            key={itm}
                            onLayout={
                                isFocusedSection
                                    ? ({ nativeEvent }) => {
                                        if (hasScrolledToFocusRef.current) {
                                            return;
                                        }
                                        hasScrolledToFocusRef.current = true;
                                        logSectionView(itm, 'focused_section');
                                        const targetY = nativeEvent.layout.y - overlayHeaderHeight - verticalScale(12);
                                        // 班別已靠近頁首時，保留捲動容器原有的安全區偏移。
                                        if (targetY <= 0) {
                                            return;
                                        }
                                        requestAnimationFrame(() => {
                                            scrollViewRef.current?.scrollTo({
                                                y: targetY,
                                                animated: !reducedMotion,
                                            });
                                        });
                                    }
                                    : undefined
                            }>
                            <View style={{ alignItems: 'center' }}>
                                <LocalCourseOfferingMenuCard
                                    navigation={navigation}
                                    slots={slots}
                                    entrySource={entrySource}
                                    variant="section"
                                    studyPlan={studyPlan}
                                    referenceOnly={referenceOnly}
                                    paneWidth={paneWidth}
                                    stayInPlace={embedded}
                                    onMenuOpen={() => logSectionView(itm, 'section_menu')}
                                    highlightStatus={
                                        sectionStatuses[itm] ||
                                        (isFocusedSection ? 'mentioned' : undefined)
                                    }
                                    isSelected={selectedSections.includes(itm)}
                                />
                            </View>
                        </View>
                    );
                })}
                <View style={{ marginBottom: scale(50) }} />
            </>
        );
    };

    // 按老師分組
    const renderTeacherSchedules = (schedulesObj) => {
        if (!relateTeacherObj) {return null;}
        const teacherArr = lodash.keys(relateTeacherObj);

        if (teacherArr.length === 0) {
            return null;
        }

        return (
            <>
                {teacherArr.map((teacherName, index) => (
                    <View key={teacherName}>
                        {renderClubStyleSectionHeader(teacherName, index === 0)}
                        {relateTeacherObj[teacherName].length > 0 ? (
                            <FlatList
                                data={relateTeacherObj[teacherName]}
                                horizontal={true}
                                showsHorizontalScrollIndicator={false}
                                renderItem={({ item: itm }) => {
                                    const slots = daySort([...(schedulesObj[itm] ?? [])]);
                                    return (
                                        <LocalCourseOfferingMenuCard
                                            navigation={navigation}
                                            slots={slots}
                                            entrySource={entrySource}
                                            variant="teacher"
                                            studyPlan={studyPlan}
                                            referenceOnly={referenceOnly}
                                            teacherName={teacherName}
                                            paneWidth={paneWidth}
                                            stayInPlace={embedded}
                                            onMenuOpen={() => logSectionView(itm, 'teacher_menu')}
                                            highlightStatus={
                                                sectionStatuses[itm] ||
                                                (focusSection === itm
                                                    ? 'mentioned'
                                                    : undefined)
                                            }
                                            isSelected={selectedSections.includes(itm)}
                                        />
                                    );
                                }}
                                keyExtractor={(item, idx) => teacherName + item + idx}
                            />
                        ) : (
                            <Text style={{ ...uiStyle.defaultText, fontSize: scale(13), color: black.third, textAlign: 'center' }}>
                                暫無班別
                            </Text>
                        )}
                    </View>
                ))}
            </>
        );
    };

    const groupByOptions = useMemo(() => ([
        { key: 'section', label: 'Section' },
        { key: 'teacher', label: t('教師', { ns: 'catalog' }) },
    ]), []);

    const quickActions = embedded ? (
        <CourseQuickActions
            navigation={navigation}
            afterClose={afterClose}
            courseCode={courseCode}
            programmeLevel={selectedProgrammeLevel}
            entrySource={entrySource}
            referenceOnly={referenceOnly}
            preenroll={Boolean(preenrollCourseInfo)}
            timetableSlot={timetable?.slot}
        />
    ) : null;

    // App 內的課程面板與網頁懸浮窗共用班別、教師分組及選單。
    const renderCatalogSections = () => {
        const byTeacher = groupChoice === 'teacher';
        const offering = [courseInfo['Offering Unit'], courseInfo['Offering Department'], courseInfo['Course Type']]
            .filter(Boolean).join(' · ');
        const sections = Object.keys(relateSectionObj || {});
        // 點到的班別排在最前，保留頂部操作列，亦不套用貼文提及的標記。
        const groups = byTeacher
            ? Object.entries(relateTeacherObj || {})
            : [['', timetable ? lodash.sortBy(sections, section => section !== timetable.slot.Section) : sections]];
        const rows = groups.flatMap(([teacherName, sections]) => sections.map((section, index) => ({
            teacherName,
            section,
            first: index === 0,
            last: index === sections.length - 1,
        })));

        return (
            <FlashList
                ref={scrollViewRef}
                data={rows}
                extraData={groupChoice}
                onLoad={() => {
                    if (!focusSection || byTeacher || hasScrolledToFocusRef.current) return;
                    const index = rows.findIndex(item => item.section === focusSection);
                    if (index < 0) return;
                    hasScrolledToFocusRef.current = true;
                    logSectionView(focusSection, 'focused_section');
                    scrollViewRef.current?.scrollToIndex({
                        index,
                        viewOffset: verticalScale(12),
                        animated: !reducedMotion,
                    });
                }}
                renderScrollComponent={afterClose ? SheetScrollView : undefined}
                onScroll={onSheetScroll}
                keyExtractor={item => `${item.teacherName}:${item.section}`}
                contentContainerStyle={{ paddingHorizontal: LOCAL_SECTION_HORIZONTAL_PADDING, paddingBottom: bottomInset + scale(20) }}
                ListHeaderComponent={(
                    <View style={{ paddingBottom: scale(10) }}>
                        {historicalPeriod ? (
                            <Text style={{ ...uiStyle.defaultText, fontSize: scale(12), textAlign: 'center', color: themeColor }}>
                                {t('{{academicYear}} 第{{sem}}學期', { ns: 'catalog', academicYear: historicalPeriod.academicYear, sem: historicalPeriod.sem })}
                                {' · '}{t(referenceOnly ? '非本學期，僅供參考' : '歷史課表', { ns: 'catalog' })}
                            </Text>
                        ) : null}
                        <Text style={{ ...uiStyle.defaultText, paddingHorizontal: scale(10), fontSize: scale(14), fontWeight: '500', color: black.main, textAlign: 'center' }}>
                            {getCourseDisplayTitle(courseCode, courseInfo['Course Title'])}
                        </Text>
                        {courseInfo['Course Title Chi'] ? (
                            <Text style={{ ...uiStyle.defaultText, marginTop: scale(3), fontSize: scale(12), color: black.third, textAlign: 'center' }}>
                                {getCourseDisplayTitle(courseCode, courseInfo['Course Title Chi'])}
                            </Text>
                        ) : null}
                        {offering && entrySource !== 'course_search' ? (
                            <Text style={{ ...uiStyle.defaultText, marginTop: scale(2), fontSize: scale(11), color: black.third, textAlign: 'center' }}>
                                {offering}
                            </Text>
                        ) : null}
                        {quickActions}
                        {timetable ? timetable.renderActions(afterClose) : selectedSections.length > 0 ? (
                            <Text style={{ ...uiStyle.defaultText, marginTop: scale(8), fontSize: scale(11), color: themeColor, textAlign: 'center' }}>
                                {`目前模擬課表：${selectedSectionSummary}`}
                            </Text>
                        ) : null}
                        <View style={{ alignSelf: 'center', marginTop: scale(12) }}>
                            <SegmentedTabControl
                                options={groupByOptions}
                                selectedIndex={byTeacher ? 1 : 0}
                                onChange={index => {
                                    trigger('selection');
                                    setGroupChoice(index === 0 ? 'section' : 'teacher');
                                }}
                                compact
                                compactItemWidth={scale(82)}
                            />
                        </View>
                    </View>
                )}
                renderItem={({ item, index }) => (
                    <View>
                        {byTeacher && item.first ? renderClubStyleSectionHeader(item.teacherName, index === 0) : null}
                        <View style={{
                            borderTopLeftRadius: item.first ? scale(16) : 0,
                            borderTopRightRadius: item.first ? scale(16) : 0,
                            borderBottomLeftRadius: item.last ? scale(16) : 0,
                            borderBottomRightRadius: item.last ? scale(16) : 0,
                            backgroundColor: white,
                            overflow: 'hidden',
                        }}>
                            <LocalCourseOfferingMenuCard
                                catalogRow
                                navigation={navigation}
                                slots={daySort(relateSectionObj[item.section])}
                                conflictsBySlot={conflictsBySlot}
                                variant={groupChoice}
                                teacherName={item.teacherName}
                                entrySource={entrySource}
                                studyPlan={studyPlan}
                                referenceOnly={referenceOnly}
                                stayInPlace
                                afterClose={afterClose}
                                onMenuOpen={() => logSectionView(item.section, byTeacher ? 'teacher_menu' : 'section_menu')}
                                highlightStatus={sectionStatuses[item.section] || (focusSection === item.section ? 'mentioned' : undefined)}
                                isSelected={selectedSections.includes(item.section)}
                            />
                            {item.last ? null : (
                                <View style={{ height: scale(0.5), marginLeft: scale(13), backgroundColor: theme.pressOverlay }} />
                            )}
                        </View>
                    </View>
                )}
            />
        );
    };

    const content = (
        <View
            style={{ flex: 1, backgroundColor: bg_color }}
            onLayout={({ nativeEvent }) => {
                const nextWidth = nativeEvent.layout.width;
                if (nextWidth !== paneWidth) {
                    setPaneWidth(nextWidth);
                }
            }}>
            {/* 固定在列表後方，只在離開頂部時阻擋面板拖曳，讓本次手勢完整捲回頂部。 */}
            {renderSheet && (
                <SheetGestureBlocker style={{ position: 'absolute', top: 0, left: 0, right: 0, height: atTop ? 0 : '100%' }} />
            )}
            {isLoading ? (
                <LocalCourseSkeleton
                    bg_color={bg_color}
                    white={white}
                    tonal={tonal}
                    themeColor={themeColor}
                    insets={insets}
                    topInset={overlayHeaderHeight}
                />
            ) : historicalPeriod && !relateList.length ? (
                <Text style={{ ...uiStyle.defaultText, marginTop: overlayHeaderHeight + scale(24), textAlign: 'center', color: black.second }}>
                    {t('無法載入歷史課表', { ns: 'catalog' })}
                </Text>
            ) : preenrollCourseInfo ? (
                <DetailScrollView
                    onScroll={onSheetScroll}
                    contentContainerStyle={{
                        paddingTop: overlayHeaderHeight,
                        paddingHorizontal: LOCAL_SECTION_HORIZONTAL_PADDING,
                        paddingBottom: bottomInset + scale(24),
                    }}
                    contentInsetAdjustmentBehavior="never">
                    <View style={{ alignItems: 'center', paddingTop: scale(4) }}>
                        <Text style={{ ...uiStyle.defaultText, fontSize: scale(15), fontWeight: '600', color: black.main, textAlign: 'center' }}>
                            {getCourseDisplayTitle(courseCode, preenrollCourseInfo['Course Title'])}
                        </Text>
                        {preenrollCourseInfo['Course Title Chi'] ? (
                            <Text style={{ ...uiStyle.defaultText, marginTop: scale(2), fontSize: scale(12), color: black.third, textAlign: 'center' }}>
                                {getCourseDisplayTitle(courseCode, preenrollCourseInfo['Course Title Chi'])}
                            </Text>
                        ) : null}
                        <Text style={{ ...uiStyle.defaultText, marginTop: scale(2), fontSize: scale(10), color: black.third }}>
                            {preenrollCourseInfo['Offering Unit']}
                            {preenrollCourseInfo['Offering Department']
                                ? ` - ${preenrollCourseInfo['Offering Department']}`
                                : ''}
                            {preenrollCourseInfo['Credit Units']
                                ? ` · ${preenrollCourseInfo['Credit Units']} Credit`
                                : ''}
                        </Text>
                    </View>

                    <View
                        style={{
                            alignSelf: 'center',
                            marginTop: scale(10),
                            borderRadius: scale(999),
                            backgroundColor: tonal.secondary15,
                            paddingHorizontal: scale(12),
                            paddingVertical: scale(4),
                        }}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                fontSize: scale(11),
                                fontWeight: '600',
                                color: secondThemeColor,
                            }}>
                            {t('預選課程 · 本學期暫無時間表', { ns: 'catalog' })}
                        </Text>
                    </View>

                    {quickActions}
                    {(preenrollCourseInfo['Enrolled Year Level (on or above)'] ||
                        preenrollCourseInfo['For Incoming Exchange Students'] ||
                        preenrollCourseInfo['Course For Info'] ||
                        preenrollCourseInfo.Remarks) ? (
                        <View
                            style={[
                                {
                                    marginTop: scale(14),
                                    backgroundColor: white,
                                    borderRadius: scale(16),
                                    padding: scale(14),
                                    gap: scale(10),
                                },
                                viewShadow,
                            ]}>
                            {preenrollCourseInfo['Enrolled Year Level (on or above)'] ? (
                                <View>
                                    <Text style={{ ...uiStyle.defaultText, fontSize: scale(11), fontWeight: '600', color: black.third }}>
                                        {t('修讀年級要求', { ns: 'catalog' })}
                                    </Text>
                                    <Text style={{ ...uiStyle.defaultText, marginTop: scale(2), fontSize: scale(13), color: black.main }}>
                                        Year {preenrollCourseInfo['Enrolled Year Level (on or above)']}+
                                    </Text>
                                </View>
                            ) : null}
                            {preenrollCourseInfo['For Incoming Exchange Students'] ? (
                                <View>
                                    <Text style={{ ...uiStyle.defaultText, fontSize: scale(11), fontWeight: '600', color: black.third }}>
                                        {t('開放交換生修讀', { ns: 'catalog' })}
                                    </Text>
                                    <Text style={{ ...uiStyle.defaultText, marginTop: scale(2), fontSize: scale(13), color: black.main }}>
                                        {preenrollCourseInfo['For Incoming Exchange Students'] === 'Y'
                                            ? t('是', { ns: 'catalog' })
                                            : t('否', { ns: 'catalog' })}
                                    </Text>
                                </View>
                            ) : null}
                            {preenrollCourseInfo['Course For Info'] ? (
                                <View>
                                    <Text style={{ ...uiStyle.defaultText, fontSize: scale(11), fontWeight: '600', color: black.third }}>
                                        {t('選課對象說明', { ns: 'catalog' })}
                                    </Text>
                                    <Text style={{ ...uiStyle.defaultText, marginTop: scale(2), fontSize: scale(12), lineHeight: scale(18), color: black.second }}>
                                        {String(preenrollCourseInfo['Course For Info']).trim()}
                                    </Text>
                                </View>
                            ) : null}
                            {preenrollCourseInfo.Remarks ? (
                                <View>
                                    <Text style={{ ...uiStyle.defaultText, fontSize: scale(11), fontWeight: '600', color: black.third }}>
                                        {t('備註', { ns: 'catalog' })}
                                    </Text>
                                    <Text style={{ ...uiStyle.defaultText, marginTop: scale(2), fontSize: scale(12), lineHeight: scale(18), color: black.second }}>
                                        {String(preenrollCourseInfo.Remarks).trim()}
                                    </Text>
                                </View>
                            ) : null}
                        </View>
                    ) : null}

                    {embedded ? null : <View
                        style={{
                            flexDirection: 'row',
                            flexWrap: 'wrap',
                            gap: scale(8),
                            marginTop: scale(14),
                        }}>
                        <ScalePressable
                            onPress={() => {
                                trigger();
                                openLink(`${WHAT_2_REG}/course/${encodeURIComponent(courseCode)}`);
                            }}
                            style={{
                                flexGrow: 1,
                                minWidth: '45%',
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: scale(6),
                                backgroundColor: tonal.primary15,
                                borderRadius: scale(12),
                                paddingVertical: scale(10),
                                paddingHorizontal: scale(12),
                            }}>
                            <PhosphorFeatureIcon
                                name="sparkles"
                                size={scale(16)}
                                color={themeColor}
                                weight="duotone"
                            />
                            <Text style={{ ...uiStyle.defaultText, fontSize: scale(13), fontWeight: '600', color: themeColor }}>
                                {t('選咩課', { ns: 'catalog' })}
                            </Text>
                        </ScalePressable>

                        <ScalePressable
                            onPress={() => {
                                trigger();
                                openLink(getOfficialCourseSearchUrl(courseCode, false));
                            }}
                            style={{
                                flexGrow: 1,
                                minWidth: '45%',
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: scale(6),
                                backgroundColor: tonal.primary15,
                                borderRadius: scale(12),
                                paddingVertical: scale(10),
                                paddingHorizontal: scale(12),
                            }}>
                            <PhosphorFeatureIcon
                                name="graduation-cap"
                                size={scale(16)}
                                color={themeColor}
                                weight="duotone"
                            />
                            <Text style={{ ...uiStyle.defaultText, fontSize: scale(13), fontWeight: '600', color: themeColor }}>
                                {t('官方', { ns: 'catalog' })}
                            </Text>
                        </ScalePressable>

                        {Platform.OS !== 'web' ? (
                            <ScalePressable
                                onPress={() => {
                                    trigger();
                                    navigation.navigate('HarborSearch', { query: courseCode });
                                }}
                                style={{
                                    flexGrow: 1,
                                    minWidth: '45%',
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: scale(6),
                                    backgroundColor: tonal.primary15,
                                    borderRadius: scale(12),
                                    paddingVertical: scale(10),
                                    paddingHorizontal: scale(12),
                                }}>
                                <PhosphorFeatureIcon
                                    name="messages-square"
                                    size={scale(16)}
                                    color={themeColor}
                                    weight="duotone"
                                />
                                <Text style={{ ...uiStyle.defaultText, fontSize: scale(13), fontWeight: '600', color: themeColor }}>
                                    {t('討論', { ns: 'catalog' })}
                                </Text>
                            </ScalePressable>
                        ) : null}
                    </View>}
                </DetailScrollView>
            ) : embedded && courseInfo ? (
                renderCatalogSections()
            ) : (
                <DetailScrollView
                    ref={scrollViewRef}
                    onScroll={onSheetScroll}
                    contentContainerStyle={{
                        paddingTop: overlayHeaderHeight,
                        paddingHorizontal: LOCAL_SECTION_HORIZONTAL_PADDING,
                        // 避開 Android 系統導航列 / iOS Home Indicator
                        paddingBottom: bottomInset + scale(16),
                    }}
                    contentInsetAdjustmentBehavior="never">
                    {/* 課程基礎信息 */}
                    {courseInfo ? (
                        <View style={{ alignItems: 'center', paddingTop: scale(4) }}>
                            {historicalPeriod ? (
                                <Text style={{ ...uiStyle.defaultText, fontSize: scale(12), color: themeColor }}>
                                    {t('{{academicYear}} 第{{sem}}學期', {
                                        ns: 'catalog',
                                        academicYear: historicalPeriod.academicYear,
                                        sem: historicalPeriod.sem,
                                    })} · {t(referenceOnly ? '非本學期，僅供參考' : '歷史課表', { ns: 'catalog' })}
                                </Text>
                            ) : null}
                            <Text style={{ ...uiStyle.defaultText, fontSize: scale(15), fontWeight: '600', color: black.main, textAlign: 'center' }}>{getCourseDisplayTitle(courseCode, courseInfo['Course Title'])}</Text>
                            <Text style={{ ...uiStyle.defaultText, marginTop: scale(2), fontSize: scale(12), color: black.third, textAlign: 'center' }}>{getCourseDisplayTitle(courseCode, courseInfo['Course Title Chi'])}</Text>
                            <Text style={{ ...uiStyle.defaultText, fontSize: scale(10), color: black.third }}>
                                {courseInfo['Offering Unit']}
                                {courseInfo['Offering Department'] ? <Text>{' - ' + courseInfo['Offering Department']}</Text> : null}
                            </Text>
                            {'Course Type' in courseInfo && courseInfo['Course Type'].length > 0 && (
                                <Text style={{ ...uiStyle.defaultText, fontSize: scale(10), color: black.third }}>{courseInfo['Course Type']}</Text>
                            )}
                        </View>
                    ) : null}

                    {selectedSections.length > 0 ? (
                        <View
                            style={{
                                alignSelf: 'center',
                                marginTop: scale(8),
                                borderRadius: scale(999),
                                backgroundColor: tonal.primary08,
                                paddingHorizontal: scale(10),
                                paddingVertical: scale(4),
                            }}>
                            <Text
                                style={{
                                    ...uiStyle.defaultText,
                                    fontSize: scale(11),
                                    fontWeight: '600',
                                    color: themeColor,
                                }}>
                                {`目前模擬課表：${selectedSectionSummary}`}
                            </Text>
                        </View>
                    ) : null}

                    {/* 按班別／教師切換 */}
                    <View style={{ alignSelf: 'center', marginVertical: scale(10) }}>
                        <NativeHeaderSegmentControl
                            options={groupByOptions}
                            selectedIndex={groupChoice === 'section' ? 0 : 1}
                            onChange={index => {
                                const nextChoice =
                                    index === 0 ? 'section' : 'teacher';
                                trigger(
                                    groupChoice === nextChoice
                                        ? 'tap'
                                        : 'selection',
                                );
                                setGroupChoice(nextChoice);
                            }}
                            compact
                        />
                    </View>

                    {/* 可選教授和Section */}
                    {groupChoice === 'section' && relateSectionObj
                        ? renderSchedules(relateSectionObj)
                        : renderTeacherSchedules(relateSectionObj)}
                </DetailScrollView>
            )}
        </View>
    );

    if (!renderSheet) return content;
    let sectionCount = routeParams?.sectionCount;
    if (sectionCount == null && relateSectionObj) {
        sectionCount = Object.keys(relateSectionObj).length;
    } else if (preenrollCourseInfo || (historicalPeriod && !isLoading && !relateList.length)) {
        sectionCount = 0;
    }
    return renderSheet(content, sectionCount);
};

export default LocalCourse;

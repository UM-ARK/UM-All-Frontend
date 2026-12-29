import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useContext } from 'react';
import { View, ScrollView, FlatList, Alert, Platform } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFocusEffect } from '@react-navigation/native';
import { HeaderHeightContext } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from 'i18next';
import { Calendar } from 'phosphor-react-native/src/icons/Calendar';
import { CaretLeft } from 'phosphor-react-native/src/icons/CaretLeft';
import { CloudSlash } from 'phosphor-react-native/src/icons/CloudSlash';

import Text from '../../../../../../components/AppText';
import PageState from '../../../../../../components/PageState';
import ScalePressable from '../../../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../../../components/ThemeContext';
import Skeleton, { SkeletonBone } from '../../../../../../components/Skeleton';
import { getDeepLinkShareHeaderOptions } from '../../../../../../components/DeepLinkShareButton';
import { useAppShare } from '../../../../../../contexts/AppShareContext';
import { useAppReducedMotion } from '../../../../../../contexts/ReducedMotionContext';
import { ScrollView as SheetScrollView } from '../../../../../../components/ControlledActionSheet';
import SegmentedTabControl from '../../../../../../components/SegmentedTabControl';
import NativeHeaderSegmentControl from '../../../../../../components/NativeHeaderSegmentControl';
import {
    ARK_COURSE_SHARE_URL,
    ARK_WIKI_SEARCH,
    getOfficialCourseSearchUrl,
    WHAT_2_REG,
} from '../../../../../../utils/pathMap';
import { openLink } from '../../../../../../utils/browser';
import { logToFirebase } from '../../../../../../utils/firebaseAnalytics';
import CoursePlanContext from '../../../context/CoursePlanContext';
import { useLocalCourseInspector } from '../../../context/LocalCourseInspectorContext';
import CourseOfferingPill from '../../../components/CourseOfferingPill';
import CourseOfferingHistory from '../../../components/CourseOfferingHistory';
import useCourseOfferings from '../../../hooks/useCourseOfferings';
import { openAliasReviews, openLocalCourse } from '../../../utils/courseInfoMenu';
import { getCourseOfferingHistory } from '../../../../../../utils/courseOfferings';
import { hasTimetableSlot, resolveCoursePlan } from '../../../utils/resolveCoursePlan';
import { getConflictLabels } from '../../courseSim/utils/manualCourseResults';
import { isLiquidGlassSupported } from '../../../../../../utils/glassEffect';
import {
    getCourseCatalogs,
    getHistoricalCourseCatalog,
    getPostgraduateCatalog,
    getRecentCoursePeriods,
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

// 面板按班別連成一組，獨立頁則每班一張卡。
const LocalCourseSkeletonSection = ({ white, embedded }) => (
    <View style={{
        backgroundColor: white,
        borderRadius: embedded ? 0 : scale(16),
        marginVertical: embedded ? 0 : scale(5),
        paddingHorizontal: scale(embedded ? 13 : 8),
        paddingVertical: scale(embedded ? 11 : 6),
        gap: scale(8),
    }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: scale(8), minHeight: scale(21) }}>
            <SkeletonBone width="30%" height={scale(13)} />
            <SkeletonBone muted width="17%" height={scale(10)} style={!embedded && { marginLeft: 'auto' }} />
        </View>
        <SkeletonBone width="42%" height={scale(11)} style={!embedded && { alignSelf: 'center' }} />
        <View style={{ flexDirection: 'row', justifyContent: embedded ? 'space-between' : 'center', gap: scale(8) }}>
            <SkeletonBone muted width="38%" height={scale(11)} />
            <SkeletonBone muted width="18%" height={scale(11)} />
        </View>
    </View>
);

const LocalCourseSkeleton = ({ white, embedded, preenroll, historicalPeriod, referenceOnly, sectionCount, topInset }) => (
    <Skeleton fullPage style={{ paddingHorizontal: LOCAL_SECTION_HORIZONTAL_PADDING, paddingTop: topInset }}>
        <View style={{ alignItems: 'center', paddingTop: scale(4), gap: scale(5) }}>
            {historicalPeriod ? <SkeletonBone muted width="48%" height={scale(12)} /> : null}
            <SkeletonBone width="78%" height={scale(14)} />
            <SkeletonBone muted width="62%" height={scale(12)} />
            <SkeletonBone muted width="36%" height={scale(10)} />
            {preenroll ? <SkeletonBone width="50%" height={scale(22)} style={{ borderRadius: scale(11), marginTop: scale(5) }} /> : null}
        </View>
        {embedded ? <CourseQuickActions skeleton preenroll={preenroll} referenceOnly={referenceOnly} /> : null}
        {preenroll ? (
            <View style={{ marginTop: scale(14), backgroundColor: white, borderRadius: scale(16), padding: scale(14), gap: scale(10) }}>
                <SkeletonBone muted width="30%" height={scale(11)} />
                <SkeletonBone width="68%" height={scale(13)} />
            </View>
        ) : (
            <>
                <SkeletonBone muted width={scale(170)} height={scale(32)} style={{ alignSelf: 'center', marginVertical: scale(10), borderRadius: scale(16) }} />
                <View style={{ borderRadius: scale(16), overflow: 'hidden' }}>
                    {Array.from({ length: Math.min(sectionCount ?? LOCAL_COURSE_SKELETON_SECTION_COUNT, LOCAL_COURSE_SKELETON_SECTION_COUNT) }, (_, index) => (
                        <LocalCourseSkeletonSection key={index} white={white} embedded={embedded} />
                    ))}
                </View>
            </>
        )}
    </Skeleton>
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
    const { navigation, embedded = false, onClose, afterClose, renderSheet, timetable, onHeaderReady } = props;
    const inspector = useLocalCourseInspector();
    const overlayHeaderHeight = embedded || !isLiquidGlassSupported
        ? 0
        : headerHeight;
    const { programmeLevel: preferredProgrammeLevel } = useProgrammeLevel();
    const [paneWidth, setPaneWidth] = useState(0);
    const scrollViewRef = useRef(null);
    const hasScrolledToFocusRef = useRef(false);
    const courseViewLoggedRef = useRef(false);

    // 狀態管理
    const routeParams = props.route.params;
    const [showHistory, setShowHistory] = useState(routeParams?.initialView === 'history');
    const openHistory = useCallback(() => setShowHistory(true), []);
    const historyBack = useMemo(() => showHistory ? (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={t('返回', { ns: 'timetable' })}
            hitSlop={scale(6)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: scale(2) }}
            onPress={() => setShowHistory(false)}>
            {embedded ? <CaretLeft size={scale(15)} color={themeColor} weight="regular" /> : null}
            <Text style={[uiStyle.defaultText, { color: themeColor, fontSize: scale(14) }]}>{t('返回', { ns: 'timetable' })}</Text>
        </ScalePressable>
    ) : null, [embedded, showHistory, themeColor]);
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
    const [historyAttempt, setHistoryAttempt] = useState(0);
    const [historyFailed, setHistoryFailed] = useState(false);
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
    const targetCatalog = preenrollCourseInfo ? localPreenrollCatalog : localAdddropCatalog;
    const sharedPeriod = shareCatalog && !preenrollCourseInfo ? plan.activeCoursePeriod : null;
    const period = useMemo(() => {
        if (historicalPeriod) return historicalPeriod;
        if (isLoading) return null;
        return sharedPeriod ?? getRecentCoursePeriods(targetCatalog)[0];
    }, [historicalPeriod, isLoading, sharedPeriod, targetCatalog]);
    const { offeringIndex } = useCourseOfferings(period, plan?.offeringIndex);
    const history = useMemo(() => getCourseOfferingHistory(offeringIndex, selectedProgrammeLevel, courseCode, period),
        [offeringIndex, selectedProgrammeLevel, courseCode, period]);
    const offeringHistoryHandler = period ? openHistory : undefined;
    const offeringPill = period ? (
        <CourseOfferingPill code={courseCode} period={period} history={history} onPress={openHistory} />
    ) : null;
    const selectOffering = id => {
        if (id === 'selected') {
            setShowHistory(false);
            return;
        }
        const match = history.periods.find(item => item.id === id);
        if (!match) return;
        const { courseCode: code, ...past } = match;
        const open = () => openLocalCourse({
            navigation, inspector,
            params: { courseCode: code, programmeLevel: selectedProgrammeLevel, historicalPeriod: past, referenceOnly: true, entrySource },
        });
        if (afterClose) afterClose(open);
        else open();
    };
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
        }, [planStorageKey, referenceOnly, sharePlan]),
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

    // 詳情、課程面板及寬屏浮窗共用當前目錄的課名，避免另外讀取其他學期或學位的資料。
    const sharePayload = useMemo(() => {
        const row = courseInfo || preenrollCourseInfo;
        const english = getCourseDisplayTitle(courseCode, row?.['Course Title'])?.trim();
        const chinese = getCourseDisplayTitle(courseCode, row?.['Course Title Chi'])?.trim();
        if (!english && !chinese) {return null;}
        return {
            title: [courseCode, english || chinese].join(' · '),
            summary: [...new Set([english && chinese, row['Offering Unit'], row['Offering Department'], row['Course Type']].filter(Boolean))].join(' · '),
            url: ARK_COURSE_SHARE_URL(courseCode),
        };
    }, [courseCode, courseInfo, preenrollCourseInfo]);
    useLayoutEffect(() => {
        onHeaderReady?.({ sharePayload, historyBack });
    }, [onHeaderReady, sharePayload, historyBack]);

    useLayoutEffect(() => {
        if (embedded || !courseCode) {return;}
        navigation.setOptions({
            headerTitle: courseCode,
            ...(historyBack ? { headerRight: () => historyBack, unstable_headerRightItems: undefined } : sharePayload ? getDeepLinkShareHeaderOptions({
                accessibilityLabel: t('分享'),
                onPress: () => openShare(sharePayload),
                themeColor: black.main,
            }) : { headerRight: undefined, unstable_headerRightItems: undefined }),
        });
    }, [black.main, courseCode, embedded, navigation, openShare, sharePayload, historyBack]);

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
                    setHistoryFailed(false);
                    setLocalAdddropCatalog(catalog);
                } catch {
                    if (cancelled) {return;}
                    setHistoryFailed(true);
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
    }, [courseCode, historicalPeriod, referenceOnly, selectedProgrammeLevel, timetable, shareCatalog, historyAttempt]);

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
                    onPress={() => openTeacherSearch(title)}>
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
                                    onOpenOfferingHistory={offeringHistoryHandler}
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
                                            onOpenOfferingHistory={offeringHistoryHandler}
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
        // 課表或連結指定的班別排在最前，面板展開時仍看得到頂部操作列。
        const firstSection = timetable?.slot.Section || focusSection;
        const groups = byTeacher
            ? Object.entries(relateTeacherObj || {})
            : [['', firstSection ? lodash.sortBy(sections, section => section !== firstSection) : sections]];
        const rows = groups.flatMap(([teacherName, sections]) => sections.map((section, index) => ({
            teacherName,
            section,
            first: index === 0,
            last: index === sections.length - 1,
        })));

        return (
            <FlashList
                data={rows}
                extraData={groupChoice}
                onLoad={() => {
                    if (!focusSection || byTeacher || hasScrolledToFocusRef.current || rows[0]?.section !== focusSection) return;
                    hasScrolledToFocusRef.current = true;
                    logSectionView(focusSection, 'focused_section');
                }}
                renderScrollComponent={afterClose ? SheetScrollView : undefined}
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
                        {offeringPill}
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
                                onOpenOfferingHistory={offeringHistoryHandler}
                                onMenuOpen={() => logSectionView(item.section, byTeacher ? 'teacher_menu' : 'section_menu')}
                                highlightStatus={sectionStatuses[item.section]}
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
            {isLoading ? (
                <LocalCourseSkeleton
                    white={white}
                    embedded={embedded}
                    preenroll={!historicalPeriod && requestedCatalogSource === 'preenroll'}
                    historicalPeriod={historicalPeriod}
                    referenceOnly={referenceOnly}
                    sectionCount={routeParams?.sectionCount}
                    topInset={overlayHeaderHeight}
                />
            ) : showHistory ? (
                <CourseOfferingHistory
                    code={courseCode}
                    history={history}
                    index={offeringIndex}
                    period={period}
                    selectedCode={courseInfo || preenrollCourseInfo ? courseCode : null}
                    renderScrollComponent={afterClose ? SheetScrollView : undefined}
                    contentContainerStyle={{ paddingTop: overlayHeaderHeight + scale(10), paddingBottom: bottomInset + scale(16) }}
                    onSelect={selectOffering}
                    onOpenAlias={alias => afterClose ? afterClose(() => openAliasReviews(alias)) : openAliasReviews(alias)}
                />
            ) : historicalPeriod && !relateList.length ? (
                <DetailScrollView
                    contentInsetAdjustmentBehavior="never"
                    contentContainerStyle={{ flexGrow: 1, justifyContent: renderSheet ? 'flex-start' : 'center', paddingTop: overlayHeaderHeight, paddingBottom: bottomInset }}>
                    <PageState
                        icon={historyFailed ? CloudSlash : Calendar}
                        tone={historyFailed ? 'orange' : 'blue'}
                        title={t(historyFailed ? '無法載入歷史課表' : '這學期沒有此課程的班別資料', { ns: 'catalog' })}
                        description={t('{{academicYear}} 第{{sem}}學期', { ns: 'catalog', academicYear: historicalPeriod.academicYear, sem: historicalPeriod.sem })}
                        actionLabel={t('重試', { ns: 'common' })}
                        onAction={historyFailed && !timetable && !shareCatalog ? () => {
                            setIsLoading(true);
                            setHistoryAttempt(value => value + 1);
                        } : undefined}
                    />
                </DetailScrollView>
            ) : preenrollCourseInfo ? (
                <DetailScrollView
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

                    {offeringPill}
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
                            {offeringPill}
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
    } else if (preenrollCourseInfo || (historicalPeriod && (!isLoading || historyAttempt > 0) && !relateList.length)) {
        sectionCount = 0;
    }
    return renderSheet(content, sectionCount, sharePayload, historyBack);
};

export default LocalCourse;

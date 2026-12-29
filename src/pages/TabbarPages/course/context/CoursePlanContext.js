import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import lodash from 'lodash';
import moment from 'moment';

import useCourseData from '../pages/what2Reg/hooks/useCourseData';
import usePlanCredits from '../hooks/usePlanCredits';
import {
    getSectionConflicts as computeSectionConflicts,
    useConflict,
} from '../hooks/useConflict';
import { resolveCoursePlan } from '../utils/resolveCoursePlan';
import { parseTimetableImport } from '../utils/parseImportData';
import { getTimetableDifferences } from '../utils/importedTimetable';
import { buildAdddropCourseList } from '../utils/courseCatalog';
import { getLocalStorage, setLocalStorage } from '../../../../utils/storageKits';
import { useProgrammeLevel } from '../../../../contexts/ProgrammeLevelContext';
import {
    getCoursePlanStorageKey,
    getCourseWeekPlanStorageKey,
    PROGRAMME_LEVELS,
} from '../../../../utils/courseProgramme';
import { reconcileCurrentCoursePlan } from '../../../../utils/reconcileCurrentCoursePlan';
import { getRecentCoursePeriods, pruneHistoricalCourseData } from '../../../../utils/checkCoursesKits';
import useCourseOfferings from '../hooks/useCourseOfferings';

const CoursePlanContext = createContext(null);

/**
 * 整理成首頁「下節課」使用的一週課表結構。
 *
 * @param {Array<Object>} planSlots 使用者的所有課節
 * @returns {Object} key 為 Day，value 為該天依 Time From 排序的課節陣列
 */
const buildWeekPlan = planSlots =>
    lodash
        .chain(planSlots)
        .groupBy('Day')
        .mapValues(courses =>
            lodash
                .chain(courses)
                .map(courseTime => ({
                    'Course Code': courseTime['Course Code'],
                    Section: courseTime.Section,
                    'Time From': courseTime['Time From'],
                    Classroom: courseTime.Classroom,
                    // 課程 JSON 並無 color 欄位，此處實際寫入 undefined。
                    // 首頁讀取端已依賴這個格式，補上顏色會改變既有儲存結構，故照原樣保留。
                    color: courseTime.color,
                }))
                .sortBy(course => moment(course['Time From'], 'HH:mm'))
                .value(),
        )
        .value();

/**
 * 選課 Tab 的共享狀態：課程資料、模擬排課、衝突判斷。
 *
 * 本 Provider 不做任何 UI 副作用（觸覺、Toast、Alert、導覽、埋點），
 * 這些一律留給呼叫端頁面處理。
 */
export const CoursePlanProvider = ({ children }) => {
    const { programmeLevel } = useProgrammeLevel();
    const {
        courseMode,
        localCatalogReady,
        setCourseMode,
        preenrollCatalog,
        adddropCatalog,
        postgraduateCatalog,
        activeCatalog,
        catalogMetadata,
        coursePeriodOptions,
        activeCoursePeriod,
        isHistoricalPeriod,
        historicalCatalogStatus,
        selectCoursePeriod,
        initCourseData,
        refreshCourseData: refreshCatalog,
    } = useCourseData();

    const [savedPlan, setSavedPlan] = useState(null);
    const [planLoadError, setPlanLoadError] = useState(null);
    const [planRolloverNotice, setPlanRolloverNotice] = useState(null);

    const planStorageKey = getCoursePlanStorageKey(
        programmeLevel,
        activeCoursePeriod,
    );
    const weekPlanStorageKey = getCourseWeekPlanStorageKey(
        programmeLevel,
        activeCoursePeriod,
    );
    const currentPeriodYear = activeCoursePeriod?.year;
    const currentPeriodSem = activeCoursePeriod?.sem;
    const currentPeriodAcademicYear = activeCoursePeriod?.academicYear;
    const periodKnown = Number.isInteger(currentPeriodYear) && ['1', '2'].includes(String(currentPeriodSem));
    const catalogPeriodKey = periodKnown
        ? `${currentPeriodYear}-${currentPeriodSem}-${
            isHistoricalPeriod ? 'h' : 'c'
        }`
        : `unknown-${isHistoricalPeriod ? 'h' : 'c'}`;

    const courseTimeList = useMemo(
        () => activeCatalog?.Courses || [],
        [activeCatalog],
    );
    const catalogReady = localCatalogReady && courseTimeList.length > 0;
    const offeringPeriod = useMemo(() => {
        if (programmeLevel === PROGRAMME_LEVELS.undergraduate && courseMode === 'preEnroll') {
            return getRecentCoursePeriods(preenrollCatalog)[0] ?? activeCoursePeriod;
        }
        return activeCoursePeriod;
    }, [programmeLevel, courseMode, preenrollCatalog, activeCoursePeriod]);
    const { offeringIndex, refreshOfferings } = useCourseOfferings(localCatalogReady ? offeringPeriod : null);
    const refreshCourseData = useCallback(options => {
        if (options?.force) refreshOfferings();
        return refreshCatalog(options);
    }, [refreshCatalog, refreshOfferings]);

    const adddropCourseList = useMemo(
        () => buildAdddropCourseList(
            programmeLevel === PROGRAMME_LEVELS.undergraduate
                ? activeCatalog?.Courses
                : adddropCatalog?.Courses,
        ),
        [activeCatalog, adddropCatalog, programmeLevel],
    );

    const postgraduateCourseList = useMemo(
        () => buildAdddropCourseList(
            programmeLevel === PROGRAMME_LEVELS.postgraduate
                ? activeCatalog?.Courses
                : postgraduateCatalog?.Courses,
        ),
        [activeCatalog, postgraduateCatalog, programmeLevel],
    );

    const activeCourseList = programmeLevel === PROGRAMME_LEVELS.postgraduate
        ? postgraduateCourseList
        : adddropCourseList;

    const sectionsByCourseCode = useMemo(
        () => lodash.groupBy(courseTimeList, 'Course Code'),
        [courseTimeList],
    );

    const planScope = `${planStorageKey}:${catalogPeriodKey}`;
    const planReady = savedPlan?.scope === planScope;
    // 與搵課的學期清單同源，手動選取歷史學期時只看該學期。
    const previousCoursePeriod = catalogReady && !isHistoricalPeriod
        ? coursePeriodOptions[1] ?? null
        : null;
    const { planList, planSlots, planCourseCodes } = useMemo(
        () => resolveCoursePlan(savedPlan, planScope, sectionsByCourseCode),
        [savedPlan, planScope, sectionsByCourseCode],
    );
    const timetableDifferences = useMemo(
        () => getTimetableDifferences(planList, planSlots),
        [planList, planSlots],
    );
    const planCredits = usePlanCredits({
        planCourseCodes, planSlots, programmeLevel, preenrollCatalog, activeCatalog,
    });

    // 同一個事件中可能連續呼叫多次增刪，用 ref 取代 state 閉包避免讀到舊清單
    const planListRef = useRef([]);
    const loadedPlanStorageKeyRef = useRef(null);
    const loadedCatalogPeriodRef = useRef(null);
    const courseTimeListRef = useRef(courseTimeList);
    courseTimeListRef.current = courseTimeList;

    const canWritePlan = useCallback(() =>
        loadedPlanStorageKeyRef.current === planStorageKey &&
        loadedCatalogPeriodRef.current === catalogPeriodKey,
    [planStorageKey, catalogPeriodKey]);

    // 讀取、跨學期封存與修改依次執行，避免未完成的舊操作清掉新排課。
    const pending = useRef(Promise.resolve());
    const enqueue = useCallback(task => {
        const result = pending.current.then(task);
        pending.current = result.catch(() => undefined);
        return result;
    }, []);

    const commitPlan = useCallback((nextPlan, { importing = false } = {}) => {
        if (!canWritePlan()) return Promise.resolve({ status: 'unavailable' });
        return enqueue(async () => {
            if (!canWritePlan()) return { status: 'unavailable' };
            const previous = planListRef.current;
            const items = typeof nextPlan === 'function' ? nextPlan(previous) : nextPlan;
            const snapshot = { scope: planScope, items };
            const { planList: visible, planSlots: slots } = resolveCoursePlan(snapshot, planScope, sectionsByCourseCode);
            // 目錄暫缺的舊班別照常保留，但不可用無時間的新班別取代原班。
            const hasNewHiddenSection = items.some(item =>
                !previous.includes(item) && !visible.includes(item),
            );
            if (importing ? !slots.length : hasNewHiddenSection) {
                return { status: 'unmatched' };
            }

            // 先更新週課表，最後才提交原始排課。後者失敗時還原週課表。
            const oldWeek = await getLocalStorage(weekPlanStorageKey);
            if (oldWeek instanceof Error) return { status: 'failed' };
            if (!canWritePlan()) return { status: 'unavailable' };
            if (await setLocalStorage(weekPlanStorageKey, items.length ? buildWeekPlan(slots) : []) !== 'ok') {
                return { status: 'failed' };
            }
            if (await setLocalStorage(planStorageKey, items) !== 'ok') {
                await setLocalStorage(weekPlanStorageKey, oldWeek ?? []);
                return { status: 'failed' };
            }
            if (!canWritePlan()) return { status: 'unavailable' };
            planListRef.current = items;
            setSavedPlan(snapshot);
            if (!isHistoricalPeriod && currentPeriodAcademicYear && currentPeriodSem) {
                pruneHistoricalCourseData(programmeLevel, {
                    academicYear: currentPeriodAcademicYear,
                    sem: currentPeriodSem,
                }).catch(() => undefined);
            }
            return { status: importing && visible.length < items.length ? 'partial' : 'saved', slots };
        });
    }, [
        canWritePlan, enqueue, planScope, sectionsByCourseCode, planStorageKey, weekPlanStorageKey,
        isHistoricalPeriod, currentPeriodAcademicYear, currentPeriodSem, programmeLevel,
    ]);

    const dismissPlanRolloverNotice = useCallback(() => {
        setPlanRolloverNotice(null);
    }, []);

    // 掛載或切換學期時還原選課清單。現行學期若已滾到新學期，先把舊排課封存成歷史課表
    useEffect(() => {
        let cancelled = false;

        loadedPlanStorageKeyRef.current = null;
        loadedCatalogPeriodRef.current = null;
        planListRef.current = [];
        setSavedPlan(null);
        setPlanLoadError(null);

        // 內置 JSON 只供初始顯示，須等本機目錄載入後才可判斷是否換學期。
        if (!catalogReady) {
            return;
        }
        if (!periodKnown) {
            setPlanLoadError(new Error('未能識別課表學期，請更新課程資料。'));
            return;
        }

        const loadPlan = async () => {
            let nextPlanList = [];
            let archivedPeriod = null;

            if (!isHistoricalPeriod) {
                const result = await reconcileCurrentCoursePlan({
                    programmeLevel,
                    currentPeriod: {
                        year: currentPeriodYear,
                        sem: currentPeriodSem,
                        academicYear: currentPeriodAcademicYear,
                    },
                    catalogCourses: courseTimeListRef.current,
                });
                nextPlanList = result.planList;
                if (result.didArchive && !result.archivedPeriod?.hasBackup) {
                    archivedPeriod = result.archivedPeriod;
                }
            } else {
                const storedPlanList = await getLocalStorage(planStorageKey);
                if (storedPlanList instanceof Error) {
                    throw storedPlanList;
                }
                nextPlanList = Array.isArray(storedPlanList)
                    ? storedPlanList
                    : [];
            }

            if (cancelled) {
                return;
            }

            loadedPlanStorageKeyRef.current = planStorageKey;
            loadedCatalogPeriodRef.current = catalogPeriodKey;
            planListRef.current = nextPlanList;
            setSavedPlan({ scope: planScope, items: nextPlanList });
            if (archivedPeriod) {
                setPlanRolloverNotice(archivedPeriod);
            }
        };

        enqueue(() => !cancelled && loadPlan()).catch(error => {
            if (!cancelled) {
                setPlanLoadError(error);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [
        catalogPeriodKey,
        enqueue,
        planScope,
        catalogReady,
        periodKnown,
        currentPeriodAcademicYear,
        currentPeriodSem,
        currentPeriodYear,
        isHistoricalPeriod,
        planStorageKey,
        programmeLevel,
    ]);

    // planList 的寫入由 commitPlan 負責，這裡只處理課程資料更新的情況：
    // 同一個 section 的上課時間可能被改動，需重算課節並更新首頁依賴的週課表。
    // 目錄暫缺課節時保留原有排課及週課表，避免刷新覆寫本機選課。
    useEffect(() => {
        if (!canWritePlan()) {
            return;
        }
        if (planListRef.current.length === 0) {
            return;
        }
        if (courseTimeList.length === 0) {
            return;
        }
        const catalogKeys = new Set(
            courseTimeList.map(
                item => `${item['Course Code']}\u0000${item.Section}`,
            ),
        );
        if (planListRef.current.every(item =>
            catalogKeys.has(`${item['Course Code']}\u0000${item.Section}`),
        )) {
            const { planSlots: slots } = resolveCoursePlan(
                { scope: planScope, items: planListRef.current }, planScope, sectionsByCourseCode,
            );
            const source = planListRef.current;
            enqueue(() => canWritePlan() && source === planListRef.current &&
                setLocalStorage(weekPlanStorageKey, buildWeekPlan(slots)));
        }
    }, [canWritePlan, enqueue, courseTimeList, planScope, sectionsByCourseCode, weekPlanStorageKey]);

    /**
     * 加入單一 section，同一 Course Code 的既有選擇會被取代。
     *
     * @param {{'Course Code': string, Section: string}} courseRow 課節或選課列
     */
    const addCourse = useCallback(
        courseRow =>
            commitPlan(current => [
                ...lodash.filter(
                    current,
                    item => item['Course Code'] !== courseRow['Course Code'],
                ),
                {
                    'Course Code': courseRow['Course Code'],
                    Section: courseRow.Section,
                },
            ]),
        [commitPlan],
    );

    /**
     * 一次加入某課程的所有 section。
     *
     * @param {string} courseCode 課程代碼
     * @param {Object} sectionObj 以 Section 為 key 的物件（lodash.groupBy 結果）
     */
    const addAllSections = useCallback(
        (courseCode, sectionObj) =>
            commitPlan(current => [
                ...lodash.filter(
                    current,
                    item => item['Course Code'] !== courseCode,
                ),
                ...lodash.map(Object.keys(sectionObj || {}), key => ({
                    'Course Code': courseCode,
                    Section: key,
                })),
            ]),
        [commitPlan],
    );

    /**
     * 移除指定 Course Code + Section。
     *
     * @param {{'Course Code': string, Section: string}} courseRow 課節或選課列
     */
    const dropCourse = useCallback(
        courseRow => {
            return commitPlan(current =>
                lodash.filter(
                    current,
                    item =>
                        !(
                            item['Course Code'] === courseRow['Course Code'] &&
                            item.Section === courseRow.Section
                        ),
                ),
            );
        },
        [commitPlan],
    );

    /**
     * 移除某課程的全部 section。
     *
     * @param {string} courseCode 課程代碼
     */
    const dropAllSections = useCallback(
        courseCode => {
            return commitPlan(current =>
                lodash.filter(
                    current,
                    item => item['Course Code'] !== courseCode,
                ),
            );
        },
        [commitPlan],
    );

    /** 清空模擬課表。兩個儲存鍵一律寫成 []，與舊版行為一致 */
    const clearPlan = useCallback(() => commitPlan([]), [commitPlan]);

    const importFromISW = useCallback(async text => {
        const { status, items } = parseTimetableImport(text, activeCoursePeriod);
        if (status !== 'ready') return status;
        const result = await commitPlan(items, { importing: true });
        return result.status;
    }, [activeCoursePeriod, commitPlan]);

    const { conflictPairs, conflictCount, hasConflict, conflictSlotKeys } =
        useConflict(planSlots);

    /**
     * 判斷課程在課表中的加入狀態。
     *
     * @param {string} courseCode 課程代碼
     * @returns {'added'|'partial'|'none'} 全部 section 已加入／部分加入／未加入
     */
    const getCourseStatus = useCallback(
        courseCode => {
            const addedSectionCount = lodash
                .chain(planList)
                .filter(item => item['Course Code'] === courseCode)
                .map('Section')
                .uniq()
                .value().length;

            if (addedSectionCount === 0) {
                return 'none';
            }

            const totalSectionCount = lodash
                .chain(sectionsByCourseCode[courseCode] || [])
                .map('Section')
                .uniq()
                .value().length;

            return addedSectionCount >= totalSectionCount ? 'added' : 'partial';
        },
        [planList, sectionsByCourseCode],
    );

    /**
     * 計算候選 section 與目前課表的碰撞。
     *
     * @param {Array<Object>} candidateSlots 候選 section 的所有課節
     * @returns {Array<Object>} 撞到的既有課節描述
     */
    const getSectionConflicts = useCallback(
        candidateSlots => computeSectionConflicts(candidateSlots, planSlots),
        [planSlots],
    );

    const value = useMemo(
        () => ({
            programmeLevel,
            catalogReady,
            offeringIndex,
            planScope,
            planReady,
            storedPlanItems: planReady ? savedPlan.items : [],
            previousCoursePeriod,
            courseMode,
            setCourseMode,
            preenrollCatalog,
            adddropCatalog,
            postgraduateCatalog,
            activeCatalog,
            catalogMetadata,
            coursePeriodOptions,
            activeCoursePeriod,
            isHistoricalPeriod,
            historicalCatalogStatus,
            selectCoursePeriod,
            initCourseData,
            refreshCourseData,
            courseTimeList,
            adddropCourseList,
            postgraduateCourseList,
            activeCourseList,
            sectionsByCourseCode,
            planList,
            planSlots,
            planCourseCodes,
            planCredits,
            commitPlan,
            addCourse,
            addAllSections,
            dropCourse,
            dropAllSections,
            clearPlan,
            importFromISW,
            timetableDifferences,
            conflictPairs,
            conflictCount,
            hasConflict,
            conflictSlotKeys,
            getCourseStatus,
            getSectionConflicts,
            planRolloverNotice,
            planLoadError,
            dismissPlanRolloverNotice,
        }),
        [
            programmeLevel,
            catalogReady,
            offeringIndex,
            planScope,
            planReady,
            savedPlan,
            previousCoursePeriod,
            courseMode,
            setCourseMode,
            preenrollCatalog,
            adddropCatalog,
            postgraduateCatalog,
            activeCatalog,
            catalogMetadata,
            coursePeriodOptions,
            activeCoursePeriod,
            isHistoricalPeriod,
            historicalCatalogStatus,
            selectCoursePeriod,
            initCourseData,
            refreshCourseData,
            courseTimeList,
            adddropCourseList,
            postgraduateCourseList,
            activeCourseList,
            sectionsByCourseCode,
            planList,
            planSlots,
            planCourseCodes,
            planCredits,
            commitPlan,
            addCourse,
            addAllSections,
            dropCourse,
            dropAllSections,
            clearPlan,
            importFromISW,
            timetableDifferences,
            conflictPairs,
            conflictCount,
            hasConflict,
            conflictSlotKeys,
            getCourseStatus,
            getSectionConflicts,
            planRolloverNotice,
            planLoadError,
            dismissPlanRolloverNotice,
        ],
    );

    return (
        <CoursePlanContext.Provider value={value}>
            {children}
        </CoursePlanContext.Provider>
    );
};

/**
 * 取用選課共享狀態。
 *
 * @returns {Object} CoursePlanProvider 提供的完整 API
 */
export const useCoursePlan = () => {
    const context = useContext(CoursePlanContext);

    if (!context) {
        throw new Error('useCoursePlan 必須在 CoursePlanProvider 內使用');
    }

    return context;
};

export default CoursePlanContext;

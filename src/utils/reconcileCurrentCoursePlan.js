import {getLocalStorage, setLocalStorage} from './storageKits';
import {
    getCoursePlanPeriodStorageKey,
    getCoursePlanStorageKey,
    getCourseWeekPlanStorageKey,
    getPreviousCoursePeriod,
} from './courseProgramme';

const getPlanItemKey = item =>
    `${item?.['Course Code'] || ''}\u0000${item?.Section || ''}`;

const normalizePlanList = planList =>
    Array.isArray(planList) ? planList : [];

const isPeriodStamp = stamp =>
    stamp &&
    typeof stamp === 'object' &&
    Number.isInteger(Number(stamp.year)) &&
    ['1', '2'].includes(String(stamp.sem));

const toPeriod = stamp => ({
    year: Number(stamp.year),
    sem: String(stamp.sem),
});

const periodsEqual = (left, right) =>
    Number(left?.year) === Number(right?.year) &&
    String(left?.sem) === String(right?.sem);

export const isPlanFullyInCatalog = (planList, catalogCourses) => {
    const items = normalizePlanList(planList);
    if (items.length === 0) {
        return true;
    }
    const catalogKeys = new Set(
        (Array.isArray(catalogCourses) ? catalogCourses : []).map(getPlanItemKey),
    );
    return items.every(item => catalogKeys.has(getPlanItemKey(item)));
};

const readStamp = async programmeLevel => {
    const stamp = await getLocalStorage(
        getCoursePlanPeriodStorageKey(programmeLevel),
    );
    return isPeriodStamp(stamp) ? toPeriod(stamp) : null;
};

const writeStamp = (programmeLevel, period) =>
    setLocalStorage(getCoursePlanPeriodStorageKey(programmeLevel), {
        year: Number(period.year),
        sem: String(period.sem),
    });

const isHistoricalPlanEmpty = storedPlan =>
    !Array.isArray(storedPlan) || storedPlan.length === 0;

/**
 * 課表從 S1 滾到 S2 時，現行儲存鍵不變，舊學期排課會變成「已排 N 科但課表是空的」。
 * 把對不上當前學期的排課封存到歷史課表，讓新學期從空白開始。
 *
 * @param {object} params
 * @param {string} params.programmeLevel 本科／研究生
 * @param {{year: number, sem: string|number, academicYear?: string}} params.currentPeriod 當前學期
 * @param {Array<Object>} params.catalogCourses 當前學期含時間的課節
 * @returns {Promise<{planList: Array, didArchive: boolean, archivedPeriod: {year: number, sem: string}|null}>}
 */
export async function reconcileCurrentCoursePlan({
    programmeLevel,
    currentPeriod,
    catalogCourses,
}) {
    const current = {
        year: Number(currentPeriod?.year),
        sem: String(currentPeriod?.sem ?? ''),
    };
    if (!Number.isInteger(current.year) || !['1', '2'].includes(current.sem)) {
        return {
            planList: [],
            didArchive: false,
            archivedPeriod: null,
        };
    }

    const planKey = getCoursePlanStorageKey(programmeLevel);
    const weekKey = getCourseWeekPlanStorageKey(programmeLevel);
    const [storedPlanList, storedWeekPlan, stamp] = await Promise.all([
        getLocalStorage(planKey),
        getLocalStorage(weekKey),
        readStamp(programmeLevel),
    ]);
    const planList = normalizePlanList(storedPlanList);

    if (stamp && periodsEqual(stamp, current)) {
        return {
            planList,
            didArchive: false,
            archivedPeriod: null,
        };
    }

    const catalogReady = Array.isArray(catalogCourses) && catalogCourses.length > 0;
    const periodChanged = Boolean(stamp);
    const leftoverFromUnknownPeriod =
        !stamp &&
        planList.length > 0 &&
        catalogReady &&
        !isPlanFullyInCatalog(planList, catalogCourses);

    if (!stamp && planList.length > 0 && !catalogReady) {
        return {
            planList,
            didArchive: false,
            archivedPeriod: null,
        };
    }

    if (planList.length === 0 || (!periodChanged && !leftoverFromUnknownPeriod)) {
        await writeStamp(programmeLevel, current);
        return {
            planList,
            didArchive: false,
            archivedPeriod: null,
        };
    }

    const archivedPeriod = stamp || getPreviousCoursePeriod(current);
    if (archivedPeriod && !periodsEqual(archivedPeriod, current)) {
        const historicalPeriod = {
            ...archivedPeriod,
            isHistorical: true,
        };
        const historicalPlanKey = getCoursePlanStorageKey(
            programmeLevel,
            historicalPeriod,
        );
        const existingHistoricalPlan = await getLocalStorage(historicalPlanKey);
        if (isHistoricalPlanEmpty(existingHistoricalPlan)) {
            await setLocalStorage(historicalPlanKey, planList);
            if (storedWeekPlan && typeof storedWeekPlan === 'object') {
                await setLocalStorage(
                    getCourseWeekPlanStorageKey(programmeLevel, historicalPeriod),
                    storedWeekPlan,
                );
            }
        }
    }

    await setLocalStorage(planKey, []);
    await setLocalStorage(weekKey, []);
    await writeStamp(programmeLevel, current);

    return {
        planList: [],
        didArchive: true,
        archivedPeriod: archivedPeriod && !periodsEqual(archivedPeriod, current)
            ? {year: Number(archivedPeriod.year), sem: String(archivedPeriod.sem)}
            : null,
    };
}

export default reconcileCurrentCoursePlan;

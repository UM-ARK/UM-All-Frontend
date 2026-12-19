import {getLocalStorage, setLocalStorage} from './storageKits';
import {
    getCoursePlanBackupStorageKey,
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

const readPlanData = async key => {
    const value = await getLocalStorage(key);
    if (value instanceof Error) {
        throw value;
    }
    return value;
};

const writePlanData = async (key, value) => {
    const result = await setLocalStorage(key, value);
    if (result !== 'ok') {
        throw result;
    }
};

const readStamp = async programmeLevel => {
    const stamp = await readPlanData(
        getCoursePlanPeriodStorageKey(programmeLevel),
    );
    return isPeriodStamp(stamp) ? toPeriod(stamp) : null;
};

const writeStamp = (programmeLevel, period) =>
    writePlanData(getCoursePlanPeriodStorageKey(programmeLevel), {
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
 * @returns {Promise<{planList: Array, didArchive: boolean, archivedPeriod: {year: number, sem: string, hasBackup?: boolean}|null}>}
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
        readPlanData(planKey),
        readPlanData(weekKey),
        readStamp(programmeLevel),
    ]);
    const planList = normalizePlanList(storedPlanList);

    // 內置目錄或離線快取有機會落後於已排課表，不能倒退學期。
    if (stamp && (stamp.year > current.year ||
        (stamp.year === current.year && Number(stamp.sem) > Number(current.sem)))) {
        throw new Error('課程目錄早於已儲存的課表，請更新課程資料。');
    }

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

    if (!catalogReady) {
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
    let hasBackup = false;
    if (archivedPeriod && !periodsEqual(archivedPeriod, current)) {
        const historicalPeriod = {
            ...archivedPeriod,
            isHistorical: true,
        };
        const historicalPlanKey = getCoursePlanStorageKey(
            programmeLevel,
            historicalPeriod,
        );
        const existingHistoricalPlan = await readPlanData(historicalPlanKey);
        const historicalWeekKey = getCourseWeekPlanStorageKey(programmeLevel, historicalPeriod);
        if (isHistoricalPlanEmpty(existingHistoricalPlan)) {
            if (storedWeekPlan && typeof storedWeekPlan === 'object') {
                await writePlanData(historicalWeekKey, storedWeekPlan);
            }
            await writePlanData(historicalPlanKey, planList);
        } else if (existingHistoricalPlan.length !== planList.length ||
            !isPlanFullyInCatalog(planList, existingHistoricalPlan)) {
            // 保留用戶在歷史學期編輯的版本。另存成功後才可清空現行課表。
            const backupKey = getCoursePlanBackupStorageKey(programmeLevel, historicalPeriod);
            const backup = await readPlanData(backupKey);
            // 上次若在清空週課表後中斷，重試時沿用完整備份。
            if (backup?.planList?.length !== planList.length ||
                !isPlanFullyInCatalog(planList, backup.planList)) {
                await writePlanData(backupKey, {planList, weekPlan: storedWeekPlan});
            }
            hasBackup = true;
        } else if (storedWeekPlan && typeof storedWeekPlan === 'object' &&
            !(await readPlanData(historicalWeekKey))) {
            // 舊版可能在寫好歷史清單後中斷，補回尚未封存的上課時間。
            await writePlanData(historicalWeekKey, storedWeekPlan);
        }
    } else {
        throw new Error('未能識別舊課表的學期，已保留原有排課。');
    }

    await writePlanData(weekKey, []);
    await writePlanData(planKey, []);
    await writeStamp(programmeLevel, current);

    return {
        planList: [],
        didArchive: true,
        archivedPeriod: {
            year: Number(archivedPeriod.year),
            sem: String(archivedPeriod.sem),
            ...(hasBackup ? {hasBackup: true} : {}),
        },
    };
}

export default reconcileCurrentCoursePlan;

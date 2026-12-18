import { getLocalStorage, setLocalStorage } from './storageKits';

export const PROGRAMME_LEVELS = {
    undergraduate: 'undergraduate',
    postgraduate: 'postgraduate',
};

export const DEFAULT_PROGRAMME_LEVEL = PROGRAMME_LEVELS.undergraduate;
export const PROGRAMME_LEVEL_STORAGE_KEY = 'ARK_CourseProgrammeLevel';

const PLAN_STORAGE_KEYS = {
    undergraduate: 'ARK_Timetable_Storage',
    postgraduate: 'ARK_Timetable_Storage_postgraduate',
};

const WEEK_PLAN_STORAGE_KEYS = {
    undergraduate: 'ARK_WeekTimetable_Storage',
    postgraduate: 'ARK_WeekTimetable_Storage_postgraduate',
};

const FILTER_STORAGE_KEYS = {
    undergraduate: 'ARK_Courses_filterOptions',
    postgraduate: 'ARK_Courses_filterOptions_postgraduate',
};

const PLAN_PERIOD_STORAGE_KEYS = {
    undergraduate: 'ARK_Timetable_Period',
    postgraduate: 'ARK_Timetable_Period_postgraduate',
};

export const isProgrammeLevel = level =>
    Object.values(PROGRAMME_LEVELS).includes(level);

export async function getCourseProgrammeLevel() {
    const storedLevel = await getLocalStorage(PROGRAMME_LEVEL_STORAGE_KEY);
    return isProgrammeLevel(storedLevel)
        ? storedLevel
        : DEFAULT_PROGRAMME_LEVEL;
}

export async function setCourseProgrammeLevel(level) {
    if (!isProgrammeLevel(level)) {
        throw new Error('Unknown course programme level');
    }
    return setLocalStorage(PROGRAMME_LEVEL_STORAGE_KEY, level);
}

const getHistoricalPeriodSuffix = period =>
    period?.isHistorical && Number.isInteger(period.year) && period.sem
        ? `_history_${period.year}_${period.sem}`
        : '';

export const getCoursePlanStorageKey = (level, period) =>
    (PLAN_STORAGE_KEYS[level] || PLAN_STORAGE_KEYS.undergraduate) +
    getHistoricalPeriodSuffix(period);

export const getCoursePlanBackupStorageKey = (level, period) =>
    `${getCoursePlanStorageKey(level, period)}_backup`;

export const getCourseWeekPlanStorageKey = (level, period) =>
    (WEEK_PLAN_STORAGE_KEYS[level] || WEEK_PLAN_STORAGE_KEYS.undergraduate) +
    getHistoricalPeriodSuffix(period);

export const getCourseFilterStorageKey = level =>
    FILTER_STORAGE_KEYS[level] || FILTER_STORAGE_KEYS.undergraduate;

export const getCoursePlanPeriodStorageKey = level =>
    PLAN_PERIOD_STORAGE_KEYS[level] || PLAN_PERIOD_STORAGE_KEYS.undergraduate;

/**
 * 當前學期的上一學期，用來在課表滾學期時封存現行排課。
 *
 * @param {{year?: number, sem?: string|number}} period 當前學期
 * @returns {{year: number, sem: string, isHistorical: true}|null}
 */
export const getPreviousCoursePeriod = period => {
    const year = Number(period?.year);
    const sem = String(period?.sem ?? '');
    if (!Number.isInteger(year) || !['1', '2'].includes(sem)) {
        return null;
    }
    if (sem === '2') {
        return {year, sem: '1', isHistorical: true};
    }
    return {year: year - 1, sem: '2', isHistorical: true};
};

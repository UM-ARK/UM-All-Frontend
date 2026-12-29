import axios from 'axios';

import { COURSE_OFFERINGS_API } from './pathMap';
import { getBundledCourseOfferings } from './checkCoursesKits';
import { PROGRAMME_LEVELS } from './courseProgramme';
import { getLocalStorage, setLocalStorageSilently } from './storageKits';

const FIRST_YEAR = 2018;
const STORAGE_KEY = 'ARK_CourseOfferings_v1';
const REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
const RETRY_INTERVAL_MS = 5 * 60 * 1000;
const PROGRAMME_KEYS = new Map([
    [PROGRAMME_LEVELS.undergraduate, 'UG'],
    [PROGRAMME_LEVELS.postgraduate, 'PG'],
]);
const preparedIndexes = new WeakMap();

let localIndexPromise;
let latestRecord;
let refreshPromise;
let requestedPeriodCount = 0;
let retryAfter = 0;

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function getRequiredPeriodCount(period) {
    const year = Number(period?.year);
    const sem = String(period?.sem);
    if (!Number.isInteger(year) || year < FIRST_YEAR || !['1', '2'].includes(sem)) {
        return null;
    }
    return (year - FIRST_YEAR) * 2 + Number(sem) - 1;
}

function readIndex(index) {
    if (
        index.schemaVersion !== 1 ||
        typeof index.updatedAt !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(index.updatedAt) ||
        !Array.isArray(index.periods) ||
        !isRecord(index.courses) ||
        !isRecord(index.aliases)
    ) {
        return null;
    }

    const periods = [];
    for (const [offset, id] of index.periods.entries()) {
        const year = FIRST_YEAR + Math.floor(offset / 2);
        const sem = String((offset % 2) + 1);
        if (id !== `${year}-${sem}`) {
            return null;
        }
        const academicYear = `${String(year).slice(-2)}/${String(year + 1).slice(-2)}`;
        periods.push({year, sem, academicYear, id, isHistorical: true});
    }

    for (const key of [...PROGRAMME_KEYS.values(), 'unclassified']) {
        if (!isRecord(index.courses[key])) {
            return null;
        }
        for (const offsets of Object.values(index.courses[key])) {
            if (!Array.isArray(offsets) || offsets.some((offset, i) =>
                !Number.isInteger(offset) || offset < 0 || offset >= periods.length ||
                (i > 0 && offset <= offsets[i - 1]),
            )) {
                return null;
            }
        }
    }

    const aliases = new Map();
    for (const [oldCode, newCode] of Object.entries(index.aliases)) {
        if (!oldCode || typeof newCode !== 'string' || !newCode) {
            return null;
        }
        if (!aliases.has(oldCode)) aliases.set(oldCode, []);
        if (!aliases.has(newCode)) aliases.set(newCode, []);
        aliases.get(oldCode).push(newCode);
        aliases.get(newCode).push(oldCode);
    }
    return {periods, aliases};
}

function prepareIndex(index) {
    if (!isRecord(index)) {
        return null;
    }
    if (!preparedIndexes.has(index)) {
        preparedIndexes.set(index, readIndex(index));
    }
    return preparedIndexes.get(index);
}

export { getBundledCourseOfferings };

// 同日補發的內置索引可能新增了歷史別名，避免被較早的快取蓋過。
const compareIndexes = (left, right) =>
    left.periods.length - right.periods.length || left.updatedAt.localeCompare(right.updatedAt) ||
    Object.keys(left.aliases).length - Object.keys(right.aliases).length;

async function loadLocalIndex() {
    const bundled = getBundledCourseOfferings();
    const stored = await getLocalStorage(STORAGE_KEY);
    if (prepareIndex(stored?.index) &&
        (!prepareIndex(bundled) || compareIndexes(stored.index, bundled) >= 0)) {
        latestRecord = stored;
    } else {
        latestRecord = {index: bundled};
    }
}

async function refreshIndex() {
    try {
        const {index, etag} = latestRecord;
        const response = await axios.get(COURSE_OFFERINGS_API, {
            headers: etag ? {'If-None-Match': etag} : undefined,
            timeout: 10000,
            validateStatus: status => status === 200 || status === 304,
        });
        if (response.status === 304 && etag) {
            latestRecord = {...latestRecord, lastCheckedAt: Date.now()};
        } else {
            if (response.status !== 200 || !prepareIndex(response.data) ||
                (prepareIndex(index) && compareIndexes(response.data, index) < 0)) {
                return;
            }
            latestRecord = {
                index: response.data,
                etag: response.headers?.etag || response.headers?.get?.('etag') || null,
                lastCheckedAt: Date.now(),
            };
        }
        await setLocalStorageSilently(STORAGE_KEY, latestRecord);
        return true;
    } catch {
        // 離線時沿用已有紀錄，等下次載入再試。
    }
}

function finishRefresh(succeeded) {
    const incomplete = (prepareIndex(latestRecord.index)?.periods.length ?? 0) < requestedPeriodCount;
    retryAfter = !succeeded || incomplete ? Date.now() + RETRY_INTERVAL_MS : 0;
    requestedPeriodCount = 0;
    refreshPromise = null;
}

// 舊快取沒有檢查時間，首次使用便更新。裝置時鐘回撥時也重新確認。
export function getCourseOfferingsRefreshDelay(missingPeriods = false) {
    const now = Date.now();
    const retryDelay = retryAfter - now;
    if (retryDelay > 0 && retryDelay <= RETRY_INTERVAL_MS) return retryDelay;
    if (missingPeriods) return 0;
    const elapsed = now - latestRecord?.lastCheckedAt;
    return Number.isFinite(elapsed) && elapsed >= 0 ? Math.max(0, REFRESH_INTERVAL_MS - elapsed) : 0;
}

export async function loadCourseOfferings(period, onLocal, force = false) {
    localIndexPromise ??= loadLocalIndex();
    await localIndexPromise;

    const requiredPeriodCount = getRequiredPeriodCount(period);
    const availablePeriodCount = prepareIndex(latestRecord.index)?.periods.length ?? 0;
    const missingPeriods = requiredPeriodCount > availablePeriodCount;
    if (requiredPeriodCount !== null && (force || getCourseOfferingsRefreshDelay(missingPeriods) === 0)) {
        // 磁碟可能比內置資料多幾個學期，先顯示已有紀錄，不等網絡。
        onLocal?.(latestRecord.index);
        requestedPeriodCount = Math.max(requestedPeriodCount, requiredPeriodCount);
        refreshPromise ??= refreshIndex().then(finishRefresh);
        await refreshPromise;
    }
    return latestRecord.index;
}

// 只按已匹配的學期判斷，不為課程面板預先建立學年表格。
export function getOfferingStatus(history, code, period) {
    const {complete, periods} = history;
    const count = periods.length;
    if (!count) {
        return {kind: complete === true && getRequiredPeriodCount(period) > 0 ? 'first' : 'unknown'};
    }

    const normalizedCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    // 同一課號出現次數相同時，沿用最近一次的舊課號。
    const counts = new Map();
    for (const {courseCode} of periods) {
        counts.set(courseCode, (counts.get(courseCode) || 0) + 1);
    }
    let alias;
    for (const [candidate, total] of counts) {
        if (candidate !== normalizedCode && total > (counts.get(alias) || 0)) alias = candidate;
    }
    if (alias && counts.get(alias) > (counts.get(normalizedCode) || 0)) return {kind: 'alias', alias};
    if (!complete) return {kind: 'partial', alias};
    const year = Number(period?.year);
    if (year - periods[0].year > 3) return {kind: 'returning', alias};
    if (count === 1 && year - periods[0].year <= 1) return {kind: 'recent'};

    // 與修讀計劃一樣，只用所選學年之前的三個完整學年推斷規律。
    const years = Math.min(3, year - FIRST_YEAR);
    const recent = periods.filter(item => item.year >= year - years && item.year < year);
    if (years >= 2 && recent.length === years * 2) return {kind: 'every', alias};
    if (recent.length >= 2 && recent.every(item => item.sem === recent[0].sem)) {
        return {kind: 'usual', sem: recent[0].sem, alias};
    }
    return {kind: 'other', alias};
}

// 只在展開紀錄時建立表格，未收錄的學期不能當作沒有開課。
export function getOfferingHistoryRows(index, period, history) {
    const required = getRequiredPeriodCount(period);
    if (!history || required === null || !required) return [];

    const covered = prepareIndex(index)?.periods.length ?? 0;
    const matches = new Map(history.periods.map(item => [item.id, item]));
    const rows = [];
    for (let year = Number(period.year); year >= FIRST_YEAR; year--) {
        const academicYear = `${String(year).slice(-2)}/${String(year + 1).slice(-2)}`;
        const cells = [1, 2].map(sem => {
            const offset = (year - FIRST_YEAR) * 2 + sem - 1;
            if (offset > required) return {state: 'future'};
            if (offset === required) return {state: 'selected'};
            if (offset >= covered) return {state: 'unknown'};
            const offering = matches.get(`${year}-${sem}`);
            return {state: offering ? 'offered' : 'empty', offering};
        });
        rows.push({year, academicYear, cells});
    }
    return rows;
}

export function getCourseCodeCandidates(index, programmeLevel, code) {
    const codes = new Set([code]);
    if (programmeLevel !== PROGRAMME_LEVELS.undergraduate) return codes;
    const aliases = prepareIndex(index)?.aliases;
    for (const candidate of codes) {
        for (const alias of aliases?.get(candidate) || []) {
            codes.add(alias);
        }
    }
    return codes;
}

export function getCourseOfferingHistory(index, programmeLevel, code, period) {
    const key = PROGRAMME_KEYS.get(programmeLevel);
    const requiredPeriodCount = getRequiredPeriodCount(period);
    const courseCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const prepared = prepareIndex(index);
    if (!prepared || !key || !courseCode || requiredPeriodCount === null) {
        return {complete: false, periods: []};
    }

    const offerings = index.courses[key];
    const matches = new Map();
    const codes = getCourseCodeCandidates(index, programmeLevel, courseCode);
    // 先查原課號，同一學期也有改名課號時優先保留原課號。
    for (const candidate of codes) {
        for (const offset of offerings[candidate] || []) {
            if (offset >= requiredPeriodCount) break;
            if (!matches.has(offset)) matches.set(offset, {courseCode: candidate});
        }
        // 不在現行課程目錄的舊課，只採用培養計劃中完全相同的課號。
        if (candidate === courseCode) {
            for (const offset of index.courses.unclassified[candidate] || []) {
                if (offset >= requiredPeriodCount) break;
                if (!matches.has(offset)) matches.set(offset, {courseCode: candidate, unclassified: true});
            }
        }
    }

    return {
        complete: prepared.periods.length >= requiredPeriodCount,
        periods: [...matches.keys()].sort((a, b) => b - a).map(offset => ({
            ...prepared.periods[offset],
            ...matches.get(offset),
        })),
    };
}

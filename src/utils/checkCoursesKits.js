import axios from 'axios';

import {
    getLocalStorage,
    getLocalStorageKeys,
    removeLocalStorageItems,
    setLocalStorage,
} from './storageKits';
import {
    COURSE_API_CF_WORKERS,
    UM_API_COURSE_CATALOG,
    UM_API_COURSES,
    UM_API_TOKEN,
} from './pathMap';
import { getLocalAppVersion } from './appUpdateKits';
import {
    getCoursePlanBackupStorageKey,
    getCoursePlanStorageKey,
    getCourseProgrammeLevel,
    getCourseWeekPlanStorageKey,
    PROGRAMME_LEVELS,
} from './courseProgramme';
import {
    adddropCatalog as bundledAdddropCatalog,
    postgraduateCatalog as bundledPostgraduateCatalog,
    preenrollCatalog as bundledPreenrollCatalog,
} from '../static/UMCourses/courseCatalogs';

export { getBundledCourseOfferings, getBundledUndergraduateCredits } from '../static/UMCourses/courseCatalogs';

export const COURSE_CATALOG_STORAGE_KEYS = {
    preenroll: 'ARK_CourseCatalog_v2_preEnroll',
    adddrop: 'ARK_CourseCatalog_v2_addDrop',
    metadata: 'ARK_CourseCatalog_v2_metadata',
};

export const POSTGRADUATE_CATALOG_STORAGE_KEYS = {
    catalog: 'ARK_CourseCatalog_v2_postgraduate',
    metadata: 'ARK_CourseCatalog_v2_postgraduate_metadata',
};

export const HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX =
    'ARK_CourseCatalog_history_v1';

const COURSE_CATALOG_MODES = ['preenroll', 'adddrop'];
export const COURSE_CATALOG_REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const POSTGRADUATE_CATALOG_RETRY_INTERVAL_MS = 5 * 60 * 1000;
const bundledCatalogs = {
    preenroll: bundledPreenrollCatalog,
    adddrop: bundledAdddropCatalog,
};
let refreshCourseCatalogsPromise = null;
let refreshPostgraduateCatalogPromise = null;
const historicalCourseCatalogPromises = new Map();
let courseCatalogUpdateVersion = 0;
const courseCatalogUpdateListeners = new Set();

const notifyCourseCatalogUpdated = catalogs => {
    courseCatalogUpdateVersion += 1;
    courseCatalogUpdateListeners.forEach(listener => {
        try {
            listener(courseCatalogUpdateVersion, catalogs);
        } catch {
            // 單一訂閱者失敗不得阻斷其餘通知或刷新主流程
        }
    });
};

/** 取得本會話課程目錄更新版本號（僅記憶體遞增，零 I/O） */
export const getCourseCatalogUpdateVersion = () => courseCatalogUpdateVersion;

/** 訂閱課程目錄更新完成事件，回傳取消訂閱函式 */
export const subscribeCourseCatalogUpdate = (listener, { includeCatalogs = false } = {}) => {
    if (typeof listener !== 'function') {
        return () => {};
    }
    // 選課頁直接接收剛寫入的目錄，其他訂閱者仍只收到版本號。
    const onUpdate = includeCatalogs ? listener : version => listener(version);
    courseCatalogUpdateListeners.add(onUpdate);
    return () => {
        courseCatalogUpdateListeners.delete(onUpdate);
    };
};

const OPEN_DATA_PAGE_SIZE = 100;
const OPEN_DATA_PAGE_BATCH_SIZE = 4;
const DAY_NAMES = {
    1: 'MON',
    2: 'TUE',
    3: 'WED',
    4: 'THU',
    5: 'FRI',
    6: 'SAT',
    7: 'SUN',
};
const COMPONENT_TYPES = {
    L: 'Lecture',
    LA: 'Lab',
    T: 'Tutorial',
};

const getAcademicYear = year =>
    `${String(year).slice(-2)}/${String(year + 1).slice(-2)}`;

const parseAcademicYearStart = academicYear => {
    const match = String(academicYear || '').match(/^(\d{2})\/(\d{2})$/);
    return match ? 2000 + Number(match[1]) : null;
};

export const getRecentCoursePeriods = currentCatalog => {
    const currentYear = parseAcademicYearStart(currentCatalog?.academicYear);
    const currentSem = Number(currentCatalog?.sem);
    if (!Number.isInteger(currentYear) || ![1, 2].includes(currentSem)) {
        return [];
    }

    const periods = [{
        id: 'current',
        year: currentYear,
        academicYear: currentCatalog.academicYear,
        sem: String(currentSem),
        isCurrent: true,
        isHistorical: false,
    }];

    if (currentSem === 2) {
        periods.push({
            id: `${currentYear}-1`,
            year: currentYear,
            academicYear: getAcademicYear(currentYear),
            sem: '1',
            isCurrent: false,
            isHistorical: true,
        });
    }

    [2, 1].forEach(sem => {
        const year = currentYear - 1;
        periods.push({
            id: `${year}-${sem}`,
            year,
            academicYear: getAcademicYear(year),
            sem: String(sem),
            isCurrent: false,
            isHistorical: true,
        });
    });

    return periods;
};

export const getHistoricalCourseCatalogStorageKey = (
    programmeLevel,
    year,
    sem,
) => `${HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX}_${programmeLevel}_${year}_${sem}`;

export async function pruneHistoricalCourseData(programmeLevel, currentCatalog) {
    const historicalPeriods = getRecentCoursePeriods(currentCatalog)
        .filter(period => period.isHistorical);
    if (historicalPeriods.length === 0) {
        return [];
    }

    const allowedStorageKeys = new Set();
    historicalPeriods.forEach(period => {
        allowedStorageKeys.add(getHistoricalCourseCatalogStorageKey(
            programmeLevel,
            period.year,
            period.sem,
        ));
        allowedStorageKeys.add(getCoursePlanStorageKey(programmeLevel, period));
        allowedStorageKeys.add(getCoursePlanBackupStorageKey(programmeLevel, period));
        allowedStorageKeys.add(getCourseWeekPlanStorageKey(programmeLevel, period));
    });

    const storageKeys = await getLocalStorageKeys();
    if (!Array.isArray(storageKeys)) {
        throw storageKeys;
    }
    const managedPrefixes = [
        `${HISTORICAL_COURSE_CATALOG_STORAGE_KEY_PREFIX}_${programmeLevel}_`,
        `${getCoursePlanStorageKey(programmeLevel)}_history_`,
        `${getCourseWeekPlanStorageKey(programmeLevel)}_history_`,
    ];
    const staleStorageKeys = storageKeys.filter(storageKey =>
        managedPrefixes.some(prefix => storageKey.startsWith(prefix)) &&
        !allowedStorageKeys.has(storageKey),
    );
    if (staleStorageKeys.length === 0) {
        return [];
    }

    const removeResult = await removeLocalStorageItems(staleStorageKeys);
    if (removeResult !== 'ok') {
        throw removeResult;
    }
    return staleStorageKeys;
}

export const isValidHistoricalCourseCatalog = (
    catalog,
    programmeLevel,
    year,
    sem,
) =>
    [1, 2].includes(catalog?.schemaVersion) &&
    catalog?.mode === 'historical' &&
    catalog?.programmeLevel === programmeLevel &&
    catalog?.year === year &&
    String(catalog?.sem) === String(sem) &&
    typeof catalog?.academicYear === 'string' &&
    typeof catalog?.updateTime === 'string' &&
    typeof catalog?.revision === 'string' &&
    Array.isArray(catalog?.Courses);

const getEmbeddedRows = payload => {
    if (Array.isArray(payload?._embedded)) {
        return payload._embedded;
    }
    if (payload?._embedded && typeof payload._embedded === 'object') {
        return Object.values(payload._embedded);
    }
    throw new Error('Invalid UM Open Data response');
};

async function fetchOpenDataPage(url, params) {
    if (!UM_API_TOKEN) {
        throw new Error('Missing UM Open Data API token');
    }
    const response = await axios.get(url, {
        params,
        headers: { Authorization: UM_API_TOKEN },
    });
    return response.data;
}

async function fetchAllOpenDataRows(url, params) {
    const firstPayload = await fetchOpenDataPage(url, {
        ...params,
        count: true,
        page: 1,
        pagesize: OPEN_DATA_PAGE_SIZE,
    });
    const firstRows = getEmbeddedRows(firstPayload);
    const totalPages = Number(firstPayload?._total_pages || 1);
    if (!Number.isInteger(totalPages) || totalPages < 1) {
        throw new Error('Invalid UM Open Data pagination');
    }

    const rows = [...firstRows];
    for (let page = 2; page <= totalPages; page += OPEN_DATA_PAGE_BATCH_SIZE) {
        const pages = Array.from(
            { length: Math.min(OPEN_DATA_PAGE_BATCH_SIZE, totalPages - page + 1) },
            (_, index) => page + index,
        );
        const payloads = await Promise.all(
            pages.map(nextPage => fetchOpenDataPage(url, {
                ...params,
                page: nextPage,
                pagesize: OPEN_DATA_PAGE_SIZE,
            })),
        );
        payloads.forEach(payload => rows.push(...getEmbeddedRows(payload)));
    }
    return rows;
}

const formatHistoricalTime = value => {
    const text = String(value || '').trim();
    return /^\d{2}:\d{2}:\d{2}$/.test(text) ? text.slice(0, 5) : text;
};

const formatHistoricalDay = value =>
    DAY_NAMES[Number(value)] || String(value || '');

const formatHistoricalComponent = value => {
    const text = String(value || '').trim();
    return COMPONENT_TYPES[text.toUpperCase()] || text;
};

const formatHistoricalInstructors = instructors =>
    (Array.isArray(instructors) ? instructors : [])
        .map(instructor => String(instructor?.name || '').trim())
        .filter(Boolean)
        .join('; ');

const formatHistoricalClassFor = value =>
    String(value || '').replace(/<br\s*\/?>(\r?\n)?/gi, '\n').trim();

const formatCreditUnits = value =>
    value === null || value === undefined ? '' : String(value).trim();

const getHistoricalOfferingProgLevel = programmeLevel =>
    programmeLevel === PROGRAMME_LEVELS.postgraduate ? 'PG' : 'UG';

export const buildHistoricalCourseCatalog = ({
    catalogRows,
    courseRows,
    programmeLevel,
    year,
    sem,
    cachedAt = new Date().toISOString(),
}) => {
    const catalogByCode = new Map(
        (catalogRows || [])
            .filter(row => row?.courseCode)
            .map(row => [String(row.courseCode).trim(), row]),
    );
    const Courses = [];
    let matchedCourseCount = 0;

    (courseRows || []).forEach(course => {
        const courseCode = String(course?.courseCode || '').trim();
        const catalog = catalogByCode.get(courseCode);
        if (!courseCode || !catalog) {
            return;
        }
        matchedCourseCount += 1;
        const sections = Array.isArray(course.sections) && course.sections.length > 0
            ? course.sections
            : [{}];

        sections.forEach(section => {
            const schedules = Array.isArray(section?.schedules) && section.schedules.length > 0
                ? section.schedules
                : [{}];
            schedules.forEach(schedule => {
                Courses.push({
                    'Offering Unit': String(catalog.offeringUnit || ''),
                    'Offering Department': String(catalog.offeringDept || ''),
                    'Course Code': courseCode,
                    'Course Title': String(course.courseTitleEng || catalog.courseTitle || ''),
                    'Credit Units': formatCreditUnits(catalog.credits),
                    'Section': String(section?.sectionCode || ''),
                    'Course Type': catalog.courseType === 'GE' ? 'GE Course' : '',
                    'Medium of Instruction': String(catalog.mediumOfInstruction || ''),
                    'Notes for Course Enrolment': '',
                    'Teacher Information': formatHistoricalInstructors(section?.instructors),
                    'Lecture / Lab': formatHistoricalComponent(schedule?.componentType),
                    'Lab Information': '',
                    'Day': formatHistoricalDay(schedule?.day),
                    'Time From': formatHistoricalTime(schedule?.timeFrom),
                    'Time To': formatHistoricalTime(schedule?.timeTo),
                    'Classroom': String(schedule?.room1 || ''),
                    '"Class For / Class Not For" Information': formatHistoricalClassFor(section?.classForDetails),
                    'Course Title Chi': String(course.courseTitleChi || ''),
                });
            });
        });
    });

    if (matchedCourseCount === 0) {
        throw new Error('No matching courses in the selected semester');
    }

    Courses.sort((left, right) => [
        left['Course Code'],
        left.Section,
        left.Day,
        left['Time From'],
        left['Lecture / Lab'],
        left.Classroom,
    ].join('\u0000').localeCompare([
        right['Course Code'],
        right.Section,
        right.Day,
        right['Time From'],
        right['Lecture / Lab'],
        right.Classroom,
    ].join('\u0000')));

    return {
        schemaVersion: 2,
        mode: 'historical',
        programmeLevel,
        year,
        academicYear: getAcademicYear(year),
        sem: String(sem),
        updateTime: cachedAt.slice(0, 10),
        cachedAt,
        revision: `historical-${programmeLevel}-${year}-${sem}-${matchedCourseCount}-${Courses.length}`,
        Courses,
    };
};

// 現行目錄已移除的課號仍可能有歷年班別。僅供點進該課時查閱，不寫入分級課表快取。
export async function getUnclassifiedCourseReference({ courseCode, programmeLevel, year, sem }) {
    const courseRows = await fetchAllOpenDataRows(UM_API_COURSES, { year, sem: Number(sem) });
    const catalog = buildHistoricalCourseCatalog({
        catalogRows: [{ courseCode }],
        courseRows,
        programmeLevel,
        year,
        sem,
    });
    return { catalog };
}

async function requestHistoricalCourseCatalog(programmeLevel, year, sem) {
    const [catalogRows, courseRows] = await Promise.all([
        fetchAllOpenDataRows(UM_API_COURSE_CATALOG, {
            offering_prog_level: getHistoricalOfferingProgLevel(programmeLevel),
        }),
        fetchAllOpenDataRows(UM_API_COURSES, { year, sem: Number(sem) }),
    ]);
    return buildHistoricalCourseCatalog({
        catalogRows,
        courseRows,
        programmeLevel,
        year,
        sem: String(sem),
    });
}

async function upgradeHistoricalCourseCatalog(cachedCatalog, programmeLevel, storageKey) {
    try {
        const catalogRows = await fetchAllOpenDataRows(UM_API_COURSE_CATALOG, {
            offering_prog_level: getHistoricalOfferingProgLevel(programmeLevel),
        });
        const creditsByCode = new Map(
            (catalogRows || [])
                .filter(row => row?.courseCode)
                .map(row => [
                    String(row.courseCode).trim(),
                    formatCreditUnits(row.credits),
                ]),
        );
        const Courses = cachedCatalog.Courses.map(row => {
            const courseCode = String(row?.['Course Code'] || '').trim();
            return {
                ...row,
                'Credit Units': creditsByCode.has(courseCode)
                    ? creditsByCode.get(courseCode)
                    : formatCreditUnits(row?.['Credit Units']),
            };
        });
        // 目錄暫時缺失時保留舊版，下次讀取再補學分。
        if (!Courses.some(row => row['Credit Units'] !== '')) {
            return { catalog: cachedCatalog, source: 'cache' };
        }
        const upgradedCatalog = {
            ...cachedCatalog,
            schemaVersion: 2,
            Courses,
        };
        const saveResult = await setLocalStorage(storageKey, upgradedCatalog);
        if (saveResult !== 'ok') {
            return { catalog: cachedCatalog, source: 'cache' };
        }
        return { catalog: upgradedCatalog, source: 'cache' };
    } catch {
        return { catalog: cachedCatalog, source: 'cache' };
    }
}

/**
 * 讀取歷史學期課表。舊版只補學分，已有學分欄位的版本直接使用本機緩存。
 */
export async function getHistoricalCourseCatalog({ programmeLevel, year, sem }) {
    const storageKey = getHistoricalCourseCatalogStorageKey(
        programmeLevel,
        year,
        sem,
    );
    if (!historicalCourseCatalogPromises.has(storageKey)) {
        historicalCourseCatalogPromises.set(storageKey, (async () => {
            const cachedCatalog = await getLocalStorage(storageKey);
            if (isValidHistoricalCourseCatalog(cachedCatalog, programmeLevel, year, sem)) {
                if (cachedCatalog.schemaVersion === 1) {
                    return upgradeHistoricalCourseCatalog(cachedCatalog, programmeLevel, storageKey);
                }
                return { catalog: cachedCatalog, source: 'cache' };
            }

            const catalog = await requestHistoricalCourseCatalog(
                programmeLevel,
                year,
                sem,
            );
            const saveResult = await setLocalStorage(storageKey, catalog);
            if (saveResult !== 'ok') {
                throw saveResult;
            }
            return { catalog, source: 'network' };
        })());
    }

    const pending = historicalCourseCatalogPromises.get(storageKey);
    try {
        return await pending;
    } finally {
        if (historicalCourseCatalogPromises.get(storageKey) === pending) {
            historicalCourseCatalogPromises.delete(storageKey);
        }
    }
}

/**
 * 驗證 v2 catalog 契約，避免把只有 Courses 的 v1 payload 寫入新緩存。
 *
 * @param {Object} catalog 待驗證的 catalog
 * @param {'preenroll'|'adddrop'|'postgraduate'} mode 預期模式
 * @returns {boolean} 是否符合 v2 catalog 契約
 */
export function isValidCourseCatalog(catalog, mode) {
    return (
        catalog?.schemaVersion === 2 &&
        catalog?.mode === mode &&
        typeof catalog?.updateTime === 'string' &&
        typeof catalog?.academicYear === 'string' &&
        ['string', 'number'].includes(typeof catalog?.sem) &&
        typeof catalog?.revision === 'string' &&
        catalog.revision.length > 0 &&
        Array.isArray(catalog?.Courses)
    );
}

const getCatalogMetadata = catalog => ({
    revision: catalog.revision,
    updateTime: catalog.updateTime,
    academicYear: catalog.academicYear,
    sem: catalog.sem,
});

// 舊版資料可能沿用同一天的 revision，換學期仍須通知三個選課分頁。
const catalogChanged = (before, after) =>
    before.revision !== after.revision ||
    before.academicYear !== after.academicYear ||
    String(before.sem) !== String(after.sem);

/**
 * 判斷打包 catalog 是否比緩存更新。
 * 先比對 updateTime（YYYY-MM-DD），同日換學期才以學年和學期決定。
 *
 * @param {Object} bundled 隨 APP 打包的 catalog
 * @param {Object} cache 本地緩存 catalog
 * @returns {boolean} bundled 是否嚴格新於 cache
 */
export function isBundledCatalogNewer(bundled, cache) {
    if (
        typeof bundled?.updateTime !== 'string' ||
        typeof cache?.updateTime !== 'string'
    ) {
        return false;
    }
    if (bundled.updateTime !== cache.updateTime) {
        return bundled.updateTime > cache.updateTime;
    }
    return isEarlierSemester(cache, bundled);
}

function isEarlierSemester(candidate, current) {
    const next = getRecentCoursePeriods(candidate)[0];
    const previous = getRecentCoursePeriods(current)[0];
    if (!next || !previous) return false;
    return next.year < previous.year ||
        (next.year === previous.year && Number(next.sem) < Number(previous.sem));
}

/**
 * 在合法緩存與打包 catalog 之間擇優；APP 升版種子較新時抬升為 bundled。
 *
 * @param {'preenroll'|'adddrop'} mode catalog 模式
 * @param {Object|undefined} cache 本地緩存
 * @returns {{catalog: Object, promoted: boolean}}
 */
function pickCatalogAgainstBundled(mode, cache) {
    const bundled = bundledCatalogs[mode];
    if (!isValidCourseCatalog(cache, mode)) {
        return {catalog: bundled, promoted: false};
    }
    if (isBundledCatalogNewer(bundled, cache)) {
        return {catalog: bundled, promoted: true};
    }
    return {catalog: cache, promoted: false};
}

const getResponseETag = response =>
    response?.headers?.etag || response?.headers?.get?.('etag') || null;

const getRequestHeaders = etag => {
    const headers = {
        'X-UMall-Course-Schema': '2',
    };
    const appVersion = getLocalAppVersion();
    if (appVersion) {
        headers['X-UMall-App-Version'] = appVersion;
    }
    if (etag) {
        headers['If-None-Match'] = etag;
    }
    return headers;
};

const buildLegacyFallbackCatalog = (mode, payload, currentCatalog) => ({
    schemaVersion: 2,
    mode,
    updateTime: payload?.updateTime || currentCatalog.updateTime,
    academicYear: payload?.academicYear || currentCatalog.academicYear,
    sem: payload?.sem || currentCatalog.sem,
    revision: `legacy-${mode}-${payload?.updateTime || currentCatalog.updateTime}`,
    Courses: payload.Courses,
});

async function requestCourseCatalog(mode, currentCatalog, metadata) {
    const cachedETag = metadata?.[mode]?.revision === currentCatalog.revision
        ? metadata[mode].etag
        : null;
    try {
        let response = await axios.get(
            `${COURSE_API_CF_WORKERS}/v2/catalog/${mode}`,
            {
                headers: getRequestHeaders(cachedETag),
                validateStatus: status => status === 200 || status === 304,
            },
        );
        if (response.status === 304 && !cachedETag) {
            response = await axios.get(
                `${COURSE_API_CF_WORKERS}/v2/catalog/${mode}`,
                {
                    headers: getRequestHeaders(),
                    validateStatus: status => status === 200,
                },
            );
        }
        if (response.status === 304) {
            return {
                succeeded: true,
                notModified: true,
                catalog: currentCatalog,
                metadata: {
                    ...getCatalogMetadata(currentCatalog),
                    ...metadata?.[mode],
                },
            };
        }
        if (!isValidCourseCatalog(response.data, mode)) {
            throw new Error('Invalid v2 course catalog');
        }
        return {
            succeeded: true,
            catalog: response.data,
            metadata: {
                ...getCatalogMetadata(response.data),
                etag: getResponseETag(response),
            },
        };
    } catch (error) {
        try {
            const legacyPath = mode === 'adddrop' ? '/timetable' : '/adddrop';
            const response = await axios.get(COURSE_API_CF_WORKERS + legacyPath);
            if (response?.status !== 200 || !Array.isArray(response.data?.Courses)) {
                throw error;
            }
            const catalog = buildLegacyFallbackCatalog(
                mode,
                response.data,
                currentCatalog,
            );
            return {
                succeeded: true,
                catalog,
                metadata: getCatalogMetadata(catalog),
            };
        } catch {
            return {
                succeeded: false,
                catalog: currentCatalog,
                metadata: {
                    ...getCatalogMetadata(currentCatalog),
                    ...metadata?.[mode],
                },
            };
        }
    }
}

/**
 * 讀取 v2 catalog 緩存；缺少或不合法時使用隨 APP 打包的 catalog。
 * 若打包種子比合法緩存更新（例如升版），抬升為 bundled 並寫回 storage、清除舊 ETag。
 * 雲端較新的緩存（updateTime 更大）維持優先，後續 refresh 仍以雲端為準。
 */
export async function getCourseCatalogs() {
    const [preenrollCache, adddropCache, metadata] = await Promise.all([
        getLocalStorage(COURSE_CATALOG_STORAGE_KEYS.preenroll),
        getLocalStorage(COURSE_CATALOG_STORAGE_KEYS.adddrop),
        getLocalStorage(COURSE_CATALOG_STORAGE_KEYS.metadata),
    ]);

    const baseMetadata = metadata?.schemaVersion === 2
        ? metadata
        : {schemaVersion: 2};
    const preenrollPick = pickCatalogAgainstBundled('preenroll', preenrollCache);
    const adddropPick = pickCatalogAgainstBundled('adddrop', adddropCache);

    let nextMetadata = baseMetadata;
    if (preenrollPick.promoted || adddropPick.promoted) {
        // 抬升後對齊 revision，並去掉 etag，避免之後用舊 ETag 誤判 304
        nextMetadata = {
            ...baseMetadata,
            schemaVersion: 2,
            preenroll: preenrollPick.promoted
                ? getCatalogMetadata(preenrollPick.catalog)
                : baseMetadata.preenroll,
            adddrop: adddropPick.promoted
                ? getCatalogMetadata(adddropPick.catalog)
                : baseMetadata.adddrop,
        };
        const persistTasks = [];
        if (preenrollPick.promoted) {
            persistTasks.push(
                setLocalStorage(
                    COURSE_CATALOG_STORAGE_KEYS.preenroll,
                    preenrollPick.catalog,
                ),
            );
        }
        if (adddropPick.promoted) {
            persistTasks.push(
                setLocalStorage(
                    COURSE_CATALOG_STORAGE_KEYS.adddrop,
                    adddropPick.catalog,
                ),
            );
        }
        persistTasks.push(
            setLocalStorage(
                COURSE_CATALOG_STORAGE_KEYS.metadata,
                nextMetadata,
            ),
        );
        // 寫入失敗仍回傳抬升結果，至少本次會話顯示新種子
        const saveResults = await Promise.all(persistTasks);
        if (saveResults.every(result => result === 'ok')) {
            notifyCourseCatalogUpdated({
                preenrollCatalog: preenrollPick.catalog,
                adddropCatalog: adddropPick.catalog,
            });
        }
    }

    return {
        preenrollCatalog: preenrollPick.catalog,
        adddropCatalog: adddropPick.catalog,
        metadata: nextMetadata,
    };
}

/**
 * 對兩份 catalog 發 conditional request，先寫 catalog，最後才更新 metadata。
 */
export async function refreshCourseCatalogs({ force = false, readCurrent = getCourseCatalogs } = {}) {
    if (refreshCourseCatalogsPromise) {
        return refreshCourseCatalogsPromise;
    }

    refreshCourseCatalogsPromise = (async () => {
        const current = await readCurrent();
        const lastCheckedAt = Date.parse(current.metadata?.lastCheckedAt);
        const hasConsistentCatalogs = COURSE_CATALOG_MODES.every(mode => {
            const catalog = mode === 'preenroll'
                ? current.preenrollCatalog
                : current.adddropCatalog;
            return current.metadata?.[mode]?.revision === catalog.revision;
        });
        if (
            !force &&
            hasConsistentCatalogs &&
            Number.isFinite(lastCheckedAt) &&
            Date.now() - lastCheckedAt < COURSE_CATALOG_REFRESH_INTERVAL_MS
        ) {
            return current;
        }
        const results = await Promise.all(
            COURSE_CATALOG_MODES.map(mode =>
                requestCourseCatalog(
                    mode,
                    mode === 'preenroll'
                        ? current.preenrollCatalog
                        : current.adddropCatalog,
                    current.metadata,
                ),
            ),
        );
        // 升版後 CDN 可能仍回傳上一學期的課表，不能把已切換的排課倒退。
        const [preenrollResult, adddropResult] = results;
        if (isEarlierSemester(adddropResult.catalog, current.adddropCatalog)) {
            adddropResult.succeeded = false;
            adddropResult.catalog = current.adddropCatalog;
        }

        if (!preenrollResult.succeeded && !adddropResult.succeeded) {
            return current;
        }

        if (preenrollResult.succeeded && !preenrollResult.notModified) {
            const preenrollSaveResult = await setLocalStorage(
                COURSE_CATALOG_STORAGE_KEYS.preenroll,
                preenrollResult.catalog,
            );
            if (preenrollSaveResult !== 'ok') {
                throw preenrollSaveResult;
            }
        }
        if (adddropResult.succeeded && !adddropResult.notModified) {
            const adddropSaveResult = await setLocalStorage(
                COURSE_CATALOG_STORAGE_KEYS.adddrop,
                adddropResult.catalog,
            );
            if (adddropSaveResult !== 'ok') {
                throw adddropSaveResult;
            }
        }

        const nextMetadata = {
            schemaVersion: 2,
            lastCheckedAt: preenrollResult.succeeded && adddropResult.succeeded
                ? new Date().toISOString()
                : current.metadata?.lastCheckedAt,
            preenroll: preenrollResult.succeeded
                ? preenrollResult.metadata
                : current.metadata?.preenroll,
            adddrop: adddropResult.succeeded
                ? adddropResult.metadata
                : current.metadata?.adddrop,
        };
        const metadataSaveResult = await setLocalStorage(
            COURSE_CATALOG_STORAGE_KEYS.metadata,
            nextMetadata,
        );
        if (metadataSaveResult !== 'ok') {
            throw metadataSaveResult;
        }

        if (
            catalogChanged(current.preenrollCatalog, preenrollResult.catalog) ||
            catalogChanged(current.adddropCatalog, adddropResult.catalog)
        ) {
            notifyCourseCatalogUpdated({
                preenrollCatalog: preenrollResult.catalog,
                adddropCatalog: adddropResult.catalog,
            });
        }

        return {
            preenrollCatalog: preenrollResult.catalog,
            adddropCatalog: adddropResult.catalog,
            metadata: nextMetadata,
            checkSucceeded: preenrollResult.succeeded && adddropResult.succeeded,
        };
    })();

    try {
        return await refreshCourseCatalogsPromise;
    } finally {
        refreshCourseCatalogsPromise = null;
    }
}

/**
 * 按模式讀取單一 v2 catalog，不觸發網絡請求。
 */
export async function getCourseCatalog(mode) {
    if (!COURSE_CATALOG_MODES.includes(mode)) {
        throw new Error('Unknown course catalog mode');
    }
    const catalogs = await getCourseCatalogs();
    return mode === 'preenroll'
        ? catalogs.preenrollCatalog
        : catalogs.adddropCatalog;
}

/**
 * 讀取研究生 catalog 緩存；只在研究生模式被選取時由頁面呼叫。
 */
export async function getPostgraduateCatalog() {
    const [cache, storedMetadata] = await Promise.all([
        getLocalStorage(POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog),
        getLocalStorage(POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata),
    ]);
    const metadata = storedMetadata?.schemaVersion === 2
        ? storedMetadata
        : {schemaVersion: 2};
    const hasValidCache = isValidCourseCatalog(cache, 'postgraduate');
    const shouldPromote = hasValidCache &&
        isBundledCatalogNewer(bundledPostgraduateCatalog, cache);
    const catalog = !hasValidCache || shouldPromote
        ? bundledPostgraduateCatalog
        : cache;

    if (!shouldPromote) {
        return {catalog, metadata};
    }

    const nextMetadata = {
        schemaVersion: 2,
        postgraduate: getCatalogMetadata(catalog),
    };
    const catalogSaveResult = await setLocalStorage(
        POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog,
        catalog,
    );
    if (catalogSaveResult !== 'ok') {
        throw catalogSaveResult;
    }
    const metadataSaveResult = await setLocalStorage(
        POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata,
        nextMetadata,
    );
    if (metadataSaveResult !== 'ok') {
        throw metadataSaveResult;
    }

    notifyCourseCatalogUpdated({ postgraduateCatalog: catalog });

    return {catalog, metadata: nextMetadata};
}

async function requestPostgraduateCatalog(currentCatalog, metadata) {
    const cachedETag =
        metadata?.postgraduate?.revision === currentCatalog.revision
            ? metadata.postgraduate.etag
            : null;

    try {
        let response = await axios.get(
            `${COURSE_API_CF_WORKERS}/v2/catalog/postgraduate`,
            {
                headers: getRequestHeaders(cachedETag),
                validateStatus: status => status === 200 || status === 304,
            },
        );
        if (response.status === 304 && !cachedETag) {
            response = await axios.get(
                `${COURSE_API_CF_WORKERS}/v2/catalog/postgraduate`,
                {
                    headers: getRequestHeaders(),
                    validateStatus: status => status === 200,
                },
            );
        }
        if (response.status === 304) {
            return {
                succeeded: true,
                notModified: true,
                catalog: currentCatalog,
                metadata: {
                    ...getCatalogMetadata(currentCatalog),
                    ...metadata?.postgraduate,
                },
            };
        }
        if (!isValidCourseCatalog(response.data, 'postgraduate')) {
            throw new Error('Invalid postgraduate course catalog');
        }
        return {
            succeeded: true,
            catalog: response.data,
            metadata: {
                ...getCatalogMetadata(response.data),
                etag: getResponseETag(response),
            },
        };
    } catch {
        return {
            succeeded: false,
            catalog: currentCatalog,
            metadata: {
                ...getCatalogMetadata(currentCatalog),
                ...metadata?.postgraduate,
            },
        };
    }
}

/**
 * 按需刷新研究生 catalog。失敗時保留現有資料，亦不推進 lastCheckedAt。
 */
export async function refreshPostgraduateCatalog({ force = false, readCurrent = getPostgraduateCatalog } = {}) {
    if (refreshPostgraduateCatalogPromise) {
        return refreshPostgraduateCatalogPromise;
    }

    refreshPostgraduateCatalogPromise = (async () => {
        const current = await readCurrent();
        const lastCheckedAt = Date.parse(current.metadata?.lastCheckedAt);
        const lastAttemptAt = Date.parse(current.metadata?.lastAttemptAt);
        const isConsistent =
            current.metadata?.postgraduate?.revision ===
            current.catalog.revision;
        if (
            !force &&
            isConsistent &&
            Number.isFinite(lastCheckedAt) &&
            Date.now() - lastCheckedAt < COURSE_CATALOG_REFRESH_INTERVAL_MS
        ) {
            return current;
        }
        if (
            !force &&
            Number.isFinite(lastAttemptAt) &&
            Date.now() - lastAttemptAt < POSTGRADUATE_CATALOG_RETRY_INTERVAL_MS
        ) {
            return current;
        }

        const result = await requestPostgraduateCatalog(
            current.catalog,
            current.metadata,
        );
        if (isEarlierSemester(result.catalog, current.catalog)) {
            result.succeeded = false;
            result.catalog = current.catalog;
            result.metadata = current.metadata?.postgraduate ?? getCatalogMetadata(current.catalog);
        }
        const attemptedAt = new Date().toISOString();

        if (result.succeeded && !result.notModified) {
            const catalogSaveResult = await setLocalStorage(
                POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog,
                result.catalog,
            );
            if (catalogSaveResult !== 'ok') {
                throw catalogSaveResult;
            }
        }

        const nextMetadata = result.succeeded
            ? {
                ...current.metadata,
                schemaVersion: 2,
                lastAttemptAt: attemptedAt,
                lastCheckedAt: attemptedAt,
                postgraduate: result.metadata,
            }
            : {
                schemaVersion: 2,
                lastAttemptAt: attemptedAt,
                postgraduate: result.metadata,
            };
        const metadataSaveResult = await setLocalStorage(
            POSTGRADUATE_CATALOG_STORAGE_KEYS.metadata,
            nextMetadata,
        );
        if (metadataSaveResult !== 'ok') {
            throw metadataSaveResult;
        }

        if (
            result.succeeded &&
            catalogChanged(current.catalog, result.catalog)
        ) {
            notifyCourseCatalogUpdated({ postgraduateCatalog: result.catalog });
        }

        return {
            catalog: result.catalog,
            metadata: nextMetadata,
            checkSucceeded: result.succeeded,
        };
    })();

    try {
        return await refreshPostgraduateCatalogPromise;
    } finally {
        refreshPostgraduateCatalogPromise = null;
    }
}

// 每個選課頁及學位各自持有，初始化與首次聚焦共用本機讀取。
// 只重用已確認版本的目錄。過期、其他入口更新或寫入失敗後重新讀取。
export function createCourseCatalogSession(programmeLevel) {
    const postgraduate = programmeLevel === PROGRAMME_LEVELS.postgraduate;
    const read = postgraduate ? getPostgraduateCatalog : getCourseCatalogs;
    const refresh = postgraduate ? refreshPostgraduateCatalog : refreshCourseCatalogs;
    let pending;
    let snapshot;
    let version;

    const remember = result => {
        const { metadata, catalog, preenrollCatalog, adddropCatalog } = result;
        const consistent = postgraduate
            ? metadata.postgraduate?.revision === catalog.revision
            : metadata.preenroll?.revision === preenrollCatalog.revision &&
                metadata.adddrop?.revision === adddropCatalog.revision;
        snapshot = consistent
            ? postgraduate ? { catalog, metadata } : { preenrollCatalog, adddropCatalog, metadata }
            : null;
        version = courseCatalogUpdateVersion;
    };
    const readCurrent = async () => {
        if (snapshot && version === courseCatalogUpdateVersion &&
            Date.now() - Date.parse(snapshot.metadata.lastCheckedAt) < COURSE_CATALOG_REFRESH_INTERVAL_MS) {
            return snapshot;
        }
        if (!pending) {
            const started = courseCatalogUpdateVersion;
            pending = read().then(result => {
                if (started === courseCatalogUpdateVersion) remember(result);
                return result;
            }).finally(() => { pending = null; });
        }
        return pending;
    };
    return {
        read: readCurrent,
        async refresh({ force = false } = {}) {
            try {
                const result = await refresh({ force, readCurrent });
                remember(result);
                return result;
            } catch (error) {
                snapshot = null;
                throw error;
            }
        },
    };
}

/**
 * 依目前儲存的學位模式刷新對應課程目錄，避免啟動時下載非當前學位目錄。
 */
export async function refreshActiveCourseCatalogs({ force = false } = {}) {
    const programmeLevel = await getCourseProgrammeLevel();
    return programmeLevel === PROGRAMME_LEVELS.postgraduate
        ? refreshPostgraduateCatalog({ force })
        : refreshCourseCatalogs({ force });
}

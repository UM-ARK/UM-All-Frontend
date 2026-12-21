import {
    getCourseCatalogs,
    getCourseCatalogUpdateVersion,
    getPostgraduateCatalog,
} from '../checkCoursesKits';
import {
    getCoursePlanStorageKey,
    PROGRAMME_LEVELS,
} from '../courseProgramme';
import { getLocalStorage } from '../storageKits';
import { getCourseDisplayTitle } from '../../pages/TabbarPages/course/pages/what2Reg/utils/courseTitle';
import { stripHtml } from './harborApi';

/** 單篇帖子最多展示的關聯課程數量，避免過長清單影響閱讀 */
export const MAX_MENTIONED_COURSES = 6;

/**
 * 匹配澳大課號與可選班別：
 * - 標準 4 字母 + 4 數字（如 GELH1000、GEST1004）
 * - 預選特殊後綴課號（如 TLL1002C、TLL2003P）
 * - 班別後綴：
 *   1) 連字號：GEST1004-01、GELH1000-009、GEST1004 - 001
 *   2) 顯式 sec / section / 班：GELH1000 sec 9、GELH1000 Section 009、GELH1000 009班
 *   3) 空白 + 三位數（不緊接常見量詞）：GELH1000 009
 */
const COURSE_MENTION_PATTERN =
    /(^|[^A-Za-z0-9])([A-Za-z]{4}\d{4}|[A-Za-z]{3}\d{4}[A-Za-z])(?![A-Za-z0-9])(?:\s*(?:[-–—]\s*(\d{1,3})(?![A-Za-z0-9])|\s+(?:sec(?:tion)?\.?\s*(\d{1,3})|(\d{1,3})\s*班|(\d{3})(?![0-9A-Za-z月號日年分個名位人學]))))?/gi;

const URL_PATTERN = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi;
const ARK_COURSE_URL_PATTERN = /\/course\/([A-Za-z]{4}\d{4}|[A-Za-z]{3}\d{4}[A-Za-z])(?=$|[/?#.,;)])/i;
const QUOTE_BLOCK_PATTERN =
    /<aside\b[^>]*\bclass=(?:"[^"]*\bquote\b[^"]*"|'[^']*\bquote\b[^']*')[^>]*>[\s\S]*?<\/aside>|<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/gi;

let cachedIndex = null;
let cachedCatalogVersion = -1;
let loadingIndexPromise = null;
let loadingCatalogVersion = -1;

const normalizeSection = rawSection => {
    const text = String(rawSection || '').trim();
    if (!/^\d{1,3}$/.test(text)) {
        return null;
    }
    const numericValue = Number(text);
    if (!Number.isInteger(numericValue) || numericValue <= 0) {
        return null;
    }
    return text.padStart(3, '0');
};

const sanitizeTextForCourseScan = text => {
    if (typeof text !== 'string' || !text.trim()) {
        return '';
    }
    // 保留 /course/CODE 深鏈接裡的課號，避免其他 URL 內的隨機字串造成噪音
    return text.replace(URL_PATTERN, matchedUrl => {
        const courseMatch = matchedUrl.match(ARK_COURSE_URL_PATTERN);
        return courseMatch ? ` ${courseMatch[1]} ` : ' ';
    });
};

const stripQuotedHtml = html => {
    if (typeof html !== 'string' || !html) {
        return '';
    }
    return html.replace(QUOTE_BLOCK_PATTERN, ' ');
};

const collectCandidatesFromText = (text, candidateMap) => {
    const cleaned = sanitizeTextForCourseScan(text);
    if (!cleaned) {
        return;
    }

    COURSE_MENTION_PATTERN.lastIndex = 0;
    let match = COURSE_MENTION_PATTERN.exec(cleaned);
    while (match) {
        const courseCode = String(match[2] || '').toUpperCase();
        const sectionRaw = match[3] || match[4] || match[5] || match[6] || '';
        const section = normalizeSection(sectionRaw);

        if (courseCode) {
            const existing = candidateMap.get(courseCode);
            if (!existing) {
                candidateMap.set(courseCode, {
                    courseCode,
                    section,
                });
            } else if (!existing.section && section) {
                existing.section = section;
            }
        }

        match = COURSE_MENTION_PATTERN.exec(cleaned);
    }
};

const getTagText = tag => {
    if (typeof tag === 'string') {
        return tag;
    }
    if (tag && typeof tag === 'object') {
        return tag.name || tag.slug || '';
    }
    return '';
};

/**
 * 純文字正則預篩：從 1 樓標題、正文與標籤提取候選課號與可選班別。
 * 90% 非課程帖子會在此處直接回傳空陣列，完全不觸碰課程目錄儲存。
 *
 * @param {object} params
 * @param {string} [params.title]
 * @param {string} [params.cooked]
 * @param {Array<string|object>} [params.tags]
 * @returns {Array<{ courseCode: string, section: string|null }>}
 */
export const extractCourseMentionCandidates = ({
    title = '',
    cooked = '',
    tags = [],
} = {}) => {
    const candidateMap = new Map();

    // 標題優先，其次 1 樓正文（去除引用區塊），最後 Discourse 標籤
    collectCandidatesFromText(title, candidateMap);
    if (typeof cooked === 'string' && cooked.length > 0) {
        const bodyText = stripHtml(stripQuotedHtml(cooked));
        collectCandidatesFromText(bodyText, candidateMap);
    }
    if (Array.isArray(tags) && tags.length > 0) {
        tags.forEach(tag => {
            collectCandidatesFromText(getTagText(tag), candidateMap);
        });
    }

    return Array.from(candidateMap.values());
};

const ensureIndexEntry = (indexMap, courseCode) => {
    let entry = indexMap.get(courseCode);
    if (!entry) {
        entry = {
            courseCode,
            ugAdddrop: null,
            pgAdddrop: null,
            ugPreenroll: null,
        };
        indexMap.set(courseCode, entry);
    }
    return entry;
};

const indexAdddropCatalog = (indexMap, catalog, bucketKey) => {
    const rows = Array.isArray(catalog?.Courses) ? catalog.Courses : [];
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const courseCode = String(row?.['Course Code'] || '')
            .trim()
            .toUpperCase();
        if (!courseCode) {
            continue;
        }

        const entry = ensureIndexEntry(indexMap, courseCode);
        if (!entry[bucketKey]) {
            entry[bucketKey] = {
                titleEn: getCourseDisplayTitle(
                    courseCode,
                    String(row['Course Title'] || '').trim(),
                ),
                titleChi: getCourseDisplayTitle(
                    courseCode,
                    String(row['Course Title Chi'] || '').trim(),
                ),
                offeringUnit: String(row['Offering Unit'] || '').trim(),
                offeringDepartment: String(
                    row['Offering Department'] || '',
                ).trim(),
                courseType: String(row['Course Type'] || '').trim(),
                sections: new Map(),
            };
        }

        const bucket = entry[bucketKey];
        const sectionRaw = String(row.Section || '').trim();
        const sectionCode = /^\d{1,3}$/.test(sectionRaw)
            ? sectionRaw.padStart(3, '0')
            : sectionRaw;
        if (sectionCode) {
            let sectionInfo = bucket.sections.get(sectionCode);
            if (!sectionInfo) {
                sectionInfo = {
                    section: sectionCode,
                    teachers: [],
                };
                bucket.sections.set(sectionCode, sectionInfo);
            }
            const teacher = String(row['Teacher Information'] || '').trim();
            if (teacher && !sectionInfo.teachers.includes(teacher)) {
                sectionInfo.teachers.push(teacher);
            }
        }
    }
};

const indexPreenrollCatalog = (indexMap, catalog) => {
    const rows = Array.isArray(catalog?.Courses) ? catalog.Courses : [];
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const courseCode = String(row?.['Course Code'] || '')
            .trim()
            .toUpperCase();
        if (!courseCode) {
            continue;
        }

        const entry = ensureIndexEntry(indexMap, courseCode);
        if (!entry.ugPreenroll) {
            entry.ugPreenroll = {
                titleEn: getCourseDisplayTitle(
                    courseCode,
                    String(row['Course Title'] || '').trim(),
                ),
                titleChi: getCourseDisplayTitle(
                    courseCode,
                    String(row['Course Title Chi'] || '').trim(),
                ),
                offeringUnit: String(row['Offering Unit'] || '').trim(),
                offeringDepartment: String(
                    row['Offering Department'] || '',
                ).trim(),
                creditUnits: String(row['Credit Units'] || '').trim(),
                courseType: String(row['Course Type'] || '').trim(),
            };
        }
    }
};

/**
 * 將本科 adddrop、研究生 adddrop 與本科 preenroll 壓縮成單一 O(1) 查詢表。
 *
 * @param {object} catalogs
 * @param {object} [catalogs.adddropCatalog]
 * @param {object} [catalogs.preenrollCatalog]
 * @param {object} [catalogs.postgraduateCatalog]
 * @returns {Map<string, object>}
 */
export const buildCourseMentionIndex = ({
    adddropCatalog,
    preenrollCatalog,
    postgraduateCatalog,
} = {}) => {
    const indexMap = new Map();
    indexAdddropCatalog(indexMap, adddropCatalog, 'ugAdddrop');
    indexAdddropCatalog(indexMap, postgraduateCatalog, 'pgAdddrop');
    indexPreenrollCatalog(indexMap, preenrollCatalog);
    return indexMap;
};

/** 同步取得已暖機且與最新目錄版本一致的記憶體索引（未載入或已過期時回傳 null） */
export const getCachedCourseMentionIndex = () =>
    cachedIndex && cachedCatalogVersion === getCourseCatalogUpdateVersion()
        ? cachedIndex
        : null;

/** 供測試或強制更新時重置模組快取 */
export const resetCourseMentionIndexCache = () => {
    cachedIndex = null;
    cachedCatalogVersion = -1;
    loadingIndexPromise = null;
    loadingCatalogVersion = -1;
};

/**
 * 懶載入並快取課程查詢索引：
 * - 與 checkCoursesKits 共用同一份 v2 儲存與版本號（App 啟動刷新／選課頁刷新皆即時失效）
 * - 目錄版本未變時直接回傳記憶體 Map（0ms、零 AsyncStorage 讀取）
 */
export const loadCourseMentionIndex = async () => {
    const currentVersion = getCourseCatalogUpdateVersion();
    if (cachedIndex && cachedCatalogVersion === currentVersion) {
        return cachedIndex;
    }

    if (loadingIndexPromise && loadingCatalogVersion === currentVersion) {
        return loadingIndexPromise;
    }

    const requestVersion = currentVersion;
    const nextPromise = (async () => {
        const [ugCatalogs, pgResult] = await Promise.all([
            getCourseCatalogs(),
            getPostgraduateCatalog(),
        ]);

        const nextIndex = buildCourseMentionIndex({
            adddropCatalog: ugCatalogs?.adddropCatalog,
            preenrollCatalog: ugCatalogs?.preenrollCatalog,
            postgraduateCatalog: pgResult?.catalog,
        });

        // 僅在載入期間沒有更新版本寫入時才覆寫快取，避免舊請求蓋掉新目錄
        if (requestVersion >= cachedCatalogVersion) {
            cachedIndex = nextIndex;
            cachedCatalogVersion = requestVersion;
        }
        return nextIndex;
    })();

    loadingIndexPromise = nextPromise;
    loadingCatalogVersion = requestVersion;

    try {
        return await nextPromise;
    } finally {
        if (loadingIndexPromise === nextPromise) {
            loadingIndexPromise = null;
            loadingCatalogVersion = -1;
        }
    }
};

// 帖子和聊天的分享連結共用索引，預載失敗仍可由課程面板自行讀取。
export const preloadCourseLinkIndex = () => {
    if (getCachedCourseMentionIndex()) return;
    loadCourseMentionIndex().catch(() => {});
};

// 分享連結沿用目前學位，不能借用另一個學位同名課程的班別數。
export const getHarborCourseLinkParams = (params, programmeLevel) => {
    const entry = getCachedCourseMentionIndex()?.get(params.courseCode.trim().toUpperCase());
    if (!entry) return params;
    const sectionCount = programmeLevel === PROGRAMME_LEVELS.postgraduate
        ? entry.pgAdddrop?.sections.size
        : entry.ugAdddrop?.sections.size ?? (entry.ugPreenroll ? 0 : undefined);
    return sectionCount == null ? params : { ...params, programmeLevel, sectionCount };
};

const pickMatchedBucket = (entry, preferredProgrammeLevel) => {
    const preferPG = preferredProgrammeLevel === PROGRAMME_LEVELS.postgraduate;
    if (preferPG) {
        if (entry.pgAdddrop) {
            return {
                bucket: entry.pgAdddrop,
                source: 'adddrop',
                programmeLevel: PROGRAMME_LEVELS.postgraduate,
            };
        }
        if (entry.ugAdddrop) {
            return {
                bucket: entry.ugAdddrop,
                source: 'adddrop',
                programmeLevel: PROGRAMME_LEVELS.undergraduate,
            };
        }
        if (entry.ugPreenroll) {
            return {
                bucket: entry.ugPreenroll,
                source: 'preenroll',
                programmeLevel: PROGRAMME_LEVELS.undergraduate,
            };
        }
        return null;
    }

    if (entry.ugAdddrop) {
        return {
            bucket: entry.ugAdddrop,
            source: 'adddrop',
            programmeLevel: PROGRAMME_LEVELS.undergraduate,
        };
    }
    if (entry.pgAdddrop) {
        return {
            bucket: entry.pgAdddrop,
            source: 'adddrop',
            programmeLevel: PROGRAMME_LEVELS.postgraduate,
        };
    }
    if (entry.ugPreenroll) {
        return {
            bucket: entry.ugPreenroll,
            source: 'preenroll',
            programmeLevel: PROGRAMME_LEVELS.undergraduate,
        };
    }
    return null;
};

/**
 * 以本地課程索引白名單校驗候選課號，輸出可直接渲染的課程摘要。
 *
 * @param {Array<{ courseCode: string, section: string|null }>} candidates
 * @param {Map<string, object>|null} indexMap
 * @param {object} [options]
 * @param {'undergraduate'|'postgraduate'} [options.preferredProgrammeLevel]
 * @param {number} [options.maxCount]
 * @returns {Array<object>}
 */
export const resolveCourseMentions = (
    candidates,
    indexMap,
    {
        preferredProgrammeLevel = PROGRAMME_LEVELS.undergraduate,
        maxCount = MAX_MENTIONED_COURSES,
    } = {},
) => {
    if (!Array.isArray(candidates) || candidates.length === 0 || !indexMap) {
        return [];
    }

    const resolved = [];
    for (let i = 0; i < candidates.length; i++) {
        if (resolved.length >= maxCount) {
            break;
        }

        const candidate = candidates[i];
        const entry = indexMap.get(candidate.courseCode);
        if (!entry) {
            continue;
        }

        const picked = pickMatchedBucket(entry, preferredProgrammeLevel);
        if (!picked) {
            continue;
        }

        const { bucket, source, programmeLevel } = picked;
        const sectionInfo =
            source === 'adddrop' && candidate.section
                ? bucket.sections?.get(candidate.section) || null
                : null;
        const creditUnits =
            bucket.creditUnits || entry.ugPreenroll?.creditUnits || '';

        resolved.push({
            courseCode: entry.courseCode,
            titleEn: bucket.titleEn || entry.ugPreenroll?.titleEn || '',
            titleChi: bucket.titleChi || entry.ugPreenroll?.titleChi || '',
            offeringUnit: bucket.offeringUnit || '',
            offeringDepartment: bucket.offeringDepartment || '',
            creditUnits,
            source,
            programmeLevel,
            sectionCount: bucket.sections?.size ?? 0,
            mentionedSection: candidate.section || null,
            matchedSection: sectionInfo ? sectionInfo.section : null,
            sectionTeachers: sectionInfo ? sectionInfo.teachers : [],
            isInTimetable: false,
            timetableSections: [],
        });
    }

    return resolved;
};

/**
 * 讀取用戶本地模擬課表（僅針對命中的學歷層級，單次 < 3KB），標註「已在課表」狀態。
 *
 * @param {Array<object>} courses
 * @returns {Promise<Array<object>>}
 */
export const attachTimetableStatus = async courses => {
    if (!Array.isArray(courses) || courses.length === 0) {
        return [];
    }

    const levels = Array.from(
        new Set(courses.map(course => course.programmeLevel).filter(Boolean)),
    );
    const planEntries = await Promise.all(
        levels.map(async level => {
            const planList = await getLocalStorage(
                getCoursePlanStorageKey(level),
            );
            const sectionMap = new Map();
            if (Array.isArray(planList)) {
                for (let i = 0; i < planList.length; i++) {
                    const row = planList[i];
                    const code = String(row?.['Course Code'] || '')
                        .trim()
                        .toUpperCase();
                    if (!code) {
                        continue;
                    }
                    let sections = sectionMap.get(code);
                    if (!sections) {
                        sections = new Set();
                        sectionMap.set(code, sections);
                    }
                    const section = String(row?.Section || '').trim();
                    if (section) {
                        sections.add(section);
                    }
                }
            }
            return [level, sectionMap];
        }),
    );

    const planByLevel = new Map(planEntries);

    return courses.map(course => {
        const sectionSet = planByLevel
            .get(course.programmeLevel)
            ?.get(course.courseCode);
        if (!sectionSet) {
            return course;
        }
        return {
            ...course,
            isInTimetable: true,
            timetableSections: Array.from(sectionSet).sort(),
        };
    });
};

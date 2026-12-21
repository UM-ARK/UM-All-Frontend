import { parseSync, types } from '@babel/core';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

import { loadSavedCourseSlots } from '../../pages/TeamSchedule/utils/loadSavedCourseSlots';
import {
    adddropCatalog as bundledAdddrop,
    postgraduateCatalog as bundledPostgraduate,
    preenrollCatalog as bundledPreenroll,
} from '../../static/UMCourses/courseCatalogs';
import {
    COURSE_CATALOG_STORAGE_KEYS,
    POSTGRADUATE_CATALOG_STORAGE_KEYS,
    createCourseCatalogSession,
    getCourseCatalog,
    getCourseCatalogs,
    getPostgraduateCatalog,
    refreshActiveCourseCatalogs,
    refreshCourseCatalogs,
    refreshPostgraduateCatalog,
} from '../checkCoursesKits';
import { getCourseOfferingHistory, loadCourseOfferings } from '../courseOfferings';
import {
    PROGRAMME_LEVELS,
    getCoursePlanStorageKey,
    setCourseProgrammeLevel,
} from '../courseProgramme';
import {
    getCachedCourseMentionIndex,
    loadCourseMentionIndex,
    resetCourseMentionIndexCache,
    resolveCourseMentions,
} from '../harbor/harborCourseMentions';
import { getLocalStorage, setLocalStorage } from '../storageKits';

jest.mock('axios', () => ({
    get: jest.fn(),
    create: () => ({
        interceptors: {
            request: {use: jest.fn()},
            response: {use: jest.fn()},
        },
    }),
}));
jest.mock('../appUpdateKits', () => ({
    getLocalAppVersion: () => '9.8.7',
}));
jest.mock('../storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorage: jest.fn(),
}));

const { undergraduate, postgraduate } = PROGRAMME_LEVELS;
const makeRow = (code, teacher, timeFrom) => ({
    'Course Code': code,
    'Course Title': `測試課程 ${code}`,
    Section: '001',
    'Teacher Information': teacher,
    Day: 'MON',
    'Time From': timeFrom,
    'Time To': '17:00',
});
const makeCatalog = (mode, revision, updateTime, Courses) => ({
    schemaVersion: 2,
    mode,
    revision,
    updateTime,
    academicYear: '26/27',
    sem: '1',
    Courses,
});
const catalogA = {
    adddrop: makeCatalog('adddrop', '本科加退選-A', '2099-01-01', [
        makeRow('SYNC1001', '本科教師甲', '09:00'),
    ]),
    preenroll: makeCatalog('preenroll', '本科預選-A', '2099-01-01', [
        makeRow('SYNC2001', '', ''),
    ]),
    postgraduate: makeCatalog('postgraduate', '研究生-A', '2099-01-01', [
        makeRow('SYNC7001', '研究生教師甲', '11:00'),
    ]),
};
const catalogB = {
    adddrop: makeCatalog('adddrop', '本科加退選-B', '2099-01-02', [
        makeRow('SYNC1001', '本科教師乙', '10:00'),
        makeRow('SYNC1002', '本科教師丙', '13:00'),
    ]),
    preenroll: makeCatalog('preenroll', '本科預選-B', '2099-01-02', [
        ...catalogA.preenroll.Courses,
        makeRow('SYNC2002', '', ''),
    ]),
    postgraduate: makeCatalog('postgraduate', '研究生-B', '2099-01-02', [
        makeRow('SYNC7001', '研究生教師乙', '12:00'),
        makeRow('SYNC7002', '研究生教師丙', '14:00'),
    ]),
};
const cacheCatalogs = ({ adddrop, preenroll, postgraduate: pgCatalog }) => Promise.all([
    setLocalStorage(COURSE_CATALOG_STORAGE_KEYS.adddrop, adddrop),
    setLocalStorage(COURSE_CATALOG_STORAGE_KEYS.preenroll, preenroll),
    setLocalStorage(POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog, pgCatalog),
]);
const serveCatalogs = catalogs => {
    axios.get.mockImplementation(async url => {
        const mode = url.split('/v2/catalog/')[1];
        if (!catalogs[mode]) {
            throw new Error(`未預期的目錄請求 ${url}`);
        }
        return {status: 200, data: catalogs[mode]};
    });
};
const savePlan = (level, rows) => setLocalStorage(
    getCoursePlanStorageKey(level),
    rows.map(row => ({'Course Code': row['Course Code'], Section: row.Section})),
);
const resolveRows = (rows, index, level) => resolveCourseMentions(
    rows.map(row => ({courseCode: row['Course Code'], section: row.Section})),
    index,
    {preferredProgrammeLevel: level},
);

const expectCatalogs = async ({ adddrop, preenroll, postgraduate: pgCatalog }) => {
    await expect(getCourseCatalogs()).resolves.toMatchObject({
        adddropCatalog: adddrop,
        preenrollCatalog: preenroll,
    });
    await expect(getCourseCatalog('adddrop')).resolves.toEqual(adddrop);
    await expect(getCourseCatalog('preenroll')).resolves.toEqual(preenroll);
    await expect(getPostgraduateCatalog()).resolves.toMatchObject({catalog: pgCatalog});
};

const expectForumCourses = (index, { adddrop, preenroll, postgraduate: pgCatalog }) => {
    expect(resolveRows(adddrop.Courses, index, undergraduate)).toMatchObject(
        adddrop.Courses.map(row => ({
            courseCode: row['Course Code'],
            source: 'adddrop',
            programmeLevel: undergraduate,
            sectionTeachers: [row['Teacher Information']],
        })),
    );
    expect(resolveRows(preenroll.Courses, index, undergraduate)).toMatchObject(
        preenroll.Courses.map(row => ({courseCode: row['Course Code'], source: 'preenroll'})),
    );
    expect(resolveRows(pgCatalog.Courses, index, postgraduate)).toMatchObject(
        pgCatalog.Courses.map(row => ({
            courseCode: row['Course Code'],
            source: 'adddrop',
            programmeLevel: postgraduate,
            sectionTeachers: [row['Teacher Information']],
        })),
    );
};

const expectPlanSlots = async (level, rows) => {
    await setCourseProgrammeLevel(level);
    await expect(loadSavedCourseSlots()).resolves.toEqual({hasPlan: true, planSlots: rows});
};

describe('課程目錄跨模組同步', () => {
    beforeEach(() => {
        const storage = new Map();
        getLocalStorage.mockReset().mockImplementation(async key => {
            const raw = storage.get(key);
            return raw === undefined ? undefined : JSON.parse(raw);
        });
        setLocalStorage.mockReset().mockImplementation(async (key, value) => {
            storage.set(key, JSON.stringify(value));
            return 'ok';
        });
        axios.get.mockReset();
        resetCourseMentionIndexCache();
    });

    test('內置歷史索引可離線查詢 26/27 第二學期以前的開課紀錄', async () => {
        const period = {year: 2026, sem: '2'};
        axios.get.mockRejectedValueOnce(new Error('offline'));
        const showLocal = jest.fn();
        const index = await loadCourseOfferings(period, showLocal);
        expect(showLocal).toHaveBeenCalledWith(index);
        const history = code => getCourseOfferingHistory(index, undergraduate, code, period);
        expect(history('LAWS1023').periods[0].id).toBe('2026-1');
        expect(history('LAWS1026').periods[0].id).toBe('2025-1');
        expect(history('LAWS1025').periods[0].id).toBe('2022-1');
        expect(history('LAWS1018').periods[0].id).toBe('2020-2');
        expect(history('LAWS1019')).toEqual({complete: true, periods: []});
        expect(history('CSCI3023').periods.some(p => p.courseCode === 'CISC3023')).toBe(true);
        expect(history('HONR1000').periods[0].unclassified).toBe(true);
        expect(axios.get).toHaveBeenCalledTimes(1);
        expect(axios.get.mock.calls[0][0]).toMatch(/\/v2\/course-offerings$/);
    });

    test('緩存比打包種子新時，選課、論壇及組隊排班立即讀到緩存資料', async () => {
        await cacheCatalogs(catalogA);
        await savePlan(undergraduate, catalogA.adddrop.Courses);
        await savePlan(postgraduate, catalogA.postgraduate.Courses);

        await expectCatalogs(catalogA);
        expectForumCourses(await loadCourseMentionIndex(), catalogA);
        await expectPlanSlots(undergraduate, catalogA.adddrop.Courses);
        await expectPlanSlots(postgraduate, catalogA.postgraduate.Courses);
        expect(axios.get).not.toHaveBeenCalled();
    });

    test('其他入口完成更新後，選課頁不會繼續使用六小時內的舊目錄', async () => {
        await cacheCatalogs(catalogA);
        const session = createCourseCatalogSession(undergraduate);
        serveCatalogs(catalogA);
        const first = await session.refresh({ force: true });
        expect(first.adddropCatalog.revision).toBe(catalogA.adddrop.revision);
        expect((await session.read()).adddropCatalog).toBe(first.adddropCatalog);
        serveCatalogs(catalogB);
        await refreshCourseCatalogs({ force: true });
        const latest = await session.refresh();
        expect(latest.adddropCatalog.revision).toBe(catalogB.adddrop.revision);
        expect(latest.adddropCatalog).toEqual(catalogB.adddrop);
        expect(latest.preenrollCatalog).toEqual(catalogB.preenroll);
        expect(axios.get).toHaveBeenCalledTimes(4);
    });

    test('雲端新版立即更新教師、上課時間及新增的本科與研究生課程', async () => {
        await cacheCatalogs(catalogA);
        await savePlan(undergraduate, catalogB.adddrop.Courses);
        await savePlan(postgraduate, catalogB.postgraduate.Courses);
        const warmIndex = await loadCourseMentionIndex();
        expectForumCourses(warmIndex, catalogA);
        expect(getCachedCourseMentionIndex()).toBe(warmIndex);
        await expectPlanSlots(undergraduate, catalogA.adddrop.Courses);
        await expectPlanSlots(postgraduate, catalogA.postgraduate.Courses);

        serveCatalogs(catalogB);
        await refreshCourseCatalogs();
        await refreshPostgraduateCatalog();

        expect(getCachedCourseMentionIndex()).toBeNull();
        await expectCatalogs(catalogB);
        expectForumCourses(await loadCourseMentionIndex(), catalogB);
        await expectPlanSlots(undergraduate, catalogB.adddrop.Courses);
        await expectPlanSlots(postgraduate, catalogB.postgraduate.Courses);
    });

    test('本科與研究生打包種子分別抬升時，均使已暖機的論壇索引失效並同步到新版種子', async () => {
        await cacheCatalogs(catalogA);
        expectForumCourses(await loadCourseMentionIndex(), catalogA);

        // 先只放舊本科緩存，驗證本科抬升獨立觸發索引失效
        await setLocalStorage(
            COURSE_CATALOG_STORAGE_KEYS.adddrop,
            {...catalogA.adddrop, updateTime: '2000-01-01'},
        );
        await setLocalStorage(
            COURSE_CATALOG_STORAGE_KEYS.preenroll,
            {...catalogA.preenroll, updateTime: '2000-01-01'},
        );
        await expect(getCourseCatalogs()).resolves.toMatchObject({
            adddropCatalog: bundledAdddrop,
            preenrollCatalog: bundledPreenroll,
        });
        expect(getCachedCourseMentionIndex()).toBeNull();

        // 重新暖機後再單獨放舊研究生緩存，驗證研究生抬升獨立觸發索引失效
        const indexAfterUg = await loadCourseMentionIndex();
        expect(getCachedCourseMentionIndex()).toBe(indexAfterUg);
        await setLocalStorage(
            POSTGRADUATE_CATALOG_STORAGE_KEYS.catalog,
            {...catalogA.postgraduate, updateTime: '2000-01-01'},
        );
        await expect(getPostgraduateCatalog()).resolves.toMatchObject({
            catalog: bundledPostgraduate,
        });
        expect(getCachedCourseMentionIndex()).toBeNull();

        const newIndex = await loadCourseMentionIndex();
        expect(resolveRows(catalogA.adddrop.Courses, newIndex, undergraduate)).toEqual([]);
        const preenrollSample = bundledPreenroll.Courses.find(
            course => course?.['Course Code']?.trim(),
        );
        expect(preenrollSample).toBeDefined();
        expect(
            newIndex.get(preenrollSample['Course Code'].trim().toUpperCase())?.ugPreenroll,
        ).toBeTruthy();

        for (const [level, bundled] of [
            [undergraduate, bundledAdddrop],
            [postgraduate, bundledPostgraduate],
        ]) {
            const row = bundled.Courses.find(course => (
                course?.['Course Code']?.trim() &&
                /^\d{3}$/.test(String(course.Section || '').trim()) &&
                String(course['Teacher Information'] || '').trim()
            ));
            expect(row).toBeDefined();
            const normalizedCode = row['Course Code'].trim().toUpperCase();
            const normalizedSection = String(row.Section).trim();
            const slots = bundled.Courses.filter(course => (
                course['Course Code'] === row['Course Code'] && course.Section === row.Section
            ));
            expect(
                resolveCourseMentions(
                    [{courseCode: normalizedCode, section: normalizedSection}],
                    newIndex,
                    {preferredProgrammeLevel: level},
                ),
            ).toMatchObject([{
                courseCode: normalizedCode,
                programmeLevel: level,
                sectionTeachers: expect.arrayContaining([
                    row['Teacher Information'].trim(),
                ]),
            }]);
            await savePlan(level, [row]);
            await expectPlanSlots(level, slots);
        }
        expect(axios.get).not.toHaveBeenCalled();
    });

    test('A 版索引載入比 B 版更晚完成時，後續仍讀到完整 B 版', async () => {
        await cacheCatalogs(catalogA);
        serveCatalogs(catalogB);
        let releaseOldRead;
        const oldReadGate = new Promise(resolve => { releaseOldRead = resolve; });
        const read = getLocalStorage.getMockImplementation();
        getLocalStorage.mockImplementationOnce(read).mockImplementationOnce(async key => {
            const snapshot = await read(key);
            await oldReadGate;
            return snapshot;
        });
        const pendingA = loadCourseMentionIndex();

        let indexB;
        try {
            await refreshCourseCatalogs();
            await refreshPostgraduateCatalog();
            indexB = await loadCourseMentionIndex();
            expectForumCourses(indexB, catalogB);
        } finally {
            releaseOldRead();
            await pendingA;
        }

        expectForumCourses(await pendingA, catalogA);
        expect(getCachedCourseMentionIndex()).toBe(indexB);
        await expect(loadCourseMentionIndex()).resolves.toBe(indexB);
    });

    test('學位切換後只刷新目前學位目錄，並同步論壇索引與已選課節', async () => {
        await cacheCatalogs(catalogA);
        await savePlan(undergraduate, catalogB.adddrop.Courses);
        await savePlan(postgraduate, catalogB.postgraduate.Courses);
        expectForumCourses(await loadCourseMentionIndex(), catalogA);
        serveCatalogs(catalogB);

        await setCourseProgrammeLevel(undergraduate);
        getLocalStorage.mockClear();
        setLocalStorage.mockClear();
        await refreshActiveCourseCatalogs();
        expect(axios.get.mock.calls.map(([url]) => url.split('/').pop())).toEqual([
            'preenroll', 'adddrop',
        ]);
        Object.values(POSTGRADUATE_CATALOG_STORAGE_KEYS).forEach(key => {
            expect(getLocalStorage).not.toHaveBeenCalledWith(key);
            expect(setLocalStorage).not.toHaveBeenCalledWith(key, expect.anything());
        });
        const afterUndergraduate = {...catalogB, postgraduate: catalogA.postgraduate};
        await expectCatalogs(afterUndergraduate);
        expectForumCourses(await loadCourseMentionIndex(), afterUndergraduate);
        await expectPlanSlots(undergraduate, catalogB.adddrop.Courses);

        await setCourseProgrammeLevel(postgraduate);
        axios.get.mockClear();
        getLocalStorage.mockClear();
        setLocalStorage.mockClear();
        await refreshActiveCourseCatalogs();
        expect(axios.get.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['postgraduate']);
        Object.values(COURSE_CATALOG_STORAGE_KEYS).forEach(key => {
            expect(getLocalStorage).not.toHaveBeenCalledWith(key);
            expect(setLocalStorage).not.toHaveBeenCalledWith(key, expect.anything());
        });
        await expectCatalogs(catalogB);
        expectForumCourses(await loadCourseMentionIndex(), catalogB);
        await expectPlanSlots(postgraduate, catalogB.postgraduate.Courses);
    });
});

const root = path.resolve(__dirname, '../../..');
const courseSeeds = path.join(root, 'src/static/UMCourses');
const bundledModule = path.join(courseSeeds, 'courseCatalogs');
const catalogAdapter = path.join(root, 'src/utils/checkCoursesKits');
const storageKeys = new Set([
    ...Object.values(COURSE_CATALOG_STORAGE_KEYS),
    ...Object.values(POSTGRADUATE_CATALOG_STORAGE_KEYS),
]);
const forbiddenKeyExports = new Set([
    'COURSE_CATALOG_STORAGE_KEYS',
    'POSTGRADUATE_CATALOG_STORAGE_KEYS',
]);
const SOURCE_EXT_PATTERN = /\.(?:[cm]?js|jsx|tsx?)$/;
const TEST_FILE_PATTERN = /\.(?:test|spec)\.(?:[cm]?js|jsx|tsx?)$/;

function* sourceFiles(directory) {
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory() && entry.name !== '__tests__' && entry.name !== '__mocks__') {
            yield* sourceFiles(file);
        } else if (entry.isFile() && SOURCE_EXT_PATTERN.test(entry.name) &&
            !TEST_FILE_PATTERN.test(entry.name)) {
            yield file;
        }
    }
}

const readModuleSpecifier = node => {
    switch (node.type) {
        case 'ImportDeclaration':
        case 'ExportNamedDeclaration':
        case 'ExportAllDeclaration':
        case 'ImportExpression':
            return node.source;
        case 'CallExpression':
            if (types.isImport(node.callee) || types.isIdentifier(node.callee, {name: 'require'})) {
                return node.arguments[0];
            }
            return undefined;
        default:
            return undefined;
    }
};

test('業務檔案透過課程目錄轉接層讀取種子、緩存及 v2 端點', () => {
    const violations = [];
    const bundledJson = new Set(fs.readdirSync(courseSeeds)
        .filter(name => name.endsWith('.json'))
        .map(name => path.join(courseSeeds, name.slice(0, -5))));

    for (const file of [path.join(root, 'App.js'), path.join(root, 'App.web.js'),
        ...sourceFiles(path.join(root, 'src'))]) {
        const modulePath = file.replace(SOURCE_EXT_PATTERN, '');
        const parserPlugins = /\.ts$/.test(file) ? [] : ['jsx'];
        if (/\.tsx?$/.test(file)) {
            parserPlugins.push('typescript');
        }
        const ast = parseSync(fs.readFileSync(file, 'utf8'), {
            filename: file,
            babelrc: false,
            configFile: false,
            parserOpts: {plugins: parserPlugins},
        });
        const imports = new Set();
        const relativeFile = path.relative(root, file);

        types.traverseFast(ast, node => {
            const source = readModuleSpecifier(node);
            const specifier = types.isStringLiteral(source) ? source.value
                : types.isTemplateLiteral(source) && source.expressions.length === 0
                    ? source.quasis[0].value.cooked : null;
            if (specifier?.startsWith('.')) {
                const resolved = path.resolve(path.dirname(file), specifier);
                const seed = resolved.replace(/\.json$/, '');
                if (modulePath !== bundledModule && (
                    bundledJson.has(seed) ||
                    (path.dirname(resolved) === courseSeeds && resolved.endsWith('.json'))
                )) {
                    violations.push(`${relativeFile}:${node.loc.start.line} 直接載入打包 JSON ${specifier}`);
                }
                const normalizedImport = resolved.replace(SOURCE_EXT_PATTERN, '');
                imports.add(normalizedImport);

                if (modulePath !== catalogAdapter && normalizedImport === catalogAdapter &&
                    node.type === 'ImportDeclaration') {
                    node.specifiers.forEach(spec => {
                        const importedName = spec.type === 'ImportSpecifier' &&
                            types.isIdentifier(spec.imported)
                            ? spec.imported.name
                            : null;
                        if (importedName && forbiddenKeyExports.has(importedName)) {
                            violations.push(`${relativeFile}:${node.loc.start.line} 禁止業務檔直接引用目錄緩存鍵常數 ${importedName}`);
                        }
                    });
                }
            }

            const literal = types.isStringLiteral(node) ? node.value : node.value?.cooked;
            if (modulePath !== catalogAdapter && typeof literal === 'string' && (
                storageKeys.has(literal) ||
                literal.includes('ARK_CourseCatalog_v2_') ||
                literal.includes('/v2/catalog/')
            )) {
                violations.push(`${relativeFile}:${node.loc.start.line} 直接使用課程目錄緩存鍵或端點 ${literal}`);
            }
        });

        if (modulePath !== catalogAdapter && imports.has(bundledModule) && !imports.has(catalogAdapter)) {
            violations.push(`${relativeFile} 載入打包種子時須一併載入 checkCoursesKits`);
        }
    }

    expect(violations).toEqual([]);
});

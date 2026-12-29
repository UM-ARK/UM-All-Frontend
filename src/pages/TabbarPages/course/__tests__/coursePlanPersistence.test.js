import { dirname } from 'node:path';
import React, { act } from 'react';
import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-simple-toast';

import { CoursePlanProvider, useCoursePlan } from '../context/CoursePlanContext';
import { loadCourseOfferings } from '../../../../utils/courseOfferings';
import { importTimetable } from '../pages/courseSim/utils/importTimetable';
import {
    getCoursePlanBackupStorageKey,
    getCoursePlanPeriodStorageKey,
    getCoursePlanStorageKey,
    getCourseWeekPlanStorageKey,
} from '../../../../utils/courseProgramme';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

let mockData;
let mockStorage;
let mockFailedKey;
let mockUnreadable;
let plan;
let root;
const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
const level = 'undergraduate';
const s1 = { year: 2026, sem: '1', isHistorical: true };
const s2 = { year: 2026, sem: '2', academicYear: '26/27' };
const current = getCoursePlanStorageKey(level);
const week = getCourseWeekPlanStorageKey(level);
const stamp = getCoursePlanPeriodStorageKey(level);
const history = getCoursePlanStorageKey(level, s1);
const backup = getCoursePlanBackupStorageKey(level, s1);
const first = { 'Course Code': 'CISC1000', Section: '001' };
const second = { 'Course Code': 'ECEN1000', Section: '002' };
const slot = { Day: 'MON', 'Time From': '09:00', 'Time To': '10:00', 'Credit Units': '3' };

jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn() }));
jest.mock('react-native-simple-toast', () => ({ show: jest.fn() }));
jest.mock('i18next', () => ({ t: key => key }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('../../../../utils/courseOfferings', () => ({
    getBundledCourseOfferings: () => ({}),
    loadCourseOfferings: jest.fn(async () => ({})),
    getCourseOfferingsRefreshDelay: () => 0,
}));
jest.mock('../../../../contexts/ProgrammeLevelContext', () => ({
    useProgrammeLevel: () => ({ programmeLevel: 'undergraduate' }),
}));
jest.mock('../pages/what2Reg/hooks/useCourseData', () => () => mockData);
jest.mock('../../../../utils/checkCoursesKits', () => ({ pruneHistoricalCourseData: async () => [] }));
jest.mock('../../../../utils/storageKits', () => ({
    getLocalStorage: async key => key === mockUnreadable ? new Error('read') : mockStorage.get(key),
    setLocalStorage: async (key, value) => {
        if (key === mockFailedKey) return new Error('write');
        mockStorage.set(key, JSON.parse(JSON.stringify(value)));
        return 'ok';
    },
}));

function Consumer() {
    plan = useCoursePlan();
    return null;
}

async function openPlan() {
    if (root) await act(async () => root.unmount());
    root = createRoot();
    await act(async () => root.render(<CoursePlanProvider><Consumer /></CoursePlanProvider>));
}

test('選課容器共用開課索引，手動更新時一併重新查詢', async () => {
    const index = { periods: ['2018-1'] };
    loadCourseOfferings.mockResolvedValueOnce(index);
    mockData.refreshCourseData = jest.fn(async () => true);
    await openPlan();
    expect(plan.offeringIndex).toBe(index);
    expect(loadCourseOfferings).toHaveBeenCalledTimes(1);
    await act(async () => expect(plan.refreshCourseData({ force: true })).resolves.toBe(true));
    expect(loadCourseOfferings).toHaveBeenLastCalledWith(s2, expect.any(Function), true);
});

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    global.IS_REACT_ACT_ENVIRONMENT = true;
    mockData = {
        activeCoursePeriod: s2,
        coursePeriodOptions: [s2, s1],
        localCatalogReady: true,
        activeCatalog: { Courses: [{ ...first, ...slot }, { ...second, ...slot }, { ...first, Section: '099' }] },
    };
    mockStorage = new Map();
    mockFailedKey = null;
    mockUnreadable = null;
});

afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => root?.unmount());
    root = null;
    global.IS_REACT_ACT_ENVIRONMENT = originalAct;
});

test('導入快照可重開，不取代 ARK 課室，不影響撞堂；目錄更新後重新比對', async () => {
    const text = '09:00-10:00, CISC1000-001 (Lecture) -- E4-1051';
    const course = { ...first, ...slot, 'Lecture / Lab': 'Lecture', Classroom: 'E4-1052' };
    mockData.activeCatalog = { Courses: [course] };
    await openPlan();
    await act(async () => {
        expect(await plan.importFromISW(text)).toBe('saved');
    });
    await openPlan();
    expect(plan.conflictCount).toBe(0);
    expect(mockStorage.get(week).MON[0].Classroom).toBe('E4-1052');
    expect(plan.timetableDifferences).toMatchObject([{ fields: ['room'], source: 'SIAPP' }]);
    const saved = mockStorage.get(current);
    mockFailedKey = current;
    expect(await plan.importFromISW(text.replace('1051', '1052'))).toBe('failed');
    expect(await plan.importFromISW('無效')).toBe('invalid');
    expect(await plan.importFromISW('Class Timetable (1st Semester of Academic Year 2026/2027)\n' + text)).toBe('wrongPeriod');
    expect(mockStorage.get(current)).toEqual(saved);
    expect(plan.timetableDifferences).toHaveLength(1);
    mockFailedKey = null;
    mockData.activeCatalog = { Courses: [{ ...course, Classroom: 'E4-1051' }] };
    await act(async () => root.render(<CoursePlanProvider><Consumer /></CoursePlanProvider>));
    expect(plan.timetableDifferences).toEqual([]);
    await act(async () => {
        expect(await plan.importFromISW(text.replace('1051', '1053'))).toBe('saved');
    });
    expect(plan.timetableDifferences).toHaveLength(1);
    await act(async () => { await plan.dropCourse(first); });
    expect(plan.timetableDifferences).toEqual([]);
    expect(mockStorage.get(current)).toEqual([]);
});

test('27.1.2 升級遇到兩份 S1 排課：保留兩份、S2 可導入及加課，重開不再搬移', async () => {
    mockStorage.set(current, [first]);
    mockStorage.set(stamp, { year: 2026, sem: '1' });
    mockStorage.set(history, [second]);
    await openPlan();
    expect(plan.planLoadError).toBeNull();
    expect(plan.planReady).toBe(true);
    expect(plan.planList).toEqual([]);
    await act(async () => {
        expect(await plan.importFromISW('CISC1000(001)')).toBe('saved');
        await plan.addCourse(second);
    });
    await openPlan();
    expect(plan.planList).toEqual([first, second]);
    expect(plan.planCredits.units).toBe(6);
    expect(mockStorage.get(week).MON).toHaveLength(2);
    expect(mockStorage.get(history)).toEqual([second]);
    expect(mockStorage.get(backup).planList).toEqual([first]);
});

test('備份失敗時禁止加課和假導入，重開可重試', async () => {
    mockStorage.set(current, [first]);
    mockStorage.set(history, [second]);
    mockStorage.set(stamp, { year: 2026, sem: '1' });
    mockFailedKey = backup;
    await openPlan();
    expect(plan.planLoadError).toBeInstanceOf(Error);
    expect(await plan.importFromISW('ECEN1000(002)')).toBe('unavailable');
    await act(async () => { await plan.addCourse(second); });
    expect(mockStorage.get(current)).toEqual([first]);
    expect(mockStorage.get(stamp).sem).toBe('1');
    mockFailedKey = null;
    await openPlan();
    expect(plan.planReady).toBe(true);
    expect(mockStorage.get(backup).planList).toEqual([first]);
});

test.each([current, week])('寫入 %s 失敗時，導入、加課、換班、刪課和清空均保留上次排課', async key => {
    await openPlan();
    await act(async () => { await plan.addCourse(first); });
    const savedWeek = mockStorage.get(week);
    mockFailedKey = key;
    await act(async () => {
        expect(await plan.importFromISW('ECEN1000(002)')).toBe('failed');
    });
    for (const edit of [
        () => plan.addCourse(second),
        () => plan.addAllSections('ECEN1000', { '002': [second] }),
        () => plan.commitPlan([second]),
        () => plan.dropCourse(first),
        () => plan.dropAllSections('CISC1000'),
        () => plan.clearPlan(),
    ]) {
        await act(async () => { expect(await edit()).toMatchObject({ status: 'failed' }); });
        expect(plan.planList).toEqual([first]);
        expect(mockStorage.get(current)).toEqual([first]);
        expect(mockStorage.get(week)).toEqual(savedWeek);
    }
    await openPlan();
    expect(plan.planList).toEqual([first]);
});

test('沒有可用時間的班別不能取代原班，清空後仍可立即加課', async () => {
    await openPlan();
    await act(async () => { await plan.addCourse(first); });
    await act(async () => { await plan.addCourse({ ...first, Section: '099' }); });
    expect(plan.planList).toEqual([first]);
    expect(await plan.importFromISW('CISC1000(099)')).toBe('unmatched');
    expect(await plan.importFromISW('???')).toBe('invalid');
    await act(async () => { await plan.clearPlan(); });
    expect(plan.planReady).toBe(true);
    expect(plan.planList).toEqual([]);
    await act(async () => { await plan.addCourse(second); });
    await openPlan();
    expect(plan.planList).toEqual([second]);
});

test('載入失敗不能視作空課表，重開後原班仍在', async () => {
    mockStorage.set(current, [first]);
    mockUnreadable = current;
    await openPlan();
    expect(plan.planReady).toBe(false);
    expect(plan.planLoadError).toBeInstanceOf(Error);
    expect(await plan.importFromISW('ECEN1000(002)')).toBe('unavailable');
    mockUnreadable = null;
    await openPlan();
    expect(plan.planList).toEqual([first]);
});

test('封存週課表失敗後重開，歷史排課和上課時間都不能遺失', async () => {
    const previousWeek = { MON: [first] };
    mockStorage.set(current, [first]);
    mockStorage.set(week, previousWeek);
    mockStorage.set(stamp, { year: 2026, sem: '1' });
    const historicalWeek = getCourseWeekPlanStorageKey(level, s1);
    mockFailedKey = historicalWeek;
    await openPlan();
    expect(plan.planLoadError).toBeInstanceOf(Error);
    expect(mockStorage.get(current)).toEqual([first]);
    mockFailedKey = null;
    await openPlan();
    expect(plan.planReady).toBe(true);
    expect(mockStorage.get(history)).toEqual([first]);
    expect(mockStorage.get(historicalWeek)).toEqual(previousWeek);
});

test('快速連續加課按次序保留，部分導入有獨立提示，重開仍保留原始班別', async () => {
    await openPlan();
    await act(async () => { await Promise.all([plan.addCourse(first), plan.addCourse(second)]); });
    expect(plan.planList).toEqual([first, second]);
    await act(async () => {
        expect(await plan.importFromISW('CISC1000(001) ECEN1000(099)')).toBe('partial');
    });
    expect(plan.planList).toEqual([first]);
    mockData.activeCatalog = { Courses: [...mockData.activeCatalog.Courses, { ...second, Section: '099', ...slot }] };
    await openPlan();
    expect(plan.planList).toEqual([first, { ...second, Section: '099' }]);
});

test('切換至歷史學期後，舊頁面的加課回呼不可跨學期寫入', async () => {
    await openPlan();
    const staleAdd = plan.addCourse;
    mockData.activeCoursePeriod = s1;
    mockData.isHistoricalPeriod = true;
    await act(async () => root.render(<CoursePlanProvider><Consumer /></CoursePlanProvider>));
    await act(async () => {
        expect(await staleAdd(second)).toMatchObject({ status: 'unavailable' });
        await plan.addCourse(first);
    });
    expect(mockStorage.get(history)).toEqual([first]);
    expect(mockStorage.get(current)).toBeUndefined();
});

test('剪貼簿解析成功但課表未就緒或寫入失敗，保留輸入，成功重試才清空及提示', async () => {
    const text = 'CISC1000(001)';
    let input = '';
    const submit = () => act(async () => {
        await importTimetable(input, value => { input = value; }, plan.importFromISW);
    });
    Clipboard.getStringAsync.mockResolvedValueOnce(text);
    mockData.localCatalogReady = false;
    await openPlan();
    await submit();
    expect(input).toBe(text);
    expect(Alert.alert).toHaveBeenCalledWith('', '課表尚未就緒，請稍後再試。');
    expect(Toast.show).not.toHaveBeenCalled();
    mockData.localCatalogReady = true;
    await openPlan();
    mockFailedKey = week;
    await submit();
    expect(input).toBe(text);
    expect(Alert.alert).toHaveBeenCalledWith('', '未能儲存課表，請再試一次。');
    expect(Toast.show).not.toHaveBeenCalled();
    mockFailedKey = null;
    await submit();
    expect(input).toBe('');
    expect(Toast.show).toHaveBeenCalledTimes(1);
    expect(Toast.show).toHaveBeenCalledWith('已導入到模擬課表');
    await openPlan();
    expect(plan.planList).toEqual([first]);
});

test('課程目錄缺少學期時不可將舊課表當作當期資料覆寫', async () => {
    mockData.activeCoursePeriod = null;
    mockStorage.set(current, [first]);
    await openPlan();
    expect(plan.planReady).toBe(false);
    expect(await plan.importFromISW('ECEN1000(002)')).toBe('unavailable');
    expect(mockStorage.get(current)).toEqual([first]);
});

test('舊版已寫歷史清單但缺週課表，重新載入時補回', async () => {
    mockStorage.set(current, [first]);
    mockStorage.set(history, [first]);
    mockStorage.set(stamp, { year: 2026, sem: '1' });
    mockStorage.set(week, { MON: [first] });
    await openPlan();
    expect(mockStorage.get(getCourseWeekPlanStorageKey(level, s1))).toEqual({ MON: [first] });
    expect(plan.planReady).toBe(true);
});

test('清空現行清單時中斷，重試不以空週課表覆蓋衝突備份', async () => {
    mockStorage.set(current, [first]);
    mockStorage.set(history, [second]);
    mockStorage.set(stamp, { year: 2026, sem: '1' });
    mockStorage.set(week, { MON: [first] });
    mockFailedKey = current;
    await openPlan();
    expect(plan.planLoadError).toBeInstanceOf(Error);
    mockFailedKey = null;
    await openPlan();
    expect(mockStorage.get(backup)).toEqual({ planList: [first], weekPlan: { MON: [first] } });
    expect(mockStorage.get(history)).toEqual([second]);
    expect(plan.planReady).toBe(true);
});

test('同科全加後只計一次學分，單刪及全刪均可重開讀回', async () => {
    mockData.activeCatalog.Courses.push({ ...first, ...slot, Day: 'TUE', Section: '003' });
    await openPlan();
    await act(async () => {
        await plan.addAllSections('CISC1000', { '001': [first], '003': [{ ...first, Section: '003' }] });
    });
    expect(plan.planSlots).toHaveLength(2);
    expect(plan.planCredits.units).toBe(3);
    await act(async () => { await plan.dropCourse(first); });
    await openPlan();
    expect(plan.planList).toEqual([{ ...first, Section: '003' }]);
    await act(async () => { await plan.dropAllSections('CISC1000'); });
    await openPlan();
    expect(plan.planReady).toBe(true);
    expect(plan.planList).toEqual([]);
    expect(mockStorage.get(week)).toEqual([]);
});

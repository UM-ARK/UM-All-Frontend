import {
    getCoursePlanBackupStorageKey,
    getCoursePlanPeriodStorageKey,
    getCoursePlanStorageKey,
    getCourseWeekPlanStorageKey,
    PROGRAMME_LEVELS,
} from '../courseProgramme';
import {reconcileCurrentCoursePlan} from '../reconcileCurrentCoursePlan';
import {getLocalStorage, setLocalStorage} from '../storageKits';

jest.mock('../storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorage: jest.fn(),
}));

const undergraduate = PROGRAMME_LEVELS.undergraduate;
const currentS2 = {year: 2026, sem: '2', academicYear: '26/27'};
const s1Plan = [{'Course Code': 'CHLL1006', Section: '001'}];
const s1WeekPlan = {MON: [{'Course Code': 'CHLL1006', Section: '001'}]};
const s2Catalog = [
    {
        'Course Code': 'CHLL1000',
        Section: '001',
        Day: 'MON',
        'Time From': '08:30',
        'Time To': '09:45',
    },
];
const overlappingCatalog = [
    {
        'Course Code': 'CHLL1006',
        Section: '001',
        Day: 'WED',
        'Time From': '10:00',
        'Time To': '11:15',
    },
];

const createStorage = (initial = {}) => {
    const storage = new Map(
        Object.entries(initial).map(([key, value]) => [
            key,
            JSON.stringify(value),
        ]),
    );
    getLocalStorage.mockImplementation(async key => {
        const raw = storage.get(key);
        return raw === undefined ? undefined : JSON.parse(raw);
    });
    setLocalStorage.mockImplementation(async (key, value) => {
        storage.set(key, JSON.stringify(value));
        return 'ok';
    });
    return storage;
};

describe('reconcileCurrentCoursePlan', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('學期標記相符時保留現行排課', async () => {
        createStorage({
            [getCoursePlanStorageKey(undergraduate)]: s1Plan,
            [getCoursePlanPeriodStorageKey(undergraduate)]: {
                year: 2026,
                sem: '2',
            },
        });

        await expect(
            reconcileCurrentCoursePlan({
                programmeLevel: undergraduate,
                currentPeriod: currentS2,
                catalogCourses: overlappingCatalog,
            }),
        ).resolves.toEqual({
            planList: s1Plan,
            didArchive: false,
            archivedPeriod: null,
        });
    });

    test('從 S1 滾到 S2 時把排課封存到歷史課表並清空現行課表', async () => {
        createStorage({
            [getCoursePlanStorageKey(undergraduate)]: s1Plan,
            [getCourseWeekPlanStorageKey(undergraduate)]: s1WeekPlan,
            [getCoursePlanPeriodStorageKey(undergraduate)]: {
                year: 2026,
                sem: '1',
            },
        });

        await expect(
            reconcileCurrentCoursePlan({
                programmeLevel: undergraduate,
                currentPeriod: currentS2,
                catalogCourses: overlappingCatalog,
            }),
        ).resolves.toEqual({
            planList: [],
            didArchive: true,
            archivedPeriod: {year: 2026, sem: '1'},
        });

        await expect(
            getLocalStorage(getCoursePlanStorageKey(undergraduate)),
        ).resolves.toEqual([]);
        await expect(
            getLocalStorage(
                getCoursePlanStorageKey(undergraduate, {
                    isHistorical: true,
                    year: 2026,
                    sem: '1',
                }),
            ),
        ).resolves.toEqual(s1Plan);
        await expect(
            getLocalStorage(
                getCourseWeekPlanStorageKey(undergraduate, {
                    isHistorical: true,
                    year: 2026,
                    sem: '1',
                }),
            ),
        ).resolves.toEqual(s1WeekPlan);
        await expect(
            getLocalStorage(getCoursePlanPeriodStorageKey(undergraduate)),
        ).resolves.toEqual({year: 2026, sem: '2'});
    });

    test('沒有學期標記且課程對不上新課表時，封存到上一學期', async () => {
        createStorage({
            [getCoursePlanStorageKey(undergraduate)]: s1Plan,
        });

        await expect(
            reconcileCurrentCoursePlan({
                programmeLevel: undergraduate,
                currentPeriod: currentS2,
                catalogCourses: s2Catalog,
            }),
        ).resolves.toEqual({
            planList: [],
            didArchive: true,
            archivedPeriod: {year: 2026, sem: '1'},
        });
        await expect(
            getLocalStorage(
                getCoursePlanStorageKey(undergraduate, {
                    isHistorical: true,
                    year: 2026,
                    sem: '1',
                }),
            ),
        ).resolves.toEqual(s1Plan);
    });

    test('沒有學期標記但課程都在新課表時視為當前學期', async () => {
        createStorage({
            [getCoursePlanStorageKey(undergraduate)]: s1Plan,
        });

        await expect(
            reconcileCurrentCoursePlan({
                programmeLevel: undergraduate,
                currentPeriod: currentS2,
                catalogCourses: overlappingCatalog,
            }),
        ).resolves.toEqual({
            planList: s1Plan,
            didArchive: false,
            archivedPeriod: null,
        });
        await expect(
            getLocalStorage(getCoursePlanPeriodStorageKey(undergraduate)),
        ).resolves.toEqual({year: 2026, sem: '2'});
        await expect(
            getLocalStorage(
                getCoursePlanStorageKey(undergraduate, {
                    isHistorical: true,
                    year: 2026,
                    sem: '1',
                }),
            ),
        ).resolves.toBeUndefined();
    });

    test('課表資料尚未就緒時不寫入學期標記，以免誤判', async () => {
        createStorage({
            [getCoursePlanStorageKey(undergraduate)]: s1Plan,
        });

        await expect(
            reconcileCurrentCoursePlan({
                programmeLevel: undergraduate,
                currentPeriod: currentS2,
                catalogCourses: [],
            }),
        ).resolves.toEqual({
            planList: s1Plan,
            didArchive: false,
            archivedPeriod: null,
        });
        await expect(
            getLocalStorage(getCoursePlanPeriodStorageKey(undergraduate)),
        ).resolves.toBeUndefined();
    });

    test('本機已排 S2，啟動時載入較舊的 S1 目錄不會倒退或改寫課表', async () => {
        const plan = [{'Course Code': 'CHLL1000', Section: '001'}];
        createStorage({
            [getCoursePlanStorageKey(undergraduate)]: plan,
            [getCoursePlanPeriodStorageKey(undergraduate)]: currentS2,
        });

        await expect(reconcileCurrentCoursePlan({
            programmeLevel: undergraduate,
            currentPeriod: {year: 2026, sem: '1'},
            catalogCourses: overlappingCatalog,
        })).rejects.toThrow('課程目錄早於');
        await expect(reconcileCurrentCoursePlan({
            programmeLevel: undergraduate,
            currentPeriod: currentS2,
            catalogCourses: s2Catalog,
        })).resolves.toMatchObject({planList: plan, didArchive: false});
        expect(setLocalStorage).not.toHaveBeenCalled();
    });

    test('封存寫入失敗時保留現行課表及學期標記', async () => {
        createStorage({
            [getCoursePlanStorageKey(undergraduate)]: s1Plan,
            [getCourseWeekPlanStorageKey(undergraduate)]: s1WeekPlan,
            [getCoursePlanPeriodStorageKey(undergraduate)]: {year: 2026, sem: '1'},
        });
        setLocalStorage.mockResolvedValueOnce(new Error('儲存失敗'));
        await expect(reconcileCurrentCoursePlan({
            programmeLevel: undergraduate,
            currentPeriod: currentS2,
            catalogCourses: s2Catalog,
        })).rejects.toThrow('儲存失敗');
        expect(setLocalStorage).toHaveBeenCalledTimes(1);
        await expect(getLocalStorage(getCoursePlanStorageKey(undergraduate))).resolves.toEqual(s1Plan);
    });

    test('歷史課表已有另一份排課時先另存備份，再切換學期', async () => {
        const existingHistorical = [
            {'Course Code': 'HIST1000', Section: '002'},
        ];
        createStorage({
            [getCoursePlanStorageKey(undergraduate)]: s1Plan,
            [getCourseWeekPlanStorageKey(undergraduate)]: s1WeekPlan,
            [getCoursePlanPeriodStorageKey(undergraduate)]: {
                year: 2026,
                sem: '1',
            },
            [getCoursePlanStorageKey(undergraduate, {
                isHistorical: true,
                year: 2026,
                sem: '1',
            })]: existingHistorical,
        });

        await expect(
            reconcileCurrentCoursePlan({
                programmeLevel: undergraduate,
                currentPeriod: currentS2,
                catalogCourses: s2Catalog,
            }),
        ).resolves.toEqual({
            planList: [],
            didArchive: true,
            archivedPeriod: {year: 2026, sem: '1', hasBackup: true},
        });
        await expect(
            getLocalStorage(
                getCoursePlanStorageKey(undergraduate, {
                    isHistorical: true,
                    year: 2026,
                    sem: '1',
                }),
            ),
        ).resolves.toEqual(existingHistorical);
        await expect(
            getLocalStorage(getCoursePlanBackupStorageKey(undergraduate, {
                isHistorical: true,
                year: 2026,
                sem: '1',
            })),
        ).resolves.toEqual({planList: s1Plan, weekPlan: s1WeekPlan});
        await expect(
            getLocalStorage(getCoursePlanStorageKey(undergraduate)),
        ).resolves.toEqual([]);
        await expect(
            getLocalStorage(getCourseWeekPlanStorageKey(undergraduate)),
        ).resolves.toEqual([]);
        await expect(
            getLocalStorage(getCoursePlanPeriodStorageKey(undergraduate)),
        ).resolves.toEqual({year: 2026, sem: '2'});
    });
});

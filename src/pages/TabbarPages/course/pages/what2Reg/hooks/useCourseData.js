import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    adddropCatalog as bundledAdddropCatalog,
    postgraduateCatalog as bundledPostgraduateCatalog,
    preenrollCatalog as bundledPreenrollCatalog,
} from '../../../../../../static/UMCourses/courseCatalogs';
import {
    createCourseCatalogSession,
    getHistoricalCourseCatalog,
    getRecentCoursePeriods,
    subscribeCourseCatalogUpdate,
} from '../../../../../../utils/checkCoursesKits';
import { getLocalStorage } from '../../../../../../utils/storageKits';
import { useProgrammeLevel } from '../../../../../../contexts/ProgrammeLevelContext';
import {
    getCourseFilterStorageKey,
    PROGRAMME_LEVELS,
} from '../../../../../../utils/courseProgramme';
import { defaultFilterOptions } from '../constants/options';

const getCatalogMetadata = (
    preenrollCatalog,
    adddropCatalog,
    postgraduateCatalog,
    activeCatalog,
) => ({
    pre: {
        updateTime: preenrollCatalog.updateTime,
        academicYear: preenrollCatalog.academicYear,
        sem: preenrollCatalog.sem,
        revision: preenrollCatalog.revision,
    },
    adddrop: {
        updateTime: adddropCatalog.updateTime,
        academicYear: adddropCatalog.academicYear,
        sem: adddropCatalog.sem,
        revision: adddropCatalog.revision,
    },
    postgraduate: {
        updateTime: postgraduateCatalog.updateTime,
        academicYear: postgraduateCatalog.academicYear,
        sem: postgraduateCatalog.sem,
        revision: postgraduateCatalog.revision,
    },
    active: {
        updateTime: activeCatalog.updateTime,
        academicYear: activeCatalog.academicYear,
        sem: activeCatalog.sem,
        revision: activeCatalog.revision,
    },
});

// 相同目錄保留原有物件，避免重新建立課節索引及寫入週課表。
// 舊版接口的 revision 只有日期，同日亦可能有新課節。
const keepCatalog = next => current => (
    current.revision === next.revision && !next.revision.startsWith('legacy-') &&
    current.academicYear === next.academicYear && String(current.sem) === String(next.sem) &&
    current.updateTime === next.updateTime ? current : next
);

/**
 * 管理課程頁的資料生命週期
 * - 初始化：讀取本地/離線資料
 * - 刷新：頁面重回前景時檢查版本差異
 */
const useCourseData = () => {
    const { programmeLevel } = useProgrammeLevel();
    const session = useMemo(() => createCourseCatalogSession(programmeLevel), [programmeLevel]);
    const [courseMode, setCourseMode] = useState('ad');
    const [loadedProgrammes, setLoadedProgrammes] = useState({});
    const [preenrollCatalog, setPreenrollCatalog] = useState(
        bundledPreenrollCatalog,
    );
    const [adddropCatalog, setAdddropCatalog] = useState(
        bundledAdddropCatalog,
    );
    const [postgraduateCatalog, setPostgraduateCatalog] = useState(
        bundledPostgraduateCatalog,
    );
    const [selectedCoursePeriod, setSelectedCoursePeriod] = useState(null);
    const [historicalCatalog, setHistoricalCatalog] = useState(null);
    const [historicalCatalogStatus, setHistoricalCatalogStatus] = useState('idle');
    const historicalRequestIdRef = useRef(0);
    const catalogGeneration = useRef(0);
    const initRequestIdRef = useRef(0);
    const currentCatalog = programmeLevel === PROGRAMME_LEVELS.postgraduate
        ? postgraduateCatalog
        : adddropCatalog;
    const coursePeriodOptions = useMemo(
        () => getRecentCoursePeriods(currentCatalog),
        [currentCatalog],
    );
    const currentCoursePeriod = coursePeriodOptions[0] || null;
    const hasActiveHistoricalPeriod = selectedCoursePeriod?.isHistorical &&
        selectedCoursePeriod.programmeLevel === programmeLevel &&
        coursePeriodOptions.some(period => period.id === selectedCoursePeriod.id) &&
        historicalCatalog?.programmeLevel === programmeLevel &&
        historicalCatalog.year === selectedCoursePeriod.year &&
        String(historicalCatalog.sem) === selectedCoursePeriod.sem;
    const activeCoursePeriod = hasActiveHistoricalPeriod
        ? selectedCoursePeriod
        : currentCoursePeriod;
    const activeCatalog = hasActiveHistoricalPeriod ? historicalCatalog : currentCatalog;
    const catalogMetadata = useMemo(
        () => getCatalogMetadata(
            preenrollCatalog,
            adddropCatalog,
            postgraduateCatalog,
            activeCatalog,
        ),
        [
            adddropCatalog,
            postgraduateCatalog,
            preenrollCatalog,
            activeCatalog,
        ],
    );

    // 「current」跨學期不改名。以實際學期取消舊請求，仍在可選範圍的歷史學期可繼續查看。
    useEffect(() => {
        historicalRequestIdRef.current += 1;
        setHistoricalCatalogStatus('idle');
    }, [programmeLevel, currentCoursePeriod?.year, currentCoursePeriod?.sem]);

    useEffect(() => {
        if (selectedCoursePeriod && !hasActiveHistoricalPeriod) {
            setSelectedCoursePeriod(null);
            setHistoricalCatalog(null);
        }
    }, [selectedCoursePeriod, hasActiveHistoricalPeriod]);

    const applyCatalogs = useCallback(catalogs => {
        setPreenrollCatalog(keepCatalog(catalogs.preenrollCatalog));
        setAdddropCatalog(keepCatalog(catalogs.adddropCatalog));
    }, []);

    const applyPostgraduateCatalog = useCallback(result => {
        setPostgraduateCatalog(keepCatalog(result.catalog));
    }, []);

    useEffect(() => {
        const unsubscribe = subscribeCourseCatalogUpdate((version, catalogs) => {
            if (programmeLevel === PROGRAMME_LEVELS.postgraduate) {
                if (!catalogs.postgraduateCatalog) return;
                setPostgraduateCatalog(keepCatalog(catalogs.postgraduateCatalog));
            } else {
                if (!catalogs.adddropCatalog) return;
                applyCatalogs(catalogs);
            }
            // 防止較早開始的本機讀取把剛更新的目錄蓋回去。
            catalogGeneration.current += 1;
        }, { includeCatalogs: true });
        return () => {
            initRequestIdRef.current += 1;
            catalogGeneration.current += 1;
            unsubscribe();
        };
    }, [programmeLevel, applyCatalogs]);

    const initCourseData = useCallback(async () => {
        const requestId = ++initRequestIdRef.current;
        const localGeneration = catalogGeneration.current;
        const [localFilterOptions, catalogs] = await Promise.all([
            getLocalStorage(getCourseFilterStorageKey(PROGRAMME_LEVELS.undergraduate)),
            session.read(),
        ]);
        if (requestId !== initRequestIdRef.current) return;
        const nextFilterOptions = localFilterOptions?.mode ? localFilterOptions : defaultFilterOptions;
        setCourseMode(nextFilterOptions.mode);

        if (localGeneration === catalogGeneration.current) {
            if (programmeLevel === PROGRAMME_LEVELS.postgraduate) applyPostgraduateCatalog(catalogs);
            else applyCatalogs(catalogs);
        }
        setLoadedProgrammes(current => ({ ...current, [programmeLevel]: true }));
        return nextFilterOptions;
    }, [applyCatalogs, applyPostgraduateCatalog, programmeLevel, session]);

    const refreshCourseData = useCallback(async ({ force = false } = {}) => {
        const generation = catalogGeneration.current;
        const catalogs = await session.refresh({ force });
        if (generation === catalogGeneration.current) {
            if (programmeLevel === PROGRAMME_LEVELS.postgraduate) applyPostgraduateCatalog(catalogs);
            else applyCatalogs(catalogs);
        }
        return catalogs.checkSucceeded === true;
    }, [applyCatalogs, applyPostgraduateCatalog, programmeLevel, session]);

    const selectCoursePeriod = useCallback(async periodId => {
        const period = coursePeriodOptions.find(option => option.id === periodId);
        if (!period) {
            throw new Error('Unknown course period');
        }

        const requestId = historicalRequestIdRef.current + 1;
        historicalRequestIdRef.current = requestId;
        if (!period.isHistorical) {
            setSelectedCoursePeriod(null);
            setHistoricalCatalog(null);
            setHistoricalCatalogStatus('idle');
            return;
        }

        setHistoricalCatalogStatus('loading');
        try {
            const result = await getHistoricalCourseCatalog({
                programmeLevel,
                year: period.year,
                sem: period.sem,
            });
            if (historicalRequestIdRef.current !== requestId) {
                return;
            }
            setCourseMode('ad');
            setHistoricalCatalog(result.catalog);
            setSelectedCoursePeriod({ ...period, programmeLevel });
            setHistoricalCatalogStatus('idle');
        } catch (error) {
            if (historicalRequestIdRef.current !== requestId) {
                return;
            }
            setHistoricalCatalogStatus('error');
            throw error;
        }
    }, [coursePeriodOptions, programmeLevel]);

    return {
        courseMode,
        localCatalogReady: Boolean(loadedProgrammes[programmeLevel]),
        setCourseMode,
        preenrollCatalog,
        adddropCatalog,
        postgraduateCatalog,
        activeCatalog,
        catalogMetadata,
        coursePeriodOptions,
        activeCoursePeriod,
        isHistoricalPeriod: Boolean(hasActiveHistoricalPeriod),
        historicalCatalogStatus,
        selectCoursePeriod,
        initCourseData,
        refreshCourseData,
    };
};

export default useCourseData;

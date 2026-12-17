import { useEffect, useMemo, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';

import {
    getHistoricalCourseCatalog,
    getHistoricalCourseCatalogStorageKey,
} from '../../../../../utils/checkCoursesKits';

export const hasSections = rows => rows?.some(row => String(row.Section ?? '').trim());

// 只在計劃頁有缺課時預載。沿用歷史目錄的磁碟快取及並發請求，頁面只保留課號。
export default function usePreviousSections(courses, sectionsByCourseCode, programmeLevel, period) {
    const focused = useIsFocused();
    const [index, setIndex] = useState(null);
    const year = period?.year;
    const sem = period?.sem;
    const key = period ? getHistoricalCourseCatalogStorageKey(programmeLevel, year, sem) : null;
    const needed = useMemo(() => Boolean(key) && Object.keys(courses).some(
        code => !hasSections(sectionsByCourseCode[code]),
    ), [courses, key, sectionsByCourseCode]);
    const current = key && index?.key === key ? index : null;

    useEffect(() => {
        if (!focused || !needed || current) return;
        let cancelled = false;
        getHistoricalCourseCatalog({ programmeLevel, year, sem }).then(({ catalog }) => {
            if (cancelled) return;
            const codes = new Set();
            for (const row of catalog.Courses) {
                const code = row['Course Code']?.trim().toUpperCase();
                if (code && String(row.Section ?? '').trim()) codes.add(code);
            }
            setIndex({ key, codes });
        }).catch(() => {
            if (!cancelled) setIndex({ key, failed: true });
        });
        return () => { cancelled = true; };
    }, [current, focused, key, needed, programmeLevel, sem, year]);

    return {
        codes: current?.codes,
        loading: needed && !current,
        failed: current?.failed,
        retry: () => setIndex(null),
    };
}

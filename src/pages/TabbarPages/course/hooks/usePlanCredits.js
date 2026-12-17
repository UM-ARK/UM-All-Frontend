import { useMemo } from 'react';

import { PROGRAMME_LEVELS } from '../../../../utils/courseProgramme';

// 計劃與搵課共用同一份模擬課表學分，課節缺少學分時沿用預選目錄估算。
export default function usePlanCredits({ planCourseCodes, planSlots, programmeLevel, preenrollCatalog, activeCatalog }) {
    const preenrollCredits = useMemo(() => {
        const credits = new Map();
        if (programmeLevel === PROGRAMME_LEVELS.undergraduate) {
            for (const course of preenrollCatalog?.Courses || []) {
                credits.set(course['Course Code'], course['Credit Units']);
            }
        }
        return credits;
    }, [preenrollCatalog, programmeLevel]);

    return useMemo(() => {
        // 同一科可同時排入多個 Section，每科只計一次學分。
        const codes = new Set(planCourseCodes);
        const credits = new Map();
        for (const slot of planSlots) {
            if (String(slot['Credit Units'] ?? '').trim()) {
                credits.set(slot['Course Code'], slot['Credit Units']);
            }
        }
        let total = 0;
        let known = 0;
        let crossTerm = false;
        for (const code of codes) {
            const raw = credits.get(code) ?? preenrollCredits.get(code);
            if (!String(raw ?? '').trim() || !Number.isFinite(Number(raw))) {
                continue;
            }
            total += Number(raw);
            known += 1;
            if (!credits.has(code) && (
                preenrollCatalog.academicYear !== activeCatalog?.academicYear ||
                preenrollCatalog.sem !== activeCatalog?.sem
            )) {
                crossTerm = true;
            }
        }
        return { codes, courseCount: codes.size, knownCount: known, units: total, estimated: crossTerm };
    }, [planCourseCodes, planSlots, preenrollCredits, preenrollCatalog, activeCatalog]);
}

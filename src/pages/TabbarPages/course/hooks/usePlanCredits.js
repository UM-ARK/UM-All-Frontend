import { useMemo } from 'react';

import { PROGRAMME_LEVELS } from '../../../../utils/courseProgramme';
import { getBundledUndergraduateCredits } from '../../../../utils/checkCoursesKits';

const normalize = code => String(code ?? '').replace(/\s+/g, '').toUpperCase();
const hasUnits = value => Boolean(String(value ?? '').trim()) && Number.isFinite(Number(value));

// 計劃與搵課共用課表學分。部分本科必修科不經預選，須從澳大課程目錄補上。
export default function usePlanCredits({ planCourseCodes, planSlots, programmeLevel, preenrollCatalog, activeCatalog }) {
    const preenrollCredits = useMemo(() => {
        const credits = new Map();
        if (programmeLevel === PROGRAMME_LEVELS.undergraduate) {
            for (const course of preenrollCatalog?.Courses || []) {
                if (hasUnits(course['Credit Units'])) {
                    credits.set(normalize(course['Course Code']), Number(course['Credit Units']));
                }
            }
        }
        return credits;
    }, [preenrollCatalog, programmeLevel]);

    return useMemo(() => {
        // 同一科可同時排入多個 Section，每科只計一次學分。
        const codes = new Set(planCourseCodes.map(normalize));
        const credits = new Map();
        for (const slot of planSlots) {
            if (hasUnits(slot['Credit Units'])) {
                credits.set(normalize(slot['Course Code']), Number(slot['Credit Units']));
            }
        }
        let total = 0;
        const unitsByCode = new Map();
        const missingCodes = [];
        let crossTerm = false;
        for (const code of codes) {
            let units = credits.get(code);
            let source = activeCatalog;
            if (units == null && programmeLevel === PROGRAMME_LEVELS.undergraduate) {
                source = preenrollCatalog;
                units = preenrollCredits.get(code);
                if (units == null) {
                    source = getBundledUndergraduateCredits();
                    units = source.unitsByCode[code];
                }
            }
            if (!Number.isFinite(units)) {
                missingCodes.push(code);
                continue;
            }
            total += units;
            unitsByCode.set(code, units);
            if (source?.academicYear !== activeCatalog?.academicYear || source?.sem !== activeCatalog?.sem) {
                crossTerm = true;
            }
        }
        return { codes, courseCount: codes.size, missingCodes, units: total, unitsByCode, estimated: crossTerm };
    }, [planCourseCodes, planSlots, preenrollCredits, preenrollCatalog, activeCatalog, programmeLevel]);
}

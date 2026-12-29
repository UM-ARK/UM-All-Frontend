import { getCourseCodeCandidates } from '../../../../../utils/courseOfferings';
import { PROGRAMME_LEVELS } from '../../../../../utils/courseProgramme';

export function getStudyPlanHistoryPeriod(coursePlan) {
    const canLookUpSections = coursePlan?.catalogReady && coursePlan.historicalCatalogStatus !== 'loading' &&
        (coursePlan.programmeLevel === PROGRAMME_LEVELS.postgraduate || coursePlan.courseMode === 'ad');
    return canLookUpSections ? coursePlan.activeCoursePeriod : null;
}

export function alignStudyPlanCredits(plan, selectedCodes, planCredits, offeringIndex, programmeLevel) {
    const codes = new Set();
    const unitsByCode = new Map();
    const courses = plan?.courses ?? {};
    const matched = new Set();
    for (const timetableCode of planCredits.codes) {
        if (matched.has(timetableCode)) continue;
        const candidates = [...getCourseCodeCandidates(offeringIndex, programmeLevel, timetableCode)];
        for (const code of candidates) matched.add(code);
        // 已修科目仍保留排課紀錄，由進度計算排除。新舊課號並存時只取一份學分。
        const planCode = candidates.find(code => courses[code]?.status === 'Complete' || selectedCodes.has(code))
            ?? candidates.find(code => courses[code] && planCredits.codes.has(code))
            ?? candidates.find(code => courses[code])
            ?? timetableCode;
        codes.add(planCode);
        const source = planCredits.unitsByCode.has(planCode) ? planCode
            : candidates.find(code => planCredits.unitsByCode.has(code));
        if (source) unitsByCode.set(planCode, planCredits.unitsByCode.get(source));
    }
    return { codes, unitsByCode };
}

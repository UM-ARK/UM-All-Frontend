import { withStudyPlanElectives } from './studyPlanElectives';

// 校方數字保持原樣，每次從匯入紀錄和目前勾選重新推算。
export function getStudyPlanProgress(plan, selectedCodes, activeCredits, sectionsByCourseCode) {
    if (!plan || (!selectedCodes.size && !activeCredits)) return plan;

    const completed = selectedCodes.size ? applyCourses(plan, selectedCodes) : plan;
    if (!activeCredits) return completed;

    // 課表負荷包含未能歸類的課程，只有符合分組要求的部分可抵扣畢業學分。
    const codes = new Set();
    let units = 0;
    let missing = false;
    for (const code of activeCredits.codes) {
        const course = plan.courses[code];
        if (selectedCodes.has(code) || course?.status === 'Complete') continue;
        codes.add(code);
        const value = activeCredits.unitsByCode.get(code) ?? course?.credits;
        if (Number.isFinite(value)) units += value;
        else missing = true;
    }
    const explicit = applyCourses(completed, codes, activeCredits.unitsByCode);
    const projected = withStudyPlanElectives(explicit, activeCredits, sectionsByCourseCode);
    return { ...projected, inProgress: { units, missing, count: codes.size } };
}

function applyCourses(plan, codes, timetableUnits) {
    const credits = { ...plan.credits };
    const counted = new Set();
    let extra = 0;

    function visit(node, batch) {
        if (node.code) {
            const course = plan.courses[node.code];
            const value = timetableUnits?.get(node.code) ?? course?.credits;
            if (codes.has(node.code) && !counted.has(node.code) &&
                course?.status !== 'Complete' && Number.isFinite(value)) {
                batch.push({ code: node.code, credits: value });
            }
            return node;
        }
        if (!node.children?.length || node.status === 'Complete' || node.manualComplete) return node;

        const additions = [];
        const children = node.children.map(child => visit(child, additions));
        if (!additions.length) return { ...node, children };

        const required = node.required ?? {};
        const earned = node.earned ?? {};
        let remaining = (required.credits ?? Infinity) - (earned.credits ?? 0);
        const slots = (required.courses ?? Infinity) - (earned.courses ?? 0);
        const accepted = [];
        for (const course of new Map(additions.map(item => [item.code, item])).values()) {
            if (accepted.length >= slots || remaining <= 0) break;
            const units = Math.min(course.credits, remaining);
            accepted.push({ ...course, credits: units });
            remaining -= units;
        }
        if (!node.type) {
            batch.push(...accepted);
            return { ...node, children };
        }
        if (!accepted.length) return { ...node, children };

        const units = accepted.reduce((sum, item) => sum + item.credits, 0);
        const category = credits[node.type];
        const added = category ? Math.max(0, Math.min(units, category.required - category.earned)) : 0;
        if (timetableUnits && !added) return node;
        for (const item of accepted) counted.add(item.code);
        if (added > 0) {
            credits[node.type] = { ...category, earned: category.earned + added, manual: true };
            extra += added;
        }
        if (timetableUnits) return { ...node, children, inProgressUnits: added, inProgressCourses: accepted.length };
        const estimate = {
            credits: (earned.credits ?? 0) + units,
            courses: (earned.courses ?? 0) + accepted.length,
        };
        const complete = (required.credits != null || required.courses != null) &&
            estimate.credits >= (required.credits ?? 0) && estimate.courses >= (required.courses ?? 0);
        return { ...node, children, earned: estimate, manualComplete: complete };
    }

    const years = plan.years.map(year => visit(year, []));
    // 預計抵扣只影響剩餘學分，保留已完成數字及狀態。
    if (timetableUnits) return { ...plan, years, projectedUnits: extra };
    if (credits.Total && extra > 0) {
        credits.Total = {
            ...credits.Total,
            earned: credits.Total.earned + extra,
        };
    }
    return { ...plan, years, credits, manualCredits: extra };
}

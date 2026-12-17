import { geClassMap } from '../what2Reg/constants/maps';

const electiveTitles = Object.fromEntries(Object.entries(geClassMap).map(([prefix, label]) =>
    [prefix, `GE - ${label.split(' - ')[1]} (Electives)`]));

function isComplete(node) {
    return node.status === 'Complete' || node.status === 'Fulfilled' || node.manualComplete;
}

function getRemaining(node, unit) {
    return Math.max(0, Math.min(node.needs?.[unit] ?? Infinity,
        (node.required?.[unit] ?? Infinity) - (node.earned?.[unit] ?? 0)));
}

// 已列明課號的科目先由進度計算分配，只有尚餘的 GE 選修空位可作推算。
export function withStudyPlanElectives(plan, activeCredits, sectionsByCourseCode) {
    if (!plan?.credits.GE || !activeCredits || !sectionsByCourseCode) return plan;

    const candidates = [];
    for (const code of activeCredits.codes) {
        const title = electiveTitles[code.slice(0, 4)];
        if (!title || plan.courses[code]) continue;
        const row = sectionsByCourseCode?.[code]?.find(section => section['Course Type'] === 'GE Course');
        const credits = activeCredits.unitsByCode.get(code);
        if (row && Number.isFinite(credits) && credits > 0) candidates.push({ code, title, row, credits });
    }
    if (!candidates.length) return plan;

    function projectedGE(node) {
        if (node.type) return node.type === 'GE' ? node.inProgressUnits ?? 0 : 0;
        return node.children?.reduce((sum, child) => sum + projectedGE(child), 0) ?? 0;
    }
    let geCreditsLeft = plan.credits.GE.required - plan.credits.GE.earned -
        plan.years.reduce((sum, node) => sum + projectedGE(node), 0);
    const courses = { ...plan.courses };
    let added = 0;

    function visit(node, scope) {
        if (node.code || isComplete(node)) return node;
        if (node.type && node.type !== 'GE') return node;
        const before = added;
        if (node.type === 'GE') {
            scope = {
                courses: getRemaining(node, 'courses') - (node.inProgressCourses ?? 0),
                credits: getRemaining(node, 'credits') - (node.inProgressUnits ?? 0),
            };
        }
        if (scope && !node.children?.length && (node.required?.courses > 0 || node.required?.credits > 0)) {
            let coursesLeft = getRemaining(node, 'courses');
            let creditsLeft = getRemaining(node, 'credits');
            const children = [];
            for (const { code, title, row, credits } of candidates) {
                if (title !== node.title || courses[code]) continue;
                const accepted = Math.min(geCreditsLeft, scope.credits, creditsLeft, credits);
                if (scope.courses <= 0 || coursesLeft <= 0 || accepted <= 0) break;
                courses[code] = { title: row['Course Title'] || code, credits, status: null, projectedElective: true };
                children.push({ code });
                coursesLeft -= 1;
                creditsLeft -= accepted;
                scope.courses -= 1;
                scope.credits -= accepted;
                geCreditsLeft -= accepted;
                added += accepted;
            }
            if (children.length) return { ...node, children };
        }
        const children = node.children?.map(child => visit(child, scope));
        if (added === before) return node;
        if (node.type === 'GE') {
            return { ...node, children, inProgressUnits: (node.inProgressUnits ?? 0) + added - before };
        }
        return { ...node, children };
    }

    const years = plan.years.map(node => visit(node));
    return added ? { ...plan, courses, years, projectedUnits: plan.projectedUnits + added } : plan;
}

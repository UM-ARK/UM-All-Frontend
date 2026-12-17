// 校方數字保持原樣，每次從匯入紀錄和目前勾選重新推算。
export function getStudyPlanProgress(plan, selectedCodes) {
    if (!plan || !selectedCodes.size) return plan;

    const credits = { ...plan.credits };
    const counted = new Set();
    let extra = 0;
    let finished = 0;

    // 個人預估按課號計一次，與下方分組的選修名額分開處理。
    function addCredits(code, type) {
        const category = credits[type];
        const course = plan.courses[code];
        if (!category || counted.has(code) || course?.status === 'Complete' || !course?.credits) return;
        counted.add(code);
        const added = Math.max(0, Math.min(course.credits, category.required - category.earned));
        const moved = course.status === 'In Progress' ? Math.min(added, category.inProgress ?? 0) : 0;
        credits[type] = {
            ...category,
            earned: category.earned + added,
            inProgress: (category.inProgress ?? 0) - moved,
            manual: category.manual || added > 0,
        };
        extra += added;
        finished += moved;
    }

    function visit(node, batch, type) {
        if (node.code) {
            const course = plan.courses[node.code];
            if (selectedCodes.has(node.code) && !counted.has(node.code) &&
                course?.status !== 'Complete' && course?.credits != null) {
                addCredits(node.code, type);
                batch.push(course);
            }
            return node;
        }
        if (!node.children?.length) return node;

        const additions = [];
        const children = node.children.map(child => visit(child, additions, node.type || type));
        if (!additions.length || node.status === 'Complete') return node;

        const required = node.required ?? {};
        const earned = node.earned ?? {};
        let remaining = (required.credits ?? Infinity) - (earned.credits ?? 0);
        const slots = (required.courses ?? Infinity) - (earned.courses ?? 0);
        const accepted = [];
        for (const course of additions) {
            if (accepted.length >= slots || remaining <= 0) break;
            const units = Math.min(course.credits, remaining);
            accepted.push({ ...course, credits: units });
            remaining -= units;
        }
        batch.push(...accepted);
        if (!node.type || !accepted.length) return { ...node, children };

        const units = accepted.reduce((sum, item) => sum + item.credits, 0);
        const estimate = {
            credits: (earned.credits ?? 0) + units,
            courses: (earned.courses ?? 0) + accepted.length,
        };
        const complete = (required.credits != null || required.courses != null) &&
            estimate.credits >= (required.credits ?? 0) && estimate.courses >= (required.courses ?? 0);
        return { ...node, children, earned: estimate, manualComplete: complete };
    }

    const years = plan.years.map(year => visit(year, []));
    if (credits.Total && extra > 0) {
        credits.Total = {
            ...credits.Total,
            earned: credits.Total.earned + extra,
            inProgress: Math.max(0, credits.Total.inProgress - finished),
        };
    }
    return { ...plan, years, credits, manualCredits: extra };
}

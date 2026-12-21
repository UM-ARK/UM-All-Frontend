import groupBy from 'lodash/groupBy';

import { getSectionConflicts, getSectionFilterStatus } from '../../../hooks/useConflict';
import { hasTimetableSlot } from '../../../utils/resolveCoursePlan';

export function getManualCourseResults(courses, sectionsByCourseCode, planSlots, timeFilter) {
    const selected = new Map();
    for (const slot of planSlots) {
        const code = slot['Course Code'];
        if (!selected.has(code)) selected.set(code, new Set());
        selected.get(code).add(slot.Section);
    }

    return courses.map(course => {
        const code = course['Course Code'];
        const groups = groupBy(sectionsByCourseCode[code], 'Section');
        const enrolled = selected.get(code);
        // 單班加課會替換同科的原班別，不能把即將移除的班別計作衝突。
        const otherCourses = enrolled ? planSlots.filter(slot => slot['Course Code'] !== code) : planSlots;
        const sections = [];
        const counts = { match: 0, conflict: 0, added: 0, time: 0 };
        for (const section of Object.keys(groups).sort()) {
            const slots = groups[section];
            const added = enrolled?.has(section);
            const comparedSlots = added ? planSlots : otherCourses;
            // 星期和時段只決定是否展示，仍須檢查同一班別整週的課節。
            const status = getSectionFilterStatus({ sectionSlots: slots, planSlots: comparedSlots, timeFilter });
            if (!status) continue;
            const kind = added ? 'added' : status === 'match' && !slots.every(hasTimetableSlot) ? 'time' : status;
            counts[kind] += 1;
            sections.push({ section, slots, kind, conflict: status === 'conflict' });
        }
        return { code, course, groups, sections, counts, enrolled, otherCourses };
    });
}

export function getConflictLabels(item, planSlots) {
    return [...new Set(getSectionConflicts(item.slots, planSlots)
        .map(slot => `${slot.courseCode} · ${slot.section}`))].join('、');
}

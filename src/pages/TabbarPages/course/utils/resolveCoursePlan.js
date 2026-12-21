import { parseTimeToMinutes } from '../hooks/useConflict';
import { withImportedMeetingType } from './importedTimetable';

const weekdays = new Set(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);

export const hasTimetableSlot = slot => {
    const start = parseTimeToMinutes(slot['Time From']);
    const end = parseTimeToMinutes(slot['Time To']);
    return weekdays.has(slot.Day) && start !== null && end !== null && start < end;
};

// 保留原始排課供目錄更新後還原，畫面只使用本學期可顯示的課節。
export const resolveCoursePlan = (savedPlan, scope, sectionsByCourseCode) => {
    const planList = [];
    const planSlots = [];
    const codes = new Set();
    const seen = new Set();
    if (savedPlan?.scope === scope) {
        for (const item of savedPlan.items) {
            const code = item?.['Course Code'];
            const section = item?.Section;
            const key = `${code}\u0000${section}`;
            if (!code || !section || seen.has(key)) {
                continue;
            }
            seen.add(key);
            const slots = (sectionsByCourseCode[code] || []).filter(
                slot => slot.Section === section && hasTimetableSlot(slot),
            );
            if (slots.length > 0) {
                planList.push(item);
                for (const slot of slots) {
                    planSlots.push(withImportedMeetingType(slot, slots, item.importedTimetable?.meetings));
                }
                codes.add(code);
            }
        }
    }
    return { planList, planSlots, planCourseCodes: [...codes] };
};

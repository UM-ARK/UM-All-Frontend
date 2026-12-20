import { getSlotKey, parseTimeToMinutes } from '../../../hooks/useConflict';

function getMeetingKey(slot) {
    const start = parseTimeToMinutes(slot['Time From']);
    const end = parseTimeToMinutes(slot['Time To']);
    return start === null || end === null ? null : [slot.Day, slot['Course Code'], start, end].join('-');
}

export function getCourseChanges(previousSlots, nextSlots) {
    const previousByKey = new Map(previousSlots.map(slot => [getSlotKey(slot), slot]));
    const nextByKey = new Map(nextSlots.map(slot => [getSlotKey(slot), slot]));
    const departures = [...previousByKey].filter(([key]) => !nextByKey.has(key));
    const arrivals = new Map(
        [...nextByKey].filter(([key]) => !previousByKey.has(key)),
    );
    // 同一門課原時段換班時保留卡底，每張舊卡只配對一次。
    const replacements = new Map();
    if (departures.length && arrivals.size) {
        const byMeeting = new Map();
        departures.forEach(([key, slot]) => {
            const meeting = getMeetingKey(slot);
            if (!meeting) return;
            if (!byMeeting.has(meeting)) byMeeting.set(meeting, []);
            byMeeting.get(meeting).push(key);
        });
        arrivals.forEach((slot, key) => {
            const previousKey = byMeeting.get(getMeetingKey(slot))?.pop();
            if (previousKey) replacements.set(key, previousKey);
        });
    }

    return {
        arrivals,
        departures,
        replacements,
    };
}

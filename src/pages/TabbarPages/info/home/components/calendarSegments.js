import moment from 'moment';

export const isImportantEvent = event => {
    const summary = event.summary.toUpperCase();
    return summary.includes('EXAM') || (summary.includes('SEMESTER') && !summary.includes('BREAK'));
};

export const buildCalendarSegments = calendar => {
    const seenEvents = new Set();
    const boundaries = new Map();
    const sortedEvents = [];

    calendar.forEach((event, index) => {
        // 多日事件逐日展開，保留最早出現的一筆以取得完整區間。
        const key = `${event.endDate}\u0000${event.summary}\u0000${event.summary_cn || ''}`;
        if (seenEvents.has(key)) {return;}
        seenEvents.add(key);

        const start = moment.parseZone(event.startDate);
        const end = moment.parseZone(event.endDate);
        boundaries.set(start.valueOf(), event.startDate);
        boundaries.set(end.valueOf(), event.endDate);
        sortedEvents.push({
            event,
            index,
            start: start.valueOf(),
            end: end.valueOf(),
            duration: end.diff(start, 'days', true),
            isImportant: isImportantEvent(event),
        });
    });

    sortedEvents.sort((a, b) => a.duration - b.duration || Number(b.isImportant) - Number(a.isImportant) || a.index - b.index);
    const times = [...boundaries.keys()].sort((a, b) => a - b);
    const segments = [];

    // 只為有事件涵蓋的相鄰邊界建立日期格。
    for (let i = 1; i < times.length; i++) {
        const start = times[i - 1];
        const end = times[i];
        const activeEvents = sortedEvents.filter(item => item.start <= start && item.end >= end);
        if (!activeEvents.length) {continue;}

        const events = activeEvents.map(item => item.event);
        segments.push({
            startDate: boundaries.get(start),
            endDate: boundaries.get(end),
            events,
            primaryEvent: events[0],
            secondaryEvents: events.slice(1),
            isImportant: activeEvents.some(item => item.isImportant),
        });
    }

    return segments;
};

export const getDisplayDateRange = ({ startDate, endDate }) => {
    const start = moment.parseZone(startDate);
    // 校曆的結束日期為排除邊界，顯示時改用最後包含的一天。
    const last = moment.parseZone(endDate).subtract(1, 'day');
    const isRange = last.isAfter(start, 'day');
    const endFormat = start.isSame(last, 'month') ? 'D' : 'M/D';
    const label = isRange ? `${start.format('M/D')}–${last.format(endFormat)}` : start.format('M/D');
    return { start, last, isRange, label };
};

export const getCurrentSelection = (segments, now = moment()) => {
    // 日期格依序排列，首個尚未結束的區段就是當前或下一個日程。
    const index = segments.findIndex(item => now.isBefore(item.endDate));
    return index === -1 ? Math.max(0, segments.length - 1) : index;
};

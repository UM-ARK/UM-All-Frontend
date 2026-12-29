const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const DAY_MINUTES = 24 * 60;

function daysFor(selector) {
    if (!selector) { return DAYS.map((_, index) => index); }
    const days = [];
    for (const range of selector.split(',')) {
        const [from, to = from, extra] = range.split('-');
        if (extra !== undefined) { return null; }
        const first = DAYS.indexOf(from);
        const last = DAYS.indexOf(to);
        if (first < 0 || last < 0) { return null; }
        const length = (last - first + 7) % 7;
        for (let offset = 0; offset <= length; offset++) {
            days.push((first + offset) % 7);
        }
    }
    return days;
}

function formatMinutes(minutes) {
    const hours = String(Math.floor(minutes / 60)).padStart(2, '0');
    return hours + ':' + String(minutes % 60).padStart(2, '0');
}

// 只處理校園快照中的每週時段。特別日期、假期或未能理解的標記不推算營業狀態。
export function getHoursToday(hours, now = new Date()) {
    if (typeof hours !== 'string' || !hours.trim()) { return null; }
    if (hours.trim() === '24/7') { return {open: true, text: '24/7'}; }
    const local = new Date(now.getTime() + 8 * 60 * 60 * 1000);
    const day = local.getUTCDay();
    const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
    const periods = [];
    const rules = hours.trim().split(/\s*;\s*|\s+(?=[A-Z][a-z][,\s-])/);
    for (const rule of rules) {
        const match = rule.match(/^(?:([A-Z][a-z](?:[,-][A-Z][a-z])*)\s+)?(\d.*)$/);
        if (!match) { return null; }
        const days = daysFor(match[1]);
        if (!days) { return null; }
        for (const range of match[2].split(/\s*,\s*|\s+/)) {
            const time = range.match(/^(\d{1,2}):([0-5]\d)-(\d{1,2}):([0-5]\d)$/);
            if (!time) { return null; }
            const start = Number(time[1]) * 60 + Number(time[2]);
            const end = Number(time[3]) * 60 + Number(time[4]);
            if (start >= DAY_MINUTES || end > DAY_MINUTES || start === end) { return null; }
            if (days.includes(day)) {
                periods.push([start, end < start ? DAY_MINUTES : end]);
            }
            if (end < start && end > 0 && days.includes((day + 6) % 7)) {
                periods.push([0, end]);
            }
        }
    }
    periods.sort((a, b) => a[0] - b[0]);
    return {
        open: periods.some(([start, end]) => start <= minutes && minutes < end),
        text: periods.map(([start, end]) => formatMinutes(start) + '–' + formatMinutes(end)).join('、'),
    };
}

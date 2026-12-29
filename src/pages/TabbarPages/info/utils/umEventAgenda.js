import moment from 'moment-timezone';

export const LONG_RUNNING_EVENT_DAYS = 7;

const MACAU_OFFSET = 8;
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_TC = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

const readDay = value => {
    if (typeof value !== 'string') {
        return null;
    }
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : null;
};

/** 以日曆日計算，首尾兩日都計入。 */
export const getEventSpanDays = event => {
    const start = readDay(event?.common?.dateFrom);
    const end = readDay(event?.common?.dateTo) || start;
    if (!start || end < start) {return 0;}
    const from = moment.utc(start, 'YYYY-MM-DD', true);
    if (!from.isValid()) {return 0;}
    if (start === end) {return 1;}
    const to = moment.utc(end, 'YYYY-MM-DD', true);
    return to.isValid() ? to.diff(from, 'days') + 1 : 0;
};

export const isLongRunningEvent = event => getEventSpanDays(event) > LONG_RUNNING_EVENT_DAYS;

/** timeFrom／timeTo 的日期是佔位，只取字串裡的鐘點。 */
export const readEventClock = value => {
    if (typeof value !== 'string') {
        return null;
    }
    const match = value.match(/T(\d{2}):(\d{2})/);
    return match ? `${match[1]}:${match[2]}` : null;
};

export const readRecurringWeekdays = value => {
    const source = Array.isArray(value)
        ? value
        : typeof value === 'number'
            ? [value]
            : typeof value === 'string' && value.trim()
                ? value.split(/[,、\s]+/)
                : [];
    return [...new Set(
        source
            .map(item => Number(String(item).trim()))
            .filter(day => day >= 1 && day <= 7),
    )];
};

const addDays = (day, amount) => (
    moment(day, 'YYYY-MM-DD').add(amount, 'days').format('YYYY-MM-DD')
);

const eachDay = (start, end) => {
    if (!start || !end || start > end) {
        return [];
    }
    const days = [];
    let cursor = start;
    while (cursor <= end) {
        days.push(cursor);
        cursor = addDays(cursor, 1);
    }
    return days;
};

const macauStamp = now => {
    const macau = moment(now).utcOffset(MACAU_OFFSET);
    return {
        today: macau.format('YYYY-MM-DD'),
        clock: macau.format('HH:mm'),
    };
};

export const formatAgendaDate = (day, language) => {
    const parsed = moment(day, 'YYYY-MM-DD');
    if (!parsed.isValid()) {
        return '';
    }
    if (language === 'en') {
        return `${MONTHS_EN[parsed.month()]} ${parsed.date()}`;
    }
    return `${parsed.month() + 1}月${parsed.date()}日`;
};

export const formatAgendaWeekday = (day, language) => {
    const parsed = moment(day, 'YYYY-MM-DD');
    if (!parsed.isValid()) {
        return '';
    }
    const index = parsed.day();
    return language === 'en' ? WEEKDAYS_EN[index] : WEEKDAYS_TC[index];
};

export const formatAgendaDateRange = (dateFrom, dateTo, language) => {
    if (!dateFrom || !dateTo || dateFrom === dateTo) {
        return '';
    }
    return `${formatAgendaDate(dateFrom, language)}–${formatAgendaDate(dateTo, language)}`;
};

const joinDetailValue = value => {
    if (Array.isArray(value)) {
        return value.map(item => String(item || '').trim()).filter(Boolean).join('、');
    }
    if (typeof value === 'string') {
        return value.trim();
    }
    return '';
};

export const readEventDetailText = (details, language, key) => {
    const preferred = language === 'en' ? 'en_US' : 'zh_TW';
    const list = Array.isArray(details) ? details : [];
    const locales = [...new Set([preferred, 'zh_TW', 'en_US', 'pt_PT'])];
    for (const locale of locales) {
        const text = joinDetailValue(
            list.find(item => item?.locale === locale)?.[key],
        );
        if (text) {
            return text;
        }
    }
    return '';
};

const eventId = event => (
    event?._id || event?.itemId || event?.common?.itemId || ''
);

/**
 * 把澳大活動排成行程列表。
 * 短期活動按日及指定星期展開。長期活動只在開始日、進行中或已結束其中一處出現。
 */
export const buildEventAgenda = (events, now = Date.now()) => {
    const { today, clock } = macauStamp(now);
    const tomorrow = addDays(today, 1);
    const byDay = new Map();
    const ongoing = [];
    const past = [];

    (events || []).forEach(event => {
        const common = event?.common || {};
        const dateFrom = readDay(common.dateFrom);
        const dateTo = readDay(common.dateTo) || dateFrom;
        const span = getEventSpanDays(event);
        if (!span) {
            return;
        }
        const longRunning = span > LONG_RUNNING_EVENT_DAYS;
        const timeFrom = readEventClock(common.timeFrom);
        const timeTo = readEventClock(common.timeTo);
        const id = eventId(event);
        const base = {
            type: 'event', event, dateFrom, dateTo, timeStart: timeFrom, timeEnd: timeTo,
            longRunning, ongoing: false, ended: false, dimmed: false,
        };

        if (dateTo < today || (longRunning && !nextEventDay(event, now))) {
            past.push({ ...base, key: `${id}-past`, day: dateTo, ended: true, dimmed: true });
            return;
        }
        if (longRunning && dateFrom < today) {
            ongoing.push({ ...base, key: `${id}-ongoing`, day: today, ongoing: true });
            return;
        }

        const windowStart = dateFrom > today ? dateFrom : today;
        const days = longRunning ? [dateFrom] : eachDay(windowStart, dateTo);
        const weekdays = longRunning ? [] : readRecurringWeekdays(common.recurringDaysOfWeek);
        days.forEach(day => {
            if (weekdays.length && !weekdays.includes(moment(day, 'YYYY-MM-DD').isoWeekday())) {
                return;
            }
            const dimmed = day === today && Boolean(timeTo) && clock >= timeTo;
            const bucket = byDay.get(day) || [];
            bucket.push({ ...base, key: `${id}-${day}`, day, dimmed });
            byDay.set(day, bucket);
        });
    });

    const sortRows = rows => rows.sort((a, b) => {
        const aRank = a.timeStart ? `1-${a.timeStart}` : `0-${a.timeEnd || '99:99'}`;
        const bRank = b.timeStart ? `1-${b.timeStart}` : `0-${b.timeEnd || '99:99'}`;
        return aRank < bRank ? -1 : aRank > bRank ? 1 : 0;
    });

    const items = [];
    [...byDay.keys()].sort().forEach(day => {
        const rows = sortRows(byDay.get(day));
        if (rows.length === 0) {
            return;
        }
        items.push({
            type: 'header',
            key: `day-${day}`,
            kind: day === today ? 'today' : day === tomorrow ? 'tomorrow' : 'day',
            day,
        });
        items.push(...rows);
    });

    if (ongoing.length) {
        ongoing.sort((a, b) => a.dateTo.localeCompare(b.dateTo)
            || a.dateFrom.localeCompare(b.dateFrom) || a.key.localeCompare(b.key));
        items.push({ type: 'header', key: 'section-ongoing', kind: 'ongoing' }, ...ongoing);
    }
    past.sort((a, b) => (a.dateTo < b.dateTo ? 1 : a.dateTo > b.dateTo ? -1 : 0));
    if (past.length > 0) {
        items.push({ type: 'header', key: 'section-past', kind: 'past' });
        items.push(...past);
    }
    return items;
};

// 收藏只列一次，從澳門今天起找最近一場，毋須展開整段日程。
export function nextEventDay(event, now = Date.now()) {
    const common = event?.common || {};
    const start = readDay(common.dateFrom);
    const end = readDay(common.dateTo) || start;
    if (!start || end < start) {return '';}
    const { today, clock } = macauStamp(now);
    const finish = readEventClock(common.timeTo);
    const weekdays = readRecurringWeekdays(common.recurringDaysOfWeek);
    // 與活動庫一致，同日結束鐘點不遲於開始鐘點代表翌日結束。
    const overnight = finish && finish <= (readEventClock(common.timeFrom) || '00:00');
    if (start === end && overnight) {
        if (weekdays.length && !weekdays.includes(moment(start, 'YYYY-MM-DD').isoWeekday())) {return '';}
        return today <= start || (today === addDays(start, 1) && clock < finish) ? start : '';
    }
    let day = start > today ? start : today;
    if (day === today && finish && clock >= finish && (!overnight || today === end)) {day = addDays(day, 1);}
    if (day > end) {return '';}
    if (!weekdays.length) {return day;}
    const weekday = moment(day, 'YYYY-MM-DD').isoWeekday();
    const next = addDays(day, Math.min(...weekdays.map(value => (value - weekday + 7) % 7)));
    return next <= end ? next : '';
}

export function formatFavoriteEventSchedule(event, {
    now = Date.now(), today = macauStamp(now).today, language, t, compact = false,
}) {
    const day = nextEventDay(event, now);
    const start = readDay(event?.common?.dateFrom);
    const end = readDay(event?.common?.dateTo) || start;
    if (!day) {return end || '';}
    if (isLongRunningEvent(event)) {
        if (start > today) {
            return t('{{date}} 開始', { date: formatAgendaDate(start, language) });
        }
        const until = t('至 {{date}}', { date: formatAgendaDate(end, language) });
        return compact ? until : `${t('進行中')} · ${until}`;
    }
    let date = day;
    if (compact) {
        date = day === today ? t('今天') : day === addDays(today, 1) ? t('明天') : formatAgendaDate(day, language);
    }
    return [date, readEventClock(event.common.timeFrom)].filter(Boolean).join(' ');
}

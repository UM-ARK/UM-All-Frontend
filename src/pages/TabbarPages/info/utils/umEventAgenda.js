import moment from 'moment-timezone';

/** 從今天起，同一活動最多展開的天數。更遠的日子仍寫在日期區間裡。 */
export const EVENT_AGENDA_LOOKAHEAD_DAYS = 120;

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
 * 進行中的連續活動從 dateFrom 到 dateTo 每天一列；有星期設定時只在那些日子出現。
 * dateTo 早於今天的活動只留一列。
 */
export const buildEventAgenda = (events, now = Date.now()) => {
    const { today, clock } = macauStamp(now);
    const tomorrow = addDays(today, 1);
    const byDay = new Map();
    const past = [];

    (events || []).forEach(event => {
        const common = event?.common || {};
        const dateFrom = readDay(common.dateFrom);
        const dateTo = readDay(common.dateTo) || dateFrom;
        if (!dateFrom || dateTo < dateFrom) {
            return;
        }
        const timeFrom = readEventClock(common.timeFrom);
        const timeTo = readEventClock(common.timeTo);
        const weekdays = readRecurringWeekdays(common.recurringDaysOfWeek);
        const recurring = weekdays.length > 0;
        const id = eventId(event);

        if (dateTo < today) {
            past.push({
                type: 'event',
                key: `${id}-past`,
                event,
                day: dateTo,
                dateFrom,
                dateTo,
                timeStart: timeFrom,
                timeEnd: timeTo,
                dimmed: true,
            });
            return;
        }

        const windowStart = dateFrom > today ? dateFrom : today;
        const windowEnd = dateTo < addDays(windowStart, EVENT_AGENDA_LOOKAHEAD_DAYS - 1)
            ? dateTo
            : addDays(windowStart, EVENT_AGENDA_LOOKAHEAD_DAYS - 1);
        eachDay(windowStart, windowEnd).forEach(day => {
            if (recurring && !weekdays.includes(moment(day, 'YYYY-MM-DD').isoWeekday())) {
                return;
            }
            const timeStart = timeFrom;
            const timeEnd = timeTo;
            const dimmed = day === today && Boolean(timeEnd) && clock >= timeEnd;
            const row = {
                type: 'event',
                key: `${id}-${day}`,
                event,
                day,
                dateFrom,
                dateTo,
                timeStart,
                timeEnd,
                dimmed,
            };
            const bucket = byDay.get(day) || [];
            bucket.push(row);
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

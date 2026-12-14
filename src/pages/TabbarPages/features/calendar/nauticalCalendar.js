import moment from 'moment';
import { UMCalendar } from '../../../../static/UMCalendar/UMCalendar';
import { normalizeSearchText } from '../../../../utils/featureSearch';

const toDateKey = value => String(value || '').slice(0, 10);

const getDurationDays = event => {
    if (typeof event.durationDays === 'number') {
        return event.durationDays;
    }
    if (event.startDate && event.endDate) {
        return moment.parseZone(event.endDate).diff(moment.parseZone(event.startDate), 'days');
    }
    if (event.startKey && event.endKey) {
        return moment.parseZone(event.endKey).diff(moment.parseZone(event.startKey), 'days');
    }
    return 1;
};

export const classifyCalendarEvent = event => {
    const u = (event.summary || '').toUpperCase();
    const dur = getDurationDays(event);
    if (dur >= 2) {
        if (u.includes('RECESS') || u.includes('BREAK')) {
            return { role: 'span', kind: 'rec' };
        }
        if (u.includes('FINAL EXAM') || u.includes('ADMISSION EXAM')) {
            return { role: 'span', kind: 'exam' };
        }
        if (u.includes('STUDY PERIOD')) {
            return { role: 'span', kind: 'study' };
        }
        return { role: 'marker', mark: 'buoy', kind: 'buoy' };
    }
    if (
        u.includes('CONTINGENCY')
        || u.includes('FIRST DAY')
        || u.includes('LAST DAY')
        || u.includes('RELEASE OF ACADEMIC')
    ) {
        return { role: 'marker', mark: 'beacon', kind: 'beacon' };
    }
    return { role: 'marker', mark: 'buoy', kind: 'buoy' };
};

const cleanEnglishLabel = summary => {
    const label = String(summary || '').replace(/\s+/g, ' ').trim().replace(/\s+for students$/i, '').trim();
    return label.replace(/\s+/g, ' ').trim();
};

export const getShortEventLabel = (event, isTc) => {
    const cn = String(event.summary_cn || '').trim();
    const en = String(event.summary || '').trim();
    if (isTc) {
        if (!cn) {
            return cleanEnglishLabel(en);
        }
        if (cn === '第一學期的期末考' || cn === '第一學期期末考') {
            return '第一學期期末考';
        }
        if (cn === '第二學期的期末考' || cn === '第二學期期末考') {
            return '第二學期期末考';
        }
        if (cn === '學生聖誕節/新年假期' || cn === '學生聖誕節／新年假期') {
            return '聖誕／新年假期';
        }
        if (cn === '學生農曆新年假期') {
            return '農曆新年假期';
        }
        if (cn === '學生復活節假期') {
            return '復活節假期';
        }
        if (cn.includes('期末考緊急應變')) {
            return '期末應變';
        }
        if (cn.includes('補休日')) {
            return '補休日';
        }
        if (cn === '澳門特別行政區成立紀念日') {
            return '回歸紀念日';
        }
        if (cn === '聖母無染原罪瞻禮') {
            return '聖母瞻禮';
        }
        if (cn === '行政長官豁免下午工作') {
            return '豁免下午';
        }
        if (cn.includes('開學第一天')) {
            return '開學日';
        }
        if (cn.includes('課程的最後一天')) {
            return '結課日';
        }
        if (cn === '本科生學術報告發布') {
            return '成績發布';
        }
        if (cn.includes('四校聯合入學考試') || cn.includes('澳大入學考試')) {
            return '四校聯考';
        }
        if (cn.includes('學期的期末考')) {
            return cn.replace(/學期的/g, '學期');
        }
        const stripped = cn.replace(/[《》]/g, '').trim();
        if (stripped.startsWith('學生') && stripped.length > 3) {
            return stripped.slice(2);
        }
        return stripped;
    }
    if (!en) {
        return cn.replace(/[《》]/g, '').trim();
    }
    const u = en.toUpperCase();
    if (u.includes('FINAL EXAMINATION')) {
        if (u.includes('1ST')) {
            return '1st Sem Finals';
        }
        if (u.includes('2ND')) {
            return '2nd Sem Finals';
        }
        return 'Final Exams';
    }
    if (u.includes('CHRISTMAS/NEW YEAR RECESS')) {
        return 'Christmas Break';
    }
    if (u.includes('CHINESE NEW YEAR RECESS')) {
        return 'CNY Break';
    }
    if (u.includes('EASTER RECESS')) {
        return 'Easter Break';
    }
    if (u.includes('CONTINGENCY PLAN')) {
        return 'Contingency';
    }
    if (u.includes('COMPENSATORY REST DAY')) {
        return 'Day Off';
    }
    if (u.includes('ESTABLISHMENT DAY')) {
        return 'SAR Day';
    }
    if (u.includes('IMMACULATE CONCEPTION')) {
        return 'Feast Day';
    }
    if (u.includes('EXEMPTION FROM WORK')) {
        return 'Half Day Off';
    }
    if (u.includes('FIRST DAY') && u.includes('CLASS')) {
        return 'First Day';
    }
    if (u.includes('LAST DAY') && u.includes('CLASS')) {
        return 'Last Day';
    }
    if (u.includes('RELEASE OF ACADEMIC')) {
        return 'Grades Out';
    }
    if (u.includes('ADMISSION EXAMINATION') || u.includes('JOINT ADMISSION')) {
        return 'Joint Exam';
    }
    if (u.includes('STUDY PERIOD')) {
        return 'Study Period';
    }
    if (u.includes('SEMESTER BREAK')) {
        return 'Sem Break';
    }
    return cleanEnglishLabel(en);
};

export const dedupeUMCalendarEvents = (calendar = UMCalendar) => {
    const seen = new Set();
    const normalized = [];
    (calendar || []).forEach(event => {
        const key = `${event.endDate}\0${event.summary}\0${event.summary_cn || ''}`;
        if (seen.has(key)) {
            return;
        }
        seen.add(key);
        const startDate = event.startDate;
        const endDate = event.endDate;
        const startKey = toDateKey(startDate);
        const endKey = toDateKey(endDate);
        const durationDays = moment.parseZone(endDate).diff(moment.parseZone(startDate), 'days');
        const classification = classifyCalendarEvent({ ...event, durationDays });
        const summary = event.summary;
        const summary_cn = event.summary_cn;
        normalized.push({
            id: `${startKey}|${endKey}|${summary}|${summary_cn || ''}`,
            startDate,
            endDate,
            startKey,
            endKey,
            summary,
            summary_cn,
            durationDays,
            role: classification.role,
            kind: classification.kind,
            mark: classification.mark,
            shortCn: getShortEventLabel(event, true),
            shortEn: getShortEventLabel(event, false),
        });
    });
    normalized.sort((a, b) => {
        if (a.startKey < b.startKey) {
            return -1;
        }
        if (a.startKey > b.startKey) {
            return 1;
        }
        return a.durationDays - b.durationDays;
    });
    return normalized;
};

export const getWeekDayColumn = dateKey => {
    return moment.parseZone(dateKey).day();
};

export const addDaysKey = (dateKey, deltaDays) => {
    return moment.parseZone(dateKey).add(deltaDays, 'days').format('YYYY-MM-DD');
};

export const formatEventDateRange = (startKey, endKey) => {
    const lastKey = addDaysKey(endKey, -1);
    const startMonth = parseInt(startKey.slice(5, 7), 10);
    const startDay = parseInt(startKey.slice(8, 10), 10);
    const lastMonth = parseInt(lastKey.slice(5, 7), 10);
    const lastDay = parseInt(lastKey.slice(8, 10), 10);
    if (startKey === lastKey) {
        return `${startMonth}/${startDay}`;
    }
    if (startKey.slice(0, 7) === lastKey.slice(0, 7)) {
        return `${startMonth}/${startDay}–${lastDay}`;
    }
    return `${startMonth}/${startDay}–${lastMonth}/${lastDay}`;
};

export const getEventsForDate = (dateKey, events) => {
    return (events || [])
        .filter(ev => ev.startKey <= dateKey && dateKey < ev.endKey)
        .sort((a, b) => a.durationDays - b.durationDays);
};

export const getCalendarMonthBounds = events => {
    if (!events || events.length === 0) {
        return { minYM: null, maxYM: null };
    }
    let minStart = events[0].startKey;
    let maxLast = addDaysKey(events[0].endKey, -1);
    events.forEach(ev => {
        if (ev.startKey < minStart) {
            minStart = ev.startKey;
        }
        const lastKey = addDaysKey(ev.endKey, -1);
        if (lastKey > maxLast) {
            maxLast = lastKey;
        }
    });
    return { minYM: minStart.slice(0, 7), maxYM: maxLast.slice(0, 7) };
};

export const shiftYearMonth = (ym, delta) => {
    return moment.parseZone(`${ym}-01`).add(delta, 'months').format('YYYY-MM');
};

export const getInitialCalendarDate = (events, todayKey) => {
    if (!events || events.length === 0) {
        return todayKey;
    }
    let minStart = events[0].startKey;
    let maxLast = addDaysKey(events[0].endKey, -1);
    events.forEach(ev => {
        if (ev.startKey < minStart) {
            minStart = ev.startKey;
        }
        const lastKey = addDaysKey(ev.endKey, -1);
        if (lastKey > maxLast) {
            maxLast = lastKey;
        }
    });
    if (!todayKey) {
        return minStart;
    }
    if (todayKey < minStart) {
        return minStart;
    }
    if (todayKey > maxLast) {
        return maxLast;
    }
    return todayKey;
};

export const buildMonthGrid = ({ yearMonth, events = [], selectedDate, todayKey, isTc }) => {
    const monthStartKey = `${yearMonth}-01`;
    const daysInMonth = moment.parseZone(monthStartKey).daysInMonth();
    const monthEndKey = `${yearMonth}-${String(daysInMonth).padStart(2, '0')}`;
    const leading = getWeekDayColumn(monthStartKey);
    const gridStartKey = addDaysKey(monthStartKey, -leading);
    const trailing = 6 - getWeekDayColumn(monthEndKey);
    const totalDays = leading + daysInMonth + trailing;
    const weekCount = totalDays / 7;
    const rows = [];
    for (let weekIndex = 0; weekIndex < weekCount; weekIndex += 1) {
        const days = [];
        for (let col = 0; col < 7; col += 1) {
            const dateKey = addDaysKey(gridStartKey, weekIndex * 7 + col);
            const dayEvents = getEventsForDate(dateKey, events);
            const hasBeacon = dayEvents.some(ev => ev.mark === 'beacon');
            const hasBuoy = dayEvents.some(ev => ev.mark === 'buoy');
            days.push({
                dateKey,
                dayNumber: parseInt(dateKey.slice(8, 10), 10),
                col,
                isCurrentMonth: dateKey.slice(0, 7) === yearMonth,
                isToday: dateKey === todayKey,
                isSelected: dateKey === selectedDate,
                topMark: hasBeacon ? 'beacon' : hasBuoy ? 'buoy' : null,
                events: dayEvents,
            });
        }
        const owners = days.map(day => {
            const spans = day.events.filter(ev => ev.role === 'span');
            if (spans.length === 0) {
                return null;
            }
            return spans[0];
        });
        const spans = [];
        let col = 0;
        while (col < 7) {
            const owner = owners[col];
            if (owner) {
                let spanLen = 1;
                while (col + spanLen < 7 && owners[col + spanLen] && owners[col + spanLen].id === owner.id) {
                    spanLen += 1;
                }
                const segStartKey = days[col].dateKey;
                const segEndExclusive = addDaysKey(days[col + spanLen - 1].dateKey, 1);
                const isActive = selectedDate
                    ? selectedDate >= owner.startKey && selectedDate < owner.endKey
                    : false;
                spans.push({
                    id: owner.id,
                    startCol: col,
                    spanLen,
                    kind: owner.kind,
                    label: getShortEventLabel(owner, isTc),
                    contLeft: owner.startKey < segStartKey,
                    contRight: owner.endKey > segEndExclusive,
                    isActive,
                    event: owner,
                });
                col += spanLen;
            } else {
                const day = days[col];
                if (day.isCurrentMonth) {
                    const markers = day.events.filter(ev => ev.role === 'marker');
                    if (markers.length > 0) {
                        const sorted = [...markers].sort((a, b) => {
                            const aBeacon = a.mark === 'beacon' ? 0 : 1;
                            const bBeacon = b.mark === 'beacon' ? 0 : 1;
                            if (aBeacon !== bBeacon) {
                                return aBeacon - bBeacon;
                            }
                            return (a.durationDays || 1) - (b.durationDays || 1);
                        });
                        const picked = sorted[0];
                        const isActive = selectedDate
                            ? selectedDate >= picked.startKey && selectedDate < picked.endKey
                            : false;
                        spans.push({
                            id: picked.id,
                            startCol: col,
                            spanLen: 1,
                            kind: picked.mark === 'beacon' ? 'exam' : 'day',
                            label: getShortEventLabel(picked, isTc),
                            contLeft: false,
                            contRight: false,
                            isActive,
                            event: picked,
                        });
                    }
                }
                col += 1;
            }
        }
        rows.push({ weekIndex, days, spans });
    }
    return rows;
};

export const searchCalendarEvents = (query, events, limit = 6) => {
    const normalizedQuery = normalizeSearchText(query || '');
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
        return [];
    }
    const tokenMatchesDateInRange = (token, ev) => {
        const full = token.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
        const short = token.match(/^(\d{1,2})[/-](\d{1,2})$/);
        if (full) {
            const key = `${full[1]}-${String(full[2]).padStart(2, '0')}-${String(full[3]).padStart(2, '0')}`;
            return ev.startKey <= key && key < ev.endKey;
        }
        if (short) {
            const month = parseInt(short[1], 10);
            const day = parseInt(short[2], 10);
            for (let key = ev.startKey; key < ev.endKey; key = addDaysKey(key, 1)) {
                if (parseInt(key.slice(5, 7), 10) === month && parseInt(key.slice(8, 10), 10) === day) {
                    return true;
                }
            }
            return false;
        }
        return null;
    };
    const results = [];
    (events || []).forEach(ev => {
        const lastKey = addDaysKey(ev.endKey, -1);
        const startMonth = parseInt(ev.startKey.slice(5, 7), 10);
        const startDay = parseInt(ev.startKey.slice(8, 10), 10);
        const lastMonth = parseInt(lastKey.slice(5, 7), 10);
        const lastDay = parseInt(lastKey.slice(8, 10), 10);
        const haystack = normalizeSearchText(
            [
                ev.summary,
                ev.summary_cn,
                ev.shortCn,
                ev.shortEn,
                ev.startKey,
                ev.endKey,
                lastKey,
                `${startMonth}/${startDay}`,
                `${lastMonth}/${lastDay}`,
                ev.startKey.replace(/-/g, '/'),
                lastKey.replace(/-/g, '/'),
            ]
                .filter(Boolean)
                .join(' '),
        );
        const matched = tokens.every(token => {
            const dateHit = tokenMatchesDateInRange(token, ev);
            if (dateHit !== null) {
                return dateHit;
            }
            return haystack.includes(token);
        });
        if (matched) {
            results.push(ev);
        }
    });
    return results.slice(0, limit);
};

export const getJumpDateForEvent = (event, todayKey) => {
    if (!event) {
        return todayKey;
    }
    if (todayKey && todayKey >= event.startKey && todayKey < event.endKey) {
        return todayKey;
    }
    return event.startKey;
};

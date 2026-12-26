import { parseTimeToMinutes } from '../hooks/useConflict';

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const WEB_MEETING = /(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s+([A-Z]{4}\d{4})(?:\/\d{4})*\s*\((\d{3})\)\s*([A-Za-z0-9-]+(?:[^\S\r\n]*\/[^\S\r\n]*[A-Za-z0-9-]+)*)?\s*\((Lecture|Lab\/Tutorial|Lab|Tutorial)\)/g;
const APP_MEETING = /(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2}),\s*([A-Z]{4}\d{4})-(\d{3})(?:-(LAB-L\d+))?\s*\((Lecture|Lab|Tutorial)\)(?:[ \t]*--[ \t]*([A-Za-z0-9-]+(?:[^\S\r\n]*\/[^\S\r\n]*[A-Za-z0-9-]+)*)(?=\s|$))?/g;

const normalizeRoom = room => {
    const value = String(room ?? '').trim().toUpperCase().replace(/\s*[-–—]\s*/g, '-').replace(/\s*\/\s*/g, '/');
    return value && !['TBA', 'TBC', 'TBD', '-', 'N/A'].includes(value) ? value : null;
};

const meetingType = type => ['Lab', 'Lab/Tutorial', 'Tutorial'].includes(type) ? 'Lab' : type;
const clock = time => time.trim().split(':').slice(0, 2).join(':').padStart(5, '0');

// SIWeb 的跨行儲存格在後續半小時列會消失。只在表頭、可用欄數和課節時間都吻合時採用星期。
function readWebMeetings(text, record) {
    const [table] = text.split(/\nCampus Map:/i);
    const [header, ...rows] = table.trim().split(/\n(?=\d{1,2}:\d{2}\t)/);
    const hasDays = /^TimeDay\tMon\tTue\tWed\tThur?\tFri\tSat\tSun\s*$/im.test(header);
    const busyUntil = new Map();
    let aligned = hasDays;
    for (const row of [header, ...rows]) {
        const [label, ...columns] = row.split('\t');
        const start = parseTimeToMinutes(label);
        const cells = start === null ? [row] : columns;
        const free = DAYS.filter(day => (busyUntil.get(day) ?? 0) <= start);
        const meetings = cells.map(cell => Array.from(cell.matchAll(WEB_MEETING)));
        if (start !== null) {
            aligned = hasDays && (aligned || cells.length === DAYS.length) &&
                cells.length === free.length && meetings.every((matches, i) =>
                    /^-\s*$/.test(cells[i]) || (matches.length === 1 &&
                        parseTimeToMinutes(matches[0][1]) === start &&
                        parseTimeToMinutes(matches[0][2]) > start),
                );
        }
        meetings.forEach((matches, i) => {
            const day = aligned && start !== null ? free[i] : null;
            for (const [, from, to, code, section, room, type] of matches) {
                if (day) busyUntil.set(day, parseTimeToMinutes(to));
                record(code, section, { from, to, room, type, day });
            }
        });
    }
}

// 只在排課上附加白名單欄位。整頁貼文可能包含學號，不保存原文。
export function captureImportedTimetable(items, input, period) {
    const text = input.replace(/\r\n?/g, '\n').replace(/[–—]/g, '-');
    const webTerm = /([12])(?:st|nd) Semester of Academic Year (\d{4})\//i.exec(text);
    const appTerm = /first class day .*? of (\d{4})\/([12])\b/i.exec(text);
    const year = webTerm?.[2] ?? appTerm?.[1];
    const sem = webTerm?.[1] ?? appTerm?.[2];
    if (year && period && (Number(year) !== period.year || sem !== String(period.sem))) {
        return { status: 'wrongPeriod' };
    }

    const appMeetings = Array.from(text.matchAll(APP_MEETING));
    const source = appMeetings.length ? 'SIAPP' : 'SIWeb';
    const bySection = new Map(items.map(item => [item['Course Code'] + item.Section, item]));
    const importedAt = Date.now();
    const record = (code, section, { from, to, room, type, day, lab }) => {
        const item = bySection.get(code + section);
        const start = parseTimeToMinutes(from);
        const end = parseTimeToMinutes(to);
        if (!item || start === null || end === null || start >= end) return;
        if (!item.importedTimetable) {
            item.importedTimetable = {
                source, importedAt, year: period?.year, sem: period?.sem, meetings: [],
            };
        }
        item.importedTimetable.meetings.push({
            type: type === 'Lab/Tutorial' ? 'Lab' : type, from: clock(from), to: clock(to), room: normalizeRoom(room),
            ...(day && { day }),
            ...(type !== 'Lecture' && lab && { lab }),
        });
    };
    if (source === 'SIAPP') {
        // 週曆複製出來沒有每節的日期。不可從事件次序、時間回跳或 ARK 反推星期。
        for (const [, from, to, code, section, lab, type, room] of appMeetings) {
            record(code, section, { from, to, room, type, lab });
        }
    } else {
        readWebMeetings(text, record);
    }
    return { status: 'ready', items };
}

const toCatalogMeeting = slot => ({
    from: clock(slot['Time From']),
    to: clock(slot['Time To']),
    day: slot.Day,
    room: normalizeRoom(slot.Classroom),
});

const sameTime = (a, b) => a.from === b.from && a.to === b.to;
const sameRoom = (a, b) => !a.room || !b.room || a.room === b.room;

// 目錄缺少類型時才補上導入資料。SIAPP 沒有星期，同時段同課室可能有多節課。
export function withImportedMeetingType(slot, sectionSlots, meetings) {
    if (slot['Lecture / Lab']?.trim() || !Array.isArray(meetings)) return slot;
    const matches = (meeting, candidate) => (!meeting.day || meeting.day === candidate.day) &&
        sameTime(meeting, candidate) && sameRoom(meeting, candidate);
    const current = toCatalogMeeting(slot);
    const candidates = meetings.filter(meeting => matches(meeting, current));
    if (candidates.length !== 1) return slot;
    const [meeting] = candidates;
    if (sectionSlots.some(other => other !== slot && matches(meeting, toCatalogMeeting(other)))) return slot;
    return { ...slot, importedMeetingType: meeting.type };
}

// 每次配對只消耗一節，同時段的兩堂 Lecture 仍是兩次上課。先移除完全相符的課節，
// 再按星期及時段配對。無法確定是哪一天時，只展示兩邊剩餘的資料。
function compareMeetings(imported, catalog) {
    const remaining = catalog.slice();
    const unmatched = [];
    const byDay = imported.every(meeting => meeting.day);
    // 先處理有課室的課節，避免 TBA 佔用另一節可精確配對的資料。
    const ordered = [...imported].sort((a, b) => Number(!!b.room) - Number(!!a.room));
    for (const meeting of ordered) {
        const matches = other => (!byDay || meeting.day === other.day) && sameTime(meeting, other);
        let index = remaining.findIndex(other => matches(other) && meeting.room === other.room);
        if (index < 0) index = remaining.findIndex(other => matches(other) && sameRoom(meeting, other));
        if (index < 0) unmatched.push(meeting);
        else remaining.splice(index, 1);
    }
    if (!unmatched.length || !remaining.length) return null;
    const fields = new Set();
    const alternatives = [];
    for (const meeting of unmatched) {
        if (!remaining.length) break;
        const score = other =>
            (byDay && meeting.day === other.day ? 4 : 0) +
            (sameTime(meeting, other) ? 2 : 0) + (sameRoom(meeting, other) ? 1 : 0);
        const best = remaining.reduce((a, b) => score(a) >= score(b) ? a : b);
        remaining.splice(remaining.indexOf(best), 1);
        alternatives.push(best);
        if (byDay && meeting.day !== best.day) fields.add('day');
        if (!sameTime(meeting, best)) fields.add('time');
        if (!sameRoom(meeting, best)) fields.add('room');
    }
    return { imported: unmatched, catalog: alternatives, byDay, fields: [...fields] };
}

export function getTimetableDifferences(planList, planSlots) {
    const differences = [];
    for (const item of planList) {
        const snapshot = item.importedTimetable;
        if (!Array.isArray(snapshot?.meetings)) continue;
        const code = item['Course Code'];
        const section = item.Section;
        for (const type of ['Lecture', 'Lab']) {
            const meetings = snapshot.meetings.filter(meeting => meetingType(meeting.type) === type);
            if (!meetings.length) continue;
            const slots = planSlots.filter(slot =>
                slot['Course Code'] === code && slot.Section === section &&
                meetingType(slot['Lecture / Lab']) === type &&
                (type === 'Lecture' || !slot['Lab Information'] ||
                    meetings.some(meeting => !meeting.lab || meeting.lab === slot['Lab Information'])),
            );
            const diff = compareMeetings(meetings, slots.map(toCatalogMeeting));
            if (diff) {
                differences.push({
                    code, section, type, source: snapshot.source, importedAt: snapshot.importedAt, ...diff,
                });
            }
        }
    }
    return differences;
}

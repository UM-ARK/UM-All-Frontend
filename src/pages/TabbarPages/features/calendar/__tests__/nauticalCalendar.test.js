import { UMCalendar } from '../../../../../static/UMCalendar/UMCalendar';
import {
    addDaysKey,
    buildMonthGrid,
    classifyCalendarEvent,
    dedupeUMCalendarEvents,
    formatEventDateRange,
    getCalendarMonthBounds,
    getEventsForDate,
    getInitialCalendarDate,
    getJumpDateForEvent,
    getShortEventLabel,
    listYearMonths,
    getWeekDayColumn,
    searchCalendarEvents,
    shiftYearMonth,
} from '../nauticalCalendar';

const events = dedupeUMCalendarEvents();
const byCn = (cn, startKey) => events.find(ev => ev.summary_cn === cn && (!startKey || ev.startKey === startKey));
const findDay = (rows, dateKey) => rows.flatMap(row => row.days).find(day => day.dateKey === dateKey);

describe('dedupeUMCalendarEvents', () => {
    test('去重後保留最早出現的完整區間並依開始日排序', () => {
        expect(events.length).toBeGreaterThan(0);
        expect(events.length).toBeLessThan(UMCalendar.length);
        const study = byCn('考試學習期', '2026-12-01');
        expect(study).toMatchObject({
            startKey: '2026-12-01',
            endKey: '2026-12-04',
            durationDays: 3,
            role: 'span',
            kind: 'study',
        });
        const exam = byCn('第一學期的期末考');
        expect(exam).toMatchObject({
            startKey: '2026-12-04',
            endKey: '2026-12-18',
            durationDays: 14,
            role: 'span',
            kind: 'exam',
        });
        const recess = byCn('學生聖誕節/新年假期');
        expect(recess).toMatchObject({
            startKey: '2026-12-18',
            endKey: '2027-01-02',
            durationDays: 15,
            role: 'span',
            kind: 'rec',
        });
        for (let i = 1; i < events.length; i += 1) {
            const prev = events[i - 1];
            const curr = events[i];
            expect(curr.startKey >= prev.startKey).toBe(true);
            if (curr.startKey === prev.startKey) {
                expect(curr.durationDays >= prev.durationDays).toBe(true);
            }
        }
    });
});

describe('classifyCalendarEvent', () => {
    test('多日事件依關鍵字分為 rec / exam / study，其餘不標在月曆上', () => {
        expect(classifyCalendarEvent({ summary: 'Christmas/New Year Recess for students', durationDays: 15 }))
            .toEqual({ role: 'span', kind: 'rec' });
        expect(classifyCalendarEvent({ summary: "1st semester's final examinations", durationDays: 14 }))
            .toEqual({ role: 'span', kind: 'exam' });
        expect(classifyCalendarEvent({ summary: 'Examination Study Period', durationDays: 3 }))
            .toEqual({ role: 'span', kind: 'study' });
        expect(classifyCalendarEvent({ summary: 'Chinese New Year', durationDays: 3 }))
            .toEqual({ role: 'event' });
    });

    test('單日學術節點為 beacon，節慶與補休不標點', () => {
        expect(classifyCalendarEvent({ summary: 'Contingency plan for final examinations', durationDays: 1 }))
            .toEqual({ role: 'marker', mark: 'beacon', kind: 'beacon' });
        expect(classifyCalendarEvent({ summary: "First day of 1st semester's classes", durationDays: 1 }))
            .toEqual({ role: 'marker', mark: 'beacon', kind: 'beacon' });
        expect(classifyCalendarEvent({ summary: "Last day of 1st semester's classes", durationDays: 1 }))
            .toEqual({ role: 'marker', mark: 'beacon', kind: 'beacon' });
        expect(classifyCalendarEvent({ summary: 'Release of Academic Reports of Undergraduate Programmes', durationDays: 1 }))
            .toEqual({ role: 'marker', mark: 'beacon', kind: 'beacon' });
        expect(classifyCalendarEvent({ summary: 'Christmas Day', durationDays: 1 }))
            .toEqual({ role: 'event' });
    });
});

describe('getShortEventLabel', () => {
    test.each([
        ['第一學期的期末考', true, '第一學期期末考'],
        ['第二學期的期末考', true, '第二學期期末考'],
        ['學生聖誕節/新年假期', true, '聖誕／新年假期'],
        ['學生農曆新年假期', true, '農曆新年假期'],
        ['學生復活節假期', true, '復活節假期'],
        ['《期末考緊急應變計畫》', true, '期末應變'],
        ['《勞動契約法》第79條第4款規定的補休日', true, '補休日'],
        ['澳門特別行政區成立紀念日', true, '回歸紀念日'],
        ['聖母無染原罪瞻禮', true, '聖母瞻禮'],
        ['行政長官豁免下午工作', true, '豁免下午'],
        ['第一學期開學第一天', true, '開學日'],
        ['第二學期開學第一天', true, '開學日'],
        ['第一學期課程的最後一天', true, '結課日'],
        ['第二學期課程的最後一天', true, '結課日'],
        ['本科生學術報告發布', true, '成績發布'],
        ['《澳大入學考試及澳門四校聯合入學考試》', true, '四校聯考'],
    ])('中文 %s 縮寫為 %s', (summary_cn, isTc, expected) => {
        expect(getShortEventLabel({ summary: 'x', summary_cn }, isTc)).toBe(expected);
    });

    test('英文保留可讀的 fallback', () => {
        expect(getShortEventLabel({ summary: "1st semester's final examinations", summary_cn: '第一學期的期末考' }, false))
            .toBe('1st Sem Finals');
        expect(getShortEventLabel({ summary: 'Christmas Day', summary_cn: '聖誕節' }, false)).toBe('Christmas Day');
    });
});

describe('date helpers', () => {
    test('getWeekDayColumn 以週日為 0', () => {
        expect(getWeekDayColumn('2026-11-30')).toBe(1);
        expect(getWeekDayColumn('2026-12-06')).toBe(0);
        expect(getWeekDayColumn('2026-12-25')).toBe(5);
    });

    test('addDaysKey 跨月跨年', () => {
        expect(addDaysKey('2026-12-31', 1)).toBe('2027-01-01');
        expect(addDaysKey('2027-01-02', -1)).toBe('2027-01-01');
    });

    test('formatEventDateRange 結尾為排除邊界', () => {
        expect(formatEventDateRange('2026-12-04', '2026-12-18', true)).toBe('12/4–17');
        expect(formatEventDateRange('2026-12-18', '2027-01-02', true)).toBe('12/18–1/1');
        expect(formatEventDateRange('2026-12-25', '2026-12-26', true)).toBe('12/25');
    });
});

describe('getEventsForDate', () => {
    test('12/6 同時有期末考與應變計畫並按天數排序', () => {
        const dayEvents = getEventsForDate('2026-12-06', events);
        const labels = dayEvents.map(ev => ev.summary_cn);
        expect(labels).toContain('第一學期的期末考');
        expect(labels).toContain('《期末考緊急應變計畫》');
        expect(dayEvents[0].durationDays).toBeLessThanOrEqual(dayEvents[dayEvents.length - 1].durationDays);
    });

    test('12/25 同時有聖誕假期與聖誕節', () => {
        const labels = getEventsForDate('2026-12-25', events).map(ev => ev.summary_cn);
        expect(labels).toContain('學生聖誕節/新年假期');
        expect(labels).toContain('聖誕節');
    });
});

describe('month bounds helpers', () => {
    test('getCalendarMonthBounds 與 shiftYearMonth', () => {
        const { minYM, maxYM } = getCalendarMonthBounds(events);
        expect(minYM).toBe('2026-01');
        expect(maxYM).toBe('2027-07');
        expect(shiftYearMonth('2026-12', 1)).toBe('2027-01');
        expect(shiftYearMonth('2027-01', -1)).toBe('2026-12');
        expect(listYearMonths('2026-12', '2027-01')).toEqual(['2026-12', '2027-01']);
        expect(listYearMonths('2026-01', '2026-01')).toEqual(['2026-01']);
        expect(listYearMonths('2026-01', '2027-07')).toHaveLength(19);
        expect(listYearMonths('2026-01', '2027-07')[0]).toBe('2026-01');
        expect(listYearMonths('2026-01', '2027-07').at(-1)).toBe('2027-07');
    });

    test('getInitialCalendarDate 把今天夾在校曆範圍內', () => {
        expect(getInitialCalendarDate(events, '2026-12-14')).toBe('2026-12-14');
        expect(getInitialCalendarDate(events, '2020-01-01')).toBe(events[0].startKey);
        expect(getInitialCalendarDate([], '2026-12-14')).toBe('2026-12-14');
    });
});

describe('buildMonthGrid Dec 2026', () => {
    const rows = buildMonthGrid({
        yearMonth: '2026-12',
        events,
        selectedDate: '2026-12-14',
        todayKey: '2026-12-14',
        isTc: true,
    });

    test('週日開頭的七欄列', () => {
        expect(rows.length).toBeGreaterThanOrEqual(5);
        rows.forEach((row, weekIndex) => {
            expect(row.weekIndex).toBe(weekIndex);
            expect(row.days).toHaveLength(7);
            row.days.forEach((day, col) => {
                expect(day.col).toBe(col);
                expect(getWeekDayColumn(day.dateKey)).toBe(col);
            });
        });
        expect(rows[0].days[0].dateKey).toBe('2026-11-29');
    });

    test('12/1-3 溫習、12/4-17 期末考、12/18 起聖誕假期三段銜接', () => {
        const study = byCn('考試學習期', '2026-12-01');
        const exam = byCn('第一學期的期末考');
        const recess = byCn('學生聖誕節/新年假期');
        const allSpans = rows.flatMap(row => row.spans.map(span => ({ ...span, weekIndex: row.weekIndex })));
        const studySpans = allSpans.filter(span => span.id === study.id);
        const examSpans = allSpans.filter(span => span.id === exam.id);
        const recessSpans = allSpans.filter(span => span.id === recess.id);
        expect(studySpans.length).toBeGreaterThan(0);
        expect(examSpans.length).toBeGreaterThan(0);
        expect(recessSpans.length).toBeGreaterThan(0);
        expect(studySpans[0]).toMatchObject({ kind: 'study', label: '考試學習期' });
        expect(examSpans[0]).toMatchObject({ kind: 'exam', label: '第一學期期末考' });
        expect(recessSpans[0]).toMatchObject({ kind: 'rec', label: '聖誕／新年假期' });
        const dec4 = findDay(rows, '2026-12-04');
        expect(dec4.events.map(ev => ev.id)).toContain(exam.id);
        const dec18 = findDay(rows, '2026-12-18');
        expect(dec18.events.map(ev => ev.id)).toContain(recess.id);
    });

    test('12/6 與 12/13 的 beacon 不切斷期末考 span', () => {
        const exam = byCn('第一學期的期末考');
        const dec6 = findDay(rows, '2026-12-06');
        const dec13 = findDay(rows, '2026-12-13');
        expect(dec6.topMark).toBe('beacon');
        expect(dec13.topMark).toBe('beacon');
        const weekWithDec6 = rows.find(row => row.days.some(day => day.dateKey === '2026-12-06'));
        const examSeg = weekWithDec6.spans.find(span => span.id === exam.id);
        expect(examSeg.startCol).toBe(0);
        expect(examSeg.spanLen).toBe(7);
        expect(examSeg.contLeft).toBe(true);
        expect(examSeg.contRight).toBe(true);
        const midWeek = rows.find(row => row.days.some(day => day.dateKey === '2026-12-09'));
        const midSeg = midWeek.spans.find(span => span.id === exam.id);
        expect(midSeg.startCol).toBe(0);
        expect(midSeg.spanLen).toBe(7);
        expect(midSeg.contLeft).toBe(true);
        expect(midSeg.contRight).toBe(true);
    });

    test('12/25 不標節慶點且被聖誕假期覆蓋', () => {
        const dec25 = findDay(rows, '2026-12-25');
        expect(dec25.topMark).toBeNull();
        expect(dec25.isCurrentMonth).toBe(true);
        const week = rows.find(row => row.days.some(day => day.dateKey === '2026-12-25'));
        const recessSeg = week.spans.find(span => span.kind === 'rec');
        expect(recessSeg).toBeTruthy();
    });

    test('選中與今天正確標記', () => {
        expect(findDay(rows, '2026-12-14').isSelected).toBe(true);
        expect(findDay(rows, '2026-12-14').isToday).toBe(true);
        expect(findDay(rows, '2026-11-30').isCurrentMonth).toBe(false);
    });
});

describe('searchCalendarEvents', () => {
    test('中英與日期皆可命中', () => {
        expect(searchCalendarEvents('期末考', events).map(ev => ev.summary_cn)).toContain('第一學期的期末考');
        expect(searchCalendarEvents('final', events).length).toBeGreaterThan(0);
        expect(searchCalendarEvents('圣诞', events).map(ev => ev.summary_cn)).toContain('學生聖誕節/新年假期');
        expect(searchCalendarEvents('12/25', events).map(ev => ev.startKey)).toContain('2026-12-18');
        expect(searchCalendarEvents('', events)).toEqual([]);
        expect(searchCalendarEvents('期末考', events, 1)).toHaveLength(1);
    });
});

describe('getJumpDateForEvent', () => {
    test('今天在區間內回今天否則回開始日', () => {
        const exam = byCn('第一學期的期末考');
        expect(getJumpDateForEvent(exam, '2026-12-10')).toBe('2026-12-10');
        expect(getJumpDateForEvent(exam, '2026-12-20')).toBe('2026-12-04');
        expect(getJumpDateForEvent(exam)).toBe('2026-12-04');
    });
});

import {
    buildEventAgenda,
    formatAgendaDateRange,
    getEventSpanDays,
    isLongRunningEvent,
    readEventClock,
    readEventDetailText,
    readRecurringWeekdays,
} from '../umEventAgenda';

const NOW = '2026-12-03T19:09:00+08:00';

const event = (id, common, details = []) => ({
    _id: id,
    common,
    details,
});

const daysOf = items => items.filter(item => item.type === 'event').map(item => item.day);
const headers = items => items.filter(item => item.type === 'header').map(item => item.kind);

describe('readEventClock', () => {
    it('只取時間字串，不採用佔位日期', () => {
        expect(readEventClock('1970-01-01T18:30:00+08:00')).toBe('18:30');
        expect(readEventClock(null)).toBeNull();
    });
});

describe('readRecurringWeekdays', () => {
    it('接受陣列、數字和字串', () => {
        expect(readRecurringWeekdays([1, 3])).toEqual([1, 3]);
        expect(readRecurringWeekdays('1、5')).toEqual([1, 5]);
        expect(readRecurringWeekdays(7)).toEqual([7]);
        expect(readRecurringWeekdays('')).toEqual([]);
    });
});

describe('getEventSpanDays', () => {
    it.each([
        ['2026-12-03', undefined, 1],
        ['2026-12-28', '2027-01-03', 7],
        ['2026-12-28T00:00:00+08:00', '2027-01-04T00:00:00+08:00', 8],
        ['2028-02-23', '2028-03-01', 8],
        ['2026-12-04', '2026-12-03', 0],
        [undefined, '2026-12-03', 0],
    ])('%s 至 %s 含首尾共 %i 日', (dateFrom, dateTo, expected) => {
        const item = event('span', { dateFrom, dateTo });
        expect(getEventSpanDays(item)).toBe(expected);
        expect(isLongRunningEvent(item)).toBe(expected > 7);
    });
});

describe('buildEventAgenda', () => {
    it('同一天用開始和結束鐘點，已過的留在今天並淡化', () => {
        const items = buildEventAgenda([
            event('lunch', {
                dateFrom: '2026-12-03T00:00:00+08:00',
                dateTo: '2026-12-03T00:00:00+08:00',
                timeFrom: '1970-01-01T12:30:00+08:00',
                timeTo: '1970-01-01T14:00:00+08:00',
            }),
            event('workshop', {
                dateFrom: '2026-12-03T00:00:00+08:00',
                dateTo: '2026-12-03T00:00:00+08:00',
                timeFrom: '1970-01-01T19:30:00+08:00',
                timeTo: '1970-01-01T21:00:00+08:00',
            }),
        ], NOW);

        expect(headers(items)).toEqual(['today']);
        const rows = items.filter(item => item.type === 'event');
        expect(rows.map(row => [row.timeStart, row.timeEnd, row.dimmed])).toEqual([
            ['12:30', '14:00', true],
            ['19:30', '21:00', false],
        ]);
    });

    it('連續多日每天都寫同一對鐘點', () => {
        const items = buildEventAgenda([
            event('forum', {
                dateFrom: '2026-12-02T00:00:00+08:00',
                dateTo: '2026-12-05T00:00:00+08:00',
                timeFrom: '1970-01-01T09:00:00+08:00',
                timeTo: '1970-01-01T18:00:00+08:00',
            }),
        ], NOW);

        expect(headers(items)).toEqual(['today', 'tomorrow', 'day']);
        expect(daysOf(items)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05']);
        const rows = items.filter(item => item.type === 'event');
        expect(rows.map(row => [row.timeStart, row.timeEnd])).toEqual([
            ['09:00', '18:00'],
            ['09:00', '18:00'],
            ['09:00', '18:00'],
        ]);
        expect(formatAgendaDateRange(rows[0].dateFrom, rows[0].dateTo, 'tc')).toBe('12月2日–12月5日');
    });

    it('多日活動的第一天也寫開始和結束鐘點', () => {
        const items = buildEventAgenda([
            event('forum', {
                dateFrom: '2026-12-03T00:00:00+08:00',
                dateTo: '2026-12-05T00:00:00+08:00',
                timeFrom: '1970-01-01T09:00:00+08:00',
                timeTo: '1970-01-01T18:00:00+08:00',
            }),
        ], NOW);
        const first = items.find(item => item.type === 'event' && item.day === '2026-12-03');
        expect([first.timeStart, first.timeEnd, first.dimmed]).toEqual(['09:00', '18:00', true]);
    });

    it('七日活動只出現在指定星期，並且每天都用同一對鐘點', () => {
        const items = buildEventAgenda([
            event('seminar', {
                dateFrom: '2026-12-03T00:00:00+08:00',
                dateTo: '2026-12-09T00:00:00+08:00',
                timeFrom: '1970-01-01T16:00:00+08:00',
                timeTo: '1970-01-01T17:30:00+08:00',
                recurringDaysOfWeek: [1, 3, 5],
            }),
        ], NOW);

        expect(daysOf(items)).toEqual([
            '2026-12-04',
            '2026-12-07',
            '2026-12-09',
        ]);
        expect(items.filter(item => item.type === 'event').every(
            row => row.timeStart === '16:00' && row.timeEnd === '17:30',
        )).toBe(true);
    });

    it('dateTo 早於今天時只留一列，放在已結束', () => {
        const items = buildEventAgenda([
            event('visit', {
                dateFrom: '2026-12-01T00:00:00+08:00',
                dateTo: '2026-12-02T00:00:00+08:00',
                timeFrom: '1970-01-01T10:00:00+08:00',
                timeTo: '1970-01-01T12:00:00+08:00',
            }),
            event('today', {
                dateFrom: '2026-12-03T00:00:00+08:00',
                dateTo: '2026-12-03T00:00:00+08:00',
                timeFrom: '1970-01-01T20:00:00+08:00',
                timeTo: '1970-01-01T21:00:00+08:00',
            }),
        ], NOW);

        expect(headers(items)).toEqual(['today', 'past']);
        const past = items.filter(item => item.type === 'event' && item.dimmed && item.day < '2026-12-03');
        expect(past).toHaveLength(1);
        expect(past[0].day).toBe('2026-12-02');
        expect(daysOf(items).filter(day => day !== '2026-12-02' && day !== '2026-12-03')).toEqual([]);
    });

    it('沒有鐘點時左欄留空', () => {
        const items = buildEventAgenda([
            event('plain', {
                dateFrom: '2026-12-04T00:00:00+08:00',
                dateTo: '2026-12-04T00:00:00+08:00',
            }),
        ], NOW);
        const row = items.find(item => item.type === 'event');
        expect([row.timeStart, row.timeEnd]).toEqual([null, null]);
    });

    it('長期活動開始日留在今天，跨日後歸入進行中，每項一列並先列快結束的活動', () => {
        const items = buildEventAgenda([
            event('todayStart', {
                dateFrom: '2026-12-03T00:00:00+08:00',
                dateTo: '2027-12-03T00:00:00+08:00',
            }),
            event('weekly', { dateFrom: '2026-12-01', dateTo: '2026-12-08', recurringDaysOfWeek: [1] }),
            event('older', { dateFrom: '2026-11-30', dateTo: '2026-12-08' }),
            event('longer', { dateFrom: '2026-11-01', dateTo: '2027-03-31' }),
        ], NOW);
        expect(headers(items)).toEqual(['today', 'ongoing']);
        const todayRows = items.filter(item => item.type === 'event' && !item.ongoing);
        const ongoingRows = items.filter(item => item.type === 'event' && item.ongoing);
        expect(todayRows.map(row => row.event._id)).toEqual(['todayStart']);
        expect(todayRows[0]).toMatchObject({ day: '2026-12-03', longRunning: true, ongoing: false, ended: false });
        expect(ongoingRows.map(row => row.event._id)).toEqual(['older', 'weekly', 'longer']);
        expect(ongoingRows.every(row => row.longRunning && row.ongoing && !row.ended && !row.dimmed)).toBe(true);
    });

    it('未開始的長期活動只在開始日出現，即使首場在另一個星期幾', () => {
        const items = buildEventAgenda([
            event('future', { dateFrom: '2026-12-04', dateTo: '2027-03-31', recurringDaysOfWeek: [1] }),
        ], NOW);
        expect(headers(items)).toEqual(['tomorrow']);
        expect(daysOf(items)).toEqual(['2026-12-04']);
        expect(items[1]).toMatchObject({ longRunning: true, ongoing: false, dimmed: false });
    });

    it('長期活動過了最後一場或結束日期都只在已結束列一次', () => {
        const items = buildEventAgenda([
            event('past', { dateFrom: '2026-11-01', dateTo: '2026-12-02' }),
            event('ended', { dateFrom: '2026-11-01', dateTo: '2026-12-03', timeTo: '1970-01-01T19:09:00+08:00' }),
            event('weekly', { dateFrom: '2026-11-01', dateTo: '2026-12-05', recurringDaysOfWeek: [1] }),
        ], NOW);
        expect(headers(items)).toEqual(['past']);
        expect(daysOf(items)).toEqual(['2026-12-05', '2026-12-03', '2026-12-02']);
        expect(items.slice(1).every(row => row.longRunning && !row.ongoing && row.dimmed)).toBe(true);
    });
});

describe('readEventDetailText', () => {
    it('先用語系對應的地點，沒有再退回其他語言', () => {
        const details = [
            { locale: 'en_US', venues: ['E21'] },
            { locale: 'zh_TW', venues: ['大學會堂'] },
        ];
        expect(readEventDetailText(details, 'tc', 'venues')).toBe('大學會堂');
        expect(readEventDetailText(details, 'en', 'venues')).toBe('E21');
    });
});

import moment from 'moment';
import { UMCalendar } from '../../../../../../static/UMCalendar/UMCalendar';
import { buildCalendarSegments, getCurrentSelection, getDisplayDateRange } from '../calendarSegments';

const segments = buildCalendarSegments(UMCalendar);
const atMidnight = date => `${date}T00:00:00+08:00`;
const getLabel = item => getDisplayDateRange(item).label;
const getSegment = date => segments.find(item => item.startDate === atMidnight(date));
const expectEvents = (segment, expected) => {
    expect(segment.events.map(event => [event.summary_cn, getLabel(event)])).toEqual(expected);
    expect(segment.primaryEvent).toBe(segment.events[0]);
    expect(segment.secondaryEvents).toEqual(segment.events.slice(1));
};

describe('buildCalendarSegments', () => {
    test('保留農曆新年假期的完整區間並按重疊事件切成五段', () => {
        const february = segments.filter(item => item.startDate.startsWith('2027-02'));
        const recess = ['學生農曆新年假期', '2/1–14'];

        expect(february.map(getLabel)).toEqual(['2/1–4', '2/5', '2/6–8', '2/9–10', '2/11–14']);
        expectEvents(february[0], [recess]);
        expectEvents(february[1], [['行政長官豁免下午工作', '2/5'], recess]);
        expectEvents(february[2], [['春節', '2/6–8'], recess]);
        expectEvents(february[3], [['《勞動契約法》第79條第4款規定的補休日', '2/9–10'], recess]);
        expectEvents(february[4], [recess]);
        expect(february[4].primaryEvent).toBe(february[0].primaryEvent);
        expect(february[0].primaryEvent).toMatchObject({
            startDate: atMidnight('2027-02-01'),
            endDate: atMidnight('2027-02-15'),
        });
    });

    test('期末考遇上節日及應變計畫時按日期切段，12/18 銜接聖誕假期', () => {
        const exam = ['第一學期的期末考', '12/4–17'];
        const contingency = '《期末考緊急應變計畫》';
        const examSegments = segments.filter(item => item.startDate >= atMidnight('2026-12-04')
            && item.startDate < atMidnight('2026-12-19'));

        expect(examSegments.map(getLabel)).toEqual(['12/4–5', '12/6', '12/7', '12/8', '12/9–12', '12/13', '12/14–17', '12/18']);
        expectEvents(getSegment('2026-12-06'), [[contingency, '12/6'], exam]);
        const feast = getSegment('2026-12-08');
        expectEvents(feast, [['聖母無染原罪瞻禮', '12/8'], exam]);
        expect(feast.isImportant).toBe(true);
        expectEvents(getSegment('2026-12-13'), [[contingency, '12/13'], exam]);
        expectEvents(getSegment('2026-12-18'), [[contingency, '12/18'], ['學生聖誕節/新年假期', '12/18–1/1']]);
    });

    test('同日兩項事件合併為一格，優先顯示重要日期', () => {
        const firstDay = segments.filter(item => item.startDate === atMidnight('2027-01-04'));

        expect(firstDay).toHaveLength(1);
        expectEvents(firstDay[0], [['第二學期開學第一天', '1/4'], ['本科生學術報告發布', '1/4']]);
        expect(firstDay[0].isImportant).toBe(true);
    });

    test('全份校曆的區段依開始時間嚴格遞增且互不重疊', () => {
        expect(segments.length).toBeGreaterThan(0);
        let previousEnd = -Infinity;
        for (const item of segments) {
            const start = moment.parseZone(item.startDate).valueOf();
            const end = moment.parseZone(item.endDate).valueOf();

            expect(start).toBeGreaterThanOrEqual(previousEnd);
            expect(end).toBeGreaterThan(start);
            previousEnd = end;
        }
    });

    test('同優先序保留原資料順序，去重時保留中文名稱的差異並跳過空檔', () => {
        const event = (start, end, summary, summaryCn) => ({
            startDate: atMidnight(start),
            endDate: atMidnight(end),
            summary,
            summary_cn: summaryCn,
        });
        const first = event('2027-04-01', '2027-04-03', 'Semester Break');
        const duplicate = event('2027-04-02', '2027-04-03', 'Semester Break', '');
        const second = event('2027-04-01', '2027-04-03', 'Semester Break', '學期休息');
        const final = event('2027-04-05', '2027-04-06', 'Holiday', '假期');
        const result = buildCalendarSegments([first, duplicate, second, final]);

        expect(result.map(getLabel)).toEqual(['4/1–2', '4/5']);
        expect(result[0].events).toEqual([first, second]);
        expect(result[0].isImportant).toBe(false);
        expect(buildCalendarSegments([])).toEqual([]);
    });
});

describe('getCurrentSelection', () => {
    test.each([
        ['2027-02-06T00:00:00+08:00', '2/6–8'],
        ['2027-02-11T12:00:00+08:00', '2/11–14'],
        ['2027-02-15T00:00:00+08:00', '3/20–21'],
    ])('在 %s 選中目前或下一個區段', (now, label) => {
        expect(getLabel(segments[getCurrentSelection(segments, moment.parseZone(now))])).toBe(label);
    });

    test('日期超出校曆範圍時選中首格或尾格，空校曆回傳零', () => {
        expect(getCurrentSelection(segments, moment.parseZone(atMidnight('2020-01-01')))).toBe(0);
        expect(getCurrentSelection(segments, moment.parseZone(atMidnight('2030-01-01')))).toBe(segments.length - 1);
        expect(getCurrentSelection([])).toBe(0);
    });
});

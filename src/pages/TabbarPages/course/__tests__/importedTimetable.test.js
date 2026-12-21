import { getTimetableDifferences } from '../utils/importedTimetable';
import { buildImportText, parseTimetableImport } from '../utils/parseImportData';

const term = { year: 2026, sem: '2' };
const web = [
    'Class Timetable (2nd Semester of Academic Year 2026/2027)',
    'TimeDay\tMon\tTue\tWed\tThur\tFri\tSat\tSun',
    '8:30\t08:30-09:45 CSCI2005(001)\nE22-G010\n(Lecture)\t-\t-\t08:30-09:45 CSCI2005(001)\nE22-G010\n(Lecture)\t-\t-\t-',
    '9:00\t09:00-10:15 CSCI2005(001)\nE4-1051\n(Lab/Tutorial)\t-\t-\t-\t-',
].join('\r\n');
const app = [
    'Student Information Application',
    'UC999999',
    'Showing the schedule on the first class day (2027-01-04) of 2026/2.',
    'Sun 1/3Mon 1/4Tue 1/5Wed 1/6Thu 1/7Fri 1/8Sat 1/9',
    '8:30 AM',
    '08:30-09:45, CSCI2005-001-LAB-L02 (Lecture) -- E22-G010',
    '09:00-10:15, CSCI2005-001-LAB-L02 (Lab) -- E4-1051',
    '08:30-09:45, CSCI2005-001-LAB-L02 (Lecture) -- E22-G010',
].join('\n');
const section = { 'Course Code': 'CSCI2005', Section: '001' };
const lecture = {
    ...section, 'Lecture / Lab': 'Lecture', 'Time From': '08:30',
    'Time To': '09:45', Classroom: 'E22-G010', Day: 'MON',
};
const lab = {
    ...section, 'Lecture / Lab': 'Lab', 'Lab Information': 'LAB-L02',
    'Time From': '09:00', 'Time To': '10:15', Classroom: 'E4-1051', Day: 'TUE',
};
const slots = [lecture, { ...lecture, Day: 'THU' }, lab];
const compare = (input, catalog = slots) =>
    getTimetableDifferences(parseTimetableImport(input, term).items, catalog);

test('SIWeb 依跨行儲存格還原星期，保留兩節相同時間的 Lecture 和獨立 Lab', () => {
    const { items } = parseTimetableImport(web, term);
    expect(items).toHaveLength(1);
    expect(items[0].importedTimetable).toMatchObject({
        source: 'SIWeb', year: 2026, sem: '2', importedAt: expect.any(Number),
        meetings: [
            { day: 'MON', type: 'Lecture' },
            { day: 'THU', type: 'Lecture' },
            { day: 'TUE', type: 'Lab', room: 'E4-1051' },
        ],
    });
    expect(compare(web)).toEqual([]);
    expect(compare(web, [lecture, slots[1], { ...lab, Day: 'WED' }])).toMatchObject([
        { fields: ['day'], type: 'Lab' },
    ]);
});

test('SIAPP 不猜星期或保存帳號，保留相同時間的課節次數，只匯出課號和班別', () => {
    const { items } = parseTimetableImport(app, term);
    expect(items[0].importedTimetable.meetings).toHaveLength(3);
    expect(JSON.stringify(items)).not.toMatch(/UC999999|Student Information|"day"/);
    expect(buildImportText(items)).toBe('CSCI2005(001)');
    expect(compare(app, [lab, { ...lecture, Day: 'WED' }, lecture])).toEqual([]);
    expect(compare(app, [lab, { ...lecture, Classroom: 'E22-001' }, lecture])).toMatchObject([
        { byDay: false, fields: ['room'], imported: [{ room: 'E22-G010' }], catalog: [{ room: 'E22-001' }] },
    ]);
});

test.each([web, app])('比對時間、課室、未知課室和班別，忽略無法確認的資料 %#', text => {
    expect(compare(text.replace('09:00-10:15', '09:00-10:30').replace('E4-1051', 'E4-1052'))).toMatchObject([
        { type: 'Lab', fields: ['time', 'room'] },
    ]);
    expect(compare(text, [lecture, slots[1], { ...lab, Classroom: 'TBA' }])).toEqual([]);
    expect(compare(text, [lecture, slots[1], { ...lab, Section: '002', Classroom: 'E4-9999' }])).toEqual([]);
    expect(parseTimetableImport(text, { ...term, sem: '1' }).status).toBe('wrongPeriod');
});

test('表格欄位殘缺仍可比對時間，不把日期推測成星期差異', () => {
    const broken = web.replace('TimeDay', 'Missing header');
    expect(compare(broken, [lecture, slots[1], { ...lab, Day: 'WED' }])).toEqual([]);
    expect(compare(broken.replace('10:15', '10:30'))).toMatchObject([{ fields: ['time'], byDay: false }]);
});

test('純課號清單和舊排課沒有快照，不顯示差異', () => {
    expect(parseTimetableImport('CSCI2005(001)', term)).toEqual({ status: 'ready', items: [section] });
    expect(getTimetableDifferences([section], slots)).toEqual([]);
});

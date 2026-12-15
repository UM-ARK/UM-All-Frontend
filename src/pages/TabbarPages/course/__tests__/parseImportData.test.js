import parseImportData, {
    buildImportText,
    normalizeImportText,
} from '../utils/parseImportData';

describe('normalizeImportText', () => {
    const toUtf16EndianMojibake = text =>
        [...text].map(ch => String.fromCharCode(ch.charCodeAt(0) << 8)).join('');

    it('修復 UTF-16 位元組序錯亂的課表文字', () => {
        const garbled = toUtf16EndianMojibake(
            'TimeDay LAWS4002(101) PORT2013(004)',
        );
        expect(normalizeImportText(garbled)).toBe(
            'TimeDay LAWS4002(101) PORT2013(004)',
        );
    });

    it('正常文字不做改動', () => {
        const plain = 'LAWS4002(101) 中文說明';
        expect(normalizeImportText(plain)).toBe(plain);
    });

    it('去掉夾雜的空位元組', () => {
        const padded = [...'LAWS4002(101)'].join('\0');
        expect(normalizeImportText(padded)).toBe('LAWS4002(101)');
    });
});

describe('parseImportData', () => {
    it('非字串或無法匹配時回傳 null', () => {
        expect(parseImportData(null)).toBeNull();
        expect(parseImportData(undefined)).toBeNull();
        expect(parseImportData(123)).toBeNull();
        expect(parseImportData('')).toBeNull();
        expect(parseImportData('這裡沒有任何課號')).toBeNull();
    });

    it('解析一般課號與 Section', () => {
        expect(parseImportData('ECEN1000(001) CISC1000(002)')).toEqual([
            {'Course Code': 'ECEN1000', Section: '001'},
            {'Course Code': 'CISC1000', Section: '002'},
        ]);
    });

    it('課號與 Section 之間有空白時不留尾隨空白', () => {
        expect(parseImportData('GEGA1000 (001)')).toEqual([
            {'Course Code': 'GEGA1000', Section: '001'},
        ]);
    });

    it('解析 GESB1001/1002 這類合開課號，只取第一段', () => {
        expect(parseImportData('GESB1001/1002/1003(004)')).toEqual([
            {'Course Code': 'GESB1001', Section: '004'},
        ]);
    });

    it('同一節課的不同書寫形式視為重複', () => {
        expect(parseImportData('GEGA1000(001) GEGA1000 (001)')).toEqual([
            {'Course Code': 'GEGA1000', Section: '001'},
        ]);
    });

    it('同課號不同 Section 不去重', () => {
        expect(parseImportData('ECEN1000(001) ECEN1000(002)')).toEqual([
            {'Course Code': 'ECEN1000', Section: '001'},
            {'Course Code': 'ECEN1000', Section: '002'},
        ]);
    });

    it('可從夾雜其他文字的 ISW 課表中取出課號', () => {
        const isw = `
            Course Code Course Title Section
            ECEN1000 (001) Introduction 001 MON 09:00 - 10:50
            CISC2000(002) Data Structures 002 TUE 14:00 - 15:50
        `;
        expect(parseImportData(isw)).toEqual([
            {'Course Code': 'ECEN1000', Section: '001'},
            {'Course Code': 'CISC2000', Section: '002'},
        ]);
    });

    it('亂碼課表仍可解析出課號', () => {
        const toUtf16EndianMojibake = text =>
            [...text]
                .map(ch => String.fromCharCode(ch.charCodeAt(0) << 8))
                .join('');
        const garbled = toUtf16EndianMojibake(
            '09:00-11:45 LAWS4002(101)\n10:00-11:15 PORT2013(004)',
        );
        expect(parseImportData(garbled)).toEqual([
            {'Course Code': 'LAWS4002', Section: '101'},
            {'Course Code': 'PORT2013', Section: '004'},
        ]);
    });

    it('解析 ISW Class Timetable 週課表，同一節多次出現只保留一次', () => {
        const classTimetable = `withdrawn from the course.
Class Timetable (2nd Semester of Academic Year 2026/2027)
TimeDay	Mon	Tue	Wed	Thur	Fri	Sat	Sun
8:30	08:30-09:45 CSCI2005(001)
E22-G010
(Lecture)	08:30-09:45 CSCI3023(001)
E11-1018
(Lecture)	-	08:30-09:45 CSCI2005(001)
E22-G010
(Lecture)	08:30-09:45 CSCI3023(001)
E11-1018
(Lecture)	-	-
9:00	-	-	-
9:30	-	-	-
10:00	-	-	10:00-12:45 CSCI3000(001)
E12-G005
(Lecture)	10:00-11:15 CSCI2006(001)
E3-4032
(Lab/Tutorial)	10:00-11:15 CSCI3000(001)
E12-G005
(Lab/Tutorial)	-	-
10:30	-	-	-	-
11:00	-	-	-	-
11:30	-	-	-	-	-	-
12:00	-	-	-	-	-	-
12:30	-	-	-	-	-	-
13:00	-	13:00-14:15 GEST1006(001)
E4-1051
(Lecture)	-	-	13:00-14:15 GEST1006(001)
E4-1051
(Lecture)	-	-
13:30	-	-	-	-	-
14:00	-	-	-	-	-
14:30	-	14:30-15:45 CSCI2006(001)
E11-1025
(Lecture)	-	-	14:30-15:45 CSCI2006(001)
E11-1025
(Lecture)	-	-
15:00	-	-	-	-	-
15:30	-	-	-	-	-
16:00	16:00-17:15 GEGA1000(004)
E4-1061
(Lecture)	16:00-17:15 CSCI2005(001)
E4-1051
(Lab/Tutorial)	-	16:00-17:15 GEGA1000(004)
E4-1061
(Lecture)	-	-	-
16:30	-	-	-	-
17:00	-	-	-	-
17:30	17:30-18:45 CSCI2002(001)
E6-1102C
(Lecture)	-	17:30-18:45 CSCI2002(001)
E6-1102C
(Lab/Tutorial)	17:30-18:45 CSCI2002(001)
E6-1102C
(Lecture)	-	-	-
18:00	-	-	-	-
18:30	-	-	-	-
`;
        expect(parseImportData(classTimetable)).toEqual([
            {'Course Code': 'CSCI2005', Section: '001'},
            {'Course Code': 'CSCI3023', Section: '001'},
            {'Course Code': 'CSCI3000', Section: '001'},
            {'Course Code': 'CSCI2006', Section: '001'},
            {'Course Code': 'GEST1006', Section: '001'},
            {'Course Code': 'GEGA1000', Section: '004'},
            {'Course Code': 'CSCI2002', Section: '001'},
        ]);
    });

    it('有 Class Timetable 標題時忽略標題前方的退選課號', () => {
        const paste = `
You have withdrawn from the course CISC9999(001).
Class Timetable (1st Semester of Academic Year 2026/2027)
TimeDay	Mon
8:30	08:30-09:45 CSCI2005(001)
E22-G010
(Lecture)
`;
        expect(parseImportData(paste)).toEqual([
            {'Course Code': 'CSCI2005', Section: '001'},
        ]);
    });

    it('課號與 Section 之間有多個空白仍可解析', () => {
        expect(parseImportData('CSCI2005  (001)')).toEqual([
            {'Course Code': 'CSCI2005', Section: '001'},
        ]);
    });
});

describe('buildImportText', () => {
    it('空清單或無效輸入回傳空字串', () => {
        expect(buildImportText(null)).toBe('');
        expect(buildImportText(undefined)).toBe('');
        expect(buildImportText([])).toBe('');
        expect(buildImportText([{'Course Code': 'BAD', Section: '001'}])).toBe(
            '',
        );
    });

    it('輸出可被 parseImportData 還原的純文字', () => {
        const text = buildImportText([
            {'Course Code': 'ECEN1000', Section: '001'},
            {'Course Code': 'CISC2000', Section: '2'},
        ]);
        expect(text).toBe('CISC2000(002)\nECEN1000(001)');
        expect(parseImportData(text)).toEqual([
            {'Course Code': 'CISC2000', Section: '002'},
            {'Course Code': 'ECEN1000', Section: '001'},
        ]);
    });

    it('去重並略過無效項目', () => {
        expect(
            buildImportText([
                {'Course Code': 'GEGA1000', Section: '001'},
                {'Course Code': 'gega1000', Section: '001'},
                {'Course Code': 'XXXX', Section: '001'},
                {'Course Code': 'PORT2013', Section: '004'},
            ]),
        ).toBe('GEGA1000(001)\nPORT2013(004)');
    });
});

import {
    DEFAULT_MAP_ZOOM,
    UM_CAMPUS_CENTER,
    formatArkMapBlock,
    isValidArkMapPoint,
    parseArkMapBlock,
    sanitizeArkMapLabel,
    searchCampusBuildings,
} from '../harborMapBlockUtils';

const SAMPLE_POINTS = [
    {lat: 22.1295, lng: 113.5438, label: 'E11 科技學院'},
    {lat: 22.1281, lng: 113.5462, label: '圖書館'},
];

const SAMPLE_BUILDINGS = {
    E11: ['科技學院', 113.5438, 22.1295],
    E12: ['健康科學學院', 113.5441, 22.1288],
    E2: ['圖書館', 113.5422, 22.1281],
    E32: ['法學院', 113.5455, 22.1274],
    N8: ['綜合體育館', 113.541, 22.131],
};

describe('campus constants', () => {
    it('對齊 picker-map 的澳大校園中心與預設縮放', () => {
        expect(UM_CAMPUS_CENTER).toEqual({lat: 22.1295, lng: 113.5438});
        expect(DEFAULT_MAP_ZOOM).toBe(18);
    });
});

describe('sanitizeArkMapLabel', () => {
    it('換行轉空白、剔除 Markdown 特殊字元並摺疊空白', () => {
        expect(sanitizeArkMapLabel('E11\n科技*學院')).toBe('E11 科技學院');
        expect(sanitizeArkMapLabel('  圖[書]館  <主樓>  ')).toBe('圖書館 主樓');
        expect(sanitizeArkMapLabel('A|B#C`D~E')).toBe('ABCDE');
    });

    it('最長 80 字元', () => {
        expect(sanitizeArkMapLabel('澳'.repeat(81))).toBe('澳'.repeat(80));
    });

    it('空值變成空字串', () => {
        expect(sanitizeArkMapLabel()).toBe('');
        expect(sanitizeArkMapLabel(null)).toBe('');
    });
});

describe('isValidArkMapPoint', () => {
    it('接受有限座標並拒絕越界／非數字', () => {
        expect(isValidArkMapPoint(22.1295, 113.5438)).toBe(true);
        expect(isValidArkMapPoint(85, -180)).toBe(true);
        expect(isValidArkMapPoint(85.1, 0)).toBe(false);
        expect(isValidArkMapPoint(0, 180.1)).toBe(false);
        expect(isValidArkMapPoint(NaN, 0)).toBe(false);
        expect(isValidArkMapPoint(Infinity, 0)).toBe(false);
    });
});

describe('parseArkMapBlock', () => {
    it('解析 zoom 與帶標籤座標', () => {
        const parsed = parseArkMapBlock(
            '[map zoom=16]\n22.1295,113.5438 | E11 科技學院\n22.1281, 113.5462 | 圖書館\n[/map]',
        );
        expect(parsed).toEqual({
            zoom: 16,
            points: [
                {lat: 22.1295, lng: 113.5438, label: 'E11 科技學院'},
                {lat: 22.1281, lng: 113.5462, label: '圖書館'},
            ],
        });
    });

    it('接受無標籤座標、空白行與 CRLF', () => {
        const parsed = parseArkMapBlock(
            '[map zoom=18]\r\n22.1295,113.5438\r\n\r\n22.1281,113.5462 |\r\n[/map]\r\n',
        );
        expect(parsed.zoom).toBe(18);
        expect(parsed.points).toEqual([
            {lat: 22.1295, lng: 113.5438, label: ''},
            {lat: 22.1281, lng: 113.5462, label: ''},
        ]);
    });

    it('拒絕無效 zoom、座標、缺少閉合或空區塊', () => {
        expect(parseArkMapBlock('[map zoom=0]\n22.1,113.5\n[/map]')).toBeNull();
        expect(parseArkMapBlock('[map zoom=22]\n22.1,113.5\n[/map]')).toBeNull();
        expect(parseArkMapBlock('[map zoom=18]\n91,0\n[/map]')).toBeNull();
        expect(parseArkMapBlock('[map zoom=18]\n22.1,181\n[/map]')).toBeNull();
        expect(parseArkMapBlock('[map zoom=18]\n22.1,113.5\n')).toBeNull();
        expect(parseArkMapBlock('[map zoom=18]\n[/map]')).toBeNull();
        expect(parseArkMapBlock('')).toBeNull();
        expect(parseArkMapBlock(null)).toBeNull();
    });

    it('超過 40 個有效點則整段失敗', () => {
        const lines = Array.from({length: 41}, (_, index) =>
            `22.12,113.54${String(index).padStart(2, '0')}`,
        );
        expect(
            parseArkMapBlock(
                `[map zoom=18]\n${lines.join('\n')}\n[/map]`,
            ),
        ).toBeNull();
        const forty = lines.slice(0, 40);
        expect(
            parseArkMapBlock(`[map zoom=18]\n${forty.join('\n')}\n[/map]`)
                .points,
        ).toHaveLength(40);
    });
});

describe('formatArkMapBlock', () => {
    it('與 parse 可往返，座標去掉尾隨 0', () => {
        const raw = formatArkMapBlock(SAMPLE_POINTS, 16);
        expect(raw).toBe(
            '[map zoom=16]\n22.1295,113.5438 | E11 科技學院\n22.1281,113.5462 | 圖書館\n[/map]',
        );
        expect(parseArkMapBlock(raw)).toEqual({
            zoom: 16,
            points: SAMPLE_POINTS,
        });
    });

    it('無效 zoom 回落到 18，並跳過無效座標、最多 40 點', () => {
        const overflow = Array.from({length: 42}, (_, index) => ({
            lat: 22.12 + index * 0.0001,
            lng: 113.54,
            label: `P${index}`,
        }));
        overflow[1] = {lat: 99, lng: 0, label: 'bad'};
        const raw = formatArkMapBlock(overflow, 'nope');
        const parsed = parseArkMapBlock(raw);
        expect(parsed.zoom).toBe(DEFAULT_MAP_ZOOM);
        expect(parsed.points).toHaveLength(40);
        expect(parsed.points[0].label).toBe('P0');
        expect(parsed.points.some(point => point.label === 'bad')).toBe(
            false,
        );
    });
});

describe('searchCampusBuildings', () => {
    it('樓號精確匹配優先於前綴', () => {
        const exact = searchCampusBuildings(SAMPLE_BUILDINGS, 'E2');
        expect(exact.map(item => item.code)).toEqual(['E2']);
        expect(exact[0]).toEqual({
            code: 'E2',
            name: '圖書館',
            lat: 22.1281,
            lng: 113.5422,
            label: 'E2 圖書館',
        });

        const prefix = searchCampusBuildings(SAMPLE_BUILDINGS, 'e1');
        expect(prefix.map(item => item.code)).toEqual(['E11', 'E12']);
    });

    it('中文名稱子字串匹配', () => {
        const hits = searchCampusBuildings(SAMPLE_BUILDINGS, '法學院');
        expect(hits).toEqual([
            {
                code: 'E32',
                name: '法學院',
                lat: 22.1274,
                lng: 113.5455,
                label: 'E32 法學院',
            },
        ]);
        expect(
            searchCampusBuildings(SAMPLE_BUILDINGS, '學院').map(
                item => item.code,
            ),
        ).toEqual(['E11', 'E12', 'E32']);
    });

    it('遵守 limit，空查詢或無效資料回傳空陣列', () => {
        expect(
            searchCampusBuildings(SAMPLE_BUILDINGS, 'E', 2).map(
                item => item.code,
            ),
        ).toEqual(['E2', 'E11']);
        expect(searchCampusBuildings(SAMPLE_BUILDINGS, '   ')).toEqual([]);
        expect(searchCampusBuildings(null, 'E11')).toEqual([]);
        expect(searchCampusBuildings([], 'E11')).toEqual([]);
    });
});

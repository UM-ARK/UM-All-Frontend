import { fineRailIndex, headingText, railIndex, sectionAt, sectionPath } from '../wikiSections';

const sections = [
    { title: '簡介', level: 2, y: 100 },
    { title: 'Topic 01', level: 3, y: 200 },
    { title: 'Q1', level: 4, y: 280 },
    { title: 'Topic 02', level: 3, y: 480 },
    { title: 'Q1', level: 4, y: 560 },
];

it('保留連結和粗體內的標題文字', () => {
    expect(headingText({ children: [
        { type: 'text', data: '選課' },
        { tagName: 'br' },
        { tagName: 'a', children: [{ type: 'text', data: '攻略' }] },
    ] })).toBe('選課 攻略');
});

it('按閱讀線更新目前章節，保留篇首狀態', () => {
    expect([0, 100, 279, 280, 1000].map(y => sectionAt(sections, y))).toEqual([-1, 0, 1, 2, 4]);
});

it('以最近的上層標題區分重複題號', () => {
    expect(sectionPath(sections, 2)).toBe('Topic 01 › Q1');
    expect(sectionPath(sections, 4)).toBe('Topic 02 › Q1');
    expect(sectionPath(sections, 0)).toBe('簡介');
});

it('長文的每個等距刻度都可選，超出範圍停在首尾', () => {
    const step = 520 / 179;
    for (let i = 0; i < 179; i += 1) {
        expect(railIndex((i + 0.5) * step, step, 179)).toBe(i);
    }
    expect(railIndex(-5, step, 179)).toBe(0);
    expect(railIndex(530, step, 179)).toBe(178);
});

it('微調時容許手指抖動，每移動 18 點才切換一項', () => {
    const anchor = { y: 610, index: 144 };
    expect([592, 604, 610, 616, 628, 646].map(y => fineRailIndex(y, anchor, 179)))
        .toEqual([143, 144, 144, 144, 145, 146]);
    expect(fineRailIndex(0, { y: 40, index: 0 }, 179)).toBe(0);
    expect(fineRailIndex(730, { y: 700, index: 178 }, 179)).toBe(178);
});

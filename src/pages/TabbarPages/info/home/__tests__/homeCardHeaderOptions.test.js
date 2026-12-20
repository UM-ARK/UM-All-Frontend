import { Platform } from 'react-native';
import * as glassEffect from '../../../../../utils/glassEffect';
import { getHomeCardHeaderOptions } from '../homeCardHeaderOptions';

jest.mock('../../../../../utils/glassEffect', () => ({ __esModule: true, isLiquidGlassSupported: false }));

describe('首頁卡片頂欄', () => {
    const card = name => ({ name, params: { fromHomeCard: true } });
    const goBack = jest.fn();
    const optionsFor = (route, top) => getHomeCardHeaderOptions({ route, top, goBack, t: key => key });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it.each([
        ['EventDetail', '', true, 62],
        ['UMEventDetail', '', true, 47],
        ['BulletinDetail', '公告', false, 59],
        ['FutureCard', '新卡片', false, 0],
    ])('非液態玻璃 iOS 的 %s 沿用外層安全區和頁面設定', (name, headerTitle, headerTransparent, top) => {
        jest.replaceProperty(Platform, 'OS', 'ios');
        const options = optionsFor(card(name), top);
        const headerRight = jest.fn();
        const { props } = options.header({ options: { ...options, headerTitle, headerTransparent, headerRight } });
        expect(props.headerStatusBarHeight).toBe(top);
        expect(props.title).toBe(headerTitle);
        expect(props.headerTransparent).toBe(headerTransparent);
        expect(props.headerRight).toBe(headerRight);
        expect(props.headerLeft({}).props.onPress).toBe(goBack);
    });

    it('卡片內再推入的頁面保留原有導覽', () => {
        expect(optionsFor({ name: 'EventDetail' }, 59)).toEqual({});
    });

    it('液態玻璃保留原生頂欄及收合按鈕', () => {
        jest.replaceProperty(glassEffect, 'isLiquidGlassSupported', true);
        const options = optionsFor(card('EventDetail'), 59);
        expect(options.header).toBeUndefined();
        expect(options.unstable_headerLeftItems()[0].onPress).toBe(goBack);
    });

    it('Android 保留原生頂欄', () => {
        jest.replaceProperty(Platform, 'OS', 'android');
        expect(optionsFor(card('BulletinDetail'), 24).header).toBeUndefined();
    });
});

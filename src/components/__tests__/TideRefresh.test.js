import { dirname } from 'node:path';
import React, { act } from 'react';
import { StyleSheet } from 'react-native';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('../ThemeContext', () => ({
    useTheme: () => ({ theme: { tonal: {}, coastCalendar: {} } }),
}));
jest.mock('../../contexts/ReducedMotionContext', () => ({ useAppReducedMotion: () => false }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Circle: 'Circle', Path: 'Path' }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: fn => fn() }));

const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
let root;
const find = type => root.container.queryAll(node => node.type === type)[0].props;

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot();
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalAct;
});

// 只代替原生事件來源和動畫時鐘。手勢判斷、列表轉交及請求生命週期用真正的組件。
async function renderTide(os, props, component = 'TideScrollView') {
    const reactions = [];
    const frame = () => reactions.forEach(run => run());
    const pan = {
        enabled() { return this; },
        activeOffsetY() { return this; },
        failOffsetX() { return this; },
        failOffsetY() { return this; },
        onBegin(fn) { this.start = fn; return this; },
        onUpdate(fn) { this.move = fn; return this; },
        onFinalize(fn) { this.end = fn; return this; },
    };
    function List({ renderScrollComponent, ...options }) {
        return <ListHost {...options}>{renderScrollComponent(options)}</ListHost>;
    }
    const ListHost = 'List';
    let Screen;
    jest.isolateModules(() => {
        jest.doMock('react', () => React);
        jest.doMock('react-native', () => ({ Platform: { OS: os }, StyleSheet, View: 'View', SectionList: List }));
        jest.doMock('@shopify/flash-list', () => ({ FlashList: List, AnimatedFlashList: List }));
        jest.doMock('react-native-gesture-handler', () => ({
            GestureDetector: 'Detector',
            Gesture: { Pan: () => pan, Native: () => ({}), Simultaneous: (_, gesture) => gesture },
        }));
        jest.doMock('react-native-reanimated', () => ({
            __esModule: true,
            default: { ScrollView: 'Scroll', View: 'AnimatedView', createAnimatedComponent: type => type },
            Easing: {},
            useSharedValue: value => ({ get: () => value, set: next => { value = next; } }),
            useDerivedValue: get => ({ get }),
            useAnimatedReaction: (read, react) => reactions.push(() => react(read())),
            useAnimatedStyle: read => read(),
            useAnimatedProps: read => read(),
            withRepeat: value => value,
            withTiming: value => value,
            withDelay: (_, value) => value,
        }));
        Screen = require('../TideRefresh')[component];
    });
    await act(async () => root.render(<Screen {...props} />));
    const scroll = find('Scroll');
    const event = y => ({ nativeEvent: { contentOffset: { y } } });
    const move = y => {
        scroll.scrollViewOffset.set(y);
        frame();
    };
    return {
        begin(y = 0) { move(y); scroll.onScrollBeginDrag(event(y)); },
        move,
        release(y) { move(y); scroll.onScrollEndDrag(event(y)); },
    };
}

it.each(['TideScrollView', 'TideFlashList', 'TideAnimatedFlashList', 'TideSectionList'])(
    '%s 下拉至門檻後保持不發請求，鬆手才刷新，並保留頁面事件',
    async component => {
        const onRefresh = jest.fn().mockResolvedValue(true);
        const onScrollBeginDrag = jest.fn();
        const onScrollEndDrag = jest.fn();
        const drag = await renderTide('ios', { onRefresh, refreshing: false, onScrollBeginDrag, onScrollEndDrag }, component);
        if (component !== 'TideScrollView') {
            expect(find('List').onRefresh).toBeUndefined();
        }
        expect(find('Scroll').refreshControl).toBeUndefined();
        drag.begin();
        drag.move(-85);
        expect(onRefresh).not.toHaveBeenCalled();
        drag.release(-68);
        expect(onRefresh).toHaveBeenCalledTimes(1);
        expect(onScrollBeginDrag).toHaveBeenCalledTimes(1);
        expect(onScrollEndDrag).toHaveBeenCalledTimes(1);
    },
);

it('扣除頂部留白，未達門檻或拉回可取消，越過門檻後小幅回移仍會刷新', async () => {
    const onRefresh = jest.fn();
    const drag = await renderTide('ios', { onRefresh, contentInset: { top: 100 } });
    drag.begin(-100);
    drag.release(-167);
    drag.begin(-100);
    drag.move(-180);
    drag.release(-153);
    expect(onRefresh).not.toHaveBeenCalled();
    drag.begin(-100);
    drag.move(-180);
    drag.release(-155);
    expect(onRefresh).toHaveBeenCalledTimes(1);
});

it('iOS 自動安全區的負偏移不計入下拉距離', async () => {
    const onRefresh = jest.fn();
    const drag = await renderTide('ios', { onRefresh, contentInsetAdjustmentBehavior: 'automatic' });
    drag.begin(-96);
    drag.release(-120);
    expect(onRefresh).not.toHaveBeenCalled();
    drag.begin(-96);
    drag.release(-170);
    expect(onRefresh).toHaveBeenCalledTimes(1);
});

it('請求未結束時連拉只刷新一次，失敗後可重試', async () => {
    let finish;
    const onRefresh = jest.fn().mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const drag = await renderTide('ios', { onRefresh });
    const refresh = () => { drag.begin(); drag.release(-90); };
    refresh();
    refresh();
    expect(onRefresh).toHaveBeenCalledTimes(1);
    finish(false);
    await Promise.resolve();
    refresh();
    expect(onRefresh).toHaveBeenCalledTimes(2);
});

it.each([{ refreshing: true }, { scrollEnabled: false }])('忙碌或禁止捲動時不重複刷新 %o', async props => {
    const onRefresh = jest.fn();
    const drag = await renderTide('ios', { onRefresh, ...props });
    drag.begin();
    drag.release(-90);
    expect(onRefresh).not.toHaveBeenCalled();
});

it('Android 從列表中段起拉或手勢中斷不刷新，頂部鬆手才刷新', async () => {
    const onRefresh = jest.fn();
    const drag = await renderTide('android', { onRefresh });
    const pan = find('Detector').gesture;
    drag.move(160);
    pan.start();
    pan.move({ translationY: 200 });
    pan.end({}, true);
    drag.move(0);
    pan.start();
    pan.move({ translationY: 200 });
    pan.end({}, false);
    pan.start();
    pan.move({ translationY: 200 });
    expect(onRefresh).not.toHaveBeenCalled();
    pan.end({}, true);
    expect(onRefresh).toHaveBeenCalledTimes(1);
});

it('Web 忽略橫向滑動及取消的觸控，單指下拉放開才刷新', async () => {
    const onRefresh = jest.fn();
    await renderTide('web', { onRefresh });
    const view = find('View');
    const at = (pageX, pageY) => ({ nativeEvent: { touches: [{ pageX, pageY }] } });
    view.onTouchStart(at(0, 0));
    view.onTouchMove(at(250, 180));
    view.onTouchEnd();
    view.onTouchStart(at(0, 0));
    view.onTouchMove(at(0, 180));
    view.onTouchCancel();
    view.onTouchStart(at(0, 0));
    view.onTouchMove(at(0, 180));
    expect(onRefresh).not.toHaveBeenCalled();
    view.onTouchEnd();
    expect(onRefresh).toHaveBeenCalledTimes(1);
});

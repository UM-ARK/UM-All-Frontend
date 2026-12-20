import { dirname } from 'node:path';
import React, { act } from 'react';
import { Animated, processColor, StyleSheet } from 'react-native';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('react-native-size-matters', () => ({ verticalScale: value => value }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'Gradient' }));
jest.mock('expo-blur', () => {
    const React = require('react');
    return {
        BlurView: 'Blur',
        BlurTargetView: React.forwardRef((props, ref) =>
            React.createElement('Target', { ...props, targetRef: ref })),
    };
});

// 平台在載入元件時決定。共用 renderer 的 React，讓每個案例獨立選擇平台。
function loadBackdrop(os, isLight = true) {
    let components;
    jest.isolateModules(() => {
        jest.doMock('react', () => React);
        jest.doMock('react-native', () => ({
            Platform: { OS: os }, StyleSheet, Animated: { View: 'AnimatedView' }, View: 'View',
        }));
        jest.doMock('../ThemeContext', () => ({
            useTheme: () => ({
                isLight,
                theme: {
                    bg_color: isLight ? '#fafafa' : '#121212',
                    harbor_bg_color: isLight ? '#fbfbfb' : '#111111',
                },
            }),
        }));
        components = {
            ...require('../TopScrollEdgeBackdrop'),
            HarborBackdrop: require('../../pages/TabbarPages/arkHarbor/components/HarborScrollEdgeBackdrop').default,
        };
    });
    return components;
}

const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
const List = 'List';
const Button = 'Button';
let root;
const nodes = type => root.container.queryAll(node => node.type === type);

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot();
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalAct;
});

it('Android 分欄各自取樣，固定按鈕與模糊層留在取樣範圍外', async () => {
    const { ScrollEdgeContent } = loadBackdrop('android');
    await act(async () => {
        root.render(
            <>
                <ScrollEdgeContent headerHeight={116} scrollY={new Animated.Value(50)}>
                    <List testID="filters" />
                </ScrollEdgeContent>
                <ScrollEdgeContent headerHeight={88} scrollY={new Animated.Value(0)}>
                    <List testID="results" />
                </ScrollEdgeContent>
                <Button />
            </>,
        );
    });
    const targets = nodes('Target');
    const blurs = nodes('Blur');
    expect(targets).toHaveLength(2);
    expect(blurs).toHaveLength(2);
    expect(blurs[0].props.blurTarget).not.toBe(blurs[1].props.blurTarget);
    for (const [index, target] of targets.entries()) {
        expect(target.queryAll(node => node.type === 'List')[0].props.testID)
            .toBe(index === 0 ? 'filters' : 'results');
        expect(target.queryAll(node => ['Blur', 'Button'].includes(node.type))).toHaveLength(0);
        expect(target.props.targetRef).toBeDefined();
        expect(blurs[index].props.blurTarget).toBe(target.props.targetRef);
        expect(blurs[index].props.blurMethod).toBe('dimezisBlurViewSdk31Plus');
        expect(blurs[index].props.intensity).toBeGreaterThan(0);
    }
});

it.each([true, false])('Android 論壇用中性底色逐漸淡出，避免壁紙藍帶（淺色 %s）', async isLight => {
    const { HarborBackdrop, ScrollEdgeTarget } = loadBackdrop('android', isLight);
    const target = React.createRef();
    await act(async () => {
        root.render(
            <>
                <ScrollEdgeTarget target={target}><List /></ScrollEdgeTarget>
                <HarborBackdrop
                    headerHeight={96}
                    blurTarget={target}
                    scrollY={new Animated.Value(80)}
                    backgroundColor={isLight ? '#E4EFFC' : '#345883'}
                />
            </>,
        );
    });
    expect(nodes('Target')[0].props.targetRef).toBe(target);
    expect(nodes('Blur')[0].props.blurTarget).toBe(target);
    const { colors, locations } = nodes('Gradient')[0].props;
    const alpha = colors.map(color => {
        const argb = processColor(color);
        const opacity = argb >>> 24;
        if (opacity > 0) {
            expect((argb >>> 16) & 255).toBe((argb >>> 8) & 255);
            expect((argb >>> 8) & 255).toBe(argb & 255);
        }
        return opacity;
    });
    expect(alpha[0]).toBeGreaterThan(0);
    expect(alpha[alpha.length - 1]).toBe(0);
    expect(alpha).toEqual([...alpha].sort((a, b) => b - a));
    expect(locations).toHaveLength(colors.length);
    expect(locations).toEqual([...locations].sort((a, b) => a - b));
});

it.each([true, false])('iOS 保留原生毛玻璃，毋須 Android 取樣容器（淺色 %s）', async isLight => {
    const { ScrollEdgeContent } = loadBackdrop('ios', isLight);
    await act(async () => {
        root.render(
            <ScrollEdgeContent headerHeight={96} scrollY={new Animated.Value(40)}>
                <List />
            </ScrollEdgeContent>,
        );
    });
    expect(nodes('Target')).toHaveLength(0);
    expect(nodes('Blur')).toHaveLength(1);
    expect(nodes('Blur')[0].props.tint).toMatch(isLight ? /Light$/ : /Dark$/);
    expect(nodes('Blur')[0].props.blurTarget).toBeUndefined();
    expect(nodes('AnimatedView')[0].props.pointerEvents).toBe('none');
});

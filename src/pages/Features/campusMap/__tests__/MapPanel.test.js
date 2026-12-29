import {dirname} from 'node:path';
import React, {act} from 'react';
import {cancelAnimation, withSpring} from 'react-native-reanimated';
import MapPanel from '../MapPanel';

const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('react-i18next', () => ({useTranslation: () => ({t: key => key})}));
jest.mock('react-native-size-matters', () => ({scale: value => value}));
jest.mock('../../../../components/ScalePressable', () => 'Button');
jest.mock('../../../../components/ThemeContext', () => ({useTheme: () => ({theme: {black: {}}})}));
jest.mock('../../../../contexts/ReducedMotionContext', () => ({useAppReducedMotion: () => false}));
jest.mock('../../../../utils/trigger', () => ({trigger: jest.fn()}));
jest.mock('react-native-reanimated', () => ({
    __esModule: true,
    default: {View: 'Panel'},
    cancelAnimation: jest.fn(),
    runOnJS: fn => fn,
    useSharedValue: value => require('react').useRef({value}).current,
    useAnimatedStyle: read => read(),
    withSpring: jest.fn(target => target),
}));
jest.mock('react-native-gesture-handler', () => ({
    GestureDetector: 'Detector',
    Gesture: {Pan: () => ({
        activeOffsetY() { return this; },
        failOffsetX() { return this; },
        onStart(fn) { this.start = fn; return this; },
        onUpdate(fn) { this.move = fn; return this; },
        onEnd(fn) { this.end = fn; return this; },
        onFinalize(fn) { this.finalize = fn; return this; },
    })},
}));

it('向上撥動後同步停靠點時保留放手速度，下一次程式化收起才用無初速彈簧', async () => {
    const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const root = createRoot();
    const props = {stops: [150, 400, 650], onLevel: jest.fn(), onDragging: jest.fn()};
    const render = level => act(async () => root.render(<MapPanel {...props} level={level} />));
    try {
        await render(0);
        withSpring.mockClear();
        const pan = root.container.queryAll(node => node.type === 'Detector')[0].props.gesture;
        pan.start({translationY: -8});
        pan.move({translationY: -58});
        pan.end({velocityY: -700}, true);
        pan.finalize();
        expect(cancelAnimation).toHaveBeenCalledTimes(1);
        expect(props.onLevel).toHaveBeenCalledWith(1);
        await render(1);
        expect(withSpring).toHaveBeenCalledTimes(1);
        expect(withSpring).toHaveBeenCalledWith(400, expect.objectContaining({velocity: 700, overshootClamping: true}));
        await render(0);
        expect(withSpring).toHaveBeenLastCalledWith(150, {duration: 300, dampingRatio: 1});
    } finally {
        await act(async () => root.unmount());
        global.IS_REACT_ACT_ENVIRONMENT = originalAct;
    }
});

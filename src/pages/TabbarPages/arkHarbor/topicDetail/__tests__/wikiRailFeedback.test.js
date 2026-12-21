import { dirname } from 'node:path';
import React, { act } from 'react';

import HarborWikiNavigation from '../HarborWikiNavigation';
import { trigger } from '../../../../../utils/trigger';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('../HarborWikiDirectory', () => () => null);
jest.mock('../../../../../components/ScalePressable', () => 'Button');
jest.mock('../../../../../components/AppText', () => 'Text');
jest.mock('../../../../../components/ThemeContext', () => ({
    uiStyle: { defaultText: {} },
    useTheme: () => ({ theme: { black: {}, tonal: {} } }),
}));
jest.mock('../../../../../utils/firebaseAnalytics', () => ({ logToFirebase: jest.fn() }));
jest.mock('../../../../../utils/trigger', () => ({ trigger: jest.fn() }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));

const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
const wiki = {
    sections: ['簡介', '選課', '課表'].map(title => ({ id: title, title, level: 2 })),
    active: 0, select: jest.fn(), open: jest.fn(),
};
let root;
const rail = () => root.container.queryAll(node => node.props?.onResponderGrant)[0].props;
const touch = (locationY, locationX = 0) => ({ nativeEvent: { locationX, locationY } });

beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    global.IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot();
    await act(async () => root.render(<HarborWikiNavigation wiki={wiki} top={0} bottom={0} height={600} />));
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalAct;
    jest.useRealTimers();
});

it('輕點只開目錄，滑出取消後不跳轉也不補震', () => {
    act(() => {
        rail().onResponderGrant(touch(5));
        rail().onResponderRelease();
        rail().onResponderGrant(touch(5));
        rail().onResponderMove(touch(5, -120));
        rail().onResponderRelease();
        jest.advanceTimersByTime(500);
    });
    expect(wiki.open).toHaveBeenCalledTimes(1);
    expect(wiki.select).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
});

it('按住進入預覽，同章內移動不震，跨章才有刻度，放手選中最後一章', () => {
    act(() => {
        rail().onResponderGrant(touch(5));
        jest.advanceTimersByTime(180);
    });
    expect(trigger.mock.calls).toEqual([['preview']]);
    act(() => {
        rail().onResponderMove(touch(8));
        rail().onResponderMove(touch(24));
        rail().onResponderMove(touch(27));
    });
    expect(trigger.mock.calls).toEqual([['preview'], ['indexTick']]);
    expect(wiki.select).not.toHaveBeenCalled();
    act(() => rail().onResponderRelease());
    expect(wiki.select).toHaveBeenCalledWith('選課');
    expect(trigger).toHaveBeenCalledTimes(2);
});

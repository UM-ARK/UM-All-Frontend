import { trigger } from '../../../../../utils/trigger';
import { trackBubbleMenuRow } from '../bubbleMenuFeedback';

jest.mock('react-native-worklets', () => ({
    scheduleOnRN: (callback, ...args) => callback(...args),
}));
jest.mock('../../../../../utils/trigger', () => ({ trigger: jest.fn() }));

beforeEach(() => {
    jest.clearAllMocks();
});

it('從氣泡滑入第一項及換行有刻度，停留、滑出、經過停用項再回原行都不補震', () => {
    const row = { value: -1 };
    const slide = index => trackBubbleMenuRow(row, index, true);
    slide(-1);
    expect(trigger).not.toHaveBeenCalled();
    slide(0);
    expect(trigger.mock.calls).toEqual([['menuTick']]);
    slide(0);
    slide(-1);
    slide(0);
    expect(trigger).toHaveBeenCalledTimes(1);
    slide(2);
    expect(trigger.mock.calls).toEqual([['menuTick'], ['menuTick']]);
});

it('打開選單後直接點選不震，再次滑選只在跨行時震，鬆手或取消不補震', () => {
    const row = { value: -1 };
    trackBubbleMenuRow(row, 1, false);
    trackBubbleMenuRow(row, -1, false);
    trackBubbleMenuRow(row, 2, false);
    trackBubbleMenuRow(row, 2, true);
    expect(trigger).not.toHaveBeenCalled();
    trackBubbleMenuRow(row, 1, true);
    trackBubbleMenuRow(row, -1, false);
    expect(trigger.mock.calls).toEqual([['menuTick']]);
});

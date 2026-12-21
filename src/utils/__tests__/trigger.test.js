import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { trigger } from '../trigger';

jest.mock('expo-haptics', () => ({
    AndroidHaptics: {
        Clock_Tick: 'clock-tick',
        Confirm: 'confirm',
        Context_Click: 'context-click',
        Drag_Start: 'drag-start',
        Long_Press: 'long-press',
        Reject: 'reject',
        Segment_Tick: 'segment-tick',
        Segment_Frequent_Tick: 'segment-frequent-tick',
    },
    ImpactFeedbackStyle: {
        Light: 'light',
        Soft: 'soft',
    },
    NotificationFeedbackType: {
        Error: 'error',
        Success: 'success',
        Warning: 'warning',
    },
    impactAsync: jest.fn(() => Promise.resolve()),
    notificationAsync: jest.fn(() => Promise.resolve()),
    performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
    selectionAsync: jest.fn(() => Promise.resolve()),
}));

const originalOS = Platform.OS;
const originalVersion = Object.getOwnPropertyDescriptor(Platform, 'Version');

afterEach(() => {
    Platform.OS = originalOS;
    if (originalVersion) Object.defineProperty(Platform, 'Version', originalVersion);
    else delete Platform.Version;
    jest.restoreAllMocks();
    jest.clearAllMocks();
});

it.each(['ios', 'android'])('%s 普通操作和未知名稱不觸發震動', async os => {
    Platform.OS = os;
    await trigger();
    for (const method of ['tap', 'selection', 'tick', 'context', 'toggleOn', 'toggleOff', 'unknown', 'toString']) {
        await trigger(method);
    }

    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    expect(Haptics.performAndroidHapticsAsync).not.toHaveBeenCalled();
});

it('iOS 進入手勢時輕震，重要結果使用通知震感', async () => {
    Platform.OS = 'ios';

    await trigger('longPress');
    await trigger('dragStart');
    await trigger('preview');
    await trigger('success');
    await trigger('warning');
    await trigger('error');

    expect(Haptics.impactAsync.mock.calls).toEqual([['light'], ['light'], ['light']]);
    expect(Haptics.notificationAsync).toHaveBeenNthCalledWith(1, 'success');
    expect(Haptics.notificationAsync).toHaveBeenNthCalledWith(2, 'warning');
    expect(Haptics.notificationAsync).toHaveBeenNthCalledWith(3, 'error');
    expect(Haptics.performAndroidHapticsAsync).not.toHaveBeenCalled();
});

it('滑選、換位及索引各自限頻，略過的刻度不推遲下一次回饋', async () => {
    Platform.OS = 'ios';
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);

    await trigger('menuTick');
    await trigger('snap');
    await trigger('indexTick');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
    expect(Haptics.impactAsync.mock.calls).toEqual([['soft']]);

    clock.mockReturnValue(1059);
    await trigger('menuTick');
    await trigger('snap');
    await trigger('indexTick');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    await trigger('success');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');

    clock.mockReturnValue(1060);
    await trigger('menuTick');
    await trigger('indexTick');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(3);
    clock.mockReturnValue(1080);
    await trigger('snap');
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);
    clock.mockReturnValue(1100);
    await trigger('indexTick');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(4);
});

it('Android 14 使用系統刻度，密集索引使用較輕的刻度', async () => {
    Platform.OS = 'android';
    Object.defineProperty(Platform, 'Version', { configurable: true, value: 34 });
    jest.spyOn(Date, 'now').mockReturnValue(2000);

    await trigger('menuTick');
    await trigger('snap');
    await trigger('indexTick');

    expect(Haptics.performAndroidHapticsAsync.mock.calls).toEqual([
        ['segment-tick'], ['segment-tick'], ['segment-frequent-tick'],
    ]);
});

it('舊版 Android 沿用系統時鐘刻度，密集索引不改用較強的震動', async () => {
    Platform.OS = 'android';
    Object.defineProperty(Platform, 'Version', { configurable: true, value: 33 });
    jest.spyOn(Date, 'now').mockReturnValue(3000);

    await trigger('menuTick');
    await trigger('snap');
    await trigger('indexTick');

    expect(Haptics.performAndroidHapticsAsync.mock.calls).toEqual([['clock-tick'], ['clock-tick']]);
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
});

it('Android 優先使用系統語意震感', async () => {
    Platform.OS = 'android';

    await trigger('longPress');
    await trigger('dragStart');
    await trigger('preview');
    await trigger('success');
    await trigger('error');

    expect(Haptics.performAndroidHapticsAsync.mock.calls.map(([type]) => type)).toEqual([
        'long-press',
        'drag-start',
        'context-click',
        'confirm',
        'reject',
    ]);
});

it('Android 不支援新震感時使用跨平台 fallback', async () => {
    Platform.OS = 'android';
    Haptics.performAndroidHapticsAsync.mockRejectedValueOnce(new Error('unsupported'));

    await trigger('success');

    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
});

it('原生震感不可用時不影響互動流程', async () => {
    Platform.OS = 'ios';
    Haptics.impactAsync.mockRejectedValueOnce(new Error('unavailable'));

    await expect(trigger('longPress')).resolves.toBeUndefined();
});

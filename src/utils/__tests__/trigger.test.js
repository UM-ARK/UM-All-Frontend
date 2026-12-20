import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { trigger } from '../trigger';

jest.mock('expo-haptics', () => ({
    AndroidHaptics: {
        Confirm: 'confirm',
        Context_Click: 'context-click',
        Drag_Start: 'drag-start',
        Long_Press: 'long-press',
        Reject: 'reject',
    },
    ImpactFeedbackStyle: {
        Light: 'light',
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

afterEach(() => {
    Platform.OS = originalOS;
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

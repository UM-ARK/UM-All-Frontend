import { dirname } from 'node:path';
import React, { act } from 'react';
import { StyleSheet } from 'react-native';

import SheetActionButton from '../SheetActionButton';
import { useTheme as getMockTheme } from '../ThemeContext';
import { trigger } from '../../utils/trigger';
import AvailabilityEditorFooter from '../../pages/TeamSchedule/components/AvailabilityEditorFooter';

const { createRoot } = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('../ScalePressable', () => 'Button');
jest.mock('../AppText', () => 'Text');
jest.mock('../IconMotion', () => 'Motion');
jest.mock('phosphor-react-native/src/icons/Check', () => ({ Check: 'Check' }));
jest.mock('../../utils/trigger', () => ({ trigger: jest.fn() }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../ThemeContext', () => ({
    uiStyle: { defaultText: {} },
    useTheme: () => ({
        theme: {
            sheetAction: '#1376d4', trueWhite: '#fff', pressOverlay: '#eee',
            black: { second: '#222', third: '#666' },
            accentForeground: '#195985', unreadForeground: '#ab2935', successForeground: '#114d30',
            tonal: { primary15: '#e5f0fc', unread15: '#ffeded', success15: '#ddf3e4' },
        },
    }),
}));

const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
let root;
const onPress = jest.fn();
const find = type => root.container.queryAll(node => node.type === type)[0]?.props;
const render = props => act(async () => {
    root.render(<SheetActionButton label="儲存" onPress={onPress} {...props} />);
});

beforeEach(() => {
    jest.clearAllMocks();
    global.IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot();
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalAct;
});

it('並排與全寬按鈕保留膠囊及觸控高度，按操作層級配色', async () => {
    const { theme } = getMockTheme();
    for (const [variant, backgroundColor, color] of [
        [undefined, theme.sheetAction, theme.trueWhite],
        ['tonal', theme.tonal.primary15, theme.accentForeground],
        ['secondary', theme.pressOverlay, theme.black.second],
        ['destructive', theme.tonal.unread15, theme.unreadForeground],
        ['positive', theme.tonal.success15, theme.successForeground],
        ['text', undefined, theme.black.third],
    ]) {
        await render({ variant });
        const style = StyleSheet.flatten(find('Button').style);
        expect(style.backgroundColor).toBe(backgroundColor);
        expect(style.minHeight).toBeGreaterThanOrEqual(variant === 'text' ? 44 : 50);
        expect(style.borderRadius).toBeGreaterThanOrEqual(style.minHeight / 2);
        expect(StyleSheet.flatten(find('Text').style).color).toBe(color);
    }
    await render({ compact: true, style: { flex: 1 } });
    expect(StyleSheet.flatten(find('Button').style)).toMatchObject({ minHeight: 44, flex: 1 });
});

it('停用或處理中不能重複提交，恢復後可重試，按一次只觸發一次輕觸', async () => {
    for (const busy of [false, true]) {
        await render({ disabled: !busy, busy });
        const button = find('Button');
        expect(button.disabled).toBe(true);
        expect(button.accessibilityState).toEqual({ disabled: true, busy });
        expect(button.accessibilityLabel).toBe('儲存');
        expect(Boolean(find('Text'))).toBe(!busy);
        button.onPress();
    }
    expect(onPress).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
    await render({ busy: false });
    expect(find('Text').children).toBe('儲存');
    find('Button').onPress();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveBeenCalledWith();
});

it('外連保留連結語意和完整標籤，沿用回調的觸覺回饋', async () => {
    await render({
        label: '前往',
        accessibilityRole: 'link',
        accessibilityLabel: '在 Harbor Web 查看個人資料',
        haptic: false,
    });
    expect(find('Button').accessibilityRole).toBe('link');
    expect(find('Button').accessibilityLabel).toBe('在 Harbor Web 查看個人資料');
    find('Button').onPress();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(trigger).not.toHaveBeenCalled();
});

it('完成提示可顯示剔號，仍在處理時不提前提示成功', async () => {
    await render({ busy: true, checked: true });
    expect(find('Check')).toBeUndefined();
    await render({ checked: true, disabled: true, label: '已替換課表' });
    expect(find('Check')).toBeDefined();
    expect(find('Text').children).toBe('已替換課表');
    expect(find('Button').accessibilityLiveRegion).toBe('polite');
    expect(trigger).not.toHaveBeenCalled();
});

it('組隊時間未可提交時仍可取消，提交中只在確定鍵顯示進度並鎖定兩鍵', async () => {
    const onCancel = jest.fn();
    const onConfirm = jest.fn();
    const show = props => act(async () => {
        root.render(<AvailabilityEditorFooter {...props} onCancel={onCancel} onConfirm={onConfirm} />);
    });
    const action = label => root.container.queryAll(node =>
        node.type === 'Button' && node.props.accessibilityLabel === label,
    )[0].props;

    await show({ disabled: true });
    expect(action('確定').disabled).toBe(true);
    expect(action('取消').disabled).toBe(false);
    action('取消').onPress();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await show({ disabled: false });
    action('確定').onPress();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveBeenCalledTimes(2);
    await show({ confirming: true });
    expect(action('取消').accessibilityState).toEqual({ disabled: true, busy: false });
    expect(action('確定').accessibilityState).toEqual({ disabled: true, busy: true });
});

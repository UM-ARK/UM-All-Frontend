jest.mock('react-native-reanimated', () => ({
    __esModule: true,
    default: { createAnimatedComponent: Component => Component },
}));

jest.mock('react-native-actions-sheet', () => ({
    __esModule: true,
    default: () => null,
    ScrollView: () => null,
    SheetGestureBlocker: () => null,
}));

import { createActionSheetController } from '../ControlledActionSheet';

describe('ControlledActionSheet 狀態機', () => {
    it('初始關閉或重複關閉時不會呼叫底層 hide()', () => {
        const onShow = jest.fn();
        const onHide = jest.fn();
        const controller = createActionSheetController({ onShow, onHide });

        controller.syncVisibility(false);
        controller.hide();
        expect(onHide).not.toHaveBeenCalled();
        expect(controller.getStatus()).toBe('closed');

        controller.syncVisibility(true);
        expect(onShow).toHaveBeenCalledTimes(1);
        expect(controller.getStatus()).toBe('open');

        controller.hide();
        controller.hide();
        controller.syncVisibility(false);
        expect(onHide).toHaveBeenCalledTimes(1);
        expect(controller.getStatus()).toBe('closing');

        controller.handleClose();
        controller.syncVisibility(false);
        expect(onHide).toHaveBeenCalledTimes(1);
        expect(controller.getStatus()).toBe('closed');
    });

    it('收起途中再次請求顯示時會等 onClose 完成後再安全重開', () => {
        const onShow = jest.fn();
        const onHide = jest.fn();
        const controller = createActionSheetController({ onShow, onHide });

        controller.syncVisibility(true);
        controller.handleBeforeClose();
        expect(controller.getStatus()).toBe('closing');

        // 收起期間呼叫 show 不應直接衝撞動畫鎖，而是排隊等待
        controller.syncVisibility(true);
        expect(onShow).toHaveBeenCalledTimes(1);

        let scheduled = null;
        controller.handleClose(fn => {
            scheduled = fn;
        });
        expect(controller.getStatus()).toBe('closed');
        expect(onShow).toHaveBeenCalledTimes(1);

        scheduled();
        expect(onShow).toHaveBeenCalledTimes(2);
        expect(controller.getStatus()).toBe('open');
    });

    it('收起期間曾想重開但隨後取消時不會在關閉後誤開', () => {
        const onShow = jest.fn();
        const onHide = jest.fn();
        const controller = createActionSheetController({ onShow, onHide });

        controller.show();
        controller.handleBeforeClose();
        controller.show(1);
        controller.syncVisibility(false);

        const scheduleReopen = jest.fn();
        controller.handleClose(scheduleReopen);

        expect(scheduleReopen).not.toHaveBeenCalled();
        expect(onShow).toHaveBeenCalledTimes(1);
        expect(controller.getStatus()).toBe('closed');
    });
});

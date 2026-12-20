import React, {
    forwardRef,
    useEffect,
    useImperativeHandle,
    useRef,
} from 'react';

import ActionSheet, {
    ScrollView,
    SheetGestureBlocker,
    useSheetScrollable,
} from 'react-native-actions-sheet';

/**
 * 受控與命令式通用的 ActionSheet 狀態機：
 * 避免 react-native-actions-sheet 在已關閉／收起中重複收到 hide()，
 * 進而鎖死 ~700ms 導致下一次 show() 被靜默吞掉。
 */
export const createActionSheetController = ({ onShow, onHide }) => {
    let status = 'closed';
    let pendingShow = null;

    const syncVisibility = nextVisible => {
        if (nextVisible) {
            if (status === 'closed') {
                status = 'open';
                pendingShow = null;
                onShow?.();
            } else if (status === 'closing') {
                pendingShow = { hasSnap: false, snapIndex: undefined };
            }
            return;
        }
        pendingShow = null;
        if (status === 'open') {
            status = 'closing';
            onHide?.();
        }
    };

    const show = snapIndex => {
        if (status === 'closed') {
            status = 'open';
            pendingShow = null;
            onShow?.(snapIndex);
        } else if (status === 'closing') {
            pendingShow = { hasSnap: snapIndex !== undefined, snapIndex };
        }
    };

    const hide = data => {
        pendingShow = null;
        if (status === 'open') {
            status = 'closing';
            onHide?.(data);
        }
    };

    const handleBeforeShow = () => {
        status = 'open';
    };

    const handleBeforeClose = () => {
        status = 'closing';
    };

    const handleClose = scheduleReopen => {
        status = 'closed';
        const queued = pendingShow;
        pendingShow = null;
        if (queued) {
            const reopen = () => {
                if (status === 'closed') {
                    status = 'open';
                    onShow?.(queued.hasSnap ? queued.snapIndex : undefined);
                }
            };
            if (scheduleReopen) {
                scheduleReopen(reopen);
            } else {
                reopen();
            }
        }
    };

    return {
        getStatus: () => status,
        syncVisibility,
        show,
        hide,
        handleBeforeShow,
        handleBeforeClose,
        handleClose,
    };
};

const ControlledActionSheet = forwardRef(
    ({ visible, onBeforeShow, onBeforeClose, onClose, ...rest }, ref) => {
        const innerRef = useRef(null);
        const mountedRef = useRef(true);
        const reopenFrameRef = useRef(null);
        const isControlled = visible !== undefined;
        const isControlledRef = useRef(isControlled);
        const visibleRef = useRef(Boolean(visible));
        const onBeforeShowRef = useRef(onBeforeShow);
        const onBeforeCloseRef = useRef(onBeforeClose);
        const onCloseRef = useRef(onClose);

        isControlledRef.current = isControlled;
        visibleRef.current = Boolean(visible);
        onBeforeShowRef.current = onBeforeShow;
        onBeforeCloseRef.current = onBeforeClose;
        onCloseRef.current = onClose;

        const controllerRef = useRef(null);
        if (!controllerRef.current) {
            controllerRef.current = createActionSheetController({
                onShow: snapIndex => {
                    if (snapIndex !== undefined) {
                        innerRef.current?.show(snapIndex);
                    } else {
                        innerRef.current?.show();
                    }
                },
                onHide: data => {
                    if (data !== undefined) {
                        innerRef.current?.hide(data);
                    } else {
                        innerRef.current?.hide();
                    }
                },
            });
        }

        useEffect(() => {
            mountedRef.current = true;
            return () => {
                mountedRef.current = false;
                if (reopenFrameRef.current != null) {
                    cancelAnimationFrame(reopenFrameRef.current);
                    reopenFrameRef.current = null;
                }
            };
        }, []);

        useEffect(() => {
            if (!isControlled) {
                return;
            }
            controllerRef.current.syncVisibility(Boolean(visible));
        }, [isControlled, visible]);

        useImperativeHandle(
            ref,
            () => ({
                show: snapIndex => {
                    controllerRef.current.show(snapIndex);
                },
                hide: data => {
                    controllerRef.current.hide(data);
                },
            }),
            [],
        );

        return (
            <ActionSheet
                ref={innerRef}
                {...rest}
                onBeforeShow={data => {
                    controllerRef.current.handleBeforeShow();
                    onBeforeShowRef.current?.(data);
                }}
                onBeforeClose={data => {
                    controllerRef.current.handleBeforeClose();
                    onBeforeCloseRef.current?.(data);
                }}
                onClose={data => {
                    controllerRef.current.handleClose(reopen => {
                        if (reopenFrameRef.current != null) {
                            cancelAnimationFrame(reopenFrameRef.current);
                        }
                        reopenFrameRef.current = requestAnimationFrame(() => {
                            reopenFrameRef.current = null;
                            if (!mountedRef.current) {
                                return;
                            }
                            if (
                                isControlledRef.current &&
                                !visibleRef.current
                            ) {
                                return;
                            }
                            reopen();
                        });
                    });
                    onCloseRef.current?.(data);
                }}
            />
        );
    },
);

export { ScrollView, SheetGestureBlocker, useSheetScrollable };
export default ControlledActionSheet;

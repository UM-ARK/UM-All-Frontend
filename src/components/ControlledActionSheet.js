import React, {
    forwardRef,
    useEffect,
    useImperativeHandle,
    useRef,
} from 'react';
import { Platform } from 'react-native';
import { setReviewOverlay } from '../utils/storeReview';
import { LegacyScrollView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useDerivedValue, useScrollOffset, useSharedValue } from 'react-native-reanimated';

import ActionSheet, {
    ScrollView as ActionSheetScrollView,
    SheetGestureBlocker,
    useSheetScrollable,
} from 'react-native-actions-sheet';

// ActionSheet 11 用 simultaneousHandlers 傳遞手勢引用，RNGH 3 的 LegacyScrollView 才接收這個介面。
const AnimatedScrollView = Animated.createAnimatedComponent(LegacyScrollView);
const NativeSheetScrollView = forwardRef(({ onLayout, onScroll, ...props }, ref) => {
    const scroll = useSheetScrollable(undefined, onScroll);
    useImperativeHandle(ref, () => scroll.ref.current);

    // 面板在手指放開時也會按速度決定是否收起。從中段開始的拖曳要整次交給列表，
    // 即使途中已回到頂部。只覆蓋本捲動區，保留固定標題和其他列表的手勢。
    const offset = useScrollOffset(scroll.ref);
    const scrolled = useDerivedValue(() => offset.value > 0);
    const bounds = useSharedValue({ x: 0, y: 0, width: 0, height: 0 });
    const blockerStyle = useAnimatedStyle(() => ({
        position: 'absolute',
        pointerEvents: 'none',
        left: bounds.value.x,
        top: bounds.value.y,
        width: bounds.value.width,
        height: scrolled.value ? bounds.value.height : 0,
    }));

    return (
        <>
            <SheetGestureBlocker style={blockerStyle} />
            <AnimatedScrollView
                {...props}
                ref={scroll.ref}
                onLayout={event => {
                    bounds.value = event.nativeEvent.layout;
                    onLayout?.(event);
                }}
                onScroll={scroll.onScroll}
                simultaneousHandlers={scroll.simultaneousHandlers}
                scrollEventThrottle={scroll.scrollEventThrottle}
                bounces={false}
            />
        </>
    );
});

const ScrollView = forwardRef((props, ref) => {
    const Component = Platform.OS === 'web' || props.horizontal ? ActionSheetScrollView : NativeSheetScrollView;
    return <Component {...props} ref={ref} />;
});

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
                setReviewOverlay(controllerRef, false);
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
                    setReviewOverlay(controllerRef, true);
                    controllerRef.current.handleBeforeShow();
                    onBeforeShowRef.current?.(data);
                }}
                onBeforeClose={data => {
                    controllerRef.current.handleBeforeClose();
                    onBeforeCloseRef.current?.(data);
                }}
                onClose={data => {
                    setReviewOverlay(controllerRef, false);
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

export { ScrollView, SheetGestureBlocker, ActionSheetScrollView as BlockedScrollView };
export default ControlledActionSheet;

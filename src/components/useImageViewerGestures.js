import { useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import {
    cancelAnimation,
    clamp,
    useSharedValue,
    withDecay,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const MAX_ZOOM = 8;
const SETTLE = { duration: 400, dampingRatio: 0.8, overshootClamping: true };

function resist(value, min, max) {
    'worklet';
    const edge = clamp(value, min, max);
    return edge + (value - edge) * 0.22;
}

function release(value, limit, velocity, reducedMotion) {
    'worklet';
    const target = clamp(value, -limit, limit);
    if (reducedMotion) { return target; }
    if (value !== target || limit === 0) {
        return withSpring(target, { ...SETTLE, velocity });
    }
    return withDecay({ velocity, clamp: [-limit, limit] });
}

function rejectExtraFingers(event, manager) {
    'worklet';
    if (event.numberOfTouches > 1) { manager.fail(); }
}

export default function useImageViewerGestures({
    width, height, imageWidth, imageHeight, stride, index, count,
    onPage, onClose, reducedMotion,
}) {
    const zoom = useSharedValue(1);
    const x = useSharedValue(0);
    const y = useSharedValue(0);
    const pull = useSharedValue(0);
    const page = useSharedValue(index);
    const pinchStart = useSharedValue(null);
    const drag = useSharedValue(null);

    const gesture = useMemo(() => {
        const limitX = scale => {
            'worklet';
            return Math.max(0, (imageWidth * scale - width) / 2);
        };
        const limitY = scale => {
            'worklet';
            return Math.max(0, (imageHeight * scale - height) / 2);
        };
        const stopMotion = () => {
            'worklet';
            cancelAnimation(x);
            cancelAnimation(y);
            cancelAnimation(zoom);
            cancelAnimation(pull);
            cancelAnimation(page);
        };
        const snap = (value, velocity = 0) => {
            'worklet';
            return reducedMotion ? value : withSpring(value, { ...SETTLE, velocity });
        };

        const doubleTap = Gesture.Tap()
            .numberOfTaps(2).maxDelay(230).maxDistance(10)
            .onTouchesDown(rejectExtraFingers)
            .onEnd((event, success) => {
                if (!success || !imageWidth) { return; }
                const target = zoom.get() > 1.01
                    ? 1
                    : clamp(Math.max(width / imageWidth, height / imageHeight), 2.5, MAX_ZOOM);
                const dx = (width / 2 - event.x) * (target - 1);
                const dy = (height / 2 - event.y) * (target - 1);
                const animate = value => reducedMotion ? value : withTiming(value, { duration: 220 });
                x.set(animate(clamp(dx, -limitX(target), limitX(target))));
                y.set(animate(clamp(dy, -limitY(target), limitY(target))));
                zoom.set(animate(target));
            });
        const tap = Gesture.Tap().maxDistance(10)
            .onTouchesDown(rejectExtraFingers)
            .onEnd((_, success) => {
                if (success) { scheduleOnRN(onClose); }
            });

        // 保留兩指中心對應的圖片座標，捏合時亦可同時移動圖片。
        const pinch = Gesture.Pinch()
            .enabled(imageWidth > 0)
            .onStart(event => {
                stopMotion();
                drag.set(null);
                page.set(index);
                pull.set(0);
                pinchStart.set({
                    zoom: zoom.get(),
                    x: (event.focalX - width / 2 - x.get()) / zoom.get(),
                    y: (event.focalY - height / 2 - y.get()) / zoom.get(),
                });
            })
            .onUpdate(event => {
                const start = pinchStart.get();
                if (!start) { return; }
                const scale = resist(start.zoom * event.scale, 1, MAX_ZOOM);
                zoom.set(scale);
                x.set(event.focalX - width / 2 - start.x * scale);
                y.set(event.focalY - height / 2 - start.y * scale);
            })
            .onFinalize(() => {
                if (!pinchStart.get()) { return; }
                pinchStart.set(null);
                const target = clamp(zoom.get(), 1, MAX_ZOOM);
                zoom.set(snap(target));
                x.set(snap(clamp(x.get(), -limitX(target), limitX(target))));
                y.set(snap(clamp(y.get(), -limitY(target), limitY(target))));
            });

        const pan = Gesture.Pan().minDistance(10).averageTouches(true)
            .onStart(event => {
                if (pinchStart.get() || event.numberOfPointers > 1) { return; }
                stopMotion();
                const mode = zoom.get() > 1 ? 'move' : 'pending';
                if (mode !== 'move') {
                    zoom.set(1);
                    x.set(snap(0));
                    y.set(snap(0));
                }
                if (mode === 'move') {
                    page.set(snap(index));
                    pull.set(snap(0));
                }
                drag.set({ mode, x: x.get(), y: y.get(), page: page.get(), pull: pull.get() });
            })
            .onUpdate(event => {
                if (pinchStart.get() || event.numberOfPointers > 1) { return; }
                const { translationX: dx, translationY: dy } = event;
                const start = drag.get();
                if (!start) {
                    // 捏合後鬆開一指，從餘下手指的位置接續拖動。
                    if (zoom.get() > 1) {
                        stopMotion();
                        drag.set({ mode: 'move', x: x.get() - dx, y: y.get() - dy });
                    }
                    return;
                }
                // 部分裝置在手勢剛啟動時位移仍為零，待首段有效位移才鎖定方向。
                let mode = start.mode;
                if (mode === 'pending') {
                    if (!dx && !dy) { return; }
                    mode = Math.abs(dx) > Math.abs(dy) ? 'page' : 'pull';
                    if (mode === 'page') { pull.set(snap(0)); }
                    else { page.set(snap(index)); }
                    drag.set({ ...start, mode });
                }
                if (mode === 'move') {
                    const maxX = limitX(zoom.get());
                    const maxY = limitY(zoom.get());
                    x.set(resist(start.x + dx, -maxX, maxX));
                    y.set(resist(start.y + dy, -maxY, maxY));
                } else if (mode === 'page') {
                    page.set(resist(start.page - dx / stride, Math.max(0, index - 1), Math.min(count - 1, index + 1)));
                } else {
                    pull.set(Math.max(0, start.pull + dy));
                }
            })
            .onFinalize((event, success) => {
                const start = drag.get();
                drag.set(null);
                if (!start) { return; }
                const vx = success ? event.velocityX : 0;
                const vy = success ? event.velocityY : 0;
                if (start.mode === 'pending') {
                    page.set(snap(index));
                    pull.set(snap(0));
                } else if (start.mode === 'move') {
                    const scale = clamp(zoom.get(), 1, MAX_ZOOM);
                    zoom.set(snap(scale));
                    x.set(release(x.get(), limitX(scale), vx, reducedMotion));
                    y.set(release(y.get(), limitY(scale), vy, reducedMotion));
                } else if (start.mode === 'page') {
                    const delta = page.get() - index - vx * 0.16 / stride;
                    const next = success && Math.abs(delta) > 0.28
                        ? clamp(index + Math.sign(delta), 0, count - 1) : index;
                    page.set(snap(next, -vx / stride));
                    if (next !== index) { scheduleOnRN(onPage, next); }
                } else if (success && pull.get() > 0 && pull.get() + vy * 0.15 > height * 0.2) {
                    scheduleOnRN(onClose);
                } else {
                    pull.set(snap(0, vy));
                }
            });

        return Gesture.Race(Gesture.Simultaneous(pan, pinch), Gesture.Exclusive(doubleTap, tap));
    }, [
        count, drag, height, imageHeight, imageWidth, index, onClose, onPage,
        page, pinchStart, pull, reducedMotion, stride, width, x, y, zoom,
    ]);

    return { gesture, zoom, x, y, page, pull };
}

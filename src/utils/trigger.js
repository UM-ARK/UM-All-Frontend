import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const lightImpact = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
const notification = type => Haptics.notificationAsync(type);
const tickIntervals = { menuTick: 60, snap: 80, indexTick: 100 };
const lastTickAt = new Map();

async function androidFeedback(type, fallback) {
    try {
        await Haptics.performAndroidHapticsAsync(type);
    } catch {
        await fallback();
    }
}

function playTick(method) {
    // 只播放當下的刻度，快速跨過的選項不排隊，放手後不補震。
    const now = Date.now();
    const last = lastTickAt.get(method);
    if (last != null && now >= last && now - last < tickIntervals[method]) return;
    lastTickAt.set(method, now);

    if (Platform.OS === 'ios') {
        return method === 'snap'
            ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)
            : Haptics.selectionAsync();
    }
    if (Platform.OS !== 'android') return;
    // Android 14 才有分段刻度。舊版略過密集索引，避免連續使用較強的震感。
    if (Platform.Version < 34) {
        if (method === 'indexTick') return;
        return Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Clock_Tick);
    }
    return Haptics.performAndroidHapticsAsync(method === 'indexTick'
        ? Haptics.AndroidHaptics.Segment_Frequent_Tick
        : Haptics.AndroidHaptics.Segment_Tick);
}

const feedback = {
    menuTick: () => playTick('menuTick'),
    snap: () => playTick('snap'),
    indexTick: () => playTick('indexTick'),
    longPress: () => Platform.OS === 'android'
        ? androidFeedback(Haptics.AndroidHaptics.Long_Press, lightImpact)
        : lightImpact(),
    dragStart: () => Platform.OS === 'android'
        ? androidFeedback(Haptics.AndroidHaptics.Drag_Start, lightImpact)
        : lightImpact(),
    preview: () => Platform.OS === 'android'
        ? androidFeedback(Haptics.AndroidHaptics.Context_Click, lightImpact)
        : lightImpact(),
    success: () => Platform.OS === 'android'
        ? androidFeedback(Haptics.AndroidHaptics.Confirm, () => notification(Haptics.NotificationFeedbackType.Success))
        : notification(Haptics.NotificationFeedbackType.Success),
    warning: () => notification(Haptics.NotificationFeedbackType.Warning),
    error: () => Platform.OS === 'android'
        ? androidFeedback(Haptics.AndroidHaptics.Reject, () => notification(Haptics.NotificationFeedbackType.Error))
        : notification(Haptics.NotificationFeedbackType.Error),
};

export function trigger(method) {
    if (!Object.prototype.hasOwnProperty.call(feedback, method)) return Promise.resolve();
    try {
        return Promise.resolve(feedback[method]()).catch(() => {});
    } catch {
        return Promise.resolve();
    }
}

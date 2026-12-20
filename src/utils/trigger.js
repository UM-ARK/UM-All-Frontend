import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const lightImpact = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
const notification = type => Haptics.notificationAsync(type);

async function androidFeedback(type, fallback) {
    try {
        await Haptics.performAndroidHapticsAsync(type);
    } catch {
        await fallback();
    }
}

const feedback = {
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

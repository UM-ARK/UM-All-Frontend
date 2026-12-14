import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

const subscribe = notify => {
    const subscription = AppState.addEventListener('change', notify);
    return () => subscription.remove();
};
const skip = () => () => {};
const isActive = () => AppState.currentState === 'active';
const inactive = () => false;

// 失焦時移除監聽，重新聚焦直接讀取當前狀態。
export function useForeground(focused) {
    return useSyncExternalStore(focused ? subscribe : skip, focused ? isActive : inactive, inactive);
}

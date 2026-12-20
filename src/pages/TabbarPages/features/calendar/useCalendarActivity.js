import { useCallback } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

// 直接啟停校曆計時器與動畫，避免切換頁面時因焦點改變而重繪整個服務頁。
export function useCalendarActivity(start) {
    useFocusEffect(useCallback(() => {
        let stop;
        const update = state => {
            if (state === 'active') {
                stop ??= start();
            } else {
                stop?.();
                stop = undefined;
            }
        };
        update(AppState.currentState);
        const subscription = AppState.addEventListener('change', update);
        return () => {
            subscription.remove();
            stop?.();
        };
    }, [start]));
}

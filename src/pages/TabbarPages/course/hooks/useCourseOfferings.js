import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

import {
    getBundledCourseOfferings,
    getCourseOfferingsRefreshDelay,
    loadCourseOfferings,
} from '../../../../utils/courseOfferings';

export default function useCourseOfferings(period, sharedIndex) {
    const focused = useIsFocused();
    const [index, setIndex] = useState(() => sharedIndex ?? getBundledCourseOfferings());
    const manualRefresh = useRef(null);
    const refreshOfferings = useCallback(() => manualRefresh.current?.(true), []);

    useEffect(() => {
        if (sharedIndex || !focused || !period) return;
        let cancelled = false;
        let timer;
        let loading = false;
        const showIndex = offerings => {
            if (!cancelled) setIndex(offerings);
        };
        const refresh = async (force = false) => {
            if (cancelled || loading) return;
            clearTimeout(timer);
            loading = true;
            try {
                showIndex(await loadCourseOfferings(period, showIndex, force));
            } catch {
                // 背景更新失敗時保留現有索引。
            } finally {
                loading = false;
                const delay = getCourseOfferingsRefreshDelay();
                if (!cancelled && delay > 0) timer = setTimeout(refresh, delay);
            }
        };
        manualRefresh.current = refresh;
        refresh();
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') refresh();
        });
        return () => {
            cancelled = true;
            manualRefresh.current = null;
            clearTimeout(timer);
            subscription.remove();
        };
    }, [focused, period, sharedIndex]);

    return { offeringIndex: sharedIndex ?? index, refreshOfferings };
}

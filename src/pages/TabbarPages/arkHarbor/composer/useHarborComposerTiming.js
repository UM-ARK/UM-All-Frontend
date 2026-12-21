import {useCallback, useLayoutEffect, useMemo, useRef} from 'react';
import {AppState} from 'react-native';

import {useFocusEffect} from '@react-navigation/native';

const TYPING_STEP_MS = 100;
const durationMs = value => Number.isFinite(value)
    ? Math.max(0, Math.min(Math.floor(value), 2147483647))
    : 0;

export function useHarborComposerTiming({accountId, draftKey, enabled}) {
    const openedAt = useRef(null);
    const openMs = useRef(0);
    const lastInputAt = useRef(null);
    const typingMs = useRef(0);

    const restore = useCallback(saved => {
        typingMs.current = durationMs(saved?.typingDurationMs);
        openMs.current = durationMs(saved?.composerOpenDurationMs);
        lastInputAt.current = null;
        if (openedAt.current != null) {
            openedAt.current = performance.now();
        }
    }, []);

    useLayoutEffect(() => {
        restore();
    }, [accountId, draftKey, restore]);

    useFocusEffect(
        useCallback(() => {
            if (!enabled) {
                return;
            }
            const update = state => {
                if (state === 'active') {
                    openedAt.current ??= performance.now();
                } else if (openedAt.current != null) {
                    openMs.current += performance.now() - openedAt.current;
                    openedAt.current = null;
                }
            };
            update(AppState.currentState);
            const subscription = AppState.addEventListener('change', update);
            return () => {
                subscription.remove();
                update('inactive');
            };
        }, [enabled]),
    );

    return useMemo(() => ({
        restore,
        // 跟隨 Discourse 的 typing()，只累計有輸入的時段，貼上整段亦只算一次。
        recordTyping() {
            if (openedAt.current == null) {
                return;
            }
            const now = performance.now();
            if (lastInputAt.current == null || now - lastInputAt.current >= TYPING_STEP_MS) {
                typingMs.current += TYPING_STEP_MS;
                lastInputAt.current = now;
            }
        },
        snapshot() {
            const elapsed = openedAt.current == null ? 0 : performance.now() - openedAt.current;
            return {
                typingDurationMs: durationMs(typingMs.current),
                composerOpenDurationMs: durationMs(openMs.current + elapsed),
            };
        },
    }), [restore]);
}

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import {
    cancelAnimation,
    Easing,
    ReduceMotion,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { getCourseChanges } from './courseChangeLayout';

const FRAME_TIMEOUT = 32;
const ADD_DURATION = 180;
const REMOVE_DURATION = 140;
const REPLACE_DURATION = 150;

function measureCards(canvas, cards, keys, onComplete) {
    const frames = new Map();
    if (!canvas || keys.length === 0) {
        onComplete(frames);
        return undefined;
    }

    let pending = keys.length;
    let done = false;
    const finish = () => {
        if (!done) {
            done = true;
            clearTimeout(timeout);
            onComplete(frames);
        }
    };
    const timeout = setTimeout(finish, FRAME_TIMEOUT);

    const completeCard = key => (left, top, width, height) => {
        if (done) {
            return;
        }
        if (width > 0 && height > 0) {
            frames.set(key, { left, top, width, height });
        }
        pending -= 1;
        if (pending === 0) {
            finish();
        }
    };

    keys.forEach(key => {
        const card = cards.get(key)?.node;
        const complete = completeCard(key);
        if (card?.measureLayout) {
            card.measureLayout(canvas, complete, () => complete());
        } else {
            complete();
        }
    });

    return () => {
        done = true;
        clearTimeout(timeout);
    };
}

export default function useTimetableCourseChange({
    scope,
    view,
    planSlots,
    planCourseCodes,
    conflictSlotKeys,
    reducedMotion,
}) {
    const [change, setChange] = useState(null);
    const lastSaved = useRef(null);
    const playing = useRef(null);
    const progress = useSharedValue(0);
    const canvasRef = useRef(null);
    const cardsRef = useRef(new Map());
    const previous = useRef(null);
    const active = change?.scope === scope && (!change.view || change.view === view) ? change : null;

    useLayoutEffect(() => {
        previous.current = { planSlots, planCourseCodes, conflictSlotKeys, view };
    }, [planSlots, planCourseCodes, conflictSlotKeys, view]);

    const registerCard = useCallback((key, card) => {
        if (card) {
            cardsRef.current.set(key, card);
        } else {
            cardsRef.current.delete(key);
        }
    }, []);

    const play = useCallback(async updatePlan => {
        const before = previous.current;
        const priorSave = lastSaved.current;
        const slots = await updatePlan();
        if (!slots) return false;

        // 連按時寫入會排隊，下一次只比較上次成功儲存後的變化。
        const snapshot = priorSave === lastSaved.current || lastSaved.current?.scope !== scope
            ? before
            : { ...previous.current, planSlots: lastSaved.current.slots };
        lastSaved.current = { scope, slots };
        const changes = getCourseChanges(snapshot.planSlots, slots);
        if (!changes.arrivals.size && !changes.departures.length) return true;
        if (reducedMotion || !snapshot.view) {
            setChange(null);
            return true;
        }

        const removing = !changes.arrivals.size;
        // 同一課節尚未淡完就反向操作，從當前透明度接續。
        const startOpacity = new Map();
        const running = playing.current;
        if (running?.scope === scope && running?.view === snapshot.view) {
            const reversing = removing ? changes.departures : changes.arrivals;
            let elapsed;
            for (const [key] of reversing) {
                if (removing ? !running.arrivals.has(key) || running.previousContent.has(key) : !running.removals?.has(key)) {
                    continue;
                }
                elapsed ??= progress.get();
                const start = running.startOpacity.get(key) ?? (removing ? 0 : 1);
                startOpacity.set(key, start + ((removing ? 1 : 0) - start) * elapsed);
            }
        }
        setChange({
            ...changes,
            startOpacity,
            scope,
            view: snapshot.view,
            snapshot,
            removals: removing ? new Set(changes.departures.map(([key]) => key)) : null,
            phase: 'prepare',
        });
        return true;
    }, [scope, reducedMotion, progress]);

    useLayoutEffect(() => {
        if (change && (!active || reducedMotion)) {
            setChange(null);
        }
    }, [change, active, reducedMotion]);

    useLayoutEffect(() => {
        if (!view || active?.phase !== 'prepare') {
            return;
        }
        const previousContent = new Map();
        const replaced = new Set();
        active.replacements.forEach((oldKey, key) => {
            const card = cardsRef.current.get(oldKey);
            if (card) {
                previousContent.set(key, card.children);
                replaced.add(oldKey);
            }
        });

        // 純刪除沿用舊課表淡出，只有跨時段換班才需量度舊卡位置。
        const keys = active.removals ? [] : active.departures
            .map(([key]) => key)
            .filter(key => !replaced.has(key));
        return measureCards(canvasRef.current, cardsRef.current, keys, frames => {
            const departingCards = [];
            frames.forEach((frame, key) => {
                const card = cardsRef.current.get(key);
                if (card) {
                    departingCards.push({ key, frame, cardStyle: card.cardStyle, children: card.children });
                }
            });
            progress.set(0);
            setChange(current => current === active ? {
                ...active,
                previousContent,
                departingCards,
                phase: 'play',
            } : current);
        });
    }, [active, progress, view]);

    useLayoutEffect(() => {
        if (active?.phase !== 'play') {
            return;
        }

        playing.current = active;
        const onlyReplacements = active.previousContent.size === active.arrivals.size &&
            active.previousContent.size === active.departures.length;
        const duration = active.removals ? REMOVE_DURATION : onlyReplacements ? REPLACE_DURATION : ADD_DURATION;
        let cancelled = false;
        const finish = () => {
            if (!cancelled) {
                setChange(current => current === active ? null : current);
            }
        };
        progress.set(withTiming(1, {
            duration,
            easing: Easing.out(Easing.quad),
            reduceMotion: ReduceMotion.Never,
        }, finished => {
            if (finished) {
                scheduleOnRN(finish);
            }
        }));
        return () => {
            playing.current = null;
            cancelled = true;
            cancelAnimation(progress);
        };
    }, [active, progress]);

    const preparing = active?.phase === 'prepare';
    const running = active && !preparing ? active : null;

    return {
        canvasRef,
        registerCard,
        play,
        progress,
        snapshot: preparing || running?.removals ? active.snapshot : null,
        arrivals: running?.arrivals,
        removals: running?.removals,
        startOpacity: running?.startOpacity,
        previousContent: running?.previousContent,
        departingCards: running?.departingCards ?? [],
    };
}

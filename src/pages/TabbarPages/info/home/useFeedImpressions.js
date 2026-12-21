import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { recordFeedImpressions } from '../../../../utils/campusSubscription';
import { recordFeedCard } from '../../../../utils/contentStats';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';

export const feedViewability = { itemVisiblePercentThreshold: 50, minimumViewTime: 0 };

const FEED_REASON_VALUES = ['reply', 'hot', 'deadline', 'tomorrow', 'today', 'changed', 'recent'];
const ARK_CARD_TYPES = ['ACTIVITY', 'OFFICIAL', 'WEBSITE', 'EVENT', 'ARK_EVENT'];

const getImpressionContentType = item => {
    if (item?.type === 'um_bulletin') {return 'um_bulletin';}
    if (item?.type === 'WEBSITE' && !item.um_event) {return 'website';}
    if (item?.type === 'HARBOR_TOPIC') {return 'harbor_topic';}
    if (item?.um_event || item?.type === 'UM_EVENT') {return 'um_event';}
    if (ARK_CARD_TYPES.includes(item?.type)) {return 'ark_event';}
    return 'other';
};

const normalizeFeedReason = reason => {
    if (typeof reason !== 'string') {return 'none';}
    const normalized = reason.trim().toLowerCase();
    return FEED_REASON_VALUES.includes(normalized) ? normalized : 'none';
};

const getPositionBucket = index => {
    if (index <= 0) {return '1';}
    if (index <= 2) {return '2-3';}
    if (index <= 7) {return '4-8';}
    return '9+';
};

// FlashList 會預載畫面外的卡片。只有推薦頁在前景連續可見一秒才計算。
export default function useFeedImpressions(active, items, session) {
    const visible = useRef([]);
    const pending = useRef(new Map());
    const recorded = useRef(new Set());
    const analyticsRecorded = useRef(new Set());
    const enabled = useRef(false);
    const current = useRef(items);

    const schedule = useCallback(() => {
        const candidates = new Set(enabled.current ? visible.current.map(index => current.current[index])
            .filter(item => item && (
                (item.feed_signal && !recorded.current.has(item._id)) ||
                !analyticsRecorded.current.has(item._id)
            )) : []);
        const timers = pending.current;
        timers.forEach((group, item) => {
            if (!candidates.has(item)) {
                group.items.delete(item);
                if (!group.items.size) {clearTimeout(group.timer);}
                timers.delete(item);
            }
        });
        timers.forEach((_, item) => candidates.delete(item));
        if (!candidates.size) {return;}
        const group = { items: candidates };
        group.timer = setTimeout(() => {
            candidates.forEach(item => timers.delete(item));
            if (!enabled.current || AppState.currentState !== 'active') {return;}
            const signalItems = [];
            candidates.forEach(item => {
                if (item.feed_signal && !recorded.current.has(item._id)) {
                    recorded.current.add(item._id);
                    signalItems.push(item);
                }
                if (!analyticsRecorded.current.has(item._id)) {
                    analyticsRecorded.current.add(item._id);
                    const dataIndex = current.current.indexOf(item);
                    recordFeedCard(item, false, dataIndex);
                    logToFirebase('campus_feed_impression', {
                        content_type: getImpressionContentType(item),
                        feed_reason: normalizeFeedReason(item.feed_reason),
                        has_feed_signal: item.feed_signal ? 1 : 0,
                        position_bucket: getPositionBucket(dataIndex),
                    });
                }
            });
            if (signalItems.length) {
                recordFeedImpressions(signalItems);
            }
        }, 1000);
        candidates.forEach(item => timers.set(item, group));
    }, []);

    useEffect(() => {
        recorded.current.clear();
        analyticsRecorded.current.clear();
    }, [session]);

    useEffect(() => {
        current.current = items;
        schedule();
    }, [items, schedule]);

    useEffect(() => {
        const update = state => {
            enabled.current = active && state === 'active';
            schedule();
        };
        update(AppState.currentState);
        const listener = AppState.addEventListener('change', update);
        return () => {
            listener.remove();
            update('inactive');
        };
    }, [active, schedule]);

    return useCallback(({ viewableItems }) => {
        visible.current = viewableItems.map(token => token.index);
        schedule();
    }, [schedule]);
}

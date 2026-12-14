import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Alert, AppState } from 'react-native';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { BASE_URI, GET } from '../../../utils/pathMap';

const listeners = new Set();
let snapshot = { items: null, loading: true, error: false };
let pending;

const subscribe = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

const getSnapshot = () => snapshot;
const publish = state => {
    snapshot = state;
    listeners.forEach(listener => listener());
};

// v1 以開始時間排列已結束活動，需取齊才能找出最近結束的三項。
const loadEvents = () => {
    if (pending) {return pending;}
    publish({ ...snapshot, loading: true, error: false });
    pending = axios.get(BASE_URI + GET.EVENT_INFO_ALL + '/', { timeout: 15000 })
        .then(({ data }) => {
            const content = String(data.code) === '2' ? [] : data.content;
            if (!Array.isArray(content)) {throw new Error('Invalid activity list');}
            const items = content.map(event => ({
                ...event,
                start: Date.parse(event.startdatetime?.replace(' ', 'T')),
                end: Date.parse(event.enddatetime?.replace(' ', 'T')),
            })).filter(item => Number.isFinite(item.start) && Number.isFinite(item.end));
            publish({ items, loading: false, error: false });
            return true;
        })
        .catch(() => {
            publish({ ...snapshot, loading: false, error: true });
            return false;
        })
        .finally(() => { pending = null; });
    return pending;
};

export const groupArkEvents = (items, now) => {
    const groups = { ongoing: [], upcoming: [], ended: [] };
    for (const item of items) {
        const phase = item.end < now ? 'ended' : item.start > now ? 'upcoming' : 'ongoing';
        groups[phase].push({ ...item, phase });
    }
    groups.ongoing.sort((a, b) => a.end - b.end);
    groups.upcoming.sort((a, b) => a.start - b.start);
    groups.ended.sort((a, b) => b.end - a.end);
    return groups;
};

export const useArkEvents = preview => {
    const { t } = useTranslation();
    const { items, loading, error } = useSyncExternalStore(subscribe, getSnapshot);
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        if (preview || !snapshot.items || snapshot.error) {loadEvents();}
        const update = () => setNow(Date.now());
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') {update();}
        });
        return () => subscription.remove();
    }, [preview]);

    // 只在下一項活動開始或結束時重新分組。
    useEffect(() => {
        let next = Infinity;
        for (const item of items || []) {
            if (item.start > now) {next = Math.min(next, item.start);}
            if (item.end >= now) {next = Math.min(next, item.end + 1);}
        }
        if (!Number.isFinite(next)) {return;}
        const timer = setTimeout(() => setNow(Date.now()), Math.min(next - Date.now(), 2147483647));
        return () => clearTimeout(timer);
    }, [items, now]);

    const refresh = useCallback(async () => {
        setNow(Date.now());
        if (!await loadEvents()) {
            Alert.alert(t('活動資料載入失敗，請檢查網絡後再試'));
        }
    }, [t]);
    const groups = useMemo(() => groupArkEvents(items || [], now), [items, now]);
    const events = useMemo(() => {
        if (groups.ongoing.length >= 3) {
            return groups.ongoing.slice(0, 6);
        }
        return [
            ...groups.ongoing,
            ...groups.upcoming.slice(0, 3),
            ...groups.ended.slice(0, 3),
        ].slice(0, 3);
    }, [groups]);
    return { groups, events, loading, error, refresh };
};

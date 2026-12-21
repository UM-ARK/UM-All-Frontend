import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { filterArkEventsBySearchQuery } from './utils/clubSearchFilter';
import { BASE_URI, GET } from '../../../utils/pathMap';

const listeners = new Set();
let snapshot = { items: null, loading: true, error: false };
let pending;
let retryPreviewAt = 0;

const subscribe = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

const getSnapshot = () => snapshot;
const publish = state => {
    snapshot = state;
    listeners.forEach(listener => listener());
};

const parseEvents = content => content.map(event => ({
    ...event,
    start: Date.parse(event.startdatetime?.replace(' ', 'T')),
    end: Date.parse(event.enddatetime?.replace(' ', 'T')),
})).filter(item => Number.isFinite(item.start) && Number.isFinite(item.end));

async function requestEvents(request) {
    if (request.preview) {
        try {
            const cached = snapshot.preview;
            const response = await axios.get(BASE_URI + GET.EVENT_PREVIEW, {
                timeout: 5000,
                headers: cached?.etag ? { 'If-None-Match': cached.etag } : undefined,
                validateStatus: status => status === 200 || status === 304,
            });
            if (response.status === 304 && cached?.etag) {
                return { items: snapshot.items, preview: cached };
            }
            const { content, total, ongoing_count, next_change_at } = response.data;
            const items = parseEvents(content);
            const next = next_change_at === null ? null : Date.parse(next_change_at);
            if (items.length !== content.length || !Number.isInteger(total) || total < items.length ||
                !Number.isInteger(ongoing_count) || ongoing_count < 0 || ongoing_count > total ||
                items.length !== (ongoing_count >= 3 ? Math.min(ongoing_count, 6) : Math.min(total, 3)) ||
                (next !== null && !Number.isFinite(next))) {
                throw new Error('Invalid activity preview');
            }
            return { items, preview: { total, ongoing_count, next, etag: response.headers?.etag } };
        } catch (error) {
            // 舊版後端未提供預覽，短時間內直接使用原有全量接口。
            if (request !== pending) {return null;}
            if (error.response?.status === 404 || error.response?.status === 405) {
                retryPreviewAt = Date.now() + 5 * 60 * 1000;
            }
            request.preview = false;
        }
    }
    const { data } = await axios.get(BASE_URI + GET.EVENT_INFO_ALL + '/', { timeout: 15000 });
    const content = String(data.code) === '2' ? [] : data.content;
    if (!Array.isArray(content)) {throw new Error('Invalid activity list');}
    return { items: parseEvents(content) };
}

const loadEvents = (preview = false) => {
    if (Date.now() < retryPreviewAt) {preview = false;}
    if (pending && (preview || !pending.preview)) {return pending.promise;}
    publish({ ...snapshot, loading: true, error: false });
    const request = { preview };
    pending = request;
    request.promise = requestEvents(request)
        .then(result => {
            // 搜尋或「全部」已改取完整列表時，忽略稍後才完成的預覽。
            if (request === pending && result) {
                publish({ ...result, checkedAt: Date.now(), loading: false, error: false });
            }
            return true;
        })
        .catch(() => {
            if (request === pending) {publish({ ...snapshot, loading: false, error: true });}
            return false;
        })
        .finally(() => { if (request === pending) {pending = null;} });
    return request.promise;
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

export const useArkEvents = (preview, active, searchQuery = '') => {
    const { t } = useTranslation();
    const state = useSyncExternalStore(subscribe, getSnapshot);
    const { loading, error } = state;
    const compact = preview && !searchQuery.trim();
    const items = !compact && state.preview ? null : state.items;
    const [now, setNow] = useState(Date.now);
    const firstLoad = useRef(true);
    useEffect(() => {
        if (!active) {return;}
        if ((compact && firstLoad.current) || !snapshot.items || snapshot.error ||
            (!compact && (snapshot.preview || pending?.preview))) {
            loadEvents(compact);
        }
        firstLoad.current = false;
    }, [active, compact]);
    useEffect(() => {
        if (active) {setNow(Date.now());}
    }, [active]);

    // 只在下一項活動開始或結束時重新分組。
    useEffect(() => {
        if (!active) {return;}
        if (compact && state.preview) {
            const next = state.preview.next;
            if (next === null || loading || error) {return;}
            // 手機時間超前時，避免同一個過期分界觸發密集重試。
            const delay = next <= state.checkedAt ? 60000 : Math.max(next - Date.now(), 0);
            const timer = setTimeout(() => {
                setNow(Date.now());
                if (Date.now() >= next) {loadEvents(true);}
            }, Math.min(delay, 2147483647));
            return () => clearTimeout(timer);
        }
        let next = Infinity;
        for (const item of items || []) {
            if (item.start > now) {next = Math.min(next, item.start);}
            if (item.end >= now) {next = Math.min(next, item.end + 1);}
        }
        if (!Number.isFinite(next)) {return;}
        const timer = setTimeout(() => setNow(Date.now()), Math.min(next - Date.now(), 2147483647));
        return () => clearTimeout(timer);
    }, [active, items, now, compact, state.preview, state.checkedAt, loading, error]);

    const refresh = useCallback(async () => {
        setNow(Date.now());
        if (!await loadEvents(compact)) {
            Alert.alert(t('活動資料載入失敗，請檢查網絡後再試'));
            return false;
        }
        return true;
    }, [t, compact]);
    const matches = useMemo(
        () => filterArkEventsBySearchQuery(items || [], searchQuery),
        [items, searchQuery],
    );
    const groups = useMemo(() => groupArkEvents(matches, now), [matches, now]);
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
    const summary = compact ? state.preview : null;
    return { groups, events, total: summary?.total ?? matches.length,
        ongoingCount: summary?.ongoing_count ?? groups.ongoing.length, loading, error, refresh };
};

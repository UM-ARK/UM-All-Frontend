import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';

import { LOCAL_AGENDA_URL, UM_API_EVENT, UM_API_NEWS, UM_API_TOKEN } from '../../../../utils/pathMap';
import {
    readUMOpenDataCache,
    UM_EVENT_CACHE_KEY,
    UM_NEWS_CACHE_KEY,
    writeUMOpenDataCache,
} from '../../../../utils/umOpenDataCache';
import { loadBulletins, readCachedBulletins } from './umBulletins';

// 本機日程快取與線上隔離，與 UMEventPage 相同；正式未切換前沿用線上 key
const LOCAL_UM_EVENT_CACHE_KEY = 'ARK_UM_OPEN_DATA_EVENT_CACHE_LOCAL_V1';
// LOCAL_AGENDA_URL 開啟時為完整 URL 否則 null；本機不帶校方 token
const USE_LOCAL_AGENDA = Boolean(LOCAL_AGENDA_URL);
const EVENT_URL = USE_LOCAL_AGENDA ? LOCAL_AGENDA_URL : UM_API_EVENT;
const EVENT_CACHE_KEY = USE_LOCAL_AGENDA ? LOCAL_UM_EVENT_CACHE_KEY : UM_EVENT_CACHE_KEY;
const SOURCE_ORDER = ['event', 'news', 'bulletin'];

const isObjectPayload = value =>
    value && typeof value === 'object' && !Array.isArray(value);

export function useCampusSources(active) {
    const [events, setEvents] = useState([]);
    const [news, setNews] = useState([]);
    const [bulletins, setBulletins] = useState([]);
    const [meta, setMeta] = useState(null);
    const [errors, setErrors] = useState([]);
    const [loading, setLoading] = useState(true);
    const [bulletinsLoading, setBulletinsLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    const mountedRef = useRef(true);
    const hasVisibleDataRef = useRef({ event: false, news: false, bulletin: false });
    const pendingRef = useRef({ event: false, news: false, bulletin: false });
    const requestIdRef = useRef({ event: 0, news: 0, bulletin: 0 });
    const refreshIdRef = useRef(0);

    const syncLoading = useCallback(() => {
        const hasVisible = SOURCE_ORDER.some(source => hasVisibleDataRef.current[source]);
        const hasPending = SOURCE_ORDER.some(source => pendingRef.current[source]);
        setLoading(hasPending && !hasVisible);
        setBulletinsLoading(pendingRef.current.bulletin && !hasVisibleDataRef.current.bulletin);
    }, []);

    const setSourcePending = useCallback((source, pending) => {
        pendingRef.current[source] = pending;
        syncLoading();
    }, [syncLoading]);

    const setSourceError = useCallback((source, failed) => {
        setErrors(current => {
            const next = new Set(current);
            if (failed) {
                next.add(source);
            } else {
                next.delete(source);
            }
            return SOURCE_ORDER.filter(name => next.has(name));
        });
    }, []);

    const fetchEvents = useCallback(async () => {
        const requestId = ++requestIdRef.current.event;
        const canApply = () => mountedRef.current && requestId === requestIdRef.current.event;
        setSourcePending('event', true);
        try {
            const res = await axios.get(EVENT_URL, {
                timeout: 15000,
                headers: USE_LOCAL_AGENDA
                    ? { Accept: 'application/json' }
                    : { Accept: 'application/json', Authorization: UM_API_TOKEN },
            });
            const result = res.data?._embedded;
            if (!Array.isArray(result)) {
                throw new Error('Invalid UM event response');
            }
            if (!canApply()) {
                return;
            }
            hasVisibleDataRef.current.event = true;
            setEvents(result);
            const metaPayload = res.data?.ark_meta;
            setMeta(isObjectPayload(metaPayload) ? metaPayload : null);
            setSourceError('event', false);
            writeUMOpenDataCache(EVENT_CACHE_KEY, result);
        } catch (error) {
            if (canApply()) {
                setSourceError('event', true);
            }
        } finally {
            if (requestId === requestIdRef.current.event) {
                setSourcePending('event', false);
            }
        }
    }, [setSourceError, setSourcePending]);

    const fetchNews = useCallback(async () => {
        const requestId = ++requestIdRef.current.news;
        const canApply = () => mountedRef.current && requestId === requestIdRef.current.news;
        setSourcePending('news', true);
        try {
            const res = await axios.get(UM_API_NEWS, {
                timeout: 15000,
                headers: {
                    Accept: 'application/json',
                    Authorization: UM_API_TOKEN,
                },
            });
            const result = res.data?._embedded;
            if (!Array.isArray(result)) {
                throw new Error('Invalid UM news response');
            }
            if (!canApply()) {
                return;
            }
            hasVisibleDataRef.current.news = true;
            setNews(result);
            setSourceError('news', false);
            writeUMOpenDataCache(UM_NEWS_CACHE_KEY, result);
        } catch (error) {
            if (canApply()) {
                setSourceError('news', true);
            }
        } finally {
            if (requestId === requestIdRef.current.news) {
                setSourcePending('news', false);
            }
        }
    }, [setSourceError, setSourcePending]);

    const fetchBulletins = useCallback(async ({ force = false } = {}) => {
        const requestId = ++requestIdRef.current.bulletin;
        const canApply = () => mountedRef.current && requestId === requestIdRef.current.bulletin;
        setSourcePending('bulletin', true);
        try {
            const result = await loadBulletins({ force, audience: 'all' });
            if (!Array.isArray(result)) {
                throw new Error('Invalid UM bulletin response');
            }
            if (!canApply()) {
                return;
            }
            hasVisibleDataRef.current.bulletin = true;
            setBulletins(result);
            setSourceError('bulletin', false);
        } catch (error) {
            if (canApply()) {
                setSourceError('bulletin', true);
            }
        } finally {
            if (requestId === requestIdRef.current.bulletin) {
                setSourcePending('bulletin', false);
            }
        }
    }, [setSourceError, setSourcePending]);

    const refresh = useCallback(async () => {
        const refreshId = ++refreshIdRef.current;
        setRefreshing(true);
        try {
            await Promise.all([fetchEvents(), fetchNews(), fetchBulletins({ force: true })]);
        } finally {
            if (mountedRef.current && refreshId === refreshIdRef.current) {
                setRefreshing(false);
            }
        }
    }, [fetchBulletins, fetchEvents, fetchNews]);

    useEffect(() => {
        if (!active) {
            return undefined;
        }
        mountedRef.current = true;
        const requests = requestIdRef.current;
        let cancelled = false;

        // 三來源各自先顯示快取再背景更新，互不等待，慢公告唔阻塞活動／新聞
        const initializeEvents = async () => {
            const requestId = ++requestIdRef.current.event;
            setSourcePending('event', true);
            try {
                const cached = await readUMOpenDataCache(EVENT_CACHE_KEY);
                if (cancelled || requestId !== requestIdRef.current.event) {
                    return;
                }
                if (cached) {
                    hasVisibleDataRef.current.event = true;
                    setEvents(cached.items);
                    syncLoading();
                    if (cached.isFresh && !USE_LOCAL_AGENDA) {
                        return;
                    }
                }
                await fetchEvents();
            } finally {
                if (requestId === requestIdRef.current.event) {
                    setSourcePending('event', false);
                }
            }
        };

        const initializeNews = async () => {
            const requestId = ++requestIdRef.current.news;
            setSourcePending('news', true);
            try {
                const cached = await readUMOpenDataCache(UM_NEWS_CACHE_KEY);
                if (cancelled || requestId !== requestIdRef.current.news) {
                    return;
                }
                if (cached) {
                    hasVisibleDataRef.current.news = true;
                    setNews(cached.items);
                    syncLoading();
                    if (cached.isFresh) {
                        return;
                    }
                }
                await fetchNews();
            } finally {
                if (requestId === requestIdRef.current.news) {
                    setSourcePending('news', false);
                }
            }
        };

        const initializeBulletins = async () => {
            const requestId = ++requestIdRef.current.bulletin;
            setSourcePending('bulletin', true);
            try {
                const cached = await readCachedBulletins({ audience: 'all' });
                if (cancelled || requestId !== requestIdRef.current.bulletin) {
                    return;
                }
                if (Array.isArray(cached) && cached.length > 0) {
                    hasVisibleDataRef.current.bulletin = true;
                    setBulletins(cached);
                    syncLoading();
                }
                await fetchBulletins();
            } finally {
                if (requestId === requestIdRef.current.bulletin) {
                    setSourcePending('bulletin', false);
                }
            }
        };

        initializeEvents();
        initializeNews();
        initializeBulletins();

        return () => {
            cancelled = true;
            requests.event += 1;
            requests.news += 1;
            requests.bulletin += 1;
            refreshIdRef.current += 1;
            setRefreshing(false);
        };
    }, [active, fetchBulletins, fetchEvents, fetchNews, setSourcePending, syncLoading]);

    useEffect(() => () => {
        mountedRef.current = false;
    }, []);

    return { events, news, bulletins, meta, loading, bulletinsLoading, refreshing, refresh, errors };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMPUS_SANDBOX } from '../../../../utils/pathMap';
import { readUMOpenDataCache } from '../../../../utils/umOpenDataCache';
import { EVENT_CACHE_KEY, NEWS_CACHE_KEY, fetchUMPublicData } from '../../../../utils/umPublicData';
import { loadBulletins, readCachedBulletins } from './umBulletins';

const SOURCE_ORDER = ['event', 'news', 'bulletin'];

export function useCampusSources(active) {
    const [events, setEvents] = useState([]);
    const [news, setNews] = useState([]);
    const [newsSavedAt, setNewsSavedAt] = useState(null);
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
            const result = await fetchUMPublicData('agenda');
            if (!canApply()) {
                return;
            }
            hasVisibleDataRef.current.event = result.items.length > 0;
            setEvents(result.items);
            setMeta(result.meta || null);
            setSourceError('event', false);
            return true;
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
            const result = await fetchUMPublicData('news');
            if (!canApply()) {
                return;
            }
            hasVisibleDataRef.current.news = result.items.length > 0;
            setNews(result.items);
            setNewsSavedAt(Date.now());
            setSourceError('news', false);
            return true;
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
            hasVisibleDataRef.current.bulletin = result.length > 0;
            setBulletins(result);
            setSourceError('bulletin', false);
            return true;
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
            const results = await Promise.all([fetchEvents(), fetchNews(), fetchBulletins({ force: true })]);
            return refreshId === refreshIdRef.current && results.every(Boolean);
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
                    hasVisibleDataRef.current.event = cached.items.length > 0;
                    setEvents(cached.items);
                    setMeta(cached.meta || null);
                    syncLoading();
                    if (cached.isFresh && !CAMPUS_SANDBOX) {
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
                const cached = await readUMOpenDataCache(NEWS_CACHE_KEY);
                if (cancelled || requestId !== requestIdRef.current.news) {
                    return;
                }
                if (cached) {
                    hasVisibleDataRef.current.news = cached.items.length > 0;
                    setNews(cached.items);
                    setNewsSavedAt(cached.cachedAt);
                    syncLoading();
                    if (cached.isFresh && !CAMPUS_SANDBOX) {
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

    return { events, news, newsSavedAt, bulletins, meta, loading, bulletinsLoading, refreshing, refresh, errors };
}

import { useEffect, useRef, useState } from 'react';

const EMPTY = { items: [], hasMore: false, page: 1 };
const CACHE_MS = 60000;

// 從詳情返回時沿用頁內快取，論壇按登入狀態分隔結果。
export function useCampusSearch(search, query, enabled, focused, { local = false, sessionGeneration } = {}) {
    const cache = useRef(new Map());
    const [request, setRequest] = useState({ query, page: 1 });
    const page = request.query === query ? request.page : 1;
    const [result, setResult] = useState(null);
    const key = JSON.stringify([query, page, sessionGeneration]);

    useEffect(() => {
        if (request.query !== query) {
            setRequest({ query, page: 1 });
        }
    }, [query, request.query]);

    useEffect(() => {
        if (!focused || !enabled || !query) {
            return;
        }

        const cached = cache.current.get(key);
        if (cached && Date.now() - cached.time < CACHE_MS) {
            setResult(cached);
            return;
        }

        // 同一頁過期時保留列表及捲動位置，重試時才清除錯誤。
        setResult(previous => previous?.key === key && !previous.error ? previous : null);
        const controller = new AbortController();
        const { signal } = controller;
        const timer = setTimeout(async () => {
            try {
                const onRefresh = ({ items, hasMore, partial }) => {
                    if (signal.aborted) { return; }
                    const next = { key, items, hasMore, page, partial, time: Date.now() };
                    if (partial) {
                        cache.current.delete(key);
                        setResult(next);
                        return;
                    }
                    if (!cache.current.has(key) && cache.current.size >= 10) {
                        cache.current.delete(cache.current.keys().next().value);
                    }
                    cache.current.set(key, next);
                    setResult(next);
                };
                onRefresh(await search({ query, page, signal, onRefresh }));
            } catch {
                if (!signal.aborted) {
                    setResult({ ...EMPTY, key, page, error: true });
                }
            }
        }, !local && page === 1 && !request.retry ? 350 : 0);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [enabled, focused, key, local, page, query, request.retry, search]);

    return {
        ...(result?.key === key ? result : { ...EMPTY, page, loading: enabled && !!query }),
        goTo: nextPage => setRequest({ query, page: nextPage }),
        retry: () => setRequest({ query, page, retry: (request.retry || 0) + 1 }),
    };
}

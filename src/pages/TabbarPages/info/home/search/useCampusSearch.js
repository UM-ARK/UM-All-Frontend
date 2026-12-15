import { useEffect, useRef, useState } from 'react';

const EMPTY = { items: [], hasMore: false, page: 1 };
const CACHE_MS = 60000;

// 只在這次搜索頁停留期間保留結果，離開時清除（論壇可見範圍可能改變）。
export function useCampusSearch(search, query, enabled, focused) {
    const cache = useRef(new Map());
    const [request, setRequest] = useState({ query, page: 1 });
    const page = request.query === query ? request.page : 1;
    const [result, setResult] = useState(null);
    const key = JSON.stringify([query, page]);

    useEffect(() => {
        if (request.query !== query) {
            setRequest({ query, page: 1 });
        }
    }, [query, request.query]);

    useEffect(() => {
        if (!focused) {
            cache.current.clear();
            setResult(null);
            return;
        }
        if (!enabled || !query) {
            return;
        }

        const cached = cache.current.get(key);
        if (cached && Date.now() - cached.time < CACHE_MS) {
            setResult(cached);
            return;
        }

        setResult(null);
        const controller = new AbortController();
        const { signal } = controller;
        const timer = setTimeout(async () => {
            try {
                const { items, hasMore } = await search({ query, page, signal });
                if (signal.aborted) {
                    return;
                }
                const next = { key, items, hasMore, page, time: Date.now() };
                if (cache.current.size >= 10) {
                    cache.current.delete(cache.current.keys().next().value);
                }
                cache.current.set(key, next);
                setResult(next);
            } catch {
                if (!signal.aborted) {
                    setResult({ ...EMPTY, key, page, error: true });
                }
            }
        }, page === 1 && !request.retry ? 350 : 0);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [enabled, focused, key, page, query, request.retry, search]);

    return {
        ...(result?.key === key ? result : { ...EMPTY, page, loading: enabled && !!query }),
        goTo: nextPage => setRequest({ query, page: nextPage }),
        retry: () => setRequest({ query, page, retry: (request.retry || 0) + 1 }),
    };
}

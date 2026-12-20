import { useCallback, useEffect, useState } from 'react';
import { createPressPrefetch } from '../../../../utils/pressPrefetch';
import { parseBulletinDetail } from './parseBulletinDetail';

const cache = new Map();
const MAX_ENTRIES = 12;
const FRESH_MS = 5 * 60 * 1000;

function cachedDetail(url) {
    const entry = cache.get(url);
    return entry && Date.now() - entry.time < FRESH_MS ? entry.data : null;
}

export async function fetchBulletinDetail(url, signal) {
    const response = await fetch(url, { signal, credentials: 'omit' });
    if (!response.ok) {
        throw new Error('無法載入公告');
    }
    const html = await response.text();
    if (signal.aborted) {return null;}
    if (/with your UMPASS to view the complete content/i.test(html)) {
        return { restricted: true, sections: [], attachments: [] };
    }
    const data = parseBulletinDetail(html, url);
    if (!data.sections.length && !data.attachments.length) {
        throw new Error('未能讀取公告內容');
    }
    cache.delete(url);
    cache.set(url, { time: Date.now(), data });
    if (cache.size > MAX_ENTRIES) {
        cache.delete(cache.keys().next().value);
    }
    return data;
}

export const bulletinPrefetch = createPressPrefetch(fetchBulletinDetail, url => !cachedDetail(url));

export function useBulletinDetail({ url }) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    const retry = useCallback(() => setAttempt(value => value + 1), []);

    useEffect(() => {
        if (!url) {
            setResult({ url, attempt, error: true });
            return;
        }
        const cached = cachedDetail(url);
        if (cached) {
            setResult({ url, attempt, data: cached });
            return;
        }
        const controller = new AbortController();
        let active = true;
        const timer = setTimeout(() => {
            active = false;
            controller.abort();
            setResult({ url, attempt, error: true });
        }, 15000);
        const request = (!attempt && bulletinPrefetch.take(url, controller.signal))
            || fetchBulletinDetail(url, controller.signal);
        request.then(data => {
            if (active) {setResult({ url, attempt, data });}
        }).catch(() => {
            if (active) {setResult({ url, attempt, error: true });}
        }).finally(() => clearTimeout(timer));
        return () => {
            active = false;
            clearTimeout(timer);
            controller.abort();
        };
    }, [url, attempt]);

    const current = result?.url === url && result.attempt === attempt ? result : null;
    return { data: current?.data ?? null, loading: !current, error: !!current?.error, retry };
}

import { useCallback } from 'react';
import { useRecyclingState } from '@shopify/flash-list';

const ratios = new Map();
const MAX_CACHED_RATIOS = 500;

export default function useFeedImageRatio(uri, fallback = 1) {
    const [ratio, setRatio] = useRecyclingState(ratios.get(uri), [uri]);

    // 快取原圖比例，只有列表需要限制超長海報和橫幅的高度。
    const onLoad = useCallback(({ source }) => {
        const { width, height } = source || {};
        if (!uri || !(width > 0 && height > 0)) {return;}
        const next = width / height;
        if (!ratios.has(uri) && ratios.size >= MAX_CACHED_RATIOS) {
            ratios.delete(ratios.keys().next().value);
        }
        ratios.set(uri, next);
        setRatio(next);
    }, [uri, setRatio]);

    return {
        aspectRatio: ratio == null ? fallback : Math.max(2 / 3, Math.min(2, ratio)),
        originalRatio: ratio,
        onLoad: uri && ratio == null ? onLoad : undefined,
    };
}

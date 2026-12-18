import { useCallback, useEffect, useRef, useState } from 'react';
import { getLocalStorage, setLocalStorage } from '../../../../../../utils/storageKits';

export default function useCourseFilterStorage(key, defaults) {
    const [loaded, setLoaded] = useState(null);
    const request = useRef(null);
    const load = useCallback(async () => {
        const token = {};
        request.current = token;
        const value = await getLocalStorage(key);
        if (request.current !== token) return;
        setLoaded({ key, failed: value instanceof Error, options: value instanceof Error ? defaults : value || defaults });
    }, [key, defaults]);

    useEffect(() => {
        load();
        return () => { request.current = null; };
    }, [load]);

    const save = useCallback(async options => {
        if (loaded?.key !== key) return 'retry';
        if (loaded.failed) {
            // 使用者看到的是預設值，重讀成功後也要由原選項重新操作。
            await load();
            return 'retry';
        }
        const token = request.current;
        const result = await setLocalStorage(key, options);
        if (request.current !== token) return 'cancelled';
        if (result !== 'ok') return 'failed';
        setLoaded({ key, options });
        return 'saved';
    }, [key, load, loaded]);

    return { options: loaded?.key === key ? loaded.options : defaults, save };
}

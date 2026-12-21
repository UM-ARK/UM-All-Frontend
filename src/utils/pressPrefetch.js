const PREFETCH_DELAY_MS = 60;

// 每類詳情只保留最近一次按下的請求。詳情頁接手後，列表便不能再取消它。
export function createPressPrefetch(load, canStart = () => true) {
    let pending;

    function clear() {
        if (!pending) {return;}
        clearTimeout(pending.delay);
        clearTimeout(pending.expiry);
        pending.controller.abort();
        pending = undefined;
    }

    // Pressable 可能延後 onPressOut，列表開始拖動時直接取消。
    function cancelUnconfirmed() {
        if (pending && !pending.confirmed) {clear();}
    }

    function handlers(key, onPress, isAllowed, pressDelay = 0) {
        const allowed = () => !isAllowed || isAllowed();
        if (!key) {return { onPress: () => allowed() && onPress() };}
        const cancel = () => {
            if (pending?.key === key) {cancelUnconfirmed();}
        };
        const start = entry => {
            if (pending !== entry || entry.promise) {return;}
            clearTimeout(entry.delay);
            if (!allowed() || !canStart(key)) {
                clear();
                return;
            }
            entry.promise = load(key, entry.controller.signal);
            // 預取失敗不打擾列表，打開時仍可按正常流程載入。
            entry.promise.catch(() => {
                if (pending === entry) {clear();}
            });
        };
        return {
            onPressIn: () => {
                if (!allowed() || pending?.key === key) {return;}
                clear();
                const controller = new AbortController();
                const entry = { key, controller, confirmed: false };
                pending = entry;
                entry.expiry = setTimeout(clear, 5000);
                const delay = PREFETCH_DELAY_MS - pressDelay;
                if (delay > 0) {
                    entry.delay = setTimeout(() => start(entry), delay);
                } else {
                    start(entry);
                }
            },
            onTouchCancel: cancel,
            onPressOut: () => {
                // Pressable 可在同一次放手時先呼叫 onPressOut 再呼叫 onPress。
                const entry = pending;
                if (entry?.key === key && !entry.confirmed) {
                    clearTimeout(entry.delay);
                    setTimeout(() => {
                        if (pending === entry) {cancel();}
                    }, 0);
                }
            },
            onPress: () => {
                if (!allowed()) {
                    cancel();
                    return;
                }
                if (pending?.key === key) {
                    pending.confirmed = true;
                    start(pending);
                }
                onPress();
            },
        };
    }

    function take(key, signal) {
        if (!pending?.confirmed || pending.key !== key) {return null;}
        const entry = pending;
        pending = undefined;
        clearTimeout(entry.expiry);
        if (!signal) {return entry.promise;}
        const abort = () => entry.controller.abort();
        if (signal.aborted) {abort();}
        signal.addEventListener('abort', abort);
        return entry.promise.finally(() => signal.removeEventListener('abort', abort));
    }

    return { handlers, take, clear, cancelUnconfirmed };
}

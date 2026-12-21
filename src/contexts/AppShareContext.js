import React, {createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState} from 'react';

import AppShareSheet from '../components/AppShareSheet';
import {normalizeAppSharePayload} from '../utils/appShare';

const AppShareContext = createContext(null);

// 內外兩層 Modal 可以同時有焦點，依導覽層級選最上層，避免依賴掛載順序。
const getShareHost = (hosts, fallback) => {
    let target = fallback;
    let maxDepth = -1;
    for (const [navigation, show] of hosts) {
        if (!navigation.isFocused()) {
            continue;
        }
        let depth = 0;
        for (let parent = navigation.getParent(); parent; parent = parent.getParent()) {
            depth++;
        }
        if (depth > maxDepth) {
            target = show;
            maxDepth = depth;
        }
    }
    return target;
};

export const AppShareProvider = ({children}) => {
    const [payload, setPayload] = useState(null);
    const hosts = useRef(new Map());
    const active = useRef(null);

    const registerHost = useCallback((navigation, show) => {
        hosts.current.set(navigation, show);
        return () => {
            hosts.current.delete(navigation);
            if (active.current === show) {
                active.current = null;
            }
        };
    }, []);

    const openShare = useCallback(nextPayload => {
        const normalized = normalizeAppSharePayload(nextPayload);
        if (!normalized || active.current) {
            return;
        }
        // 課程或邀請面板收起後才決定呈現位置，不能沿用按下分享時的頁面。
        const show = getShareHost(hosts.current, setPayload);
        active.current = show;
        show(normalized);
    }, []);

    const closeShare = useCallback((owner = active.current) => {
        // 原頁離開後才收到的關閉回調，不能收起下一頁的分享面板。
        if (owner !== active.current) {
            return;
        }
        active.current?.(null);
        active.current = null;
    }, []);

    const value = useMemo(
        () => ({openShare, closeShare, registerHost}),
        [closeShare, openShare, registerHost],
    );

    return (
        <AppShareContext.Provider value={value}>
            {children}
            {payload ? <AppShareSheet onClose={() => closeShare(setPayload)} payload={payload} visible /> : null}
        </AppShareContext.Provider>
    );
};

function ModalShareHost({navigation}) {
    const {registerHost, closeShare} = useAppShare();
    const [payload, setPayload] = useState(null);
    useLayoutEffect(() => registerHost(navigation, setPayload), [navigation, registerHost]);
    return payload ? <AppShareSheet onClose={() => closeShare(setPayload)} payload={payload} visible /> : null;
}

// 讓原生 Modal 從自己的視圖控制器彈出分享面板，並留在頁面手勢範圍外。
export const appShareScreenLayout = ({children, navigation, options}) => {
    if (!options.presentation || options.presentation === 'card') {
        return children;
    }
    return (
        <>
            {children}
            <ModalShareHost navigation={navigation} />
        </>
    );
};

export function useAppShare() {
    const context = useContext(AppShareContext);
    if (!context) {
        throw new Error('useAppShare 必須在 AppShareProvider 內使用。');
    }
    return context;
}

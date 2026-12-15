import React, {createContext, useCallback, useContext, useMemo, useState} from 'react';

import SupportUsSheet from '../components/SupportUsSheet';
import {logToFirebase} from '../utils/firebaseAnalytics';

const SupportUsContext = createContext(null);

export const SupportUsProvider = ({children}) => {
    const [isSupportUsVisible, setIsSupportUsVisible] = useState(false);
    const [source, setSource] = useState(null);

    const openSupportUs = useCallback(entrySource => {
        const normalizedSource =
            typeof entrySource === 'string' && entrySource.trim()
                ? entrySource.trim()
                : null;
        setSource(normalizedSource);
        setIsSupportUsVisible(true);
        logToFirebase(
            'funcUse',
            normalizedSource
                ? {funcName: 'donate', source: normalizedSource}
                : {funcName: 'donate'},
        );
    }, []);

    const closeSupportUs = useCallback(() => {
        setIsSupportUsVisible(false);
    }, []);

    const value = useMemo(
        () => ({openSupportUs, closeSupportUs}),
        [closeSupportUs, openSupportUs],
    );

    return (
        <SupportUsContext.Provider value={value}>
            {children}
            <SupportUsSheet
                onClose={closeSupportUs}
                source={source}
                visible={isSupportUsVisible}
            />
        </SupportUsContext.Provider>
    );
};

export function useSupportUs() {
    const context = useContext(SupportUsContext);
    if (!context) {
        throw new Error('useSupportUs 必須在 SupportUsProvider 內使用。');
    }
    return context;
}

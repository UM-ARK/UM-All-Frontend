import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {AppState, Platform} from 'react-native';

import AppUpdateSheet from '../components/AppUpdateSheet';
import {
    APP_UPDATE_CHECK_THROTTLE_MS,
    APP_UPDATE_COOLDOWN_MS,
    clearAppUpdatePromptState,
    createMockAppUpdateServerInfo,
    fetchAppInfoFromServer,
    getAppUpdateSummaryLine,
    getLocalAppVersion,
    getPrimaryAppUpdateUrl,
    isLocalAppOlderThanServer,
    loadAppUpdatePromptState,
    markAppUpdateDismissed,
    openAppUpdateUrl,
    shouldAutoPromptAppUpdate,
} from '../utils/appUpdateKits';

const AppUpdateContext = createContext(null);
const STARTUP_DELAY_MS = 1200;

export const AppUpdateProvider = ({children}) => {
    const [realServerInfo, setRealServerInfo] = useState(null);
    const [mockServerInfo, setMockServerInfo] = useState(null);
    const [isChecking, setIsChecking] = useState(false);
    const [isSheetVisible, setIsSheetVisible] = useState(false);
    const lastCheckedAtRef = useRef(null);
    const serverSnapshotRef = useRef({serverInfo: null});
    const requestRef = useRef(null);
    const previewRef = useRef(null);
    const previewDismissedRef = useRef(false);
    const previewTimerRef = useRef(null);
    const promptWriteRef = useRef(Promise.resolve());

    const localVersion = getLocalAppVersion();
    const isPreviewMode = Boolean(mockServerInfo);
    const isRealUpdateAvailable = Boolean(realServerInfo && isLocalAppOlderThanServer(realServerInfo));
    const serverInfo = mockServerInfo ?? realServerInfo;
    const hasUpdate = Boolean(serverInfo && (isPreviewMode || isRealUpdateAvailable));
    const summaryLine = getAppUpdateSummaryLine(serverInfo);

    const saveServerInfo = useCallback(nextServerInfo => {
        const snapshot = {serverInfo: nextServerInfo ?? null};
        serverSnapshotRef.current = snapshot;
        lastCheckedAtRef.current = Date.now();
        setRealServerInfo(snapshot.serverInfo);
        return snapshot;
    }, []);

    const maybeAutoPrompt = useCallback(async snapshot => {
        if (Platform.OS === 'web' || previewRef.current || !isLocalAppOlderThanServer(snapshot.serverInfo)) {
            return;
        }
        const pendingWrite = promptWriteRef.current;
        await pendingWrite;
        const promptState = await loadAppUpdatePromptState();
        if (serverSnapshotRef.current === snapshot && !previewRef.current &&
            promptWriteRef.current === pendingWrite && shouldAutoPromptAppUpdate({
                serverInfo: snapshot.serverInfo,
                promptState,
                now: Date.now(),
                cooldownMs: APP_UPDATE_COOLDOWN_MS,
            })) {
            setIsSheetVisible(true);
        }
    }, []);

    const syncServerInfo = useCallback(async (nextServerInfo, {allowAutoPrompt = true} = {}) => {
        const snapshot = saveServerInfo(nextServerInfo);
        if (allowAutoPrompt) {
            await maybeAutoPrompt(snapshot);
        }
    }, [maybeAutoPrompt, saveServerInfo]);

    const checkForUpdate = useCallback(async ({force = false, openIfAvailable = false} = {}) => {
        if (Platform.OS === 'web' && !force) {
            return {ok: true, hasUpdate: false, serverInfo: null};
        }

        const cached = serverSnapshotRef.current.serverInfo;
        if (!force && !requestRef.current && cached && lastCheckedAtRef.current !== null &&
            Date.now() - lastCheckedAtRef.current < APP_UPDATE_CHECK_THROTTLE_MS) {
            return {ok: true, hasUpdate: isLocalAppOlderThanServer(cached), serverInfo: cached};
        }
        if (!requestRef.current) {
            const previousSnapshot = serverSnapshotRef.current;
            setIsChecking(true);
            requestRef.current = fetchAppInfoFromServer().then(result => {
                // 首頁若在請求期間已同步資料，保留首頁最新提供的結果。
                if (result.ok && serverSnapshotRef.current === previousSnapshot) {
                    saveServerInfo(result.content);
                }
                return result;
            }).catch(() => ({ok: false, reason: 'network'})).finally(() => {
                requestRef.current = null;
                setIsChecking(false);
            });
        }

        const result = await requestRef.current;
        const snapshot = serverSnapshotRef.current;
        const realUpdateAvailable = Boolean(snapshot.serverInfo && isLocalAppOlderThanServer(snapshot.serverInfo));
        if (result.ok && realUpdateAvailable) {
            if (openIfAvailable) {
                setIsSheetVisible(true);
            } else {
                await maybeAutoPrompt(snapshot);
            }
        }
        return {
            ok: result.ok,
            hasUpdate: realUpdateAvailable,
            reason: result.reason,
            serverInfo: snapshot.serverInfo,
        };
    }, [maybeAutoPrompt, saveServerInfo]);

    useEffect(() => {
        if (Platform.OS === 'web') {
            return;
        }

        const startupTimer = setTimeout(() => {
            if (lastCheckedAtRef.current === null) {
                void checkForUpdate();
            }
        }, STARTUP_DELAY_MS);

        let appState = AppState.currentState;
        const subscription = AppState.addEventListener('change', nextState => {
            const becameActive = appState !== 'active' && nextState === 'active';
            appState = nextState;
            if (becameActive && previewRef.current && !previewDismissedRef.current) {
                setIsSheetVisible(true);
                return;
            }
            const lastCheckedAt = lastCheckedAtRef.current;
            if (becameActive && (lastCheckedAt === null || Date.now() - lastCheckedAt >= APP_UPDATE_CHECK_THROTTLE_MS)) {
                void checkForUpdate();
            }
        });

        return () => {
            clearTimeout(startupTimer);
            clearTimeout(previewTimerRef.current);
            subscription.remove();
        };
    }, [checkForUpdate]);

    const openUpdateSheet = useCallback(() => {
        if (previewRef.current || serverSnapshotRef.current.serverInfo) {
            setIsSheetVisible(true);
        }
    }, []);

    const closeUpdateSheet = useCallback(() => {
        setIsSheetVisible(false);
    }, []);

    const enablePreviewMode = useCallback(({openSheetNow = false} = {}) => {
        clearTimeout(previewTimerRef.current);
        previewDismissedRef.current = false;
        const nextMockInfo = createMockAppUpdateServerInfo(localVersion, serverSnapshotRef.current.serverInfo);
        previewRef.current = nextMockInfo;
        setMockServerInfo(nextMockInfo);
        if (openSheetNow) {
            setIsSheetVisible(true);
        }
    }, [localVersion]);

    const disablePreviewMode = useCallback(() => {
        clearTimeout(previewTimerRef.current);
        previewDismissedRef.current = false;
        if (previewRef.current) {
            previewRef.current = null;
            setMockServerInfo(null);
            closeUpdateSheet();
        }
    }, [closeUpdateSheet]);

    const togglePreviewMode = useCallback(options => {
        if (previewRef.current) {
            disablePreviewMode();
        } else {
            enablePreviewMode(options);
        }
    }, [disablePreviewMode, enablePreviewMode]);

    const schedulePreviewAutoPrompt = useCallback((delayMs = 3000) => {
        clearTimeout(previewTimerRef.current);
        previewDismissedRef.current = false;
        if (!previewRef.current) {
            const nextMockInfo = createMockAppUpdateServerInfo(localVersion, serverSnapshotRef.current.serverInfo);
            previewRef.current = nextMockInfo;
            setMockServerInfo(nextMockInfo);
        }
        setIsSheetVisible(false);
        previewTimerRef.current = setTimeout(() => {
            if (previewRef.current) {
                setIsSheetVisible(true);
            }
        }, Math.max(0, delayMs));
    }, [localVersion]);

    const writePromptState = useCallback(write => {
        const pendingWrite = promptWriteRef.current.then(write).catch(() => {});
        promptWriteRef.current = pendingWrite;
        return pendingWrite;
    }, []);

    const resetUpdateCooldown = useCallback(() => {
        previewDismissedRef.current = false;
        return writePromptState(clearAppUpdatePromptState);
    }, [writePromptState]);

    const handleDismissLater = useCallback(() => {
        closeUpdateSheet();
        if (isPreviewMode) {
            previewDismissedRef.current = true;
            return;
        }
        if (realServerInfo?.app_version) {
            const now = Date.now();
            void writePromptState(() => markAppUpdateDismissed(realServerInfo.app_version, now));
        }
    }, [closeUpdateSheet, isPreviewMode, realServerInfo, writePromptState]);

    const handlePressUpdate = useCallback(url => {
        closeUpdateSheet();
        return openAppUpdateUrl(url || getPrimaryAppUpdateUrl());
    }, [closeUpdateSheet]);

    const value = useMemo(() => ({
        hasUpdate,
        isRealUpdateAvailable,
        isPreviewMode,
        serverInfo,
        localVersion,
        summaryLine,
        isChecking,
        isSheetVisible,
        checkForUpdate,
        syncServerInfo,
        openUpdateSheet,
        closeUpdateSheet,
        enablePreviewMode,
        disablePreviewMode,
        togglePreviewMode,
        schedulePreviewAutoPrompt,
        resetUpdateCooldown,
    }), [
        hasUpdate, isRealUpdateAvailable, isPreviewMode, serverInfo, localVersion, summaryLine,
        isChecking, isSheetVisible, checkForUpdate, syncServerInfo, openUpdateSheet, closeUpdateSheet,
        enablePreviewMode, disablePreviewMode, togglePreviewMode, schedulePreviewAutoPrompt, resetUpdateCooldown,
    ]);

    return (
        <AppUpdateContext.Provider value={value}>
            {children}
            {Platform.OS !== 'web' ? (
                <AppUpdateSheet
                    visible={isSheetVisible}
                    serverInfo={serverInfo}
                    localVersion={localVersion}
                    isPreviewMode={isPreviewMode}
                    onDismissLater={handleDismissLater}
                    onPressUpdate={handlePressUpdate}
                />
            ) : null}
        </AppUpdateContext.Provider>
    );
};

export function useAppUpdate() {
    const context = useContext(AppUpdateContext);
    if (!context) {
        throw new Error('useAppUpdate 必須在 AppUpdateProvider 內使用。');
    }
    return context;
}

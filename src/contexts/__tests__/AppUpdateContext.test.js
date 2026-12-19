import {dirname} from 'node:path';
import React, {act} from 'react';
import {AppState, Platform} from 'react-native';

import AppUpdateSheet from '../../components/AppUpdateSheet';
import {
    APP_UPDATE_CHECK_THROTTLE_MS,
    APP_UPDATE_COOLDOWN_MS,
    createMockAppUpdateServerInfo,
    fetchAppInfoFromServer,
    loadAppUpdatePromptState,
    markAppUpdateDismissed,
    openAppUpdateUrl,
} from '../../utils/appUpdateKits';
import {AppUpdateProvider, useAppUpdate} from '../AppUpdateContext';

// 沿用 jest-expo 提供的 React 測試 renderer。
const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('../../components/AppUpdateSheet', () => jest.fn(() => null));

jest.mock('../../utils/appUpdateKits', () => ({
    APP_UPDATE_CHECK_THROTTLE_MS: 10 * 60 * 1000,
    APP_UPDATE_COOLDOWN_MS: 5 * 24 * 60 * 60 * 1000,
    clearAppUpdatePromptState: jest.fn(async () => {}),
    createMockAppUpdateServerInfo: jest.fn(() => ({app_version: '9.0.0', __isMockUpdate: true})),
    fetchAppInfoFromServer: jest.fn(),
    getAppUpdateSummaryLine: jest.fn(info => info?.version_info ?? ''),
    getLocalAppVersion: jest.fn(() => '1.0.0'),
    getPrimaryAppUpdateUrl: jest.fn(() => 'https://example.test/updates'),
    isLocalAppOlderThanServer: jest.fn(info => Boolean(info?.app_version && info.app_version !== '1.0.0')),
    loadAppUpdatePromptState: jest.fn(),
    markAppUpdateDismissed: jest.fn(async () => {}),
    openAppUpdateUrl: jest.fn(async () => {}),
    shouldAutoPromptAppUpdate: jest.fn(({serverInfo, promptState, now, cooldownMs}) => (
        promptState?.dismissedVersion !== serverInfo.app_version || now - promptState.dismissedAt >= cooldownMs
    )),
}));

const serverInfo = {app_version: '2.0.0', version_info: '更新選課功能'};
const originalPlatform = Platform.OS;
const originalAppState = AppState.currentState;
const originalActEnvironment = global.IS_REACT_ACT_ENVIRONMENT;

describe('AppUpdateProvider', () => {
    let root;
    let update;
    let onAppStateChange;
    let onCaughtError;

    function UpdateProbe() {
        update = useAppUpdate();
        return null;
    }

    const mountProvider = () => act(async () => {
        root.render(<AppUpdateProvider><UpdateProbe /></AppUpdateProvider>);
    });

    const advanceTime = ms => act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
    });

    const returnToForeground = () => act(async () => {
        onAppStateChange('background');
        onAppStateChange('active');
    });

    beforeEach(() => {
        jest.useFakeTimers({now: new Date('2026-12-01T00:00:00.000Z')});
        jest.clearAllMocks();
        global.IS_REACT_ACT_ENVIRONMENT = true;
        Platform.OS = 'ios';
        AppState.currentState = 'active';
        jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
            onAppStateChange = handler;
            return {remove: jest.fn()};
        });
        fetchAppInfoFromServer.mockResolvedValue({ok: true, content: serverInfo});
        loadAppUpdatePromptState.mockResolvedValue(null);
        onCaughtError = jest.fn();
        root = createRoot({onCaughtError});
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        jest.restoreAllMocks();
        jest.useRealTimers();
        Platform.OS = originalPlatform;
        AppState.currentState = originalAppState;
        global.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
    });

    it('啟動延遲結束後檢查並顯示可用更新', async () => {
        await mountProvider();
        await advanceTime(1199);
        expect(fetchAppInfoFromServer).not.toHaveBeenCalled();
        expect(update.isSheetVisible).toBe(false);

        await advanceTime(1);
        expect(fetchAppInfoFromServer).toHaveBeenCalledTimes(1);
        expect(update.hasUpdate).toBe(true);
        expect(update.serverInfo).toBe(serverInfo);
        expect(update.summaryLine).toBe(serverInfo.version_info);
        expect(update.isSheetVisible).toBe(true);
        expect(AppUpdateSheet.mock.lastCall[0].visible).toBe(true);
    });

    it('同一版本仍在五天冷卻期時可手動打開更新面板', async () => {
        loadAppUpdatePromptState.mockResolvedValue({
            dismissedVersion: serverInfo.app_version,
            dismissedAt: Date.now() - APP_UPDATE_COOLDOWN_MS + 2000,
        });
        await mountProvider();
        await advanceTime(1200);
        expect(update.hasUpdate).toBe(true);
        expect(update.isSheetVisible).toBe(false);

        await act(async () => {
            await update.checkForUpdate({force: true, openIfAvailable: true});
        });
        expect(update.isSheetVisible).toBe(true);
    });

    it('在十分鐘節流期間回前景時沿用上次檢查結果', async () => {
        await mountProvider();
        await advanceTime(1200);

        await advanceTime(APP_UPDATE_CHECK_THROTTLE_MS - 1);
        await returnToForeground();
        expect(fetchAppInfoFromServer).toHaveBeenCalledTimes(1);

        await advanceTime(1);
        await returnToForeground();
        expect(fetchAppInfoFromServer).toHaveBeenCalledTimes(2);
        await act(async () => onAppStateChange('active'));
        expect(fetchAppInfoFromServer).toHaveBeenCalledTimes(2);
    });

    it('首頁、啟動檢查和回前景共用請求，手動刷新仍可略過節流', async () => {
        await mountProvider();
        let resolve;
        fetchAppInfoFromServer.mockReturnValueOnce(new Promise(done => {resolve = done;}));
        let home;
        await act(async () => {home = update.checkForUpdate();});
        await advanceTime(1200);
        await returnToForeground();
        expect(fetchAppInfoFromServer).toHaveBeenCalledTimes(1);
        await act(async () => {
            resolve({ok: true, content: serverInfo});
            expect((await home).serverInfo).toBe(serverInfo);
        });
        await act(async () => {
            expect((await update.checkForUpdate()).serverInfo).toBe(serverInfo);
            expect(fetchAppInfoFromServer).toHaveBeenCalledTimes(1);
            await update.checkForUpdate({force: true});
        });
        expect(fetchAppInfoFromServer).toHaveBeenCalledTimes(2);
    });

    it('首頁先同步資料時直接判斷提示並略過啟動請求', async () => {
        await mountProvider();
        await act(async () => update.syncServerInfo(serverInfo));
        await advanceTime(1200);
        expect(fetchAppInfoFromServer).not.toHaveBeenCalled();
        expect(update.serverInfo).toBe(serverInfo);
        expect(update.isSheetVisible).toBe(true);
    });

    it('開關測試預覽時使用模擬版本並同步更新面板狀態', async () => {
        await mountProvider();
        await act(async () => update.enablePreviewMode({openSheetNow: true}));
        expect(createMockAppUpdateServerInfo).toHaveBeenCalledWith('1.0.0', null);
        expect(update.serverInfo.__isMockUpdate).toBe(true);
        expect(update.hasUpdate).toBe(true);
        expect(update.isPreviewMode).toBe(true);
        expect(update.isSheetVisible).toBe(true);
        expect(update.isRealUpdateAvailable).toBe(false);

        await act(async () => update.disablePreviewMode());
        expect(update.hasUpdate).toBe(false);
        expect(update.isPreviewMode).toBe(false);
        expect(update.isSheetVisible).toBe(false);
    });

    it('預覽模式支援 3 秒延遲自動彈出與切背景回前景彈出', async () => {
        await mountProvider();
        await act(async () => update.schedulePreviewAutoPrompt(3000));
        expect(update.isPreviewMode).toBe(true);
        expect(update.isSheetVisible).toBe(false);

        await advanceTime(2999);
        expect(update.isSheetVisible).toBe(false);

        await advanceTime(1);
        expect(update.isSheetVisible).toBe(true);

        // 在預覽模式點稍後再說後，未重置冷卻前回前景不再自動彈出
        await act(async () => AppUpdateSheet.mock.lastCall[0].onDismissLater());
        expect(update.isSheetVisible).toBe(false);
        await returnToForeground();
        expect(update.isSheetVisible).toBe(false);

        // 重置冷卻後切背景回前景會自動彈出
        await act(async () => update.resetUpdateCooldown());
        await returnToForeground();
        expect(update.isSheetVisible).toBe(true);
    });

    it('只有關閉正式更新提示時才記錄冷卻', async () => {
        await mountProvider();
        await act(async () => update.syncServerInfo(serverInfo));
        await act(async () => AppUpdateSheet.mock.lastCall[0].onPressUpdate());
        expect(openAppUpdateUrl).toHaveBeenCalledWith('https://example.test/updates');
        expect(markAppUpdateDismissed).not.toHaveBeenCalled();
        expect(update.isSheetVisible).toBe(false);

        await act(async () => update.openUpdateSheet());
        await act(async () => AppUpdateSheet.mock.lastCall[0].onDismissLater());
        expect(markAppUpdateDismissed).toHaveBeenCalledWith(serverInfo.app_version, Date.now());
        await act(async () => update.enablePreviewMode({openSheetNow: true}));
        await act(async () => AppUpdateSheet.mock.lastCall[0].onDismissLater());
        expect(markAppUpdateDismissed).toHaveBeenCalledTimes(1);
    });

    it('網頁略過啟動與回前景檢查，允許手動強制檢查', async () => {
        Platform.OS = 'web';
        await mountProvider();
        await advanceTime(1200);
        await expect(update.checkForUpdate()).resolves.toEqual({ok: true, hasUpdate: false, serverInfo: null});
        expect(AppState.addEventListener).not.toHaveBeenCalled();
        expect(fetchAppInfoFromServer).not.toHaveBeenCalled();
        expect(AppUpdateSheet).not.toHaveBeenCalled();

        await act(async () => {
            const result = await update.checkForUpdate({force: true});
            expect(result).toMatchObject({ok: true, hasUpdate: true, serverInfo});
        });
        expect(fetchAppInfoFromServer).toHaveBeenCalledTimes(1);
    });

    it('在 AppUpdateProvider 以外使用 useAppUpdate 時提供清楚錯誤', async () => {
        class ErrorBoundary extends React.Component {
            state = {hasError: false};

            static getDerivedStateFromError() {
                return {hasError: true};
            }

            render() {
                return this.state.hasError ? null : this.props.children;
            }
        }

        await act(async () => {
            root.render(<ErrorBoundary><UpdateProbe /></ErrorBoundary>);
        });
        expect(onCaughtError.mock.lastCall[0].message).toBe('useAppUpdate 必須在 AppUpdateProvider 內使用。');
    });
});

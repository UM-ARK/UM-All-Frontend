import {dirname} from 'node:path';
import React, {act} from 'react';
import {AppState} from 'react-native';
import * as Notifications from 'expo-notifications';

import i18n from '../../i18n/i18n';
import {patchCurrentPushEndpointLocale, putCurrentPushEndpoint} from '../../utils/pushApi';
import {__resetPushRegistrationForTests} from '../../utils/pushRegistration';
import {getSchedulingSession, reverifyHarborBindingForPush} from '../../utils/scheduling/schedulingAuth';
import {
    DEFAULT_HARBOR_PUSH_STATE,
    DEFAULT_PUSH_REGISTRATION_STATE,
    loadHarborPushState,
    loadPushRegistrationState,
    savePushRegistrationState,
} from '../../utils/pushStorage';
import {useHarborSession} from '../HarborSessionContext';
import {PushRegistrationProvider, usePushRegistration} from '../PushRegistrationContext';

const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('react-native', () => ({
    AppState: {currentState: 'active', addEventListener: jest.fn()},
    Platform: {OS: 'ios'},
}));
jest.mock('expo-application', () => ({nativeApplicationVersion: '27.1.7'}));
jest.mock('expo-notifications', () => ({
    setNotificationHandler: jest.fn(),
    addNotificationReceivedListener: () => ({remove: jest.fn()}),
    addNotificationResponseReceivedListener: jest.fn(() => ({remove: jest.fn()})),
    clearLastNotificationResponseAsync: jest.fn(async () => {}),
    addPushTokenListener: () => ({remove: jest.fn()}),
    getLastNotificationResponseAsync: async () => null,
    getPermissionsAsync: jest.fn(),
    requestPermissionsAsync: jest.fn(),
    getExpoPushTokenAsync: jest.fn(),
}));
jest.mock('../HarborSessionContext', () => ({useHarborSession: jest.fn()}));
jest.mock('../../i18n/i18n', () => ({language: 'en', on: jest.fn(), off: jest.fn()}));
jest.mock('../../utils/harbor/harborAuthStorage', () => ({
    loadHarborCredentials: async () => ({push: true}),
}));
jest.mock('../../utils/scheduling/schedulingAuthStorage', () => ({
    getSchedulingDeviceId: async () => 'device',
}));
jest.mock('../../utils/scheduling/schedulingAuth', () => ({
    getSchedulingSession: jest.fn(),
    reverifyHarborBindingForPush: jest.fn(),
}));
jest.mock('../../utils/campusSandboxNotification', () => ({useCampusSandboxNotification: () => {}}));
jest.mock('../../utils/campusDigest', () => ({}));
jest.mock('../../utils/pathMap', () => ({ARK_HARBOR_LOCAL: false}));
jest.mock('../../utils/pushLogger', () => ({
    ...jest.requireActual('../../utils/pushLogger'),
    logPushError: jest.fn(),
    logPushEvent: jest.fn(),
}));
jest.mock('../../utils/pushApi', () => ({
    putCurrentPushEndpoint: jest.fn(),
    patchCurrentPushEndpointLocale: jest.fn(),
}));
jest.mock('../../utils/storageKits', () => ({}));
jest.mock('../../utils/pushStorage', () => ({
    ...jest.requireActual('../../utils/pushStorage'),
    loadPushRegistrationState: jest.fn(),
    savePushRegistrationState: jest.fn(),
    loadHarborPushState: jest.fn(),
    saveHarborPushState: jest.fn(),
}));

const registered = {
    ...DEFAULT_PUSH_REGISTRATION_STATE,
    status: 'registered',
    endpointId: 'old',
    registeredAppVersion: '27.1.7',
    registeredLocale: 'zh-Hant',
};
const originalActEnvironment = global.IS_REACT_ACT_ENVIRONMENT;

describe('PushRegistrationProvider 裝置登記與語言同步', () => {
    let root;
    let push;
    let onForeground;
    let onLanguage;

    function Probe() {
        push = usePushRegistration();
        return null;
    }

    const render = () => act(async () => {
        root.render(<PushRegistrationProvider><Probe /></PushRegistrationProvider>);
    });
    const foreground = () => act(async () => onForeground('active'));
    const changeLanguage = language => act(async () => {
        i18n.language = language;
        onLanguage(language);
        await jest.advanceTimersByTimeAsync(300);
    });

    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        __resetPushRegistrationForTests();
        global.IS_REACT_ACT_ENVIRONMENT = true;
        root = createRoot();
        AppState.addEventListener.mockImplementation((event, listener) => {
            onForeground = listener;
            return {remove: jest.fn()};
        });
        i18n.language = 'en';
        i18n.on.mockImplementation((event, listener) => {onLanguage = listener;});
        useHarborSession.mockReturnValue({status: 'signedIn', user: {id: 1}});
        getSchedulingSession.mockReturnValue({sessionId: 'session'});
        reverifyHarborBindingForPush.mockImplementation(async () => ({
            ...getSchedulingSession(), accessToken: 'test',
        }));
        loadHarborPushState.mockResolvedValue({...DEFAULT_HARBOR_PUSH_STATE, desiredEnabled: true});
        loadPushRegistrationState.mockResolvedValue(registered);
        Notifications.getPermissionsAsync.mockResolvedValue({granted: true});
        Notifications.getExpoPushTokenAsync.mockResolvedValue({data: 'ExpoPushToken[test]'});
        putCurrentPushEndpoint.mockImplementation(async ({notificationLocale}) => ({
            endpoint: {active: true, tokenStored: true, endpointId: 'new', notificationLocale},
        }));
        patchCurrentPushEndpointLocale.mockImplementation(async (id, notificationLocale) => ({
            endpoint: {active: true, notificationLocale},
        }));
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        jest.useRealTimers();
        global.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
    });

    it('同一幀只可處理通知一次，舊回調不能清掉新通知', async () => {
        await render();
        const [receive] = Notifications.addNotificationResponseReceivedListener.mock.calls.at(-1);
        const first = {notification: {request: {identifier: 'first'}}};
        const next = {notification: {request: {identifier: 'next'}}};
        await act(async () => receive(first));
        const {pendingNotificationResponse, consumePendingNotificationResponse} = push;
        await act(async () => {
            expect(consumePendingNotificationResponse(pendingNotificationResponse)).toBe(true);
            expect(consumePendingNotificationResponse(pendingNotificationResponse)).toBe(false);
            receive({...first});
        });
        expect(push.pendingNotificationResponse).toBeNull();
        await act(async () => {
            receive(next);
            expect(consumePendingNotificationResponse(pendingNotificationResponse)).toBe(false);
        });
        expect(push.pendingNotificationResponse).toBe(next);
        expect(Notifications.clearLastNotificationResponseAsync).toHaveBeenCalledTimes(1);
    });

    it('拒絕通知後多次返回前景及切換語言均不發請求，恢復權限只登記一次', async () => {
        loadPushRegistrationState.mockResolvedValue({...DEFAULT_PUSH_REGISTRATION_STATE, status: 'needs_permission'});
        loadHarborPushState.mockResolvedValue({
            ...DEFAULT_HARBOR_PUSH_STATE, desiredEnabled: true,
            pendingAction: 'enable', errorCode: 'push_permission_required',
        });
        Notifications.getPermissionsAsync.mockResolvedValue({status: 'denied'});
        await render();
        await foreground();
        await changeLanguage('tc');
        await foreground();
        expect(putCurrentPushEndpoint).not.toHaveBeenCalled();
        expect(patchCurrentPushEndpointLocale).not.toHaveBeenCalled();
        Notifications.getPermissionsAsync.mockResolvedValue({granted: true});
        await foreground();
        await foreground();
        expect(putCurrentPushEndpoint).toHaveBeenCalledTimes(1);
        expect(push.registration).toMatchObject({status: 'registered', registeredLocale: 'zh-Hant'});
        expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
        expect(patchCurrentPushEndpointLocale).not.toHaveBeenCalled();
    });

    it('回前景先讀取最新權限，權限已撤回時連舊有裝置亦不更新語言', async () => {
        i18n.language = 'tc';
        await render();
        Notifications.getPermissionsAsync.mockResolvedValue({status: 'denied'});
        i18n.language = 'en';
        await foreground();
        await changeLanguage('en');
        expect(patchCurrentPushEndpointLocale).not.toHaveBeenCalled();
        Notifications.getPermissionsAsync.mockResolvedValue({granted: true});
        await foreground();
        await foreground();
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledTimes(1);
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledWith('device', 'en');
        expect(putCurrentPushEndpoint).not.toHaveBeenCalled();
    });

    it('較早的權限查詢遲到時不能覆蓋最新的拒絕狀態', async () => {
        i18n.language = 'tc';
        await render();
        let finish;
        i18n.language = 'en';
        Notifications.getPermissionsAsync
            .mockReturnValueOnce(new Promise(resolve => {finish = resolve;}))
            .mockResolvedValue({status: 'denied'});
        await foreground();
        await foreground();
        await act(async () => finish({granted: true}));
        expect(push.permission.usable).toBe(false);
        expect(patchCurrentPushEndpointLocale).not.toHaveBeenCalled();
    });

    it.each([
        DEFAULT_PUSH_REGISTRATION_STATE,
        {...registered, endpointId: null},
        {...registered, registeredAppVersion: '27.1.1'},
        {...registered, status: 'registering'},
    ])('缺少裝置、升級或上次登記中斷時先 PUT，不另發 PATCH %#', async state => {
        loadPushRegistrationState.mockResolvedValue(state);
        await render();
        await foreground();
        expect(putCurrentPushEndpoint).toHaveBeenCalledTimes(1);
        expect(patchCurrentPushEndpointLocale).not.toHaveBeenCalled();
        expect(push.registration).toMatchObject({endpointId: 'new', registeredLocale: 'en'});
    });

    it('登記期間返回前景及切換語言只補一次最新語言，未完成前不發 PATCH', async () => {
        let finish;
        loadPushRegistrationState.mockResolvedValue(DEFAULT_PUSH_REGISTRATION_STATE);
        putCurrentPushEndpoint.mockReturnValueOnce(new Promise(resolve => {finish = resolve;}));
        await render();
        await changeLanguage('tc');
        await foreground();
        expect(putCurrentPushEndpoint).toHaveBeenCalledTimes(1);
        expect(patchCurrentPushEndpointLocale).not.toHaveBeenCalled();
        await act(async () => finish({
            endpoint: {active: true, tokenStored: true, endpointId: 'new', notificationLocale: 'en'},
        }));
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledTimes(1);
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledWith('device', 'zh-Hant');
    });

    it('404 先清除舊裝置，PUT 失敗則遵守重試時間且不再 PATCH', async () => {
        patchCurrentPushEndpointLocale.mockRejectedValueOnce({code: 'push_endpoint_not_found', status: 404});
        putCurrentPushEndpoint.mockRejectedValueOnce({code: 'ERR_NETWORK', retryable: true});
        await render();
        expect(savePushRegistrationState).toHaveBeenCalledWith(expect.objectContaining({
            status: 'idle', endpointId: null, registeredLocale: null, registeredAppVersion: null,
        }));
        expect(push.registration).toMatchObject({status: 'retry_pending', endpointId: null, retryCount: 1});
        await foreground();
        await changeLanguage('tc');
        await act(async () => jest.advanceTimersByTimeAsync(1699));
        expect(putCurrentPushEndpoint).toHaveBeenCalledTimes(1);
        await act(async () => jest.advanceTimersByTimeAsync(1));
        await foreground();
        expect(putCurrentPushEndpoint).toHaveBeenCalledTimes(2);
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledTimes(1);
        expect(push.registration).toMatchObject({status: 'registered', registeredLocale: 'zh-Hant', retryCount: 0});
    });

    it('404 補登記期間改語言，新裝置完成登記後再同步最新語言', async () => {
        let finish;
        patchCurrentPushEndpointLocale.mockRejectedValueOnce({code: 'push_endpoint_not_found', status: 404});
        putCurrentPushEndpoint.mockReturnValueOnce(new Promise(resolve => {finish = resolve;}));
        await render();
        await changeLanguage('tc');
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledTimes(1);
        await act(async () => finish({
            endpoint: {active: true, tokenStored: true, endpointId: 'new', notificationLocale: 'en'},
        }));
        expect(putCurrentPushEndpoint).toHaveBeenCalledTimes(1);
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledTimes(2);
        expect(push.registration).toMatchObject({endpointId: 'new', registeredLocale: 'zh-Hant'});
    });

    it('暫時的網絡錯誤保留裝置，返回前景重試 PATCH 即可', async () => {
        patchCurrentPushEndpointLocale.mockRejectedValueOnce({code: 'ERR_NETWORK', retryable: true});
        await render();
        expect(push.registration).toMatchObject({status: 'registered', endpointId: 'old', localeSyncPending: true});
        await foreground();
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledTimes(2);
        expect(putCurrentPushEndpoint).not.toHaveBeenCalled();
        expect(push.registration).toMatchObject({registeredLocale: 'en', localeSyncPending: false});
    });

    it('用盡重試次數後，切換語言及返回前景都不會繞過上限', async () => {
        loadPushRegistrationState.mockResolvedValue({...registered, status: 'retry_pending', retryCount: 5});
        await render();
        await changeLanguage('tc');
        await foreground();
        expect(patchCurrentPushEndpointLocale).not.toHaveBeenCalled();
        expect(putCurrentPushEndpoint).not.toHaveBeenCalled();
    });

    it('舊帳號遲到的 404 不清除新帳號的裝置，也不替新帳號發起 PUT', async () => {
        let fail;
        patchCurrentPushEndpointLocale.mockReturnValueOnce(new Promise((resolve, reject) => {fail = reject;}));
        await render();
        await foreground();
        expect(patchCurrentPushEndpointLocale).toHaveBeenCalledTimes(1);
        useHarborSession.mockReturnValue({status: 'signedIn', user: {id: 2}});
        await render();
        await act(async () => fail({code: 'push_endpoint_not_found', status: 404}));
        expect(putCurrentPushEndpoint).not.toHaveBeenCalled();
        expect(push.registration).toMatchObject({status: 'registered', endpointId: 'old', registeredLocale: 'en'});
    });

    it.each(['account', 'session'])('舊 PUT 未完成時更換 %s，新登記不受舊狀態阻塞', async change => {
        let finish;
        loadPushRegistrationState.mockResolvedValue(DEFAULT_PUSH_REGISTRATION_STATE);
        putCurrentPushEndpoint.mockReturnValueOnce(new Promise(resolve => {finish = resolve;}));
        await render();
        expect(push.registration.status).toBe('registering');
        if (change === 'account') {
            useHarborSession.mockReturnValue({status: 'signedIn', user: {id: 2}});
            await render();
        } else {
            getSchedulingSession.mockReturnValue({sessionId: 'new-session'});
        }
        await act(async () => finish({
            endpoint: {active: true, tokenStored: true, endpointId: 'stale', notificationLocale: 'en'},
        }));
        await foreground();
        expect(putCurrentPushEndpoint).toHaveBeenCalledTimes(2);
        expect(savePushRegistrationState).not.toHaveBeenCalledWith(expect.objectContaining({endpointId: 'stale'}));
        expect(push.registration).toMatchObject({status: 'registered', endpointId: 'new'});
        expect(patchCurrentPushEndpointLocale).not.toHaveBeenCalled();
    });
});

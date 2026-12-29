import {dirname} from 'node:path';
import React, {act} from 'react';
import {Alert, AppState} from 'react-native';
import Toast from 'react-native-simple-toast';

import HarborPolicyModal from '../../components/HarborPolicyModal';
import {PageLoadError} from '../../components/PageState';
import SheetActionButton from '../../components/SheetActionButton';
import {fetchPolicies, submitPolicy} from '../../utils/harbor/harborPolicies';
import {setLocalStorageSilently} from '../../utils/storageKits';
import useHarborPolicies from '../useHarborPolicies';

const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

let mockSession;
jest.mock('react-native', () => ({
    Alert: {alert: jest.fn()},
    AppState: {currentState: 'active', addEventListener: jest.fn()},
    Platform: {OS: 'ios'},
    StyleSheet: {create: styles => styles},
    Modal: 'Modal', View: 'View', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator',
}));
jest.mock('react-i18next', () => {
    const t = key => key.replace(/^harbor:/, '');
    return {useTranslation: () => ({t, i18n: {language: 'tc'}})};
});
jest.mock('react-native-simple-toast', () => ({show: jest.fn()}));
jest.mock('expo-crypto', () => ({randomUUID: () => 'request'}));
jest.mock('../../utils/pathMap', () => ({HARBOR_POLICIES_URI: '/policies', ARK_HARBOR_LOCAL: true}));
jest.mock('../../utils/harbor/harborPolicies', () => ({fetchPolicies: jest.fn(), submitPolicy: jest.fn()}));
jest.mock('../../utils/storageKits', () => ({
    getLocalStorage: async () => null,
    setLocalStorageSilently: jest.fn(),
}));
jest.mock('../../utils/trigger', () => ({trigger: jest.fn()}));
jest.mock('../HarborSessionContext', () => ({useHarborSession: () => mockSession}));
jest.mock('../AppUpdateContext', () => ({useAppUpdate: () => ({isSheetVisible: false})}));
jest.mock('../ReducedMotionContext', () => ({useAppReducedMotion: () => true}));
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0})}));
jest.mock('react-native-size-matters', () => ({scale: value => value}));
jest.mock('@shopify/flash-list', () => ({FlashList: 'FlashList'}));
jest.mock('../../utils/windowSizeClass', () => ({useWindowSizeClass: () => ({isExpanded: false})}));
jest.mock('../../utils/browser', () => ({}));
jest.mock('../../utils/firebaseAnalytics', () => ({}));
jest.mock('../../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon', () => 'Icon');
jest.mock('../../components/ThemeContext', () => ({
    uiStyle: {defaultText: {}},
    useTheme: () => ({theme: {black: {}}}),
}));
jest.mock('../../components/AppText', () => 'Text');
jest.mock('../../components/ScalePressable', () => 'Pressable');
jest.mock('../../components/SheetActionButton', () => jest.fn(() => null));
jest.mock('../../components/PageState', () => ({
    __esModule: true, default: () => null, PageLoadError: jest.fn(() => null),
}));

const originalActEnvironment = global.IS_REACT_ACT_ENVIRONMENT;
const privacy = {id: 'privacy-2', kind: 'privacy', version: '2', action: 'acknowledge', title: '私隱政策'};
const confirmed = {documents: [privacy], pendingIds: [], records: []};
const pending = {...confirmed, pendingIds: [privacy.id]};
const unavailable = {response: {status: 503, data: {error: 'harbor_unavailable'}}};

describe('Harbor 協議檢查與全屏提示', () => {
    let root;
    let credentials;
    let generation;
    let loginChoices;
    let onAppStateChange;
    let policies;

    function Probe({status}) {
        policies = useHarborPolicies(status, generation.current, credentials, generation, loginChoices);
        mockSession = {status, policies, sessionGeneration: generation.current};
        return <HarborPolicyModal />;
    }

    const render = (status = 'signedIn') => act(async () => {
        root.render(<Probe status={status} />);
    });
    const advance = ms => act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
    });
    const changeState = state => act(async () => {
        AppState.currentState = state;
        onAppStateChange(state);
    });
    const press = label => act(async () => {
        const [button] = SheetActionButton.mock.calls.findLast(([props]) => props.label === label);
        await button.onPress();
    });

    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        global.IS_REACT_ACT_ENVIRONMENT = true;
        AppState.currentState = 'active';
        AppState.addEventListener.mockImplementation((_, handler) => {
            onAppStateChange = handler;
            return {remove: jest.fn()};
        });
        credentials = {current: {userApiKey: 'test', clientId: 'device'}};
        generation = {current: 1};
        loginChoices = {current: null};
        fetchPolicies.mockReset().mockResolvedValue(confirmed);
        root = createRoot();
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        jest.useRealTimers();
        global.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
    });

    it('首次查詢及三次退避重試均回傳 503 時不彈窗、不放行、不再輪詢', async () => {
        fetchPolicies.mockRejectedValue(unavailable);
        await render();
        expect(policies).toMatchObject({blocked: true, visible: false, failed: true, reviewLabel: '重新檢查協議'});
        expect(policies.snapshot).toBeNull();
        await advance(4999);
        expect(fetchPolicies).toHaveBeenCalledTimes(1);
        await advance(1);
        expect(fetchPolicies).toHaveBeenCalledTimes(2);
        await advance(15000);
        await advance(60000);
        await advance(300000);
        expect(fetchPolicies).toHaveBeenCalledTimes(4);
        expect(policies.blocked).toBe(true);
        expect(SheetActionButton).not.toHaveBeenCalled();
        expect(PageLoadError).not.toHaveBeenCalled();
        expect(Alert.alert).not.toHaveBeenCalled();
        expect(Toast.show).not.toHaveBeenCalled();
        expect(submitPolicy).not.toHaveBeenCalled();
    });

    it('退到背景時暫停重試，回前台仍失敗也不彈窗，成功後恢復登入功能', async () => {
        fetchPolicies.mockRejectedValueOnce(unavailable).mockRejectedValueOnce({code: 'ERR_NETWORK'});
        await render();
        await changeState('background');
        await advance(10000);
        expect(fetchPolicies).toHaveBeenCalledTimes(1);
        await changeState('active');
        expect(policies).toMatchObject({blocked: true, visible: false, failed: true});
        await advance(15000);
        expect(policies).toMatchObject({blocked: false, visible: false, snapshot: confirmed});
        expect(Toast.show).not.toHaveBeenCalled();
        expect(SheetActionButton).not.toHaveBeenCalled();
    });

    it('登入後首次查詢失敗，恢復時只提示待確認文件，不補交之前的勾選', async () => {
        loginChoices.current = {generation: 1, choices: [privacy]};
        fetchPolicies.mockRejectedValueOnce(unavailable).mockResolvedValue(pending);
        await render();
        await advance(5000);
        expect(policies).toMatchObject({visible: true, blocked: true, snapshot: pending, reviewLabel: '查看協議更新'});
        expect(submitPolicy).not.toHaveBeenCalled();
        await press('稍後處理');
        await changeState('background');
        await changeState('active');
        expect(policies).toMatchObject({visible: false, blocked: true});
        const newer = {...privacy, id: 'privacy-3', version: '3'};
        fetchPolicies.mockResolvedValue({...pending, documents: [newer], pendingIds: [newer.id]});
        await changeState('background');
        await changeState('active');
        expect(policies.visible).toBe(true);
    });

    it.each([
        [unavailable, 'Harbor 服務暫時無法使用，請稍後再試。'],
        [{response: {status: 503}}, '協議服務暫時無法使用，請稍後再試。'],
        [{code: 'ERR_NETWORK'}, '未能連接協議服務，請檢查網絡後再試。'],
        [{response: {status: 401}}, '未能核實 Harbor 登入身份，請重新登入。'],
    ])('手動開啟失敗時顯示原因及可用的重試按鈕（%j）', async (error, message) => {
        fetchPolicies.mockRejectedValueOnce(error).mockRejectedValueOnce(error);
        await render();
        await act(async () => policies.open());
        expect(PageLoadError.mock.lastCall[0]).toMatchObject({title: message, fullPage: true});
        expect(Toast.show).toHaveBeenCalledTimes(1);
        expect(Toast.show).toHaveBeenCalledWith(message);
        await advance(60000);
        expect(fetchPolicies).toHaveBeenCalledTimes(2);
        await press('重試');
        expect(policies).toMatchObject({visible: true, blocked: false, snapshot: confirmed});
        expect(policies.failed).toBeFalsy();
        await press('關閉');
        expect(policies.visible).toBe(false);
    });

    it('手動載入期間關閉，遲來的失敗不會重新開啟或顯示錯誤提示', async () => {
        await render();
        let reject;
        fetchPolicies.mockReturnValueOnce(new Promise((_, fail) => {reject = fail;}));
        await act(async () => {void policies.open();});
        await press('關閉');
        await act(async () => reject(unavailable));
        expect(policies).toMatchObject({visible: false, blocked: false, snapshot: confirmed});
        expect(Toast.show).not.toHaveBeenCalled();
        expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('身份核實失敗時保留限制，不定時重送憑證', async () => {
        fetchPolicies.mockRejectedValueOnce({response: {status: 401}});
        await render();
        await advance(300000);
        expect(fetchPolicies).toHaveBeenCalledTimes(1);
        expect(policies).toMatchObject({blocked: true, visible: false, snapshot: null});
        expect(Toast.show).not.toHaveBeenCalled();
    });

    it('舊後端首次查詢回傳 404 時沿用原有登入，不彈出空白頁', async () => {
        fetchPolicies.mockRejectedValueOnce({response: {status: 404}});
        await render();
        expect(policies).toMatchObject({blocked: false, visible: false});
        expect(SheetActionButton).not.toHaveBeenCalled();
        expect(setLocalStorageSilently).not.toHaveBeenCalled();
    });

    it('暫時無法查詢或後端回傳 404 時保留已知的待確認狀態', async () => {
        fetchPolicies.mockResolvedValueOnce(pending).mockRejectedValueOnce(unavailable)
            .mockRejectedValueOnce({response: {status: 404}});
        await render();
        await press('稍後處理');
        for (let i = 0; i < 2; i++) {
            await changeState('background');
            await changeState('active');
            expect(policies).toMatchObject({blocked: true, visible: false, snapshot: pending});
        }
    });

    it('一般通知只在設定頁標示，手動查看後清除標記', async () => {
        const notice = {...privacy, id: 'notice', action: 'notice'};
        fetchPolicies.mockResolvedValue({...confirmed, documents: [notice, privacy]});
        await render();
        expect(policies).toMatchObject({notice: 'notice', visible: false, blocked: false});
        expect(SheetActionButton).not.toHaveBeenCalled();
        await act(async () => policies.open());
        await press('關閉');
        expect(setLocalStorageSilently).toHaveBeenCalledWith('policy_notice_local', 'notice');
        expect(policies.notice).toBeFalsy();
    });

    it('登出取消重試，換帳號後不採用舊查詢的待確認文件', async () => {
        fetchPolicies.mockRejectedValueOnce(unavailable);
        await render();
        generation.current++;
        credentials.current = null;
        await render('signedOut');
        await advance(60000);
        expect(fetchPolicies).toHaveBeenCalledTimes(1);
        let finish;
        fetchPolicies.mockReturnValueOnce(new Promise(resolve => {finish = resolve;}));
        credentials.current = {userApiKey: 'second', clientId: 'device'};
        generation.current++;
        await render();
        credentials.current = {userApiKey: 'third', clientId: 'device'};
        generation.current++;
        await render();
        await act(async () => finish(pending));
        expect(policies).toMatchObject({visible: false, blocked: false, snapshot: confirmed});
    });
});

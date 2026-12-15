import {dirname} from 'node:path';
import React, {act} from 'react';

import SupportUsSheet from '../../components/SupportUsSheet';
import {logToFirebase} from '../../utils/firebaseAnalytics';
import {SupportUsProvider, useSupportUs} from '../SupportUsContext';

// 沿用 jest-expo 提供的 React 測試 renderer。
const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

jest.mock('../../components/SupportUsSheet', () => jest.fn(() => null));

jest.mock('../../utils/firebaseAnalytics', () => ({
    logToFirebase: jest.fn(),
}));

const originalActEnvironment = global.IS_REACT_ACT_ENVIRONMENT;

describe('SupportUsProvider', () => {
    let root;
    let supportUs;
    let onCaughtError;

    function SupportUsProbe() {
        supportUs = useSupportUs();
        return null;
    }

    const mountProvider = () => act(async () => {
        root.render(
            <SupportUsProvider>
                <SupportUsProbe />
            </SupportUsProvider>,
        );
    });

    beforeEach(() => {
        jest.clearAllMocks();
        global.IS_REACT_ACT_ENVIRONMENT = true;
        onCaughtError = jest.fn();
        root = createRoot({onCaughtError});
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        jest.restoreAllMocks();
        global.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
    });

    it('開啟支持我們面板時傳遞來源並記錄開啟埋點', async () => {
        await mountProvider();
        expect(SupportUsSheet.mock.lastCall[0]).toMatchObject({
            visible: false,
            source: null,
        });
        expect(logToFirebase).not.toHaveBeenCalled();

        await act(async () => supportUs.openSupportUs('home'));
        expect(SupportUsSheet.mock.lastCall[0]).toMatchObject({
            visible: true,
            source: 'home',
        });
        expect(logToFirebase).toHaveBeenCalledWith('funcUse', {
            funcName: 'donate',
            source: 'home',
        });
    });

    it('未帶來源時正規化為 null 並只記錄功能名稱', async () => {
        await mountProvider();

        await act(async () => supportUs.openSupportUs());
        expect(SupportUsSheet.mock.lastCall[0]).toMatchObject({
            visible: true,
            source: null,
        });
        expect(logToFirebase).toHaveBeenCalledWith('funcUse', {funcName: 'donate'});

        jest.clearAllMocks();
        await act(async () => supportUs.openSupportUs('  profile  '));
        expect(SupportUsSheet.mock.lastCall[0]).toMatchObject({
            visible: true,
            source: 'profile',
        });
        expect(logToFirebase).toHaveBeenCalledWith('funcUse', {
            funcName: 'donate',
            source: 'profile',
        });
    });

    it('面板關閉回調與 closeSupportUs 皆會收起面板', async () => {
        await mountProvider();

        await act(async () => supportUs.openSupportUs('home'));
        expect(SupportUsSheet.mock.lastCall[0].visible).toBe(true);

        await act(async () => SupportUsSheet.mock.lastCall[0].onClose());
        expect(SupportUsSheet.mock.lastCall[0].visible).toBe(false);

        await act(async () => supportUs.openSupportUs('home'));
        expect(SupportUsSheet.mock.lastCall[0].visible).toBe(true);

        await act(async () => supportUs.closeSupportUs());
        expect(SupportUsSheet.mock.lastCall[0].visible).toBe(false);
    });

    it('在 SupportUsProvider 以外使用 useSupportUs 時提供清楚錯誤', async () => {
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
            root.render(
                <ErrorBoundary>
                    <SupportUsProbe />
                </ErrorBoundary>,
            );
        });
        expect(onCaughtError.mock.lastCall[0].message).toBe(
            'useSupportUs 必須在 SupportUsProvider 內使用。',
        );
    });
});

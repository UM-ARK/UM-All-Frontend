import { Platform } from 'react-native';
import { StackActions } from '@react-navigation/native';
import {
    IPHONE_MODAL_ROUTE_NAMES,
    IOS_MODAL_DISMISS_DELAY_MS,
    isModalPresentationRoute,
    getTrailingModalPopCount,
    dismissModalsAndRun,
    navigateAfterDismissingModals,
} from '../modalNavigation';

const setPlatform = ({ os, isPad = false }) => {
    Object.defineProperty(Platform, 'OS', {
        value: os,
        configurable: true,
    });
    Object.defineProperty(Platform, 'isPad', {
        value: isPad,
        configurable: true,
    });
};

const IPHONE_MODAL_ROUTES = [
    'CarPark',
    'EatingSchedule',
    'UMOrg',
    'AllEvents',
];

const CARD_ROUTES = [
    'ArkEvents',
    'HarborTopicDetail',
    'EventDetail',
    'UMEventDetail',
    'NewsDetail',
    'HarborPendingPosts',
    'Tabbar',
];

describe('Modal 導航處理', () => {
    const originalOS = Platform.OS;
    const originalIsPad = Platform.isPad;

    afterEach(() => {
        Object.defineProperty(Platform, 'OS', {
            value: originalOS,
            configurable: true,
        });
        Object.defineProperty(Platform, 'isPad', {
            value: originalIsPad,
            configurable: true,
        });
        jest.useRealTimers();
    });

    describe('isModalPresentationRoute', () => {
        it('iPhone 上列出的 modal 路由均判斷為 modal', () => {
            setPlatform({ os: 'ios', isPad: false });
            expect(IPHONE_MODAL_ROUTE_NAMES).toEqual(new Set(IPHONE_MODAL_ROUTES));
            IPHONE_MODAL_ROUTES.forEach(name => {
                expect(isModalPresentationRoute({ name })).toBe(true);
            });
        });

        it('iPhone 上 card 路由判斷為非 modal', () => {
            setPlatform({ os: 'ios', isPad: false });
            CARD_ROUTES.forEach(name => {
                expect(isModalPresentationRoute({ name })).toBe(false);
            });
            expect(isModalPresentationRoute(null)).toBe(false);
            expect(isModalPresentationRoute({})).toBe(false);
        });

        it('iPad 上列出的路由判斷為非 modal', () => {
            setPlatform({ os: 'ios', isPad: true });
            IPHONE_MODAL_ROUTES.forEach(name => {
                expect(isModalPresentationRoute({ name })).toBe(false);
            });
        });

        it('Android 上列出的路由判斷為非 modal', () => {
            setPlatform({ os: 'android', isPad: false });
            IPHONE_MODAL_ROUTES.forEach(name => {
                expect(isModalPresentationRoute({ name })).toBe(false);
            });
        });

        it('HarborComposer 僅在 reply 模式判斷為 modal', () => {
            [
                { os: 'ios', isPad: false },
                { os: 'ios', isPad: true },
                { os: 'android', isPad: false },
            ].forEach(platform => {
                setPlatform(platform);
                expect(isModalPresentationRoute({
                    name: 'HarborComposer',
                    params: { mode: 'reply' },
                })).toBe(true);
                expect(isModalPresentationRoute({
                    name: 'HarborComposer',
                    params: { mode: 'newTopic' },
                })).toBe(false);
            });
        });
    });

    describe('getTrailingModalPopCount', () => {
        it('空值、空陣列或單一路由時回傳 0', () => {
            setPlatform({ os: 'ios', isPad: false });
            expect(getTrailingModalPopCount(null)).toBe(0);
            expect(getTrailingModalPopCount({})).toBe(0);
            expect(getTrailingModalPopCount({ routes: [] })).toBe(0);
            expect(getTrailingModalPopCount({
                routes: [{ name: 'AllEvents' }],
            })).toBe(0);
        });

        it('iPhone 上計算頂端連續 modal 數量', () => {
            setPlatform({ os: 'ios', isPad: false });
            expect(getTrailingModalPopCount({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'AllEvents' },
                ],
            })).toBe(1);
            expect(getTrailingModalPopCount({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'ClubDetail' },
                    { name: 'AllEvents' },
                    { name: 'UMOrg' },
                ],
            })).toBe(1);
        });

        it('HarborComposer 的 reply 模式計入 modal 數量', () => {
            setPlatform({ os: 'android', isPad: false });
            expect(getTrailingModalPopCount({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'HarborTopicDetail' },
                    { name: 'HarborComposer', params: { mode: 'reply' } },
                ],
            })).toBe(1);
        });

        it('按 active index 而非 routes 末尾計算', () => {
            setPlatform({ os: 'ios', isPad: false });
            expect(getTrailingModalPopCount({
                index: 1,
                routes: [
                    { name: 'Tabbar' },
                    { name: 'AllEvents' },
                    { name: 'UMOrg' },
                ],
            })).toBe(1);
            expect(getTrailingModalPopCount({
                index: 1,
                routes: [
                    { name: 'Tabbar' },
                    { name: 'HarborTopicDetail' },
                    { name: 'AllEvents' },
                ],
            })).toBe(0);
        });

        it('Modal 上方誤疊 card 時仍會退回並一併彈出', () => {
            setPlatform({ os: 'ios', isPad: false });
            expect(getTrailingModalPopCount({
                index: 2,
                routes: [
                    { name: 'Tabbar' },
                    { name: 'AllEvents' },
                    { name: 'HarborTopicDetail' },
                ],
            })).toBe(2);
            expect(getTrailingModalPopCount({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'AllEvents' },
                    { name: 'HarborTopicDetail' },
                    { name: 'ClubDetail' },
                ],
            })).toBe(3);
        });

        it('永不彈出索引 0 的路由', () => {
            setPlatform({ os: 'ios', isPad: false });
            expect(getTrailingModalPopCount({
                index: 0,
                routes: [
                    { name: 'AllEvents' },
                    { name: 'UMEventDetail' },
                ],
            })).toBe(0);
            expect(getTrailingModalPopCount({
                routes: [
                    { name: 'AllEvents' },
                    { name: 'UMOrg' },
                    { name: 'ClubDetail' },
                ],
            })).toBe(2);
        });
    });

    it('外部連結只關閉當前分頁的回覆彈窗，不彈出其他分頁或主頁', () => {
        setPlatform({ os: 'ios', isPad: false });
        const navigation = {
            getRootState: () => ({
                type: 'stack',
                key: 'root',
                routes: [{
                    name: 'Tabbar',
                    state: {
                        type: 'tab',
                        index: 1,
                        routes: [
                            { name: 'NewsTabbar', state: {
                                type: 'stack', key: 'news',
                                routes: [{ name: 'NewsHome' }, { name: 'AllEvents' }],
                            } },
                            { name: 'ForumTabbar', state: {
                                type: 'stack', key: 'forum',
                                routes: [
                                    { name: 'HarborFeedHome' },
                                    { name: 'HarborTopicDetail' },
                                    { name: 'HarborComposer', params: { mode: 'reply' } },
                                ],
                            } },
                        ],
                    },
                }],
            }),
            dispatch: jest.fn(),
        };
        const callback = jest.fn();
        dismissModalsAndRun(navigation, callback, { delayMs: 0 });
        expect(navigation.dispatch).toHaveBeenCalledTimes(1);
        expect(navigation.dispatch).toHaveBeenCalledWith({ ...StackActions.pop(1), target: 'forum' });
        expect(callback).toHaveBeenCalledTimes(1);
    });

    describe('dismissModalsAndRun 與 navigateAfterDismissingModals', () => {
        const createNavigation = state => ({
            getRootState: jest.fn(() => state),
            dispatch: jest.fn(),
            navigate: jest.fn(),
        });

        it('iPhone 頂端為 modal 時先 pop，計時結束後才 navigate', () => {
            setPlatform({ os: 'ios', isPad: false });
            jest.useFakeTimers();
            const navigation = createNavigation({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'AllEvents' },
                ],
            });
            const params = { topicId: 285, postNumber: 1 };

            const handled = navigateAfterDismissingModals(
                navigation,
                'HarborTopicDetail',
                params,
            );

            expect(handled).toBe(true);
            expect(navigation.dispatch).toHaveBeenCalledTimes(1);
            expect(navigation.dispatch).toHaveBeenCalledWith(
                StackActions.pop(1),
            );
            expect(navigation.navigate).not.toHaveBeenCalled();

            jest.advanceTimersByTime(IOS_MODAL_DISMISS_DELAY_MS);

            expect(navigation.navigate).toHaveBeenCalledTimes(1);
            expect(navigation.navigate).toHaveBeenCalledWith(
                'HarborTopicDetail',
                params,
            );
        });

        it('目標路由本身是 modal 時不 pop，立即 navigate', () => {
            setPlatform({ os: 'ios', isPad: false });
            jest.useFakeTimers();
            const navigation = createNavigation({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'AllEvents' },
                ],
            });

            const handled = navigateAfterDismissingModals(
                navigation,
                'UMOrg',
                { eventId: 'event/1' },
            );

            expect(handled).toBe(false);
            expect(navigation.dispatch).not.toHaveBeenCalled();
            expect(navigation.navigate).toHaveBeenCalledTimes(1);
            expect(navigation.navigate).toHaveBeenCalledWith(
                'UMOrg',
                { eventId: 'event/1' },
            );
            expect(jest.getTimerCount()).toBe(0);
        });

        it('從校園活動詳情 push 話題詳情時不 pop', () => {
            setPlatform({ os: 'ios', isPad: false });
            jest.useFakeTimers();
            const navigation = createNavigation({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'UMEventDetail' },
                ],
            });
            const params = { topicId: 611, fromUmEvent: true };

            const handled = navigateAfterDismissingModals(
                navigation,
                'HarborTopicDetail',
                params,
            );

            expect(handled).toBe(false);
            expect(navigation.dispatch).not.toHaveBeenCalled();
            expect(navigation.navigate).toHaveBeenCalledWith(
                'HarborTopicDetail',
                params,
            );
            expect(jest.getTimerCount()).toBe(0);
        });

        it('從活動列表 modal 開啟校園活動詳情時先 pop 再 push', () => {
            setPlatform({ os: 'ios', isPad: false });
            jest.useFakeTimers();
            const navigation = createNavigation({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'AllEvents' },
                ],
            });
            const params = { eventId: 'event/1' };

            const handled = navigateAfterDismissingModals(
                navigation,
                'UMEventDetail',
                params,
            );

            expect(handled).toBe(true);
            expect(navigation.dispatch).toHaveBeenCalledWith(
                StackActions.pop(1),
            );
            expect(navigation.navigate).not.toHaveBeenCalled();

            jest.advanceTimersByTime(IOS_MODAL_DISMISS_DELAY_MS);

            expect(navigation.navigate).toHaveBeenCalledWith(
                'UMEventDetail',
                params,
            );
        });

        it('popCount 為 0 時不 pop，同步 navigate', () => {
            jest.useFakeTimers();
            const scenarios = [
                {
                    name: 'card 路由',
                    platform: { os: 'ios', isPad: false },
                    state: {
                        routes: [
                            { name: 'Tabbar' },
                            { name: 'HarborTopicDetail' },
                        ],
                    },
                },
                {
                    name: 'iPad',
                    platform: { os: 'ios', isPad: true },
                    state: {
                        routes: [
                            { name: 'Tabbar' },
                            { name: 'UMEventDetail' },
                        ],
                    },
                },
                {
                    name: 'Android',
                    platform: { os: 'android', isPad: false },
                    state: {
                        routes: [
                            { name: 'Tabbar' },
                            { name: 'UMEventDetail' },
                        ],
                    },
                },
            ];

            scenarios.forEach(({ platform, state }) => {
                setPlatform(platform);
                const navigation = createNavigation(state);

                const handled = navigateAfterDismissingModals(
                    navigation,
                    'EventDetail',
                    { eventId: '1' },
                );

                expect(handled).toBe(false);
                expect(navigation.dispatch).not.toHaveBeenCalled();
                expect(navigation.navigate).toHaveBeenCalledTimes(1);
                expect(navigation.navigate).toHaveBeenCalledWith(
                    'EventDetail',
                    { eventId: '1' },
                );
                expect(jest.getTimerCount()).toBe(0);
            });
        });

        it('支援 navigationRef 風格物件並在無 params 時只傳路由名', () => {
            setPlatform({ os: 'ios', isPad: false });
            jest.useFakeTimers();
            const navigation = createNavigation({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'ClubDetail' },
                    { name: 'AllEvents' },
                    { name: 'UMEventDetail' },
                ],
            });

            const handled = navigateAfterDismissingModals(
                navigation,
                'HarborPendingPosts',
            );

            expect(handled).toBe(true);
            expect(navigation.dispatch).toHaveBeenCalledTimes(1);
            expect(navigation.dispatch).toHaveBeenCalledWith(
                StackActions.pop(2),
            );
            expect(navigation.navigate).not.toHaveBeenCalled();

            jest.advanceTimersByTime(IOS_MODAL_DISMISS_DELAY_MS);

            expect(navigation.navigate).toHaveBeenCalledTimes(1);
            expect(navigation.navigate).toHaveBeenCalledWith(
                'HarborPendingPosts',
            );
        });

        it('dismissModalsAndRun 無有效回調時回傳 false，force 可略過目標 modal 判斷', () => {
            setPlatform({ os: 'ios', isPad: false });
            jest.useFakeTimers();
            expect(dismissModalsAndRun(null, null)).toBe(false);

            const navigation = createNavigation({
                routes: [
                    { name: 'Tabbar' },
                    { name: 'AllEvents' },
                ],
            });
            const callback = jest.fn();

            expect(dismissModalsAndRun(navigation, callback, {
                targetRouteName: 'UMOrg',
            })).toBe(false);
            expect(callback).toHaveBeenCalledTimes(1);

            callback.mockClear();
            navigation.dispatch.mockClear();

            expect(dismissModalsAndRun(navigation, callback, {
                targetRouteName: 'UMOrg',
                force: true,
                delayMs: 0,
            })).toBe(true);
            expect(navigation.dispatch).toHaveBeenCalledWith(
                StackActions.pop(1),
            );
            expect(callback).toHaveBeenCalledTimes(1);
        });
    });
});

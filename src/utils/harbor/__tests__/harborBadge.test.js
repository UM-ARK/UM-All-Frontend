let mockStoredBadgeState;

jest.mock('../../storageKits', () => ({
    getLocalStorage: jest.fn(async () => mockStoredBadgeState),
    setLocalStorage: jest.fn(async (_key, value) => {
        mockStoredBadgeState = value;
        return 'ok';
    }),
}));

import {
    acknowledgeHarborForumBadgeState,
    calculateHarborMyTabBadgeTotal,
    calculateHarborUnreadTotal,
    createHarborForumBadgeState,
    formatHarborTabBadge,
    getHarborForumBadgeCount,
    HARBOR_FORUM_BADGE_GUEST_SCOPE,
    loadHarborForumBadgeState,
    markHarborForumTopicRead,
    saveHarborForumBadgeState,
    updateHarborForumBadgeState,
} from '../harborBadge';
import { getLocalStorage, setLocalStorage } from '../../storageKits';

describe('Harbor 論壇 Tab 角標', () => {
    beforeEach(() => {
        mockStoredBadgeState = undefined;
        getLocalStorage.mockClear();
        setLocalStorage.mockClear();
    });

    it('顯示新話題數量並將超過 99 的數量縮寫', () => {
        expect(formatHarborTabBadge(0)).toBeUndefined();
        expect(formatHarborTabBadge(8)).toBe(8);
        expect(formatHarborTabBadge(100)).toBe('99+');
    });

    it('將消息中心與 Chat 未讀合併為我的總角標', () => {
        expect(calculateHarborUnreadTotal(3, 2)).toBe(5);
        expect(calculateHarborUnreadTotal(undefined, 2)).toBe(2);
        expect(calculateHarborUnreadTotal(3, -1)).toBe(3);
    });

    it('我的角標只計入消息未讀與待審核內容', () => {
        expect(calculateHarborMyTabBadgeTotal(3, 2, 4)).toBe(9);
        expect(calculateHarborMyTabBadgeTotal(0, 0, -1)).toBe(0);
    });

    it('首次升級時以目前最新內容建立基準而不顯示歷史角標', () => {
        const state = updateHarborForumBadgeState(
            createHarborForumBadgeState('ark-user'),
            'ark-user',
            {
                latestAt: '2026-07-31T08:00:00Z',
                topicIds: [8],
            },
        );

        expect(state.acknowledgedAt).toBe('2026-07-31T08:00:00.000Z');
        expect(getHarborForumBadgeCount(state, 'ark-user')).toBe(0);
    });

    it('只顯示上次進入論壇後新建立的話題數', () => {
        let state = updateHarborForumBadgeState(
            createHarborForumBadgeState('ark-user'),
            'ark-user',
            {
                latestAt: '2026-07-31T08:00:00Z',
                topicIds: [],
            },
        );
        state = updateHarborForumBadgeState(state, 'ark-user', {
            latestAt: '2026-07-31T09:00:00Z',
            topicIds: [1, 2, 3],
        });

        expect(getHarborForumBadgeCount(state, 'ark-user')).toBe(3);

        state = acknowledgeHarborForumBadgeState(state, [
            {id: 1, createdAt: '2026-07-31T08:30:00Z'},
            {id: 2, lastPostedAt: '2026-07-31T09:00:00Z'},
        ]);

        expect(getHarborForumBadgeCount(state, 'ark-user')).toBe(0);
        expect(state.acknowledgedAt).toBe('2026-07-31T09:00:00.000Z');

        state = updateHarborForumBadgeState(state, 'ark-user', {
            latestAt: '2026-07-31T10:00:00Z',
            topicIds: [4],
        });

        expect(getHarborForumBadgeCount(state, 'ark-user')).toBe(1);
    });

    it('首次從首頁讀帖只扣該帖，重複閱讀和遲到的角標請求不影響其他新帖', () => {
        const state = {
            ...createHarborForumBadgeState('ark-user'),
            acknowledgedAt: '2026-07-31T08:00:00.000Z',
            topicIds: [1, 2],
            loaded: true,
        };
        const read = markHarborForumTopicRead(state, 1);
        expect(getHarborForumBadgeCount(read, 'ark-user')).toBe(1);
        expect(markHarborForumTopicRead(read, 1)).toBe(read);
        const refreshed = updateHarborForumBadgeState(read, 'ark-user', {
            latestAt: '2026-07-31T09:00:00Z',
            topicIds: [1, 2, 3],
        });
        expect(refreshed.topicIds).toEqual([2, 3]);
        expect(refreshed.acknowledgedAt).toBe(state.acknowledgedAt);
    });

    it('先從通知讀帖再收到首次角標結果，保留其餘未看新帖', () => {
        const restored = {
            ...createHarborForumBadgeState('ark-user'),
            acknowledgedAt: '2026-07-31T08:00:00.000Z',
            loaded: true,
        };
        const read = markHarborForumTopicRead(restored, 7);
        expect(updateHarborForumBadgeState(read, 'ark-user', {
            topicIds: [7, 8],
        }).topicIds).toEqual([8]);
    });

    it('切換帳號時不沿用上一個帳號的角標狀態', () => {
        const previousState = updateHarborForumBadgeState(
            createHarborForumBadgeState('ark-user'),
            'ark-user',
            {
                latestAt: '2026-07-31T08:00:00Z',
                topicIds: [],
            },
        );
        const nextState = updateHarborForumBadgeState(
            previousState,
            'new-user',
            {
                latestAt: '2026-07-31T09:00:00Z',
                topicIds: [1, 2],
            },
        );

        expect(getHarborForumBadgeCount(nextState, 'new-user')).toBe(0);
        expect(getHarborForumBadgeCount(nextState, 'ark-user')).toBe(0);
    });

    it('訪客與登入帳號各自保存角標狀態', async () => {
        let guestState = updateHarborForumBadgeState(
            createHarborForumBadgeState(HARBOR_FORUM_BADGE_GUEST_SCOPE),
            HARBOR_FORUM_BADGE_GUEST_SCOPE,
            {
                latestAt: '2026-07-31T08:00:00Z',
                topicIds: [],
            },
        );
        guestState = updateHarborForumBadgeState(
            guestState,
            HARBOR_FORUM_BADGE_GUEST_SCOPE,
            {
                latestAt: '2026-07-31T09:00:00Z',
                topicIds: [1, 2, 3],
            },
        );
        const accountState = updateHarborForumBadgeState(
            createHarborForumBadgeState('ark-user'),
            'ark-user',
            {
                latestAt: '2026-07-31T10:00:00Z',
                topicIds: [],
            },
        );

        await saveHarborForumBadgeState(markHarborForumTopicRead(guestState, 2));
        await saveHarborForumBadgeState(accountState);

        const restoredGuestState = await loadHarborForumBadgeState(
            HARBOR_FORUM_BADGE_GUEST_SCOPE,
        );
        const restoredAccountState = await loadHarborForumBadgeState(
            'ark-user',
        );
        expect(
            getHarborForumBadgeCount(
                restoredGuestState,
                HARBOR_FORUM_BADGE_GUEST_SCOPE,
            ),
        ).toBe(2);
        expect(getHarborForumBadgeCount(restoredAccountState, 'ark-user'))
            .toBe(0);
        expect(updateHarborForumBadgeState(restoredGuestState, HARBOR_FORUM_BADGE_GUEST_SCOPE, {
            topicIds: [1, 2, 3],
        }).topicIds).toEqual([1, 3]);
        expect(updateHarborForumBadgeState(restoredAccountState, 'ark-user', {
            topicIds: [2],
        }).topicIds).toEqual([2]);
    });

    it('APP 重啟後恢復尚未進入論壇的角標', async () => {
        mockStoredBadgeState = {
            version: 3,
            accounts: [
                {
                    username: 'ARK-User',
                    acknowledgedAt: '2026-07-31T08:00:00Z',
                    topicIds: [1, 2, 3],
                },
            ],
        };

        const state = await loadHarborForumBadgeState('ark-user');

        expect(state).toEqual({
            username: 'ark-user',
            acknowledgedAt: '2026-07-31T08:00:00.000Z',
            topicIds: [1, 2, 3],
            readTopicIds: [],
            loaded: true,
        });
        expect(getHarborForumBadgeCount(state, 'ark-user')).toBe(3);
    });

    it.each([1, 2])('由第 %i 版升級時保留確認游標但捨棄舊計數', async version => {
        mockStoredBadgeState = {
            version,
            accounts: [
                {
                    username: 'ARK-User',
                    acknowledgedAt: '2026-07-31T08:00:00Z',
                    latestObservedAt: '2026-07-31T09:00:00Z',
                    badgeCount: 3,
                },
            ],
        };

        const state = await loadHarborForumBadgeState('ark-user');

        expect(state.acknowledgedAt).toBe('2026-07-31T08:00:00.000Z');
        expect(getHarborForumBadgeCount(state, 'ark-user')).toBe(0);
    });

    it('進入論壇後持久保存清零游標', async () => {
        mockStoredBadgeState = {
            version: 3,
            accounts: [
                {
                    username: 'ark-user',
                    acknowledgedAt: '2026-07-31T08:00:00Z',
                    topicIds: [1, 2, 3],
                },
            ],
        };
        const restoredState = await loadHarborForumBadgeState('ark-user');
        const acknowledgedState = acknowledgeHarborForumBadgeState(
            restoredState,
            [{lastPostedAt: '2026-07-31T09:00:00Z'}],
        );

        await saveHarborForumBadgeState(acknowledgedState);
        const reloadedState = await loadHarborForumBadgeState('ark-user');

        expect(reloadedState.acknowledgedAt).toBe(
            '2026-07-31T09:00:00.000Z',
        );
        expect(getHarborForumBadgeCount(reloadedState, 'ark-user')).toBe(0);
    });

    it('Storage 只保留最近三個帳號並覆寫同一帳號', async () => {
        mockStoredBadgeState = {
            version: 2,
            accounts: [
                {username: 'user-b', badgeCount: 2},
                {username: 'user-c', badgeCount: 3},
                {username: 'user-d', badgeCount: 4},
            ],
        };
        const state = {
            ...createHarborForumBadgeState('user-a'),
            acknowledgedAt: '2026-07-31T08:00:00Z',
            topicIds: [5],
            loaded: true,
        };

        await saveHarborForumBadgeState(state);
        await saveHarborForumBadgeState({
            ...state,
            topicIds: [6],
        });

        expect(setLocalStorage).toHaveBeenLastCalledWith(
            'ARK_Harbor_Forum_Badge_State',
            expect.objectContaining({
                version: 3,
                accounts: [
                    expect.objectContaining({
                        username: 'user-a',
                        topicIds: [6],
                    }),
                    expect.objectContaining({username: 'user-b'}),
                    expect.objectContaining({username: 'user-c'}),
                ],
            }),
        );
    });

    it('Storage 在三個登入帳號之外保留訪客狀態', async () => {
        mockStoredBadgeState = {
            version: 2,
            accounts: [
                {username: HARBOR_FORUM_BADGE_GUEST_SCOPE, badgeCount: 1},
                {username: 'user-b', badgeCount: 2},
                {username: 'user-c', badgeCount: 3},
                {username: 'user-d', badgeCount: 4},
            ],
        };
        const state = {
            ...createHarborForumBadgeState('user-a'),
            topicIds: [5],
            loaded: true,
        };

        await saveHarborForumBadgeState(state);

        expect(mockStoredBadgeState.accounts).toEqual([
            expect.objectContaining({username: 'user-a'}),
            expect.objectContaining({
                username: HARBOR_FORUM_BADGE_GUEST_SCOPE,
            }),
            expect.objectContaining({username: 'user-b'}),
            expect.objectContaining({username: 'user-c'}),
        ]);
    });
});

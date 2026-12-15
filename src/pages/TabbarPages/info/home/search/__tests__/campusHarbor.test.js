jest.mock('../../../../../../utils/harbor/harborApi', () => ({
    fetchHarborSearch: jest.fn(),
    trackHarborSearchTopicClick: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../../../../utils/storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorage: jest.fn(),
}));
jest.mock('../../../../../../utils/firebaseAnalytics', () => ({
    logToFirebase: jest.fn(),
}));
jest.mock('../../../../../../navigation/modalNavigation', () => ({
    navigateAfterDismissingModals: jest.fn(),
}));

import {
    fetchHarborSearch,
    trackHarborSearchTopicClick,
} from '../../../../../../utils/harbor/harborApi';
import {logToFirebase} from '../../../../../../utils/firebaseAnalytics';
import {navigateAfterDismissingModals} from '../../../../../../navigation/modalNavigation';
import {openCampusHarbor, searchCampusHarbor} from '../campusHarbor';

const makeItem = (overrides = {}) => ({
    id: 'post-1',
    kind: 'topic',
    topicId: 1,
    postId: 1,
    postNumber: 1,
    title: '話題',
    excerpt: '摘要',
    author: {username: 'ark-user'},
    topic: {replyCount: 5},
    category: {id: 3, name: '討論'},
    ...overrides,
});

describe('campusHarbor 校園搜尋論壇結果', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        trackHarborSearchTopicClick.mockResolvedValue();
    });

    it('關鍵字短於兩個字時不發出請求', async () => {
        await expect(
            searchCampusHarbor({query: ' 課 ', page: 1}),
        ).resolves.toEqual({items: [], hasMore: false});
        expect(fetchHarborSearch).not.toHaveBeenCalled();
    });

    it('頁碼由 1 轉為 Harbor 0 起頁碼，過濾用戶並依 topicId 去重且轉換格式', async () => {
        const signal = new AbortController().signal;
        fetchHarborSearch.mockResolvedValueOnce({
            searchLogId: 9,
            hasMore: true,
            items: [
                makeItem({
                    id: 'topic-1',
                    kind: 'topic',
                    topicId: 42,
                    postId: 100,
                    title: 'Harbor 搜尋',
                }),
                makeItem({
                    id: 'post-1',
                    kind: 'post',
                    topicId: 42,
                    postId: 101,
                    postNumber: 3,
                }),
                {
                    id: 'user-1',
                    kind: 'user',
                    topicId: 99,
                    user: {id: 7, username: 'harbor-user'},
                },
                makeItem({
                    id: 'invalid-topic',
                    kind: 'topic',
                    topicId: 0,
                }),
                makeItem({
                    id: 'topic-2',
                    kind: 'topic',
                    topicId: 43,
                    postId: null,
                    title: '',
                    excerpt: '',
                    author: null,
                    topic: undefined,
                    category: null,
                }),
            ],
        });

        const result = await searchCampusHarbor({
            query: ' Harbor ',
            page: 2,
            signal,
        });

        expect(fetchHarborSearch).toHaveBeenCalledWith({
            query: 'Harbor',
            userQuery: 'Harbor',
            page: 1,
            signal,
        });
        expect(result.hasMore).toBe(true);
        expect(result.items).toEqual([
            {
                id: 'topic-1',
                topicId: 42,
                postId: 100,
                title: 'Harbor 搜尋',
                excerpt: '摘要',
                author: {username: 'ark-user'},
                replyCount: 5,
                category: {id: 3, name: '討論'},
                searchLogId: 9,
            },
            {
                id: 'topic-2',
                topicId: 43,
                postId: null,
                title: '',
                excerpt: '',
                author: null,
                replyCount: 0,
                category: null,
                searchLogId: 9,
            },
        ]);
    });

    it('簡繁補查會合併去重、保留各自 searchLogId 並沿用 hasMore', async () => {
        const signal = new AbortController().signal;
        fetchHarborSearch
            .mockResolvedValueOnce({
                searchLogId: 11,
                hasMore: false,
                items: [
                    makeItem({
                        id: 'original-topic',
                        kind: 'topic',
                        topicId: 1,
                        postId: 1,
                        title: '課程評價',
                    }),
                ],
            })
            .mockResolvedValueOnce({
                searchLogId: 12,
                hasMore: true,
                items: [
                    makeItem({
                        id: 'converted-post',
                        kind: 'post',
                        topicId: 2,
                        postId: 2,
                        postNumber: 2,
                    }),
                    makeItem({
                        id: 'converted-duplicate',
                        kind: 'topic',
                        topicId: 1,
                        postId: 1,
                    }),
                    {
                        id: 'converted-user',
                        kind: 'user',
                        user: {id: 2},
                    },
                ],
            })
            .mockResolvedValueOnce({
                searchLogId: 13,
                hasMore: false,
                items: [],
            });

        const result = await searchCampusHarbor({
            query: '课程評價',
            page: 1,
            signal,
        });

        expect(fetchHarborSearch).toHaveBeenNthCalledWith(2, {
            query: '课程评价',
            userQuery: '',
            page: 0,
            signal,
        });
        expect(fetchHarborSearch).toHaveBeenNthCalledWith(3, {
            query: '課程評價',
            userQuery: '',
            page: 0,
            signal,
        });
        expect(result.hasMore).toBe(true);
        expect(result.items.map(item => item.id)).toEqual([
            'original-topic',
            'converted-post',
        ]);
        expect(result.items.map(item => item.searchLogId)).toEqual([11, 12]);
    });

    it('已有足夠內容時不執行簡繁補查', async () => {
        fetchHarborSearch.mockResolvedValueOnce({
            searchLogId: 21,
            hasMore: false,
            items: Array.from({length: 10}, (_, index) =>
                makeItem({
                    id: `topic-${index}`,
                    topicId: index + 1,
                    postId: index + 1,
                }),
            ),
        });

        const result = await searchCampusHarbor({
            query: '課程評價',
            page: 1,
        });

        expect(fetchHarborSearch).toHaveBeenCalledTimes(1);
        expect(result.items).toHaveLength(10);
    });

    it('補查普通錯誤會略過並繼續，取消錯誤則往上拋出', async () => {
        const genericError = new Error('network');
        fetchHarborSearch
            .mockResolvedValueOnce({
                searchLogId: 31,
                hasMore: false,
                items: [makeItem({id: 'original', topicId: 1, postId: 1})],
            })
            .mockRejectedValueOnce(genericError)
            .mockResolvedValueOnce({
                searchLogId: 32,
                hasMore: false,
                items: [makeItem({id: 'second-alt', topicId: 2, postId: 2})],
            });

        const result = await searchCampusHarbor({
            query: '课程評價',
            page: 1,
        });
        expect(result.items.map(item => item.id)).toEqual([
            'original',
            'second-alt',
        ]);

        jest.clearAllMocks();
        const canceledError = Object.assign(new Error('canceled'), {
            code: 'ERR_CANCELED',
        });
        fetchHarborSearch
            .mockResolvedValueOnce({
                searchLogId: 41,
                hasMore: false,
                items: [],
            })
            .mockRejectedValueOnce(canceledError);

        await expect(
            searchCampusHarbor({query: '课程評價', page: 1}),
        ).rejects.toBe(canceledError);
    });

    it('原始查詢失敗時直接往上拋出', async () => {
        const error = new Error('Harbor 失敗');
        fetchHarborSearch.mockRejectedValueOnce(error);

        await expect(
            searchCampusHarbor({query: 'Harbor', page: 1}),
        ).rejects.toBe(error);
    });

    it('開啟 Harbor 話題詳情並沿用搜尋點擊歸因與埋點', () => {
        const navigation = {navigate: jest.fn()};
        openCampusHarbor(navigation, {
            topicId: 42,
            title: 'Harbor 搜尋',
            searchLogId: 9,
        });

        expect(logToFirebase).toHaveBeenCalledWith(
            'harbor_search_result_click',
            {source: 'campus_search', result_type: 'topic'},
        );
        expect(trackHarborSearchTopicClick).toHaveBeenCalledWith(9, 42);
        expect(navigateAfterDismissingModals).toHaveBeenCalledWith(
            navigation,
            'HarborTopicDetail',
            {
                topicId: 42,
                topicTitle: 'Harbor 搜尋',
            },
        );
    });

    it('無有效 topicId 時不導航也不歸因', () => {
        const navigation = {navigate: jest.fn()};
        openCampusHarbor(navigation, {title: '無話題', searchLogId: 9});

        expect(logToFirebase).not.toHaveBeenCalled();
        expect(trackHarborSearchTopicClick).not.toHaveBeenCalled();
        expect(navigateAfterDismissingModals).not.toHaveBeenCalled();
    });
});

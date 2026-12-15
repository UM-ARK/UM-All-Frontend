jest.mock('../../storageKits', () => ({
    getLocalStorage: jest.fn(),
    setLocalStorage: jest.fn(),
}));

import {
    addHarborSearchHistory,
    buildGroupedHarborSearchItems,
    buildHarborSearchQuery,
    canRunHarborKeywordSearch,
    clearHarborSearchHistory,
    countHarborSearchContentItems,
    filterHarborSearchItems,
    getAlternateHarborSearchQueries,
    getHarborEncyclopediaCategoryId,
    getHarborSearchAfterDate,
    getHarborSearchHistory,
    isHarborEncyclopediaSearchItem,
    mergeHarborSearchItems,
    partitionHarborSearchTopicItems,
    removeHarborSearchHistory,
    sanitizeHarborSearchHistory,
} from '../harborSearch';
import {getLocalStorage, setLocalStorage} from '../../storageKits';

describe('Harbor 搜尋工具', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(Date, 'now').mockReturnValue(100);
    });

    afterEach(() => {
        Date.now.mockRestore();
    });

    it('保留原始 Discourse 語法並附加原生篩選', () => {
        expect(
            buildHarborSearchQuery({
                query: 'intern status:open',
                category: {slug: 'career'},
                tag: {name: 'Part Time'},
                author: '@ark-user',
                after: '2026-06-26',
                order: 'latest',
            }),
        ).toBe(
            'intern status:open category:career tags:"Part Time" @ark-user after:2026-06-26 order:latest',
        );
    });

    it('空關鍵字僅帶作者時組成 @username 查詢', () => {
        expect(
            buildHarborSearchQuery({
                query: '',
                author: 'qq_yyy',
            }),
        ).toBe('@qq_yyy');
    });

    it('按所選時間範圍建立搜尋日期', () => {
        const now = Date.parse('2026-07-26T12:00:00Z');
        expect(getHarborSearchAfterDate('week', now)).toBe('2026-07-19');
        expect(getHarborSearchAfterDate('all', now)).toBe('');
    });

    it('至少輸入兩個字才允許關鍵字搜尋', () => {
        expect(canRunHarborKeywordSearch('課')).toBe(false);
        expect(canRunHarborKeywordSearch('課程')).toBe(true);
        expect(canRunHarborKeywordSearch('ab')).toBe(true);
    });

    it('為繁體或簡體搜尋字產生另一種中文版本', () => {
        expect(getAlternateHarborSearchQueries('課程評價')).toEqual([
            '课程评价',
        ]);
        expect(getAlternateHarborSearchQueries('新帖子测试')).toEqual([
            '新帖子測試',
        ]);
        expect(getAlternateHarborSearchQueries('课程評價')).toEqual([
            '课程评价',
            '課程評價',
        ]);
    });

    it('純英文或數字不執行中文版本補查', () => {
        expect(getAlternateHarborSearchQueries('Harbor')).toEqual([]);
        expect(getAlternateHarborSearchQueries('12345')).toEqual([]);
        expect(getAlternateHarborSearchQueries('Harbor 123')).toEqual([]);
    });

    it('原文結果優先並按貼文或話題 ID 合併去重', () => {
        const originalItems = [
            {id: 'original-post', kind: 'post', postId: 10, topicId: 1},
            {id: 'original-topic', kind: 'topic', topicId: 2},
            {id: 'original-user', kind: 'user', user: {id: 3}},
        ];
        const convertedItems = [
            {id: 'converted-post', kind: 'post', postId: 10, topicId: 1},
            {id: 'converted-topic', kind: 'topic', topicId: 2},
            {id: 'new-topic', kind: 'topic', topicId: 4},
            {id: 'converted-user', kind: 'user', user: {id: 3}},
        ];

        expect(
            mergeHarborSearchItems(originalItems, convertedItems).map(
                item => item.id,
            ),
        ).toEqual([
            'original-post',
            'original-topic',
            'original-user',
            'new-topic',
        ]);
        expect(countHarborSearchContentItems(originalItems)).toBe(2);
    });

    it('清理、排序及忽略大小寫去重最近搜尋', () => {
        expect(
            sanitizeHarborSearchHistory([
                {query: ' Harbor ', searchedAt: 10},
                {query: 'harbor', searchedAt: 20},
                '實習',
                null,
            ]),
        ).toEqual([
            {query: 'harbor', searchedAt: 20},
            {query: '實習', searchedAt: 0},
        ]);
    });

    it('新增、單筆刪除及全部清除最近搜尋', async () => {
        getLocalStorage
            .mockResolvedValueOnce([{query: '舊搜尋', searchedAt: 10}])
            .mockResolvedValueOnce([
                {query: '新搜尋', searchedAt: 100},
                {query: '舊搜尋', searchedAt: 10},
            ]);

        await expect(addHarborSearchHistory(' 新搜尋 ')).resolves.toEqual([
            {query: '新搜尋', searchedAt: 100},
            {query: '舊搜尋', searchedAt: 10},
        ]);
        await expect(removeHarborSearchHistory('新搜尋')).resolves.toEqual([
            {query: '舊搜尋', searchedAt: 10},
        ]);
        await expect(clearHarborSearchHistory()).resolves.toEqual([]);

        expect(setLocalStorage).toHaveBeenNthCalledWith(
            1,
            'ARK_Harbor_Search_History',
            [
                {query: '新搜尋', searchedAt: 100},
                {query: '舊搜尋', searchedAt: 10},
            ],
        );
        expect(setLocalStorage).toHaveBeenNthCalledWith(
            2,
            'ARK_Harbor_Search_History',
            [{query: '舊搜尋', searchedAt: 10}],
        );
        expect(setLocalStorage).toHaveBeenNthCalledWith(
            3,
            'ARK_Harbor_Search_History',
            [],
        );
    });

    it('破損儲存內容會安全返回空陣列', async () => {
        getLocalStorage.mockResolvedValue(new Error('broken'));
        await expect(getHarborSearchHistory()).resolves.toEqual([]);
    });

    it('即時篩選已載入的話題與用戶結果', () => {
        const items = [
            {
                id: '1',
                kind: 'topic',
                title: '可以使用 Event 功能',
                excerpt: '時間表',
                author: {username: 'qq_yyy'},
            },
            {
                id: '2',
                kind: 'topic',
                title: 'APP 開發測試',
                excerpt: '測試回复',
                author: {username: 'other'},
            },
            {
                id: '3',
                kind: 'user',
                user: {username: 'event_bot', name: 'Event Bot'},
            },
        ];

        expect(
            filterHarborSearchItems(items, 'eve').map(item => item.id),
        ).toEqual(['1', '3']);
        expect(filterHarborSearchItems(items, '')).toEqual(items);
    });

    it('百科分頁鎖定百科分類並忽略話題分頁的手動分類', () => {
        expect(
            buildHarborSearchQuery({
                query: '課程',
                category: {slug: 'career'},
                resultTab: 'wiki',
            }),
        ).toBe('課程 #ark-encyclopedia');
        expect(
            buildHarborSearchQuery({
                query: '課程',
                encyclopediaCategory: {slug: 'ark-encyclopedia'},
                resultTab: 'wiki',
            }),
        ).toBe('課程 #ark-encyclopedia');
    });

    it('非百科分頁不受百科鎖定影響', () => {
        expect(
            buildHarborSearchQuery({
                query: '課程',
                category: {slug: 'career'},
                resultTab: 'topics',
            }),
        ).toBe('課程 category:career');
        expect(
            buildHarborSearchQuery({query: '課程', category: {slug: 'career'}}),
        ).toBe('課程 category:career');
    });

    it('從分類列表找出方舟百科分類 ID', () => {
        expect(
            getHarborEncyclopediaCategoryId([
                {id: 9, slug: 'general'},
                {id: 7, slug: 'ark-encyclopedia'},
            ]),
        ).toBe(7);
        expect(
            getHarborEncyclopediaCategoryId([{id: 9, slug: 'general'}]),
        ).toBe(null);
        expect(getHarborEncyclopediaCategoryId(null)).toBe(null);
    });

    it('以 slug、meta 或分類 ID 識別百科搜尋結果', () => {
        const bySlug = {
            id: 'w1',
            kind: 'topic',
            topic: {id: 1, category: {id: 7, slug: 'ark-encyclopedia'}},
        };
        const byCategorySlug = {
            id: 'w2',
            kind: 'post',
            topic: {id: 2, category_slug: 'ark-encyclopedia'},
        };
        const byMeta = {
            id: 'w3',
            kind: 'topic',
            topic: {
                id: 3,
                ark_wiki_meta: {
                    updated_at: '2026-01-01T00:00:00Z',
                    last_editor_username: 'qq_yyy',
                },
            },
        };
        const byIdFallback = {
            id: 'w4',
            kind: 'topic',
            topic: {id: 4, category: {id: 7}},
        };
        const discussion = {
            id: 'd1',
            kind: 'topic',
            topic: {id: 5, category: {id: 9, slug: 'general'}},
        };
        const userItem = {
            id: 'u1',
            kind: 'user',
            user: {id: 3, username: 'qq_yyy'},
        };

        expect(isHarborEncyclopediaSearchItem(bySlug)).toBe(true);
        expect(isHarborEncyclopediaSearchItem(byCategorySlug)).toBe(true);
        expect(isHarborEncyclopediaSearchItem(byMeta)).toBe(true);
        expect(isHarborEncyclopediaSearchItem(byIdFallback, 7)).toBe(true);
        expect(isHarborEncyclopediaSearchItem(byIdFallback, 9)).toBe(false);
        expect(isHarborEncyclopediaSearchItem(byIdFallback)).toBe(false);
        expect(isHarborEncyclopediaSearchItem(discussion, 7)).toBe(false);
        expect(isHarborEncyclopediaSearchItem(userItem, 7)).toBe(false);
    });

    it('將搜尋結果分成百科與討論兩組（略過用戶）', () => {
        const wikiItem = {
            id: 'w1',
            kind: 'topic',
            topic: {id: 1, category: {id: 7, slug: 'ark-encyclopedia'}},
        };
        const discussionItem = {
            id: 'd1',
            kind: 'post',
            topic: {id: 2, category: {id: 9, slug: 'general'}},
        };
        const userItem = {id: 'u1', kind: 'user', user: {id: 3}};

        expect(
            partitionHarborSearchTopicItems(
                [discussionItem, userItem, wikiItem],
                {encyclopediaCategoryId: 7},
            ),
        ).toEqual({
            wikiItems: [wikiItem],
            discussionItems: [discussionItem],
        });
        expect(
            partitionHarborSearchTopicItems([wikiItem], {
                categories: [{id: 7, slug: 'ark-encyclopedia'}],
            }).wikiItems,
        ).toEqual([wikiItem]);
        expect(
            partitionHarborSearchTopicItems(null).discussionItems,
        ).toEqual([]);
    });

    it('話題分頁百科置頂分段，百科分頁只保留百科結果', () => {
        const wikiItem = {
            id: 'w1',
            kind: 'topic',
            topic: {id: 1, category: {id: 7, slug: 'ark-encyclopedia'}},
        };
        const discussionItem = {
            id: 'd1',
            kind: 'post',
            topic: {id: 2, category: {id: 9, slug: 'general'}},
        };

        expect(
            buildGroupedHarborSearchItems([discussionItem, wikiItem], {
                encyclopediaCategoryId: 7,
                resultTab: 'topics',
            }),
        ).toEqual([
            {
                id: 'search-group-wiki',
                kind: 'groupHeader',
                group: 'wiki',
                label: '方舟百科',
                count: 1,
            },
            wikiItem,
            {
                id: 'search-group-discussion',
                kind: 'groupHeader',
                group: 'discussion',
                label: '討論',
                count: 1,
            },
            discussionItem,
        ]);
        // 只有一組有結果時不加分段標題
        expect(
            buildGroupedHarborSearchItems([wikiItem], {
                encyclopediaCategoryId: 7,
                resultTab: 'topics',
            }),
        ).toEqual([wikiItem]);
        expect(
            buildGroupedHarborSearchItems([discussionItem], {
                encyclopediaCategoryId: 7,
                resultTab: 'topics',
            }),
        ).toEqual([discussionItem]);
        // 百科分頁只保留百科結果（不再分段）
        expect(
            buildGroupedHarborSearchItems([discussionItem, wikiItem], {
                encyclopediaCategoryId: 7,
                resultTab: 'wiki',
            }),
        ).toEqual([wikiItem]);
    });
});

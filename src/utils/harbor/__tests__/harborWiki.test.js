import {
    findHarborWikiIndexSection,
    formatHarborWikiTime,
    getHarborWikiContributors,
    getHarborWikiIndexTopicId,
    getHarborWikiLastEditorUsername,
    getHarborWikiSource,
    getHarborWikiUpdatedAt,
    HARBOR_ENCYCLOPEDIA_SLUG,
    isHarborEncyclopediaFirstPost,
    isHarborEncyclopediaTopic,
    normalizeHarborWikiMeta,
} from '../harborWiki';

const WIKI_ORIGINAL =
    'https://wiki.umall.one/index.php?oldid=120';
const WIKI_HISTORY =
    'https://wiki.umall.one/index.php?curid=35&action=history';

describe('getHarborWikiSource', () => {
    it('完整來源物件會保留修訂、連結、日期與授權', () => {
        expect(
            getHarborWikiSource({
                revision_id: 120,
                page_id: 35,
                source: {
                    oldid_url: WIKI_ORIGINAL,
                    history_url: WIKI_HISTORY,
                    first_edit_utc: '2009-03-01T10:00:00Z',
                    updated_utc: '2012-11-05T08:30:00Z',
                    license: 'CC BY-SA 4.0',
                    license_url:
                        'https://creativecommons.org/licenses/by-sa/4.0/',
                },
                legacy: [{name: '舊站編輯', count: 3}],
            }),
        ).toEqual({
            revision: '120',
            original: WIKI_ORIGINAL,
            history: WIKI_HISTORY,
            firstEdit: '2009-03-01',
            updated: '2012-11-05',
            license: 'CC BY-SA 4.0',
            // 非 GNU 授權網址不在白名單內，一律丟棄
            licenseUrl: null,
            hasLegacy: true,
        });
    });

    it('支援 JSON 字串輸入並依 revision_id 推導原文連結', () => {
        expect(
            getHarborWikiSource(
                JSON.stringify({source: {revision_id: '9'}}),
            ),
        ).toEqual({
            revision: '9',
            original: 'https://wiki.umall.one/index.php?oldid=9',
            history: null,
            // 缺日期時與其他欄位一致回傳 null，不再外洩 undefined
            firstEdit: null,
            updated: null,
            license: 'GFDL 1.3+',
            licenseUrl: 'https://www.gnu.org/licenses/fdl-1.3.html',
            hasLegacy: false,
        });
    });

    it('舊站連結只接受 wiki.umall.one 白名單，其餘改用 ID 推導', () => {
        const result = getHarborWikiSource({
            revision_id: 77,
            page_id: 88,
            source: {
                oldid_url: 'https://wiki.umall.one.example.com/index.php?oldid=1',
                history_url: 'http://wiki.umall.one/index.php?curid=1',
            },
        });

        expect(result.original).toBe(
            'https://wiki.umall.one/index.php?oldid=77',
        );
        expect(result.history).toBe(
            'https://wiki.umall.one/index.php?curid=88&action=history',
        );
    });

    it('白名單比對不區分大小寫', () => {
        const result = getHarborWikiSource({
            source: {
                oldid_url: 'https://WIKI.UMALL.ONE/index.php?oldid=5',
            },
        });

        expect(result.original).toBe(
            'https://WIKI.UMALL.ONE/index.php?oldid=5',
        );
    });

    it('source 內層的 revision_id／page_id 可作為後備', () => {
        const result = getHarborWikiSource({
            source: {revision_id: 5, page_id: 6},
        });

        expect(result.revision).toBe('5');
        expect(result.original).toBe(
            'https://wiki.umall.one/index.php?oldid=5',
        );
        expect(result.history).toBe(
            'https://wiki.umall.one/index.php?curid=6&action=history',
        );
    });

    it('非數字 revision_id 不會拼出無效連結', () => {
        const result = getHarborWikiSource({
            revision_id: 'latest',
            source: {history_url: WIKI_HISTORY},
        });

        expect(result.revision).toBeNull();
        expect(result.original).toBeNull();
        expect(result.history).toBe(WIKI_HISTORY);
    });

    it('缺少結構化日期時從 cooked 解析最早公開編輯與本版日期', () => {
        const result = getHarborWikiSource(
            {revision_id: 120},
            '<p>最早公開編輯 <strong>2009-01-02</strong>，' +
                '本版 <time>2016-07-08</time>。</p>',
        );

        expect(result.firstEdit).toBe('2009-01-02');
        expect(result.updated).toBe('2016-07-08');
    });

    it('結構化日期優先於 cooked 內的舊站文字', () => {
        const result = getHarborWikiSource(
            {source: {first_edit_utc: '2001-02-03T00:00:00Z'}},
            '<p>最早公開編輯 2009-01-02 本版 2016-07-08</p>',
        );

        expect(result.firstEdit).toBe('2001-02-03');
        expect(result.updated).toBe('2016-07-08');
    });

    it('cooked 有標題但沒有日期時不會產生來源', () => {
        expect(
            getHarborWikiSource(
                {revision_id: 'latest'},
                '<p>最早公開編輯：待補</p>',
            ),
        ).toBeNull();
    });

    it('cooked 非字串時忽略舊站文字解析', () => {
        expect(
            getHarborWikiSource({revision_id: 'latest'}, null),
        ).toBeNull();
    });

    it('有原文或歷史連結但沒有授權時預設 GFDL 1.3+', () => {
        const result = getHarborWikiSource({source: {oldid_url: WIKI_ORIGINAL}});

        expect(result.license).toBe('GFDL 1.3+');
        expect(result.licenseUrl).toBe(
            'https://www.gnu.org/licenses/fdl-1.3.html',
        );
    });

    it('明確標示 GFDL 1.3+ 時補上官方授權連結', () => {
        const result = getHarborWikiSource({
            source: {revision_id: 3, license: 'GFDL 1.3+'},
        });

        expect(result.license).toBe('GFDL 1.3+');
        expect(result.licenseUrl).toBe(
            'https://www.gnu.org/licenses/fdl-1.3.html',
        );
    });

    it('只保留 GNU 授權網址', () => {
        const result = getHarborWikiSource({
            source: {
                revision_id: 3,
                license: 'GFDL 1.3+',
                license_url: 'https://www.gnu.org/licenses/fdl-1.3.txt',
            },
        });

        expect(result.licenseUrl).toBe(
            'https://www.gnu.org/licenses/fdl-1.3.txt',
        );
    });

    it('其他授權且沒有官方網址時不提供授權連結', () => {
        const result = getHarborWikiSource({
            source: {revision_id: 3, license: 'CC BY-NC 4.0'},
        });

        expect(result.license).toBe('CC BY-NC 4.0');
        expect(result.licenseUrl).toBeNull();
    });

    it('只有日期沒有授權名稱時不補 GNU 授權連結', () => {
        const result = getHarborWikiSource({
            source: {
                first_edit_utc: '2009-03-01T10:00:00Z',
                updated_utc: '2012-11-05T08:30:00Z',
            },
        });

        expect(result.license).toBeNull();
        expect(result.licenseUrl).toBeNull();
    });

    it('legacy 非空陣列才標記為有舊站貢獻', () => {
        expect(
            getHarborWikiSource({revision_id: 3, legacy: []}).hasLegacy,
        ).toBe(false);
        expect(
            getHarborWikiSource({revision_id: 3, legacy: 'x'}).hasLegacy,
        ).toBe(false);
        expect(
            getHarborWikiSource({revision_id: 3, legacy: [{}]}).hasLegacy,
        ).toBe(true);
    });

    it('完全沒有可用欄位時回傳 null', () => {
        expect(getHarborWikiSource(null)).toBeNull();
        expect(getHarborWikiSource(undefined)).toBeNull();
        expect(getHarborWikiSource({})).toBeNull();
        expect(getHarborWikiSource({source: {}})).toBeNull();
        expect(getHarborWikiSource('not-json')).toBeNull();
        expect(getHarborWikiSource('[]')).toBeNull();
        expect(getHarborWikiSource({legacy: [{name: '只有貢獻者'}]})).toBeNull();
    });
});

describe('normalizeHarborWikiMeta', () => {
    it('非物件輸入回傳 null', () => {
        expect(normalizeHarborWikiMeta(null)).toBeNull();
        expect(normalizeHarborWikiMeta(undefined)).toBeNull();
        expect(normalizeHarborWikiMeta('meta')).toBeNull();
        expect(normalizeHarborWikiMeta([])).toBeNull();
    });

    it('空物件沒有可用欄位時回傳 null', () => {
        expect(normalizeHarborWikiMeta({})).toBeNull();
    });

    it('去除前後空白並保留有效值', () => {
        expect(
            normalizeHarborWikiMeta({
                updated_at: ' 2026-01-02T03:04:05Z ',
                last_editor_username: ' ark-user ',
            }),
        ).toEqual({
            updatedAt: '2026-01-02T03:04:05Z',
            lastEditorUsername: 'ark-user',
        });
    });

    it('空白字串視為空值', () => {
        expect(
            normalizeHarborWikiMeta({
                updated_at: '   ',
                last_editor_username: '',
            }),
        ).toBeNull();
    });
});

describe('isHarborEncyclopediaTopic', () => {
    it('匯出固定的百科分類 slug', () => {
        expect(HARBOR_ENCYCLOPEDIA_SLUG).toBe('ark-encyclopedia');
    });

    it('非物件輸入回傳 false', () => {
        expect(isHarborEncyclopediaTopic(null)).toBe(false);
        expect(isHarborEncyclopediaTopic(undefined)).toBe(false);
        expect(isHarborEncyclopediaTopic([])).toBe(false);
    });

    it('category.slug 或 category_slug 命中百科分類', () => {
        expect(
            isHarborEncyclopediaTopic({
                category: {slug: 'ark-encyclopedia'},
            }),
        ).toBe(true);
        expect(
            isHarborEncyclopediaTopic({
                category_slug: 'ark-encyclopedia',
            }),
        ).toBe(true);
    });

    it('其他分類 slug 不會被誤判，即使帶有 wiki meta', () => {
        expect(
            isHarborEncyclopediaTopic({
                category_slug: 'general',
                ark_wiki_meta: {updated_at: '2026-01-02T03:04:05Z'},
            }),
        ).toBe(false);
        expect(
            isHarborEncyclopediaTopic({
                category: {slug: 'site-feedback'},
                arkWikiMeta: {updatedAt: '2026-01-02T03:04:05Z'},
            }),
        ).toBe(false);
    });

    it('缺少 slug 時靠 arkWikiMeta 或 ark_wiki_meta 降級判斷', () => {
        expect(
            isHarborEncyclopediaTopic({
                arkWikiMeta: {updatedAt: '2026-01-02T03:04:05Z'},
            }),
        ).toBe(true);
        expect(
            isHarborEncyclopediaTopic({
                ark_wiki_meta: {last_editor_username: 'ark-user'},
            }),
        ).toBe(true);
    });

    it('缺少 slug 且沒有 wiki meta 時回傳 false', () => {
        expect(isHarborEncyclopediaTopic({title: '普通話題'})).toBe(false);
        expect(
            isHarborEncyclopediaTopic({ark_wiki_meta: null, arkWikiMeta: null}),
        ).toBe(false);
        // 空 meta 物件不應讓普通話題被誤判為百科
        expect(isHarborEncyclopediaTopic({ark_wiki_meta: {}})).toBe(false);
    });
});

describe('isHarborEncyclopediaFirstPost', () => {
    const wikiTopic = {category_slug: HARBOR_ENCYCLOPEDIA_SLUG};

    it('非一樓或非物件一律回傳 false', () => {
        expect(isHarborEncyclopediaFirstPost(null, wikiTopic)).toBe(false);
        expect(
            isHarborEncyclopediaFirstPost({post_number: 2}, wikiTopic),
        ).toBe(false);
        expect(
            isHarborEncyclopediaFirstPost({post_number: '3'}, wikiTopic),
        ).toBe(false);
    });

    it('接受數字或字串的一樓樓層', () => {
        expect(
            isHarborEncyclopediaFirstPost({post_number: 1}, wikiTopic),
        ).toBe(true);
        expect(
            isHarborEncyclopediaFirstPost({post_number: '1'}, wikiTopic),
        ).toBe(true);
    });

    it('未傳入 topic 時改用 post.topic 判斷', () => {
        expect(
            isHarborEncyclopediaFirstPost({
                post_number: 1,
                topic: {category: {slug: HARBOR_ENCYCLOPEDIA_SLUG}},
            }),
        ).toBe(true);
    });

    it('靠 post 的貢獻者或 meta 判斷百科一樓', () => {
        expect(
            isHarborEncyclopediaFirstPost({
                post_number: 1,
                ark_wiki_contributors: {},
            }),
        ).toBe(true);
        expect(
            isHarborEncyclopediaFirstPost({
                post_number: 1,
                ark_wiki_meta: {updated_at: '2026-01-02T03:04:05Z'},
            }),
        ).toBe(true);
    });

    it('所有來源都不符合時回傳 false', () => {
        expect(
            isHarborEncyclopediaFirstPost(
                {
                    post_number: 1,
                    ark_wiki_contributors: null,
                    ark_wiki_meta: null,
                },
                {category_slug: 'general'},
            ),
        ).toBe(false);
    });
});

describe('findHarborWikiIndexSection', () => {
    const directory = [
        {
            type: 'section',
            text: '學生組織',
            items: [
                {topic_id: 101, text: '學生會'},
                {
                    type: 'section',
                    text: '屬會',
                    items: [{href: '/t/club/202', text: '動漫社'}],
                },
            ],
        },
        {
            type: 'section',
            text: '校園生活',
            links: [
                {
                    href: 'https://harbor.umall.one/t/campus/303',
                    text: '校巴',
                },
            ],
        },
    ];

    it('回傳條目所屬分區名稱', () => {
        expect(findHarborWikiIndexSection(directory, 101)).toBe('學生組織');
    });

    it('巢狀分區以 / 串接完整路徑', () => {
        expect(findHarborWikiIndexSection(directory, 202)).toBe(
            '學生組織 / 屬會',
        );
    });

    it('由 href 解析 topic id，並支援 links 分區', () => {
        expect(findHarborWikiIndexSection(directory, '303')).toBe('校園生活');
        // 目錄根層條目不屬於任何分區
        expect(
            findHarborWikiIndexSection([{href: '/t/404', text: '根層條目'}], 404),
        ).toBeNull();
    });

    it('找不到條目或索引無效時回傳 null', () => {
        expect(findHarborWikiIndexSection(directory, 999)).toBeNull();
        expect(findHarborWikiIndexSection(directory, 'abc')).toBeNull();
        expect(findHarborWikiIndexSection(directory, -1)).toBeNull();
        expect(findHarborWikiIndexSection(null, 101)).toBeNull();
        expect(findHarborWikiIndexSection([], 101)).toBeNull();
    });
});

describe('getHarborWikiIndexTopicId', () => {
    it('讀取目錄話題欄位並優先於條目標題反查', () => {
        expect(
            getHarborWikiIndexTopicId({docCategoryIndexTopicId: 11}),
        ).toBe(11);
        expect(
            getHarborWikiIndexTopicId({
                doc_index_topic_id: '12',
                docCategoryIndex: [{topic_id: 99, text: '百科目錄'}],
            }),
        ).toBe(12);
    });

    it('支援 custom_fields 內的舊版欄位', () => {
        expect(
            getHarborWikiIndexTopicId({
                customFields: {doc_category_index_topic: 13},
            }),
        ).toBe(13);
        expect(
            getHarborWikiIndexTopicId({
                custom_fields: {doc_category_index_topic_id: '14'},
            }),
        ).toBe(14);
    });

    it('缺少目錄話題欄位時由「百科目錄」條目解析', () => {
        expect(
            getHarborWikiIndexTopicId({
                docCategoryIndex: [
                    {
                        type: 'section',
                        text: '總覽',
                        items: [
                            {href: '/t/index/21', text: '百科目錄'},
                        ],
                    },
                ],
            }),
        ).toBe(21);
    });

    it('無效輸入回傳 null', () => {
        expect(getHarborWikiIndexTopicId(null)).toBeNull();
        expect(getHarborWikiIndexTopicId({})).toBeNull();
        expect(
            getHarborWikiIndexTopicId({docCategoryIndexTopicId: 0}),
        ).toBeNull();
        expect(
            getHarborWikiIndexTopicId({docCategoryIndexTopicId: 'x'}),
        ).toBeNull();
        expect(
            getHarborWikiIndexTopicId({
                docCategoryIndex: [{text: '其他條目'}],
            }),
        ).toBeNull();
    });
});

describe('getHarborWikiUpdatedAt', () => {
    it('post 的修訂時間優先於 topic', () => {
        expect(
            getHarborWikiUpdatedAt(
                {ark_wiki_meta: {updated_at: 'topic-time'}},
                {ark_wiki_meta: {updated_at: 'post-time'}},
            ),
        ).toBe('post-time');
    });

    it('缺少 post 時退回 topic 的 ark_wiki_meta 或 arkWikiMeta', () => {
        expect(
            getHarborWikiUpdatedAt({
                ark_wiki_meta: {updated_at: 'topic-time'},
            }),
        ).toBe('topic-time');
        expect(
            getHarborWikiUpdatedAt({arkWikiMeta: {updatedAt: 'camel-time'}}),
        ).toBe('camel-time');
    });

    it('缺欄或空物件時回傳 null，不用最後回覆時間代替', () => {
        expect(getHarborWikiUpdatedAt(null, null)).toBeNull();
        expect(
            getHarborWikiUpdatedAt(
                {last_posted_at: '2026-01-02T03:04:05Z'},
                {post_number: 1},
            ),
        ).toBeNull();
    });

    it('post 的空 ark_wiki_meta 不遮蔽 topic 的更新時間', () => {
        expect(
            getHarborWikiUpdatedAt(
                {ark_wiki_meta: {updated_at: 'topic-time'}},
                {ark_wiki_meta: {}},
            ),
        ).toBe('topic-time');
    });
});

describe('getHarborWikiLastEditorUsername', () => {
    it('post 的最後編輯者優先於 topic', () => {
        expect(
            getHarborWikiLastEditorUsername(
                {ark_wiki_meta: {last_editor_username: 'topic-user'}},
                {ark_wiki_meta: {last_editor_username: 'post-user'}},
            ),
        ).toBe('post-user');
    });

    it('缺少 post 時退回 topic 的 meta', () => {
        expect(
            getHarborWikiLastEditorUsername({
                arkWikiMeta: {lastEditorUsername: 'camel-user'},
            }),
        ).toBe('camel-user');
    });

    it('缺欄時回傳 null', () => {
        expect(getHarborWikiLastEditorUsername(null, null)).toBeNull();
        expect(
            getHarborWikiLastEditorUsername(
                {ark_wiki_meta: {last_editor_username: 'topic-user'}},
                {},
            ),
        ).toBe('topic-user');
        expect(
            getHarborWikiLastEditorUsername(
                {ark_wiki_meta: {last_editor_username: '  '}},
                {ark_wiki_meta: {}},
            ),
        ).toBeNull();
    });

    it('post 的空白編輯者不遮蔽 topic 的編輯者', () => {
        expect(
            getHarborWikiLastEditorUsername(
                {ark_wiki_meta: {last_editor_username: 'topic-user'}},
                {ark_wiki_meta: {last_editor_username: '  '}},
            ),
        ).toBe('topic-user');
    });
});

describe('getHarborWikiContributors', () => {
    it('合併本站與舊站貢獻者並保留來源索引', () => {
        expect(
            getHarborWikiContributors({
                harbor: [
                    {
                        name: '本站甲',
                        username: 'harbor-a',
                        count: 4,
                        avatar_template: '/u/a/{size}.png',
                    },
                    {username: 'harbor-b'},
                ],
                legacy: [
                    {name: '舊站甲', count: '2.9'},
                    {name: '匿名匯入', anonymous: true, count: 12},
                ],
            }),
        ).toEqual([
            {
                key: 'harbor-0',
                name: '本站甲',
                username: 'harbor-a',
                anonymous: false,
                avatarTemplate: '/u/a/{size}.png',
                count: 4,
            },
            {
                key: 'harbor-1',
                name: 'harbor-b',
                username: 'harbor-b',
                anonymous: false,
                avatarTemplate: null,
                count: 1,
            },
            {
                key: 'legacy-0',
                name: '舊站甲',
                username: null,
                anonymous: false,
                avatarTemplate: null,
                count: 2,
            },
            {
                key: 'legacy-1',
                name: '匿名匯入',
                username: null,
                anonymous: true,
                avatarTemplate: null,
                count: 12,
            },
        ]);
    });

    it('支援 JSON 字串輸入', () => {
        expect(
            getHarborWikiContributors(
                JSON.stringify({harbor: [{username: 'ark-user'}]}),
            ),
        ).toEqual([
            {
                key: 'harbor-0',
                name: 'ark-user',
                username: 'ark-user',
                anonymous: false,
                avatarTemplate: null,
                count: 1,
            },
        ]);
    });

    it('無效 JSON、空值或缺少陣列時回傳空陣列', () => {
        expect(getHarborWikiContributors(null)).toEqual([]);
        expect(getHarborWikiContributors(undefined)).toEqual([]);
        expect(getHarborWikiContributors('not-json')).toEqual([]);
        expect(getHarborWikiContributors('[]')).toEqual([]);
        expect(getHarborWikiContributors({})).toEqual([]);
        expect(
            getHarborWikiContributors({harbor: 'x', legacy: null}),
        ).toEqual([]);
    });

    it('略過沒有名稱與帳號的項目，但保留原始索引', () => {
        expect(
            getHarborWikiContributors({
                harbor: [{}, null, {username: 'harbor-c'}],
            }),
        ).toEqual([
            {
                key: 'harbor-2',
                name: 'harbor-c',
                username: 'harbor-c',
                anonymous: false,
                avatarTemplate: null,
                count: 1,
            },
        ]);
    });

    it('只有 name 或只有 username 時互相補位', () => {
        const [named, namedByUsername] = getHarborWikiContributors({
            harbor: [{name: '只有名稱'}, {username: 'only-user'}],
        });

        expect(named.name).toBe('只有名稱');
        expect(named.username).toBeNull();
        expect(namedByUsername.name).toBe('only-user');
        expect(namedByUsername.username).toBe('only-user');
    });

    it('anonymous 只接受嚴格 true', () => {
        const [strictTrue, stringTrue] = getHarborWikiContributors({
            legacy: [
                {name: '匿名', anonymous: true},
                {name: '字串', anonymous: 'true'},
            ],
        });

        expect(strictTrue.anonymous).toBe(true);
        expect(stringTrue.anonymous).toBe(false);
    });

    it('無效或不大於零的 count 一律回退為 1', () => {
        const counts = getHarborWikiContributors({
            harbor: [
                {name: '沒有次數'},
                {name: '字串無效', count: 'abc'},
                {name: '零次', count: 0},
                {name: '負數', count: '-3'},
                {name: '小數', count: '2.9'},
            ],
        }).map(person => person.count);

        expect(counts).toEqual([1, 1, 1, 1, 2]);
    });

    it('去除名稱、帳號與頭像模板的前後空白', () => {
        const [person] = getHarborWikiContributors({
            harbor: [
                {
                    name: ' 本站甲 ',
                    username: ' harbor-a ',
                    avatar_template: ' /u/a/{size}.png ',
                },
            ],
        });

        expect(person.name).toBe('本站甲');
        expect(person.username).toBe('harbor-a');
        expect(person.avatarTemplate).toBe('/u/a/{size}.png');
    });
});

describe('formatHarborWikiTime', () => {
    beforeAll(() => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2026-12-13T12:00:00+08:00'));
    });

    afterAll(() => {
        jest.useRealTimers();
    });

    it('空值或無效 ISO 回傳空字串', () => {
        // moment 解析非法日期會輸出 deprecation warning，這裡只驗證回傳值
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

        expect(formatHarborWikiTime()).toBe('');
        expect(formatHarborWikiTime(null)).toBe('');
        expect(formatHarborWikiTime('')).toBe('');
        expect(formatHarborWikiTime('not-a-date')).toBe('');

        warn.mockRestore();
    });

    it('一分鐘內顯示剛剛', () => {
        expect(
            formatHarborWikiTime('2026-12-13T11:59:30+08:00'),
        ).toBe('剛剛');
        expect(
            formatHarborWikiTime('2026-12-13T12:00:00+08:00', 'en'),
        ).toBe('just now');
    });

    it('一小時內顯示分鐘', () => {
        expect(
            formatHarborWikiTime('2026-12-13T11:55:00+08:00'),
        ).toBe('5 分鐘前');
        expect(
            formatHarborWikiTime('2026-12-13T11:55:00+08:00', 'en'),
        ).toBe('5m ago');
        expect(
            formatHarborWikiTime('2026-12-13T11:01:00+08:00'),
        ).toBe('59 分鐘前');
    });

    it('二十四小時內顯示小時，最少一小時', () => {
        expect(
            formatHarborWikiTime('2026-12-13T11:00:00+08:00'),
        ).toBe('1 小時前');
        expect(
            formatHarborWikiTime('2026-12-13T10:30:00+08:00'),
        ).toBe('1 小時前');
        expect(
            formatHarborWikiTime('2026-12-13T09:00:00+08:00', 'en'),
        ).toBe('3h ago');
        expect(
            formatHarborWikiTime('2026-12-12T12:01:00+08:00'),
        ).toBe('23 小時前');
    });

    it('超過二十四小時顯示澳門時區絕對時間', () => {
        expect(
            formatHarborWikiTime('2026-12-12T12:00:00+08:00'),
        ).toBe('2026/12/12 12:00');
        expect(
            formatHarborWikiTime('2026-12-12T12:00:00+08:00', 'en'),
        ).toBe('2026/12/12 12:00');
        expect(
            formatHarborWikiTime('2020-05-06T07:08:00+08:00'),
        ).toBe('2020/05/06 07:08');
    });

    it('UTC 輸入會換算為澳門時間', () => {
        expect(
            formatHarborWikiTime('2020-05-05T23:08:00Z'),
        ).toBe('2020/05/06 07:08');
    });

    it('未來時間顯示絕對時間而非負數分鐘', () => {
        expect(
            formatHarborWikiTime('2026-12-14T12:00:00+08:00'),
        ).toBe('2026/12/14 12:00');
    });

    it('未指定語言時使用中文', () => {
        expect(
            formatHarborWikiTime('2026-12-13T11:59:30+08:00', 'zh-Hant'),
        ).toBe('剛剛');
        expect(
            formatHarborWikiTime('2026-12-13T11:55:00+08:00', 'zh-Hant'),
        ).toBe('5 分鐘前');
    });
});

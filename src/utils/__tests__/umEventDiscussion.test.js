import axios from 'axios';

import {
    discussionAfterTopicLoadError,
    ensureUmEventDiscussion,
    extractArkEventId,
    fetchUmEventMeta,
    isArkEventId,
    parseArkEventExternalId,
    shouldEnsureUmEventDiscussion,
} from '../umEventDiscussion';

jest.mock('axios');
jest.mock('../pathMap', () => ({
    UM_EVENTS_API_BASE: 'https://events.test/api/v2/um-events',
}));

const ARK_ID = '64f1a2b3c4d5e6f7890abcde';
const BASE = 'https://events.test/api/v2/um-events';

describe('umEventDiscussion', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('isArkEventId', () => {
        it('接受 24-hex 活動 ID', () => {
            expect(isArkEventId(ARK_ID)).toBe(true);
        });

        it('拒絕非 ID 輸入', () => {
            expect(isArkEventId('')).toBe(false);
            expect(isArkEventId(null)).toBe(false);
            expect(isArkEventId(undefined)).toBe(false);
            expect(isArkEventId('um:' + ARK_ID)).toBe(false);
            expect(isArkEventId('short')).toBe(false);
        });
    });

    describe('extractArkEventId', () => {
        it('優先採用路由參數', () => {
            expect(
                extractArkEventId(
                    {ark_event_id: ARK_ID, _id: 'um:aaaaaaaaaaaaaaaaaaaaaaaa'},
                    {arkEventId: 'bbbbbbbbbbbbbbbbbbbbbbbb'},
                ),
            ).toBe('bbbbbbbbbbbbbbbbbbbbbbbb');
        });

        it('讀取活動資料的 ark_event_id', () => {
            expect(extractArkEventId({ark_event_id: ARK_ID}, {})).toBe(ARK_ID);
        });

        it('解析 feed 卡片的 um:<24hex> _id', () => {
            expect(extractArkEventId({_id: `um:${ARK_ID}`}, {})).toBe(ARK_ID);
        });

        it('無效輸入回傳 null', () => {
            expect(extractArkEventId({}, {})).toBe(null);
            expect(extractArkEventId(null, null)).toBe(null);
            expect(extractArkEventId({_id: 'club:123'}, {})).toBe(null);
            expect(
                extractArkEventId({ark_event_id: 'not-an-id'}, {}),
            ).toBe(null);
        });
    });

    describe('parseArkEventExternalId', () => {
        it('解析新舊活動話題識別碼', () => {
            expect(parseArkEventExternalId(`ark-event-${ARK_ID}`)).toBe(ARK_ID);
            expect(parseArkEventExternalId(`ark-event:${ARK_ID}`)).toBe(ARK_ID);
        });

        it('不符格式回傳 null', () => {
            expect(parseArkEventExternalId('topic-123')).toBe(null);
            expect(parseArkEventExternalId(`ark-event:short`)).toBe(null);
            expect(parseArkEventExternalId(null)).toBe(null);
            expect(parseArkEventExternalId(123)).toBe(null);
        });
    });

    describe('fetchUmEventMeta', () => {
        it('用活動 ID 讀取詳情', async () => {
            const meta = {id: ARK_ID, discussion: null};
            axios.get.mockResolvedValue({data: meta});

            await expect(fetchUmEventMeta({arkEventId: ARK_ID})).resolves.toBe(meta);
            expect(axios.get).toHaveBeenCalledWith(`${BASE}/${ARK_ID}/`, expect.anything());
        });

        it('無活動 ID 時用 itemId 走 by-item', async () => {
            const meta = {id: ARK_ID, discussion: null};
            axios.get.mockResolvedValue({data: meta});

            await expect(fetchUmEventMeta({itemId: 98765})).resolves.toBe(meta);
            expect(axios.get).toHaveBeenCalledWith(
                `${BASE}/by-item/98765/`,
                expect.anything(),
            );
        });

        it('活動 ID 優先於 itemId', async () => {
            axios.get.mockResolvedValue({data: {id: ARK_ID}});

            await fetchUmEventMeta({arkEventId: ARK_ID, itemId: 1});
            expect(axios.get).toHaveBeenCalledWith(`${BASE}/${ARK_ID}/`, expect.anything());
        });

        it('404 時回傳 null 而非拋錯', async () => {
            axios.get.mockRejectedValue({response: {status: 404}});

            await expect(fetchUmEventMeta({arkEventId: ARK_ID})).resolves.toBe(null);
        });

        it('斷網時回傳 null', async () => {
            axios.get.mockRejectedValue(new Error('Network Error'));

            await expect(fetchUmEventMeta({itemId: 1})).resolves.toBe(null);
        });

        it('無可用 ID 時不發請求', async () => {
            await expect(fetchUmEventMeta({})).resolves.toBe(null);
            expect(axios.get).not.toHaveBeenCalled();
        });
    });

    describe('ensureUmEventDiscussion', () => {
        it('帶 User-Api-Key 建立討論並回傳結果', async () => {
            const payload = {
                id: ARK_ID,
                discussion: {topic_id: 611, path: '/t/topic/611'},
                created: true,
            };
            axios.post.mockResolvedValue({data: payload});

            await expect(
                ensureUmEventDiscussion({arkEventId: ARK_ID, userApiKey: 'key-123'}),
            ).resolves.toBe(payload);
            expect(axios.post).toHaveBeenCalledWith(
                `${BASE}/${ARK_ID}/discussion/`,
                {},
                expect.objectContaining({
                    headers: expect.objectContaining({'User-Api-Key': 'key-123'}),
                }),
            );
        });

        it('缺少登入 key 時拋出登入提示', async () => {
            await expect(
                ensureUmEventDiscussion({arkEventId: ARK_ID, userApiKey: ''}),
            ).rejects.toMatchObject({code: 'HARBOR_SIGN_IN_REQUIRED'});
            expect(axios.post).not.toHaveBeenCalled();
        });

        it('活動 ID 無效時拋錯', async () => {
            await expect(
                ensureUmEventDiscussion({arkEventId: 'bad', userApiKey: 'key'}),
            ).rejects.toMatchObject({code: 'INVALID_ARK_EVENT_ID'});
        });

        it('後端 404 時提示搵唔到活動', async () => {
            axios.post.mockRejectedValue({response: {status: 404, data: {}}});

            await expect(
                ensureUmEventDiscussion({arkEventId: ARK_ID, userApiKey: 'key'}),
            ).rejects.toMatchObject({code: 'EVENT_NOT_FOUND'});
        });

        it('登入失效時提示重新登入', async () => {
            axios.post.mockRejectedValue({response: {status: 401, data: {}}});

            await expect(
                ensureUmEventDiscussion({arkEventId: ARK_ID, userApiKey: 'key'}),
            ).rejects.toMatchObject({code: 'HARBOR_UNAUTHORIZED'});
        });

        it('結果缺少 topic_id 時拋出無效結果', async () => {
            axios.post.mockResolvedValue({data: {id: ARK_ID, discussion: null}});

            await expect(
                ensureUmEventDiscussion({arkEventId: ARK_ID, userApiKey: 'key'}),
            ).rejects.toMatchObject({code: 'INVALID_DISCUSSION_RESULT'});
        });
    });

    describe('shouldEnsureUmEventDiscussion', () => {
        it('已有 topicId 的活動回覆仍要向後端確認話題仍在', () => {
            expect(shouldEnsureUmEventDiscussion({
                arkEventId: ARK_ID,
            })).toBe(true);
        });

        it('編輯或開新話題時不走活動討論重建', () => {
            expect(shouldEnsureUmEventDiscussion({
                isEdit: true,
                arkEventId: ARK_ID,
            })).toBe(false);
            expect(shouldEnsureUmEventDiscussion({
                isNewTopic: true,
                arkEventId: ARK_ID,
            })).toBe(false);
            expect(shouldEnsureUmEventDiscussion({})).toBe(false);
        });
    });

    describe('discussionAfterTopicLoadError', () => {
        it('404 時清掉同一個已刪話題的關聯', () => {
            expect(discussionAfterTopicLoadError(
                {topic_id: 611, path: '/t/611'},
                611,
                404,
            )).toBe(null);
        });

        it('其他錯誤或不同話題維持原關聯', () => {
            const current = {topic_id: 611};
            expect(discussionAfterTopicLoadError(current, 611, 500)).toBe(current);
            expect(discussionAfterTopicLoadError(current, 628, 404)).toBe(current);
        });
    });
});

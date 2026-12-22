import {
    formatHarborChatListTime,
    getHarborChatAccessReason,
    getHarborChatPlainText,
    getHarborChatReadSnapshot,
    getHarborChatStartFailureReason,
    getHarborSessionChatCapability,
    mergeHarborChatMessages,
    normalizeHarborChatMessages,
    normalizeHarborDirectMessageChannels,
} from '../harborChat';

jest.mock('../../pathMap', () => ({
    ARK_HARBOR_AVATAR_TEMPLATE: template =>
        `https://harbor.example.com${template.replace('{size}', '96')}`,
}));

describe('Harbor Chat 資料', () => {
    it('通知直達讀到最新訊息後，列表與總數只扣該對話一次', () => {
        const channels = [
            {id: 9, lastMessageId: 33, unreadCount: 3, mentionCount: 1},
            {id: 10, lastMessageId: 34, unreadCount: 2, mentionCount: 1},
        ];
        const result = getHarborChatReadSnapshot(channels, 9, 33);
        expect(result).toEqual({
            items: [
                {id: 9, lastMessageId: 33, unreadCount: 0, mentionCount: 0},
                {id: 10, lastMessageId: 34, unreadCount: 2, mentionCount: 1},
            ],
            unreadCount: 2,
        });
        expect(getHarborChatReadSnapshot(result.items, 9, 33)).toEqual(result);
    });

    it('通知之後有新訊息、缺少最新編號或未載入列表時，保留未讀並等候伺服器', () => {
        const channel = {id: 9, lastMessageId: 34, unreadCount: 2};
        expect(getHarborChatReadSnapshot([channel], 9, 33)).toBeNull();
        expect(getHarborChatReadSnapshot([{...channel, lastMessageId: null}], 9, 33)).toBeNull();
        expect(getHarborChatReadSnapshot([], 9, 33)).toBeNull();
        expect(channel.unreadCount).toBe(2);
    });

    it('只保留私聊頻道並讀取未讀數', () => {
        const result = normalizeHarborDirectMessageChannels({
            public_channels: [{id: 1, title: '公開頻道'}],
            direct_message_channels: [
                {
                    id: 9,
                    chatable_type: 'DirectMessage',
                    title: 'Reader',
                    chatable: {
                        group: false,
                        users: [
                            {
                                id: 2,
                                username: 'reader',
                                name: 'Reader',
                                avatar_template: '/avatar/{size}.png',
                            },
                        ],
                    },
                    last_message: {
                        id: 33,
                        excerpt: '你好 :slight_smile:',
                        created_at: '2026-08-12T12:00:00Z',
                    },
                },
                {
                    id: 10,
                    chatable_type: 'Category',
                    title: '偽裝公開頻道',
                },
            ],
            tracking: {
                channel_tracking: {
                    9: {unread_count: 3, mention_count: 1},
                },
            },
        });

        expect(result.unreadCount).toBe(3);
        expect(result.items).toEqual([
            expect.objectContaining({
                id: 9,
                title: 'Reader',
                lastMessage: '你好 🙂',
                unreadCount: 3,
                mentionCount: 1,
                avatarUrl: 'https://harbor.example.com/avatar/96.png',
            }),
        ]);
    });

    it('不把空私聊的 NullMessage 當成真實訊息', () => {
        const result = normalizeHarborDirectMessageChannels({
            direct_message_channels: [
                {
                    id: 4,
                    chatable_type: 'DirectMessage',
                    title: 'New Chat',
                    chatable: {group: false, users: []},
                    last_message: {
                        id: null,
                        excerpt: '',
                        created_at: '2026-08-12T12:00:00Z',
                    },
                },
            ],
        });

        expect(result.items[0]).toEqual(
            expect.objectContaining({
                lastMessage: '',
                lastMessageAt: '',
                lastMessageId: null,
            }),
        );
    });

    it('保留 cooked 內的 Emoji 圖片', () => {
        expect(
            getHarborChatPlainText(
                '<p><img src="/images/emoji/twitter/smile.png" ' +
                'title=":smile:" class="emoji" alt=":smile:"></p>',
            ),
        ).toBe('😄');
        expect(
            getHarborChatPlainText(
                '<p>再試一下<img class="emoji" ' +
                'title=":smirking_face:" alt=":smirking_face:"></p>',
            ),
        ).toBe('再試一下😏');
    });

    it('將 Discourse onebox 還原為可點擊的原始連結', () => {
        expect(
            getHarborChatPlainText(
                '<aside class="onebox allowlistedgeneric" ' +
                'data-onebox-src="https://umall.one/app/course/GEGA1003">' +
                '<header><a href="https://umall.one/app/course/GEGA1003">' +
                'ARK ALL</a></header><article><img src="/preview.png">' +
                '<h3>課程 GEGA1003 · ARK ALL</h3>' +
                '<p>在 ARK ALL 查看課程資料、班別與時間。</p>' +
                '</article></aside>',
            ),
        ).toBe('https://umall.one/app/course/GEGA1003');
    });

    it('保留 onebox 前的分享標題', () => {
        expect(
            getHarborChatPlainText(
                '<p>屬會節攤位來啦</p>' +
                '<aside class="onebox" ' +
                'data-onebox-src="https://umall.one/app/event/event-1">' +
                '<a href="https://umall.one/app/event/event-1">ARK ALL</a>' +
                '</aside>',
            ),
        ).toBe(
            '屬會節攤位來啦\n\nhttps://umall.one/app/event/event-1',
        );
    });

    it('從帶文字的 Universal Link 錨點還原原始連結', () => {
        expect(
            getHarborChatPlainText(
                '<p>Zhehshi 職涯港話題 285</p>' +
                '<p><a href="https://umall.one/app/harbor/topic/285/1">' +
                'Zhehshi 職涯港話題 285 · #1 · ARK ALL</a></p>' +
                '<p>後文</p>',
            ),
        ).toBe(
            'Zhehshi 職涯港話題 285\n\n' +
            'https://umall.one/app/harbor/topic/285/1\n\n後文',
        );
    });

    it('正規化訊息分頁並合併去重', () => {
        const first = normalizeHarborChatMessages({
            messages: [
                {
                    id: 2,
                    chat_channel_id: 9,
                    cooked: '<p>第二則</p>',
                    created_at: '2026-08-12T12:02:00Z',
                    user: {username: 'reader'},
                },
            ],
            meta: {can_load_more_past: true},
        });
        const merged = mergeHarborChatMessages(
            [
                {
                    id: 1,
                    createdAt: '2026-08-12T12:01:00Z',
                },
            ],
            first.items,
            first.items,
        );

        expect(first.canLoadMorePast).toBe(true);
        expect(first.items[0]).toEqual(
            expect.objectContaining({content: '第二則', channelId: 9}),
        );
        expect(merged.map(item => item.id)).toEqual([1, 2]);
    });

    it('以微信式精簡時間顯示今日、昨日與日期', () => {
        const now = new Date(2026, 7, 12, 21, 0);
        expect(formatHarborChatListTime(new Date(2026, 7, 12, 20, 5), 'tc', now))
            .toBe('20:05');
        expect(formatHarborChatListTime(new Date(2026, 7, 11, 20, 5), 'tc', now))
            .toBe('昨日 20:05');
        expect(formatHarborChatListTime(new Date(2026, 6, 2, 20, 5), 'tc', now))
            .toBe('7月2日');
        expect(formatHarborChatListTime(new Date(2025, 11, 31, 20, 5), 'tc', now))
            .toBe('2025/12/31');
        expect(formatHarborChatListTime(new Date(2026, 7, 11, 20, 5), 'en', now))
            .toBe('Yesterday 20:05');
    });

    it('從 session 欄位判斷自己是否已開啟 Chat', () => {
        expect(getHarborSessionChatCapability(null)).toEqual({});
        expect(getHarborSessionChatCapability({username: 'ark'})).toEqual({});
        expect(
            getHarborSessionChatCapability({
                can_chat: true,
                has_chat_enabled: true,
                can_direct_message: true,
            }),
        ).toEqual({canChat: true, canDirectMessage: true});
        expect(
            getHarborSessionChatCapability({
                can_chat: true,
            }),
        ).toEqual({canChat: false, chatDisabled: true});
        expect(
            getHarborSessionChatCapability({
                can_chat: true,
                has_chat_enabled: true,
                can_direct_message: false,
            }),
        ).toEqual({canChat: true, canDirectMessage: false});
    });

    it('區分未取得資格與只關閉接收私訊，後者仍能開啟已有對話', () => {
        const unavailable = getHarborSessionChatCapability(
            {username: 'ark'},
            {can_chat: false, user_option: {chat_enabled: true}},
        );
        expect(getHarborChatAccessReason(unavailable)).toBe('eligibility');
        const existingOnly = getHarborSessionChatCapability(
            {can_chat: true, has_chat_enabled: true, can_direct_message: true},
            {user_option: {allow_private_messages: false}},
        );
        expect(getHarborChatAccessReason(existingOnly)).toBeNull();
        expect(getHarborChatStartFailureReason(null, existingOnly)).toBe('privacy');
        expect(getHarborChatAccessReason({canDirectMessage: false})).toBeNull();
    });

    it('開始 Chat 時區分自己還不能用與對方不接受', () => {
        expect(
            getHarborChatStartFailureReason(null, {canChat: false}),
        ).toBe('eligibility');
        expect(
            getHarborChatStartFailureReason(null, {canDirectMessage: false}),
        ).toBe('direct');
        expect(getHarborChatStartFailureReason(null, {canChat: true})).toBe(
            null,
        );
        expect(
            getHarborChatStartFailureReason({
                response: {
                    status: 422,
                    data: {
                        errors: ['對不起，uc624711 目前不接收訊息。'],
                    },
                },
            }),
        ).toBe('peer');
        expect(
            getHarborChatStartFailureReason({
                response: {
                    status: 422,
                    data: {errors: ['抱歉，您無法傳送私訊。']},
                },
            }),
        ).toBe('self');
        expect(
            getHarborChatStartFailureReason({
                response: {
                    status: 403,
                    data: {error_type: 'invalid_access'},
                },
            }),
        ).toBe('self');
        expect(
            getHarborChatStartFailureReason({
                response: {status: 422, data: {}},
            }),
        ).toBe('generic');
        expect(getHarborChatStartFailureReason({message: 'Network Error'})).toBe(
            'generic',
        );
    });
});

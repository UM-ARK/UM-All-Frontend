import {
    getCampusPushNavigationTarget,
    getHarborPushNavigationTarget,
    getNotificationResponseId,
} from '../pushNavigation';

describe('pushNavigation', () => {
    it('只以正數 topic/post ID 建立原生 Harbor 導航', () => {
        expect(
            getHarborPushNavigationTarget({
                source: 'harbor',
                type: 'harbor_topic',
                topicId: 123,
                postNumber: 4,
            }),
        ).toEqual({
            routeName: 'HarborTopicDetail',
            params: {topicId: 123, postNumber: 4},
            kind: 'topic',
        });
    });

    it('Chat 依頻道和訊息編號導航，忽略外部網址', () => {
        expect(
            getHarborPushNavigationTarget({
                source: 'harbor',
                type: 'harbor_chat',
                channelId: 12,
                messageId: 456,
                url: 'https://evil.example',
            }),
        ).toEqual({
            routeName: 'HarborChatChannel',
            params: {channelId: 12, messageId: 456},
            kind: 'chat',
        });
    });

    it('審核通知只採用審核編號，缺少編號時回到收件箱', () => {
        const data = {source: 'harbor', type: 'harbor_review', topicId: 3};
        expect(getHarborPushNavigationTarget({...data, reviewableId: 17}))
            .toMatchObject({routeName: 'HarborReviewDetail', params: {reviewableId: 17}});
        expect(getHarborPushNavigationTarget(data)).toMatchObject({routeName: 'HarborInbox'});
    });

    it('未能識別接收帳號或缺少案件編號時，不會帶入已讀目標', () => {
        const data = {source: 'harbor', type: 'harbor_review'};
        for (const payload of [{...data, reviewableId: 17}, {...data, harborUserId: 23}]) {
            const target = getHarborPushNavigationTarget(payload, {sessionGeneration: 4});
            expect(target.routeName).toBe('HarborInbox');
            expect(target.params).toBeUndefined();
        }
    });

    it('每則校園通知只開啟指定內容', () => {
        const target = (key, body) => getCampusPushNavigationTarget({source: 'activity', type: 'campus_event', key}, body);
        const arkEventId = '6b1fe53c104c6e8aa046a413';
        expect(target('um:' + arkEventId)).toMatchObject({routeName: 'UMEventDetail', params: {arkEventId}});
        expect(target('ark:event-1')).toMatchObject({routeName: 'EventDetail', params: {eventId: 'event-1'}});
        const eventId = 'd7ef47d9-b9c2-4623-8635-3fe6e91af632';
        expect(target('ark:' + eventId)).toMatchObject({routeName: 'EventDetail', params: {eventId}});
        expect(target('harbor:123')).toMatchObject({routeName: 'HarborTopicDetail', params: {topicId: 123}});
        expect(target('um_bulletin:567000', '學生公告標題')).toMatchObject({
            routeName: 'BulletinDetail', params: {bulletin: {
                id: 567000, url: 'https://e-bulletin.um.edu.mo/notice/567000/', titleZh: '學生公告標題',
            }},
        });
        expect(target('um_bulletin:../other')).toBeNull();
        expect(target('harbor:1,harbor:2')).toBeNull();
        expect(target('ark:../other')).toBeNull();
    });

    it('未知 Harbor payload fallback Inbox，其他來源不處理', () => {
        expect(
            getHarborPushNavigationTarget({
                source: 'harbor',
                type: 'unknown',
                url: 'https://evil.example',
            }),
        ).toMatchObject({routeName: 'HarborInbox'});
        expect(
            getHarborPushNavigationTarget({source: 'bus'}),
        ).toBeNull();
    });

    it('response identifier 與 action 組成穩定去重鍵', () => {
        expect(
            getNotificationResponseId({
                actionIdentifier: 'default',
                notification: {request: {identifier: 'request-id'}},
            }),
        ).toBe('request-id:default');
    });
});

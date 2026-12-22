import {fetchHarborNotificationPage, markHarborNotificationRead} from '../harborApi';
import {getHarborPushNavigationTarget} from '../../pushNavigation';
import {
    fetchHarborInboxFirstPage,
    readHarborInboxFirstPage,
    subscribeHarborInboxInvalidation,
} from '../harborInboxQueries';
import {resetHarborQueryCache} from '../harborQueryCache';
import {syncHarborPushRead} from '../harborPushRead';

jest.mock('../harborApi', () => ({
    fetchHarborNotificationPage: jest.fn(),
    markHarborNotificationRead: jest.fn(),
}));

const review = {kind: 'review', reviewableId: 17};
const notification = {id: '83', type: 1010, data: {reviewable_id: 17}, isRead: false};
const session = {
    username: 'reader',
    isCurrent: () => true,
    refreshInboxUnreadCount: jest.fn(),
};

beforeEach(() => {
    jest.resetAllMocks();
    resetHarborQueryCache();
});

it('直達審核只讀取該案件的通知，快速返回也會刷新兩個篩選及總數', async () => {
    const oldPage = async () => ({items: [notification], unreadNotificationCount: 1});
    await fetchHarborInboxFirstPage('reader', 'all', oldPage).request;
    await fetchHarborInboxFirstPage('reader', 'unread', oldPage).request;
    await fetchHarborInboxFirstPage('other', 'all', oldPage).request;
    fetchHarborNotificationPage.mockResolvedValue({items: [
        {...notification, id: '17', data: {reviewable_id: 18}},
        notification,
    ]});
    const reload = jest.fn();
    const unsubscribe = subscribeHarborInboxInvalidation('reader', reload);
    try {
        const target = getHarborPushNavigationTarget({
            source: 'harbor', type: 'harbor_review', harborUserId: '23', reviewableId: '17',
        }, {sessionGeneration: 4});
        expect(target.routeName).toBe('HarborReviewDetail');
        expect(target.params.harborPush).toMatchObject({userId: 23, sessionGeneration: 4});
        await syncHarborPushRead(target.params.harborPush, session);
        expect(markHarborNotificationRead.mock.calls).toEqual([['83']]);
        expect(readHarborInboxFirstPage('reader', 'all')).toBeUndefined();
        expect(readHarborInboxFirstPage('reader', 'unread')).toBeUndefined();
        expect(readHarborInboxFirstPage('other', 'all').unreadNotificationCount).toBe(1);
        expect(reload).toHaveBeenCalledTimes(1);
        expect(session.refreshInboxUnreadCount).toHaveBeenCalledTimes(1);
    } finally {
        unsubscribe();
    }
});

it.each([
    [
        {type: 'harbor_topic', notificationType: 6, topicId: 31, postNumber: 8},
        {type: 6, topicId: 31, postNumber: 8},
        {type: 6, topicId: 31, postNumber: 9},
    ],
    [
        {type: 'harbor_chat', notificationType: 30, channelId: 5, messageId: 12},
        {type: 30, typeName: 'chat_message', data: {chat_channel_id: 5, chat_message_id: 12}},
        {type: 30, typeName: 'chat_message', data: {chat_channel_id: 6, chat_message_id: 12}},
    ],
])('只標記相同類型和完整目標的通知 %j', async (push, match, other) => {
    fetchHarborNotificationPage.mockResolvedValue({items: [
        {...match, id: '91'}, {...other, id: '92'}, {...match, id: '93', type: 1},
    ]});
    const target = getHarborPushNavigationTarget({
        source: 'harbor', harborUserId: 23, ...push,
    }, {sessionGeneration: 4});
    await syncHarborPushRead(target.params.harborPush, session);
    expect(markHarborNotificationRead.mock.calls).toEqual([['91']]);
});

it.each([
    {items: [{...notification, isRead: true}]},
    {items: [notification, {...notification, id: '84'}]},
    {items: [notification], hasMore: true},
    {items: [{...notification, createdAt: '2026-12-22T10:01:00Z'}]},
    {items: [{...notification, id: 'notification-0'}]},
])('無法唯一識別推送時只同步伺服器未讀數 %j', async page => {
    fetchHarborNotificationPage.mockResolvedValue(page);
    await syncHarborPushRead({...review, receivedAt: Date.parse('2026-12-22T10:00:00Z')}, session);
    expect(markHarborNotificationRead).not.toHaveBeenCalled();
    expect(session.refreshInboxUnreadCount).toHaveBeenCalledTimes(1);
});

it('讀取通知期間切換帳號，不能代新帳號標記或更新總數', async () => {
    let current = true;
    fetchHarborNotificationPage.mockResolvedValue({items: [notification]});
    const request = syncHarborPushRead(review, {...session, isCurrent: () => current});
    current = false;
    await request;
    expect(markHarborNotificationRead).not.toHaveBeenCalled();
    expect(session.refreshInboxUnreadCount).not.toHaveBeenCalled();
});

it('單筆已讀失敗仍取回伺服器數量，並向頁面回報失敗', async () => {
    fetchHarborNotificationPage.mockResolvedValue({items: [notification]});
    markHarborNotificationRead.mockRejectedValue(new Error());
    await expect(syncHarborPushRead(review, session)).rejects.toBeInstanceOf(Error);
    expect(session.refreshInboxUnreadCount).toHaveBeenCalledTimes(1);
});

it('已讀前發出的請求較遲完成，也不能蓋過返回收件匣後的新資料', async () => {
    let finishOld;
    const oldPage = new Promise(resolve => { finishOld = resolve; });
    const old = fetchHarborInboxFirstPage('reader', 'all', () => oldPage);
    fetchHarborNotificationPage.mockResolvedValue({items: [notification]});
    await syncHarborPushRead(review, session);
    const fresh = {items: [{...notification, isRead: true}], unreadNotificationCount: 0};
    await fetchHarborInboxFirstPage('reader', 'all', async () => fresh).request;
    finishOld({items: [notification], unreadNotificationCount: 1});
    await old.request;
    expect(readHarborInboxFirstPage('reader', 'all')).toEqual(fresh);
});

import { getActionFromState } from '@react-navigation/native';
import {
    APP_LINKING,
    parseArkAppLink,
    splitArkAppLinkContent,
} from '../appLinks';
import {
    ARK_CLUB_SHARE_URL,
    ARK_COURSE_SHARE_URL,
    ARK_EVENT_SHARE_URL,
    ARK_HARBOR_TOPIC_SHARE_URL,
} from '../pathMap';

jest.mock('expo/virtual/env', () => ({env: {}}));

describe('ARK ALL 深度連結', () => {
    it('冷啟動在選課首頁上開啟課程面板，已開啟時只導航至面板', () => {
        const state = APP_LINKING.getStateFromPath('course/eelc1012?focusSection=003', APP_LINKING.config);
        const params = { courseCode: 'EELC1012', focusSection: '003' };
        expect(state.routes).toEqual([
            { name: 'Tabbar', state: { routes: [{ name: 'CourseTab' }] } },
            expect.objectContaining({ name: 'LocalCourseSheet', params }),
        ]);
        expect(getActionFromState(state, APP_LINKING.config)).toMatchObject({
            type: 'NAVIGATE',
            payload: { name: 'LocalCourseSheet', params },
        });
    });

    it.each([
        ['club/12', 'NewsTabbar', 'NewsHome', 'ClubDetail'],
        ['event/42', 'NewsTabbar', 'NewsHome', 'EventDetail'],
        ['harbor/topic/123/5', 'ForumTabbar', 'HarborFeedHome', 'HarborTopicDetail'],
        ['team/42', 'MyTabbar', 'MyHome', 'TeamScheduleDetail'],
    ])('從 %s 開啟詳情時保留來源分頁首頁', (path, tab, home, detail) => {
        const state = APP_LINKING.getStateFromPath(path, APP_LINKING.config);
        expect(state.routes.map(route => route.name)).toEqual(['Tabbar']);
        const activeTab = state.routes[0].state.routes.at(-1);
        expect(activeTab.name).toBe(tab);
        expect(activeTab.state.routes.map(route => route.name)).toEqual([home, detail]);
    });

    it('建立可分享的 HTTPS 連結', () => {
        expect(ARK_COURSE_SHARE_URL('COMP 1000')).toBe(
            'https://umall.one/app/course/COMP%201000',
        );
        expect(ARK_CLUB_SHARE_URL(12)).toBe(
            'https://umall.one/app/club/12',
        );
        expect(ARK_EVENT_SHARE_URL('event/id')).toBe(
            'https://umall.one/app/event/event%2Fid',
        );
        expect(ARK_HARBOR_TOPIC_SHARE_URL(123, 5)).toBe(
            'https://umall.one/app/harbor/topic/123/5',
        );
    });

    it('解析已註冊的 Universal Link 為 APP 路由', () => {
        expect(parseArkAppLink(
            'https://umall.one/app/course/COMP%201000',
        )).toEqual(expect.objectContaining({
            type: 'course',
            routeName: 'LocalCourseSheet',
            params: {courseCode: 'COMP 1000'},
        }));
        expect(parseArkAppLink(
            'one.umall://app/course/EELC1012?focusSection=003',
        )).toMatchObject({
            routeName: 'LocalCourseSheet',
            params: {courseCode: 'EELC1012', focusSection: '003'},
        });
        expect(parseArkAppLink(
            'https://umall.one/app/club/12',
        )).toEqual(expect.objectContaining({
            type: 'club',
            routeName: 'ClubDetail',
            params: {clubNum: '12'},
        }));
        expect(parseArkAppLink(
            'https://umall.one/app/event/event%2Fid',
        )).toEqual(expect.objectContaining({
            type: 'event',
            routeName: 'EventDetail',
            params: {eventId: 'event/id'},
        }));
        expect(parseArkAppLink(
            'https://umall.one/app/harbor/topic/123/5',
        )).toEqual(expect.objectContaining({
            type: 'harborTopic',
            routeName: 'HarborTopicDetail',
            params: {topicId: 123, postNumber: 5},
        }));
        expect(parseArkAppLink(
            'one.umall://app/team/event%2F1?invite=token',
        )).toEqual(expect.objectContaining({
            type: 'team',
            routeName: 'TeamScheduleDetail',
            params: {eventId: 'event/1', invite: 'token'},
        }));
    });

    it('按原始順序拆分 Universal Link 前後的使用者文字', () => {
        expect(splitArkAppLinkContent(
            'Zhehshi https://umall.one/app/harbor/topic/285/1 後文',
        )).toEqual([
            {type: 'text', content: 'Zhehshi'},
            {
                type: 'appLink',
                appLink: expect.objectContaining({
                    type: 'harborTopic',
                    routeName: 'HarborTopicDetail',
                    params: {topicId: 285, postNumber: 1},
                }),
            },
            {type: 'text', content: '後文'},
        ]);
        expect(splitArkAppLinkContent('普通訊息')).toEqual([
            {type: 'text', content: '普通訊息'},
        ]);
    });

    it('分享面板的「標題換行連結」把標題併入卡片', () => {
        expect(splitArkAppLinkContent(
            '26-27會計學會招新啦!!\nhttps://umall.one/app/event/1',
        )).toEqual([
            {
                type: 'appLink',
                title: '26-27會計學會招新啦!!',
                appLink: expect.objectContaining({type: 'event'}),
            },
        ]);
        expect(splitArkAppLinkContent(
            '第一行\n第二行\nhttps://umall.one/app/event/1',
        )).toEqual([
            {type: 'text', content: '第一行\n第二行'},
            {
                type: 'appLink',
                appLink: expect.objectContaining({type: 'event'}),
            },
        ]);
    });

    it('拒絕未註冊或非 ARK 的連結', () => {
        expect(parseArkAppLink('https://example.com/app/course/COMP1000'))
            .toBeNull();
        expect(parseArkAppLink('https://umall.one/app/unknown/1')).toBeNull();
        expect(parseArkAppLink('普通訊息')).toBeNull();
    });
});

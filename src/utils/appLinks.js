import { getStateFromPath } from '@react-navigation/native';
import { TAB_HOME } from '../navigation/tabRoutes';

// 對外分享的網址由手機及 Web 共用，兩者各自決定頁面層級。
export const APP_LINK_PATHS = {
    LocalCourse: 'course/:courseCode',
    ClubDetail: 'club/:clubNum',
    EventDetail: 'event/:eventId',
    HarborTopicDetail: {
        path: 'harbor/topic/:topicId/:postNumber?',
        parse: {
            topicId: Number,
            postNumber: Number,
        },
    },
    TeamScheduleDetail: {
        path: 'team/:eventId',
        parse: {
            eventId: String,
            invite: String,
        },
    },
};

export const APP_LINKING = {
    prefixes: ['https://umall.one/app', 'one.umall://app'],
    config: {
        initialRouteName: 'Tabbar',
        screens: {
            Tabbar: {
                screens: {
                    NewsTabbar: {
                        initialRouteName: TAB_HOME.NewsTabbar,
                        screens: {
                            NewsHome: '',
                            ClubDetail: APP_LINK_PATHS.ClubDetail,
                            EventDetail: APP_LINK_PATHS.EventDetail,
                        },
                    },
                    ForumTabbar: {
                        initialRouteName: TAB_HOME.ForumTabbar,
                        screens: { HarborTopicDetail: APP_LINK_PATHS.HarborTopicDetail },
                    },
                    MyTabbar: {
                        initialRouteName: TAB_HOME.MyTabbar,
                        screens: { TeamScheduleDetail: APP_LINK_PATHS.TeamScheduleDetail },
                    },
                },
            },
            LocalCourseSheet: {
                path: APP_LINK_PATHS.LocalCourse,
                parse: { courseCode: value => value.trim().toUpperCase() },
            },
        },
    },
    getStateFromPath(path, config) {
        const state = getStateFromPath(path, config);
        const sheet = state?.routes.at(-1);
        if (sheet?.name !== 'LocalCourseSheet') {
            return state;
        }
        // 冷啟動時讓面板下方顯示選課首頁。App 已開啟時只會導航至面板，保留原頁。
        return {
            ...state,
            routes: [
                { name: 'Tabbar', state: { routes: [{ name: 'CourseTab' }] } },
                sheet,
            ],
        };
    },
};

const decodeAppLinkSegment = value => {
    try {
        return decodeURIComponent(value);
    } catch {
        return '';
    }
};

const ARK_APP_LINK_PATTERN =
    /(?:https:\/\/umall\.one\/app\/|one\.umall:\/\/app\/)[^\s]+/g;

export const parseArkAppLink = value => {
    if (typeof value !== 'string' || !value.trim()) {
        return null;
    }

    const link = value.trim();

    let url;
    try {
        url = new URL(link);
    } catch {
        return null;
    }

    let path;
    if (url.protocol === 'https:' && url.hostname === 'umall.one') {
        if (!url.pathname.startsWith('/app/')) {
            return null;
        }
        path = url.pathname.slice('/app/'.length);
    } else if (url.protocol === 'one.umall:' && url.hostname === 'app') {
        path = url.pathname.replace(/^\//, '');
    } else {
        return null;
    }

    const segments = path.split('/').map(decodeAppLinkSegment);
    if (segments.some(segment => !segment)) {
        return null;
    }

    if (segments[0] === 'course' && segments.length === 2) {
        const focusSection = url.searchParams.get('focusSection');
        return {
            type: 'course',
            routeName: 'LocalCourseSheet',
            params: {
                courseCode: segments[1],
                ...(focusSection ? {focusSection} : {}),
            },
            url: link,
        };
    }
    if (segments[0] === 'club' && segments.length === 2) {
        return {
            type: 'club',
            routeName: 'ClubDetail',
            params: {clubNum: segments[1]},
            url: link,
        };
    }
    if (segments[0] === 'event' && segments.length === 2) {
        return {
            type: 'event',
            routeName: 'EventDetail',
            params: {eventId: segments[1]},
            url: link,
        };
    }
    if (segments[0] === 'harbor' && segments[1] === 'topic') {
        const topicId = Number(segments[2]);
        const postNumber = segments[3] == null
            ? null
            : Number(segments[3]);
        if (
            segments.length < 3 ||
            segments.length > 4 ||
            !Number.isInteger(topicId) ||
            topicId <= 0 ||
            (postNumber != null &&
                (!Number.isInteger(postNumber) || postNumber <= 0))
        ) {
            return null;
        }
        return {
            type: 'harborTopic',
            routeName: 'HarborTopicDetail',
            params: {
                topicId,
                ...(postNumber == null ? {} : {postNumber}),
            },
            url: link,
        };
    }
    if (segments[0] === 'team' && segments.length === 2) {
        const invite = url.searchParams.get('invite');
        return {
            type: 'team',
            routeName: 'TeamScheduleDetail',
            params: {
                eventId: segments[1],
                ...(invite ? {invite} : {}),
            },
            url: link,
        };
    }

    return null;
};

export const splitArkAppLinkContent = value => {
    if (typeof value !== 'string' || !value.trim()) {
        return [];
    }

    const parts = [];
    let lastIndex = 0;
    for (const match of value.matchAll(ARK_APP_LINK_PATTERN)) {
        const appLink = parseArkAppLink(match[0]);
        if (!appLink) {
            continue;
        }
        const leading = value.slice(lastIndex, match.index);
        const text = leading.trim();
        // 分享面板送出的格式是「標題\n連結」：單行標題直接併入卡片，不另開文字氣泡
        if (text && !text.includes('\n') && /\n\s*$/.test(leading)) {
            parts.push({type: 'appLink', appLink, title: text});
        } else {
            if (text) {
                parts.push({type: 'text', content: text});
            }
            parts.push({type: 'appLink', appLink});
        }
        lastIndex = match.index + match[0].length;
    }

    const trailingText = value.slice(lastIndex).trim();
    if (trailingText) {
        parts.push({type: 'text', content: trailingText});
    }
    return parts;
};

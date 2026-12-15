jest.mock('@react-native-firebase/analytics', () => ({
    getAnalytics: jest.fn(),
    logEvent: jest.fn(),
}));

import {getAnalytics, logEvent} from '@react-native-firebase/analytics';

import {
    ANALYTICS_CLIENT,
    logScreenViewToFirebase,
    logToFirebase,
} from '../firebaseAnalytics';

describe('Firebase Analytics 封裝', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getAnalytics.mockReturnValue({});
        logEvent.mockReturnValue(undefined);
    });

    it('傳送事件名稱與分析參數', async () => {
        const analytics = {};
        getAnalytics.mockReturnValue(analytics);

        await logToFirebase('team_schedule_create', {
            has_deadline: 1,
        });

        expect(logEvent).toHaveBeenCalledWith(
            analytics,
            'team_schedule_create',
            {has_deadline: 1, client: ANALYTICS_CLIENT},
        );
    });

    it('即使 checkCourse 帶有教授名稱也不送往 Firebase', async () => {
        const analytics = {};
        getAnalytics.mockReturnValue(analytics);

        await logToFirebase('checkCourse', {
            courseCode: 'TEST1000',
            profName: '  TEST PROFESSOR  ',
        });

        expect(logEvent).toHaveBeenCalledWith(
            analytics,
            'checkCourse',
            {
                courseCode: 'TEST1000',
                client: ANALYTICS_CLIENT,
            },
        );
    });

    it.each(['   ', '', null])(
        'checkCourse 的教授名稱無效時不傳送 profName: %p',
        async profName => {
            const analytics = {};
            getAnalytics.mockReturnValue(analytics);

            await logToFirebase('checkCourse', {
                courseCode: 'TEST1000',
                profName,
            });

            expect(logEvent).toHaveBeenCalledWith(
                analytics,
                'checkCourse',
                {courseCode: 'TEST1000', client: ANALYTICS_CLIENT},
            );
        },
    );

    it('Firebase 失敗時不影響主要操作', async () => {
        logEvent.mockImplementation(() => {
            throw new Error('analytics unavailable');
        });

        await expect(
            logToFirebase('team_schedule_create', {}),
        ).resolves.toBeUndefined();
    });

    it('logScreenViewToFirebase 會傳送標準 screen_view 與預設 screen_class', async () => {
        const analytics = {};
        getAnalytics.mockReturnValue(analytics);

        await logScreenViewToFirebase('HarborHome');

        expect(logEvent).toHaveBeenCalledWith(analytics, 'screen_view', {
            screen_name: 'HarborHome',
            screen_class: 'HarborHome',
            client: ANALYTICS_CLIENT,
        });
    });

    it('logScreenViewToFirebase 支援自訂 screen_class 與附加參數', async () => {
        const analytics = {};
        getAnalytics.mockReturnValue(analytics);

        await logScreenViewToFirebase('InfoClub', {
            screen_class: 'InfoTabContainer',
            source: 'subtab',
        });

        expect(logEvent).toHaveBeenCalledWith(analytics, 'screen_view', {
            screen_name: 'InfoClub',
            screen_class: 'InfoTabContainer',
            source: 'subtab',
            client: ANALYTICS_CLIENT,
        });
    });

    it('logScreenViewToFirebase 會去除前後空白並截斷至 100 字元', async () => {
        const analytics = {};
        getAnalytics.mockReturnValue(analytics);
        const longName = `  ${'A'.repeat(120)}  `;
        const longClass = `  ${'B'.repeat(120)}  `;

        await logScreenViewToFirebase(longName, {
            screen_class: longClass,
        });

        expect(logEvent).toHaveBeenCalledWith(analytics, 'screen_view', {
            screen_name: 'A'.repeat(100),
            screen_class: 'B'.repeat(100),
            client: ANALYTICS_CLIENT,
        });
    });

    it.each(['', '   ', null, undefined, 123])(
        'logScreenViewToFirebase 遇到無效頁面名稱時不上報: %p',
        async invalidName => {
            await logScreenViewToFirebase(invalidName);

            expect(logEvent).not.toHaveBeenCalled();
        },
    );

    it('logScreenViewToFirebase 發生錯誤時不拋出例外', async () => {
        logEvent.mockImplementation(() => {
            throw new Error('analytics unavailable');
        });

        await expect(
            logScreenViewToFirebase('HarborHome'),
        ).resolves.toBeUndefined();
    });

    it('直接呼叫 logToFirebase("screen_view") 會自動補齊 screen_class 並標準化', async () => {
        const analytics = {};
        getAnalytics.mockReturnValue(analytics);

        await logToFirebase('screen_view', {
            screen_name: '  Foo  ',
        });

        expect(logEvent).toHaveBeenCalledWith(analytics, 'screen_view', {
            screen_name: 'Foo',
            screen_class: 'Foo',
            client: ANALYTICS_CLIENT,
        });
    });

    it('直接呼叫 logToFirebase("screen_view") 且 screen_name 無效時不上報', async () => {
        await logToFirebase('screen_view', {
            screen_name: '   ',
        });

        expect(logEvent).not.toHaveBeenCalled();
    });

    it('即使呼叫端傳入 client 也會覆寫成目前平台來源', async () => {
        const analytics = {};
        getAnalytics.mockReturnValue(analytics);

        await logToFirebase('funcUse', {funcName: 'moodle', client: 'spoofed'});

        expect(logEvent).toHaveBeenCalledWith(analytics, 'funcUse', {
            funcName: 'moodle',
            client: ANALYTICS_CLIENT,
        });
    });
});

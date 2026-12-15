const mockApp = {name: '[DEFAULT]'};
const mockAnalytics = {app: mockApp};
const mockInitializeApp = jest.fn(() => mockApp);
const mockFirebaseGetApp = jest.fn(() => mockApp);
const mockFirebaseGetApps = jest.fn(() => []);
const mockInitializeAnalytics = jest.fn(() => mockAnalytics);
const mockFirebaseGetAnalytics = jest.fn(() => mockAnalytics);
const mockFirebaseLogEvent = jest.fn();
const mockSetUserProperties = jest.fn();
const mockSetDefaultEventParameters = jest.fn();
const mockFirebaseSetUserId = jest.fn();
const mockFirebaseSetAnalyticsCollectionEnabled = jest.fn();

jest.mock('firebase/app', () => ({
    initializeApp: (...args) => mockInitializeApp(...args),
    getApp: (...args) => mockFirebaseGetApp(...args),
    getApps: (...args) => mockFirebaseGetApps(...args),
}));

jest.mock('firebase/analytics', () => ({
    initializeAnalytics: (...args) => mockInitializeAnalytics(...args),
    getAnalytics: (...args) => mockFirebaseGetAnalytics(...args),
    logEvent: (...args) => mockFirebaseLogEvent(...args),
    setUserProperties: (...args) => mockSetUserProperties(...args),
    setDefaultEventParameters: (...args) =>
        mockSetDefaultEventParameters(...args),
    setUserId: (...args) => mockFirebaseSetUserId(...args),
    setAnalyticsCollectionEnabled: (...args) =>
        mockFirebaseSetAnalyticsCollectionEnabled(...args),
}));

describe('Web Firebase Analytics 替身', () => {
    let analyticsApi;

    beforeEach(() => {
        jest.clearAllMocks();
        mockFirebaseGetApps.mockReturnValue([]);
        global.window = {location: {hostname: 'umall.one'}};
        jest.resetModules();
        analyticsApi = require('../firebase-analytics');
    });

    it('初始化時標記 client=web 並關閉自動 page_view', () => {
        const instance = analyticsApi.getAnalytics();

        expect(instance).toBe(mockAnalytics);
        expect(mockInitializeAnalytics).toHaveBeenCalledWith(mockApp, {
            config: {
                send_page_view: false,
                debug_mode: false,
            },
        });
        expect(mockSetDefaultEventParameters).toHaveBeenCalledWith({
            client: 'web',
        });
        expect(mockSetUserProperties).toHaveBeenCalledWith(mockAnalytics, {
            client: 'web',
        });
    });

    it('自訂事件帶上 client=web', () => {
        analyticsApi.logEvent(null, 'checkCourse', {courseCode: 'CISC1001'});

        expect(mockFirebaseLogEvent).toHaveBeenCalledWith(
            mockAnalytics,
            'checkCourse',
            {courseCode: 'CISC1001', client: 'web'},
            undefined,
        );
    });

    it('screen_view 補齊 firebase_screen 並標記 web 來源', () => {
        analyticsApi.logEvent(null, 'screen_view', {
            screen_name: 'CourseSearch',
            screen_class: 'CourseSearch',
        });

        expect(mockFirebaseLogEvent).toHaveBeenCalledWith(
            mockAnalytics,
            'screen_view',
            {
                screen_name: 'CourseSearch',
                screen_class: 'CourseSearch',
                client: 'web',
                firebase_screen: 'CourseSearch',
                firebase_screen_class: 'CourseSearch',
            },
            undefined,
        );
    });
});

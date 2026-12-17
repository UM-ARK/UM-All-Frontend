import {
    ARK_HARBOR,
    ARK_HARBOR_LOCAL,
    ARK_HARBOR_TOPIC_URL,
    ARK_HARBOR_UPLOAD_URL,
} from '../pathMap';

jest.mock('expo/virtual/env', () => ({env: {}}));

describe('Harbor upload URL', () => {
    it('將 R2 origin 改寫成公開 asset host', () => {
        expect(
            ARK_HARBOR_UPLOAD_URL(
                '//harbor.example.r2.cloudflarestorage.com/original/1X/avatar.jpeg',
            ),
        ).toBe(
            'https://assert.umall.one/original/1X/avatar.jpeg',
        );
    });

    it('保留一般 Harbor upload 路徑', () => {
        expect(
            ARK_HARBOR_UPLOAD_URL('/uploads/default/avatar.png'),
        ).toBe('https://harbor.umall.one/uploads/default/avatar.png');
    });

    it('正式站協定相對網址補 https', () => {
        expect(
            ARK_HARBOR_UPLOAD_URL(
                '//harbor.umall.one/uploads/default/optimized/cover.jpeg',
            ),
        ).toBe(
            'https://harbor.umall.one/uploads/default/optimized/cover.jpeg',
        );
    });
});

describe('本機沙盒 Harbor 環境切換', () => {
    const originalDev = global.__DEV__;

    afterEach(() => {
        jest.resetModules();
        jest.dontMock('expo/virtual/env');
        global.__DEV__ = originalDev;
    });

    // 重新載入 pathMap，讓模組初始化時讀到指定的 __DEV__ 與 EXPO_PUBLIC_HARBOR_ENV。
    function loadPathMap({dev, harborEnv, feedEnv, sandbox, platform = 'ios'}) {
        global.__DEV__ = dev;
        jest.resetModules();
        jest.doMock('expo/virtual/env', () => ({
            env: {
                EXPO_PUBLIC_HARBOR_ENV: harborEnv,
                EXPO_PUBLIC_FEED_ENV: feedEnv,
                EXPO_PUBLIC_CAMPUS_SANDBOX: sandbox,
            },
        }));
        const {Platform} = require('react-native');
        Platform.OS = platform;
        return require('../pathMap');
    }

    it('開發版且設定 local 時改用本機沙盒', () => {
        const pathMap = loadPathMap({dev: true, harborEnv: 'local'});

        expect(pathMap.ARK_HARBOR_LOCAL).toBe(true);
        expect(pathMap.ARK_HARBOR).toBe('http://127.0.0.1:4200');
        expect(pathMap.ARK_HARBOR_LOGIN).toBe(
            'http://127.0.0.1:4200/login',
        );
        expect(pathMap.ARK_HARBOR_TOPIC_URL(42, 3)).toBe(
            'http://127.0.0.1:4200/t/topic/42/3',
        );
        expect(pathMap.ARK_HARBOR_AVATAR('ark-user')).toBe(
            'http://127.0.0.1:4200/user_avatar/localhost/ark-user/96/1.png',
        );
        expect(
            pathMap.ARK_HARBOR_ABSOLUTE_URL(
                '//localhost:4200/uploads/default/optimized/cover.jpeg',
            ),
        ).toBe(
            'http://127.0.0.1:4200/uploads/default/optimized/cover.jpeg',
        );
        expect(
            pathMap.ARK_HARBOR_UPLOAD_URL(
                '//localhost:4200/uploads/default/optimized/cover.jpeg',
            ),
        ).toBe(
            'http://127.0.0.1:4200/uploads/default/optimized/cover.jpeg',
        );
    });

    it('Android 開發版本機沙盒改走模擬器宿主位址', () => {
        const pathMap = loadPathMap({
            dev: true,
            harborEnv: 'local',
            platform: 'android',
        });

        expect(pathMap.ARK_HARBOR).toBe('http://10.0.2.2:4200');
        expect(pathMap.ARK_HARBOR_LOGIN).toBe(
            'http://10.0.2.2:4200/login',
        );
        expect(pathMap.ARK_HARBOR_AVATAR('ark-user')).toBe(
            'http://10.0.2.2:4200/user_avatar/localhost/ark-user/96/1.png',
        );
        expect(
            pathMap.ARK_HARBOR_ABSOLUTE_URL(
                '//localhost:4200/uploads/default/optimized/cover.jpeg',
            ),
        ).toBe(
            'http://10.0.2.2:4200/uploads/default/optimized/cover.jpeg',
        );
        expect(
            pathMap.ARK_HARBOR_UPLOAD_URL(
                '//localhost:4200/uploads/default/optimized/1X/poster.jpeg',
            ),
        ).toBe(
            'http://10.0.2.2:4200/uploads/default/optimized/1X/poster.jpeg',
        );
        // RenderHTML 會先把協定相對網址補成 http://localhost:4200/...
        expect(
            pathMap.ARK_HARBOR_UPLOAD_URL(
                'http://localhost:4200/uploads/default/optimized/1X/poster.jpeg',
            ),
        ).toBe(
            'http://10.0.2.2:4200/uploads/default/optimized/1X/poster.jpeg',
        );
    });

    it('原生開發版使用本機模式時統一走 8019', () => {
        const pathMap = loadPathMap({dev: true, sandbox: '1', harborEnv: 'local'});

        expect(pathMap.BASE_URI).toBe('http://127.0.0.1:8019/api/');
        expect(pathMap.SCHEDULING_BASE_URI).toBe('http://127.0.0.1:8019/api/v2');
        expect(pathMap.UM_BUS_LIVE).toBe('http://127.0.0.1:8019/api/v2/bus/live');
        expect(pathMap.ARK_HARBOR).toBe('http://127.0.0.1:4200');
    });

    it('原有 FEED_ENV=local 在 Android 改用 8019', () => {
        const pathMap = loadPathMap({dev: true, feedEnv: 'local', platform: 'android'});

        expect(pathMap.LOCAL_FEED_URL).toBe('http://10.0.2.2:8019/api/v2/feed/recommended/');
        expect(pathMap.ARK_HARBOR).toBe('http://10.0.2.2:4200');
        expect(pathMap.UM_EVENT_DISCUSSION_ENV_MISMATCH).toBe(false);
    });

    it('開發版未設定 local 時維持正式站', () => {
        const pathMap = loadPathMap({dev: true, harborEnv: undefined});

        expect(pathMap.ARK_HARBOR_LOCAL).toBe(false);
        expect(pathMap.ARK_HARBOR).toBe('https://harbor.umall.one');
    });

    it('開發版設定其他環境值時維持正式站', () => {
        const pathMap = loadPathMap({dev: true, harborEnv: 'production'});

        expect(pathMap.ARK_HARBOR_LOCAL).toBe(false);
        expect(pathMap.ARK_HARBOR).toBe('https://harbor.umall.one');
    });

    it('發行版即使設定 local 仍固定使用正式站', () => {
        const pathMap = loadPathMap({dev: false, harborEnv: 'local', sandbox: '1', feedEnv: 'local'});
        expect(pathMap.BASE_URI).toBe('https://umall.one/api/');
        expect(pathMap.CAMPUS_SANDBOX).toBe(false);

        expect(pathMap.ARK_HARBOR_LOCAL).toBe(false);
        expect(pathMap.ARK_HARBOR).toBe('https://harbor.umall.one');
        expect(pathMap.ARK_HARBOR_TOPIC_URL(42)).toBe(
            'https://harbor.umall.one/t/topic/42',
        );
        expect(pathMap.ARK_HARBOR_AVATAR('ark-user')).toBe(
            'https://harbor.umall.one/user_avatar/harbor.umall.one/ark-user/96/1.png',
        );
    });

    it('載入本機模組不影響原本匯出的正式站常數', () => {
        loadPathMap({dev: true, harborEnv: 'local'});

        expect(ARK_HARBOR_LOCAL).toBe(false);
        expect(ARK_HARBOR).toBe('https://harbor.umall.one');
        expect(ARK_HARBOR_TOPIC_URL(42)).toBe(
            'https://harbor.umall.one/t/topic/42',
        );
    });
});

import {Alert, Linking, Platform} from 'react-native';
import {getUtils} from '@react-native-firebase/app';
import axios from 'axios';

jest.mock('expo/virtual/env', () => ({env: {}}));
import {
    APP_UPDATE_CHECK_THROTTLE_MS,
    APP_UPDATE_COOLDOWN_MS,
    APP_UPDATE_PROMPT_STORAGE_KEY,
    checkGooglePlayServicesAvailable,
    clearAppUpdatePromptState,
    createMockAppUpdateServerInfo,
    fetchAppInfoFromServer,
    getAppUpdateChannels,
    getAppUpdateHint,
    getAppUpdateSectionTitle,
    getAppUpdateSummaryLine,
    getPrimaryAppUpdateUrl,
    isHuaweiLikeDevice,
    loadAppUpdatePromptState,
    markAppUpdateDismissed,
    openAppUpdateUrl,
    parseAppUpdateHighlights,
    parseAppUpdateSections,
    shouldAutoPromptAppUpdate,
    showAppStoreUpdateAlert,
} from '../appUpdateKits';
import {
    APPSTORE_URL,
    BASE_HOST,
    GITHUB_RELEASE_URL,
    PLAYSTORE_URL,
} from '../pathMap';
import {getLocalStorage, removeLocalStorageItems, setLocalStorage} from '../storageKits';
import {versionStringCompare} from '../versionKits';

jest.mock('axios', () => ({get: jest.fn()}));
jest.mock('expo-application', () => ({
    nativeApplicationVersion: '26.8.0',
}));
jest.mock('@react-native-firebase/app', () => ({
    getUtils: jest.fn(),
}));
jest.mock('expo-device', () => ({
    brand: 'google',
    manufacturer: 'Google',
    modelName: 'Pixel 8',
}));
jest.mock('../trigger', () => ({
    trigger: jest.fn(),
}));
jest.mock('../storageKits', () => ({
    getLocalStorage: jest.fn(),
    removeLocalStorageItems: jest.fn(),
    setLocalStorage: jest.fn(),
}));

const originalOS = Platform.OS;

afterEach(() => {
    Platform.OS = originalOS;
    jest.clearAllMocks();
});

it('版本接口相容舊版無 ETag 回應，304 沿用同一版本資料', async () => {
    const content = {app_version: '27.1.0'};
    const data = {message: 'success', content};
    axios.get.mockResolvedValueOnce({data})
        .mockResolvedValueOnce({data, headers: {etag: '"27"'}})
        .mockResolvedValueOnce({status: 304});
    for (let index = 0; index < 3; index += 1) {
        await expect(fetchAppInfoFromServer()).resolves.toEqual({ok: true, content});
    }
    expect(axios.get.mock.calls[1][1].headers).toBeUndefined();
    expect(axios.get.mock.calls[2][1].headers).toEqual({'If-None-Match': '"27"'});
});

describe('isHuaweiLikeDevice', () => {
    it('辨識華為／榮耀／Harmony', () => {
        expect(isHuaweiLikeDevice({brand: 'HUAWEI'})).toBe(true);
        expect(isHuaweiLikeDevice({manufacturer: 'Honor'})).toBe(true);
        expect(isHuaweiLikeDevice({modelName: 'HarmonyOS Next'})).toBe(true);
        expect(isHuaweiLikeDevice({brand: 'samsung'})).toBe(false);
    });
});

describe('checkGooglePlayServicesAvailable', () => {
    it('iOS 略過原生查詢', async () => {
        await expect(checkGooglePlayServicesAvailable({platform: 'ios'})).resolves.toBe(false);
        expect(getUtils).not.toHaveBeenCalled();
    });

    it.each([
        ['Honor', true],
        ['Huawei', false],
        ['Xiaomi', false],
        ['OPPO', false],
        ['vivo', false],
    ])('依原生結果判斷 %s 的 Google 服務可用性為 %s', async (brand, isAvailable) => {
        Platform.OS = 'android';
        const getPlayServicesStatus = jest.fn().mockResolvedValue({isAvailable, status: isAvailable ? 0 : 1});
        getUtils.mockReturnValueOnce({getPlayServicesStatus});

        await expect(checkGooglePlayServicesAvailable({deviceInfo: {brand}})).resolves.toBe(isAvailable);
        expect(getPlayServicesStatus).toHaveBeenCalledTimes(1);
    });

    it.each([['Huawei', false], ['Xiaomi', true]])('原生查詢失敗時按 %s 的品牌退回判斷', async (brand, expected) => {
        getUtils.mockReturnValueOnce({
            getPlayServicesStatus: jest.fn().mockRejectedValue(new Error('Play Services status unavailable')),
        });

        await expect(checkGooglePlayServicesAvailable({platform: 'android', deviceInfo: {brand}})).resolves.toBe(expected);
    });

    it('支援注入查詢，結果無效時按裝置型號退回判斷', async () => {
        await expect(checkGooglePlayServicesAvailable({
            platform: 'android',
            deviceInfo: {modelName: 'HarmonyOS Next'},
            getPlayServicesStatus: () => ({isAvailable: 'false'}),
        })).resolves.toBe(false);
        expect(getUtils).not.toHaveBeenCalled();
    });
});

describe('Google 服務可用性覆寫裝置品牌判斷', () => {
    it.each([
        [true, [PLAYSTORE_URL, BASE_HOST, GITHUB_RELEASE_URL], '若無法開啟 Google Play，請改用官網 APK 下載更新。'],
        [false, [BASE_HOST, GITHUB_RELEASE_URL], '此裝置未支援 Google 服務，請使用官網 APK 或 GitHub 下載，並允許瀏覽器安裝外部應用。'],
    ])('Google 服務可用性為 %s 時使用對應的更新入口及提示', (googlePlayAvailable, urls, hint) => {
        const options = {platform: 'android', huaweiLike: googlePlayAvailable, googlePlayAvailable};

        expect(getPrimaryAppUpdateUrl(options)).toBe(urls[0]);
        expect(getAppUpdateChannels(options).map(channel => channel.url)).toEqual(urls);
        expect(getAppUpdateHint(options)).toBe(hint);
    });
});

describe('getAppUpdateChannels', () => {
    it('iOS 只提供 App Store', () => {
        expect(getAppUpdateChannels({platform: 'ios'})).toEqual([
            expect.objectContaining({url: APPSTORE_URL}),
        ]);
    });

    it('一般 Android 以 Play Store 為先', () => {
        const urls = getAppUpdateChannels({
            platform: 'android',
            huaweiLike: false,
        }).map(item => item.url);
        expect(urls).toEqual([PLAYSTORE_URL, BASE_HOST, GITHUB_RELEASE_URL]);
    });

    it('華為裝置隱藏 Play Store 並以官網為先', () => {
        const urls = getAppUpdateChannels({
            platform: 'android',
            huaweiLike: true,
        }).map(item => item.url);
        expect(urls).toEqual([BASE_HOST, GITHUB_RELEASE_URL]);
    });
});

describe('getPrimaryAppUpdateUrl', () => {
    it('iOS 使用 App Store', () => {
        expect(getPrimaryAppUpdateUrl({platform: 'ios', huaweiLike: true})).toBe(APPSTORE_URL);
    });

    it('從預設平台及裝置判斷一般 Android 的更新入口', () => {
        Platform.OS = 'android';
        expect(getPrimaryAppUpdateUrl()).toBe(PLAYSTORE_URL);
    });

    it('華為類裝置使用官網，並容許明確覆寫判斷', () => {
        const options = {platform: 'android', deviceInfo: {manufacturer: 'Honor'}};
        expect(getPrimaryAppUpdateUrl(options)).toBe(BASE_HOST);
        expect(getPrimaryAppUpdateUrl({...options, huaweiLike: false})).toBe(PLAYSTORE_URL);
        expect(getPrimaryAppUpdateUrl({platform: 'android', huaweiLike: true})).toBe(BASE_HOST);
    });
});

describe('parseAppUpdateHighlights / getAppUpdateSummaryLine', () => {
    const versionInfo = ' \r\n - 校巴更準確 \r\n • 搵課更順手\n · 課表篩選\n * 載入更流暢\n 1. 修正通知\n 2、改善穩定性\n - ';

    it('清理項目符號與空行，預設最多取四條', () => {
        expect(parseAppUpdateHighlights(versionInfo)).toEqual([
            '校巴更準確', '搵課更順手', '課表篩選', '載入更流暢',
        ]);
        expect(parseAppUpdateHighlights(versionInfo, 8).slice(4)).toEqual(['修正通知', '改善穩定性']);
        expect(parseAppUpdateHighlights(versionInfo, 0)).toEqual([]);
        expect(parseAppUpdateHighlights(null)).toEqual([]);
    });

    it('摘要取首條更新重點，沒有內容時顯示預設文案', () => {
        expect(getAppUpdateSummaryLine({version_info: versionInfo})).toBe('校巴更準確');
        expect(getAppUpdateSummaryLine({version_info: ' \n • '})).toBe('更新以取得最新功能與修正');
        expect(getAppUpdateSummaryLine()).toBe('更新以取得最新功能與修正');
    });
});

describe('shouldAutoPromptAppUpdate', () => {
    const serverInfo = {app_version: '26.8.5'};
    const dismissedAt = 1000;
    const promptState = {dismissedVersion: serverInfo.app_version, dismissedAt};

    it('使用五天冷卻與十分鐘回前景檢查節流', () => {
        expect(APP_UPDATE_COOLDOWN_MS).toBe(432000000);
        expect(APP_UPDATE_CHECK_THROTTLE_MS).toBe(600000);
    });

    it('需要伺服器版本，且預設只提示較新的版本', () => {
        expect(shouldAutoPromptAppUpdate({serverInfo: {}, forcePromptable: true})).toBe(false);
        expect(shouldAutoPromptAppUpdate({serverInfo: {app_version: '26.8.0'}})).toBe(false);
        expect(shouldAutoPromptAppUpdate({serverInfo: {app_version: '26.7.0'}})).toBe(false);
        expect(shouldAutoPromptAppUpdate({serverInfo})).toBe(true);
        expect(shouldAutoPromptAppUpdate({serverInfo, promptState: {dismissedAt}})).toBe(true);
    });

    it.each([
        [-1, false],
        [0, true],
        [1, true],
    ])('同版本於冷卻期結束前後 %i 毫秒的提示結果為 %s', (offset, expected) => {
        const now = dismissedAt + APP_UPDATE_COOLDOWN_MS + offset;
        expect(shouldAutoPromptAppUpdate({serverInfo, promptState, now})).toBe(expected);
    });

    it('版本改變或關閉時間無效時立即提示，版本按字串比較', () => {
        expect(shouldAutoPromptAppUpdate({serverInfo: {app_version: '26.9.0'}, promptState, now: dismissedAt})).toBe(true);
        expect(shouldAutoPromptAppUpdate({serverInfo, promptState: {...promptState, dismissedAt: '1000'}})).toBe(true);
        expect(shouldAutoPromptAppUpdate({serverInfo, promptState: {...promptState, dismissedAt: NaN}})).toBe(true);
        expect(shouldAutoPromptAppUpdate({
            serverInfo: {app_version: '27'},
            promptState: {dismissedVersion: 27, dismissedAt},
            now: dismissedAt,
        })).toBe(false);
    });

    it('強制模式略過本地版本比較，仍採用指定冷卻期', () => {
        const options = {
            serverInfo: {app_version: '26.8.0'},
            promptState: {...promptState, dismissedVersion: '26.8.0'},
            cooldownMs: 10,
            forcePromptable: true,
        };
        expect(shouldAutoPromptAppUpdate({...options, now: dismissedAt + 9})).toBe(false);
        expect(shouldAutoPromptAppUpdate({...options, now: dismissedAt + 10})).toBe(true);
    });
});

describe('更新提示狀態儲存', () => {
    const state = {dismissedVersion: '26.8.5', dismissedAt: 1000};

    it.each([state, JSON.stringify(state)])('讀取已解碼物件或 JSON 字串 %p', async stored => {
        getLocalStorage.mockResolvedValueOnce(stored);
        await expect(loadAppUpdatePromptState()).resolves.toEqual(state);
        expect(getLocalStorage).toHaveBeenCalledWith(APP_UPDATE_PROMPT_STORAGE_KEY);
    });

    it.each([undefined, null, '{', '[]', {}, {dismissedVersion: '26.8.5', dismissedAt: NaN}])(
        '沒有狀態或儲存內容無效時回傳 null (%p)',
        async stored => {
            getLocalStorage.mockResolvedValueOnce(stored);
            await expect(loadAppUpdatePromptState()).resolves.toBeNull();
        },
    );

    it('讀取失敗時回傳 null', async () => {
        getLocalStorage.mockRejectedValueOnce(new Error('storage unavailable'));
        await expect(loadAppUpdatePromptState()).resolves.toBeNull();
    });

    it('缺少版本時略過寫入，有版本時以物件儲存並將版本轉成字串', async () => {
        await markAppUpdateDismissed('', 1000);
        expect(setLocalStorage).not.toHaveBeenCalled();
        await markAppUpdateDismissed(27, 1000);
        expect(setLocalStorage).toHaveBeenCalledWith('app_update_prompt_state', {
            dismissedVersion: '27',
            dismissedAt: 1000,
        });
    });

    it('清除更新提示使用的儲存鍵', async () => {
        await clearAppUpdatePromptState();
        expect(removeLocalStorageItems).toHaveBeenCalledWith([APP_UPDATE_PROMPT_STORAGE_KEY]);
    });
});

describe('createMockAppUpdateServerInfo', () => {
    it('預設以本地安裝版本產生更新資料', () => {
        const mock = createMockAppUpdateServerInfo();
        expect(mock.app_version).toBe('26.9.0');
        expect(mock.__isMockUpdate).toBe(true);
        expect(parseAppUpdateHighlights(mock.version_info)).toHaveLength(3);
    });

    it.each(['26.8.5', '101.99.9', '26.8.5-beta', '26.8-beta', '26', 'v26.8.5'])('模擬版本高於 %s', localVersion => {
        const mock = createMockAppUpdateServerInfo(localVersion);
        expect(versionStringCompare(localVersion, mock.app_version)).toBe(-1);
        expect(mock.app_version).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it.each(['', 'beta'])('無法解析版本 %p 時使用預設版本', localVersion => {
        expect(createMockAppUpdateServerInfo(localVersion).app_version).toBe('99.0.0');
    });
});

describe('getAppUpdateHint / title', () => {
    it('iOS 不顯示提示', () => {
        expect(getAppUpdateHint({platform: 'ios'})).toBeNull();
        expect(getAppUpdateSectionTitle({platform: 'ios'})).toBe(
            '前往 App Store 更新',
        );
    });

    it('華為裝置提示改用官網 APK', () => {
        expect(
            getAppUpdateHint({platform: 'android', huaweiLike: true}),
        ).toContain('未支援 Google 服務');
        expect(getAppUpdateSectionTitle({platform: 'android'})).toBe(
            '選擇安裝方式',
        );
    });
});

describe('openAppUpdateUrl', () => {
    beforeEach(() => {
        Linking.openURL = jest.fn(() => Promise.resolve());
        Alert.alert = jest.fn();
    });

    it('商店連結優先使用系統 Intent', async () => {
        await openAppUpdateUrl(PLAYSTORE_URL);
        expect(Linking.openURL).toHaveBeenCalledWith(PLAYSTORE_URL);
        expect(Linking.openURL).toHaveBeenCalledTimes(1);
    });

    it('商店 Intent 失敗時改開官網', async () => {
        Platform.OS = 'android';
        Linking.openURL.mockRejectedValueOnce(new Error('no play store'));
        await openAppUpdateUrl(PLAYSTORE_URL);
        expect(Linking.openURL).toHaveBeenNthCalledWith(1, PLAYSTORE_URL);
        expect(Linking.openURL).toHaveBeenNthCalledWith(2, BASE_HOST);
    });

    it('官網與 GitHub 走系統瀏覽器', async () => {
        await openAppUpdateUrl(BASE_HOST);
        expect(Linking.openURL).toHaveBeenCalledWith(BASE_HOST);
        await openAppUpdateUrl(GITHUB_RELEASE_URL);
        expect(Linking.openURL).toHaveBeenCalledWith(GITHUB_RELEASE_URL);
    });

    it('系統瀏覽器也失敗時提示手動開啟', async () => {
        Platform.OS = 'android';
        Linking.openURL.mockRejectedValue(new Error('no browser'));
        await openAppUpdateUrl(BASE_HOST);
        expect(Alert.alert).toHaveBeenCalledWith(
            '無法開啟連結',
            expect.stringContaining(BASE_HOST),
        );
    });
});

describe('showAppStoreUpdateAlert', () => {
    it.each([
        ['android', PLAYSTORE_URL],
        ['ios', APPSTORE_URL],
    ])('%s 按 Yes 開啟主要更新入口', async (platform, url) => {
        Platform.OS = platform;
        Alert.alert = jest.fn();
        Linking.openURL = jest.fn(() => Promise.resolve());
        showAppStoreUpdateAlert({
            app_version: '26.8.5',
            version_info: 'fix',
        });
        const buttons = Alert.alert.mock.calls[0][2];
        const yes = buttons.find(button => button.text === 'Yes');
        await yes.onPress();
        expect(Linking.openURL).toHaveBeenCalledWith(url);
    });
});

describe('parseAppUpdateSections 與真實分組文案', () => {
    const groupedVersionInfo = [
        '【新功能】',
        '• 論壇課程聯動卡片：瀏覽 ARK Harbor 貼文時自動識別課程',
        '• 澳大活動按日行程檢視：按日期分組顯示',
        '',
        '【體驗優化與修復】',
        '• 修正澳大新聞缺少中文時的標題顯示',
    ].join('\n');

    it('按【分組標題】解析區段並切分冒號前重點詞', () => {
        expect(parseAppUpdateSections(groupedVersionInfo)).toEqual([
            {
                title: '新功能',
                items: [
                    {
                        heading: '論壇課程聯動卡片',
                        body: '瀏覽 ARK Harbor 貼文時自動識別課程',
                        text: '論壇課程聯動卡片：瀏覽 ARK Harbor 貼文時自動識別課程',
                        isBullet: true,
                    },
                    {
                        heading: '澳大活動按日行程檢視',
                        body: '按日期分組顯示',
                        text: '澳大活動按日行程檢視：按日期分組顯示',
                        isBullet: true,
                    },
                ],
            },
            {
                title: '體驗優化與修復',
                items: [
                    {
                        heading: '',
                        body: '修正澳大新聞缺少中文時的標題顯示',
                        text: '修正澳大新聞缺少中文時的標題顯示',
                        isBullet: true,
                    },
                ],
            },
        ]);
    });

    it('解析 Markdown 分組標題並保留純文字段落的冒號', () => {
        const paragraph = '更新提示：現在可以按日期檢視活動。';
        const versionInfo = [
            '## 新功能',
            paragraph,
            '### **體驗優化** ###',
            '- 校巴：到站時間更清晰',
        ].join('\n');

        expect(parseAppUpdateSections(versionInfo)).toEqual([
            {
                title: '新功能',
                items: [{heading: '', body: paragraph, text: paragraph, isBullet: false}],
            },
            {
                title: '體驗優化',
                items: [{heading: '校巴', body: '到站時間更清晰', text: '校巴：到站時間更清晰', isBullet: true}],
            },
        ]);
        expect(parseAppUpdateHighlights(versionInfo)).toEqual([paragraph, '校巴：到站時間更清晰']);
        expect(getAppUpdateSummaryLine({version_info: versionInfo})).toBe(paragraph);
    });

    it('首頁摘要會跳過【分組標題】取第一條真實更新內容', () => {
        expect(getAppUpdateSummaryLine({version_info: groupedVersionInfo})).toBe(
            '論壇課程聯動卡片：瀏覽 ARK Harbor 貼文時自動識別課程',
        );
    });

    it('模擬資料優先沿用伺服器真實 version_info', () => {
        const mock = createMockAppUpdateServerInfo('26.12.3', {version_info: groupedVersionInfo});
        expect(mock.app_version).toBe('26.13.0');
        expect(mock.version_info).toBe(groupedVersionInfo);
        expect(mock.__isMockUpdate).toBe(true);
    });
});

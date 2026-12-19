import { Alert, Linking, Platform } from 'react-native';
import axios from 'axios';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { getUtils } from '@react-native-firebase/app';
import { APPSTORE_URL, BASE_HOST, BASE_URI, GET, GITHUB_RELEASE_URL, PLAYSTORE_URL } from './pathMap';
import { versionStringCompare } from './versionKits';
import { trigger } from './trigger';
import { getLocalStorage, removeLocalStorageItems, setLocalStorage } from './storageKits';

export const APP_UPDATE_COOLDOWN_MS = 5 * 24 * 60 * 60 * 1000;
export const APP_UPDATE_CHECK_THROTTLE_MS = 10 * 60 * 1000;
export const APP_UPDATE_PROMPT_STORAGE_KEY = 'app_update_prompt_state';

const HUAWEI_LIKE_PATTERN = /huawei|honor|harmony/;

function readDeviceField(deviceInfo, key) {
    let fallback = Device.modelName;
    if (key === 'brand') {
        fallback = Device.brand ?? Platform.constants?.Brand;
    } else if (key === 'manufacturer') {
        fallback = Device.manufacturer ?? Platform.constants?.Manufacturer;
    }
    return String(deviceInfo?.[key] ?? fallback ?? '').toLowerCase();
}

/**
 * 裝置上實際安裝的 APP 版本（iOS CFBundleShortVersionString / Android versionName）
 * @returns {string}
 */
export function getLocalAppVersion() {
    return Application.nativeApplicationVersion ?? '';
}

let lastAppInfo;

/**
 * 向伺服器取得 APP 資訊
 * @returns {Promise<{ ok: true, content: object } | { ok: false, reason: 'api' | 'network' }>}
 */
export async function fetchAppInfoFromServer() {
    const URL = BASE_URI + GET.APP_INFO;
    try {
        const cached = lastAppInfo;
        const res = await axios.get(URL, {
            timeout: 8000,
            headers: cached?.etag ? { 'If-None-Match': cached.etag } : undefined,
            validateStatus: status => status === 200 || status === 304,
        });
        if (res.status === 304 && cached?.etag) {
            return { ok: true, content: cached.content };
        }
        const json = res.data;
        if (json?.message === 'success' && json.content) {
            lastAppInfo = { content: json.content, etag: res.headers?.etag };
            return { ok: true, content: json.content };
        }
        return { ok: false, reason: 'api' };
    } catch {
        return { ok: false, reason: 'network' };
    }
}

/**
 * 本地安裝版是否早於伺服器宣告的 app_version
 */
export function isLocalAppOlderThanServer(serverInfo) {
    if (!serverInfo?.app_version) {
        return false;
    }
    const localVersion = getLocalAppVersion();
    if (!localVersion) {
        return false;
    }
    return versionStringCompare(localVersion, serverInfo.app_version) === -1;
}

const SECTION_HEADER_PATTERN = /^【([^】]+)】$/;
const MARKDOWN_SECTION_HEADER_PATTERN = /^#{1,4}\s+(.+?)\s*#*$/;
const BULLET_PREFIX_PATTERN = /^(?:(?:[-•·*]|\d+(?:\.(?!\d)|、))\s*)+/;
const DEFAULT_MOCK_VERSION_INFO = [
    '【新功能】',
    '• 校巴實時到站預估：候車時間與路線節點顯示更清晰',
    '• 搵課與課表模擬升級：篩選條件與排課體驗更順手',
    '',
    '【體驗優化與修復】',
    '• 優化背景切換回前景的載入流暢度與整體穩定性',
].join('\n');

function splitHighlightHeading(line) {
    const match = line.match(/^([^：:]{1,18})([：:])\s*(.+)$/);
    if (!match) {
        return { heading: '', body: line };
    }
    return {
        heading: match[1].trim(),
        body: match[3].trim(),
    };
}

/**
 * 解析 version_info 的分組標題、條列項目與純文字段落
 * @param {string} versionInfo
 * @returns {Array<{ title: string, items: Array<{ heading: string, body: string, text: string, isBullet: boolean }> }>}
 */
export function parseAppUpdateSections(versionInfo) {
    if (typeof versionInfo !== 'string') {
        return [];
    }
    const sections = [];
    let currentSection = null;

    for (const rawLine of versionInfo.split(/\r\n|\r|\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed) {
            continue;
        }
        const headerMatch = trimmed.match(SECTION_HEADER_PATTERN) ?? trimmed.match(MARKDOWN_SECTION_HEADER_PATTERN);
        if (headerMatch) {
            currentSection = { title: headerMatch[1].trim().replace(/^\*\*(.+)\*\*$/, '$1').trim(), items: [] };
            sections.push(currentSection);
            continue;
        }
        const isBullet = BULLET_PREFIX_PATTERN.test(trimmed);
        const cleaned = isBullet ? trimmed.replace(BULLET_PREFIX_PATTERN, '').trim() : trimmed;
        if (!cleaned) {
            continue;
        }
        if (!currentSection) {
            currentSection = { title: '', items: [] };
            sections.push(currentSection);
        }
        const { heading, body } = isBullet ? splitHighlightHeading(cleaned) : { heading: '', body: cleaned };
        currentSection.items.push({ heading, body, text: cleaned, isBullet });
    }

    return sections.filter(section => section.items.length > 0);
}

export function parseAppUpdateHighlights(versionInfo, maxItems = 4) {
    const limit = Math.max(0, maxItems);
    if (limit === 0) {
        return [];
    }
    return parseAppUpdateSections(versionInfo)
        .flatMap(section => section.items.map(item => item.text))
        .slice(0, limit);
}

export function getAppUpdateSummaryLine(serverInfo) {
    return parseAppUpdateHighlights(serverInfo?.version_info, 1)[0] ?? '更新以取得最新功能與修正';
}

export function shouldAutoPromptAppUpdate({
    serverInfo,
    promptState,
    now = Date.now(),
    cooldownMs = APP_UPDATE_COOLDOWN_MS,
    forcePromptable = false,
}) {
    if (!serverInfo?.app_version || (!forcePromptable && !isLocalAppOlderThanServer(serverInfo))) {
        return false;
    }
    if (!promptState?.dismissedVersion || String(promptState.dismissedVersion) !== String(serverInfo.app_version)) {
        return true;
    }
    if (typeof promptState.dismissedAt !== 'number' || Number.isNaN(promptState.dismissedAt)) {
        return true;
    }
    return now - promptState.dismissedAt >= cooldownMs;
}

export async function loadAppUpdatePromptState() {
    try {
        const stored = await getLocalStorage(APP_UPDATE_PROMPT_STORAGE_KEY);
        const state = typeof stored === 'string' ? JSON.parse(stored) : stored;
        if (
            !state?.dismissedVersion ||
            !['string', 'number'].includes(typeof state.dismissedVersion) ||
            typeof state.dismissedAt !== 'number' || Number.isNaN(state.dismissedAt)
        ) {
            return null;
        }
        return state;
    } catch {
        return null;
    }
}

export async function markAppUpdateDismissed(version, now = Date.now()) {
    if (!version) {
        return;
    }
    await setLocalStorage(APP_UPDATE_PROMPT_STORAGE_KEY, {
        dismissedVersion: String(version),
        dismissedAt: now,
    });
}

export async function clearAppUpdatePromptState() {
    await removeLocalStorageItems([APP_UPDATE_PROMPT_STORAGE_KEY]);
}

export function createMockAppUpdateServerInfo(localVersion = getLocalAppVersion(), baseServerInfo = null) {
    const version = String(localVersion ?? '');
    const [, major, minor = '0'] = version.match(/(\d+)(?:\.(\d+))?/) ?? [];
    let mockVersion = '99.0.0';
    if (major !== undefined) {
        mockVersion = `${Number(major)}.${Number(minor) + 1}.0`;
        if (versionStringCompare(version, mockVersion) !== -1) {
            // 版本比較工具將非數字欄位視為其首字元的編碼。
            const localMajor = version.split('.')[0];
            const majorNumber = Number(localMajor);
            const comparableMajor = Number.isNaN(majorNumber) ? localMajor.charCodeAt(0) : majorNumber;
            mockVersion = `${comparableMajor + 1}.0.0`;
            if (versionStringCompare(version, mockVersion) !== -1) {
                mockVersion = `${version}.1`;
            }
        }
    }
    const baseVersionInfo = typeof baseServerInfo?.version_info === 'string' && baseServerInfo.version_info.trim()
        ? baseServerInfo.version_info
        : DEFAULT_MOCK_VERSION_INFO;
    return {
        app_version: mockVersion,
        version_info: baseVersionInfo,
        __isMockUpdate: true,
    };
}

/**
 * 華為／榮耀／Harmony 等通常沒有 Google Play 的裝置
 */
export function isHuaweiLikeDevice(deviceInfo) {
    return ['brand', 'manufacturer', 'modelName'].some(key =>
        HUAWEI_LIKE_PATTERN.test(readDeviceField(deviceInfo, key)),
    );
}

export async function checkGooglePlayServicesAvailable(options = {}) {
    const { platform = Platform.OS, deviceInfo, getPlayServicesStatus } = options;
    if (platform !== 'android') {
        return false;
    }

    try {
        const queryStatus = getPlayServicesStatus ?? (() => getUtils()?.getPlayServicesStatus?.());
        const result = await queryStatus();
        if (typeof result?.isAvailable === 'boolean') {
            return result.isAvailable;
        }
    } catch {
        // 原生查詢失敗時，沿用裝置型號判斷。
    }
    return !isHuaweiLikeDevice(deviceInfo);
}

function shouldUseOfficialPrimary(options) {
    return typeof options.googlePlayAvailable === 'boolean'
        ? !options.googlePlayAvailable
        : (options.huaweiLike ?? isHuaweiLikeDevice(options.deviceInfo));
}

export function getPrimaryAppUpdateUrl(options = {}) {
    const os = options.platform ?? Platform.OS;
    if (os === 'ios') {
        return APPSTORE_URL;
    }
    return shouldUseOfficialPrimary(options) ? BASE_HOST : PLAYSTORE_URL;
}

/**
 * 首頁更新卡片的下載入口（華為等無 GMS 裝置隱藏 Play Store，改以官網 APK 為主）
 */
export function getAppUpdateChannels(options = {}) {
    const os = options.platform ?? Platform.OS;
    if (os === 'ios') {
        return [
            {
                label: 'App Store',
                detail: '官方商店更新',
                icon: 'logo-apple',
                url: APPSTORE_URL,
            },
        ];
    }

    const official = {
        label: '官網 APK',
        detail: '從 ARK ALL 官網下載安裝，適用華為等無 Google 服務裝置',
        icon: 'globe-outline',
        url: BASE_HOST,
    };
    const github = {
        label: 'GitHub Release APK',
        detail: '從 GitHub 下載最新版 APK',
        icon: 'logo-github',
        url: GITHUB_RELEASE_URL,
    };
    const play = {
        label: 'Google Play Store',
        detail: '推薦，自動接收後續更新',
        icon: 'logo-google-playstore',
        url: PLAYSTORE_URL,
    };

    return shouldUseOfficialPrimary(options) ? [official, github] : [play, official, github];
}

export function getAppUpdateSectionTitle(options = {}) {
    const os = options.platform ?? Platform.OS;
    return os === 'ios' ? '前往 App Store 更新' : '選擇安裝方式';
}

export function getAppUpdateHint(options = {}) {
    const os = options.platform ?? Platform.OS;
    if (os === 'ios') {
        return null;
    }
    return shouldUseOfficialPrimary(options)
        ? '此裝置未支援 Google 服務，請使用官網 APK 或 GitHub 下載，並允許瀏覽器安裝外部應用。'
        : '若無法開啟 Google Play，請改用官網 APK 下載更新。';
}

/**
 * 開啟更新連結：一律走系統 Intent／瀏覽器。
 * Android 不用 Custom Tabs，否則華為等裝置從 in-app browser 下載的 APK 常無法覆蓋安裝。
 */
export async function openAppUpdateUrl(url) {
    const fallbackUrl = Platform.OS === 'ios' ? APPSTORE_URL : BASE_HOST;

    try {
        await Linking.openURL(url);
        return;
    } catch {
        // 無對應商店（如華為無 GMS）時改開官網
    }

    if (url !== fallbackUrl) {
        try {
            await Linking.openURL(fallbackUrl);
            return;
        } catch {
            // 繼續下方提示
        }
    }

    Alert.alert(
        '無法開啟連結',
        `請用系統瀏覽器手動開啟：\n${fallbackUrl}`,
    );
}

/**
 * 有新版本時顯示提示，並依裝置開啟主要更新入口
 */
export function showAppStoreUpdateAlert(serverInfo) {
    const message =
        serverInfo && 'version_info' in serverInfo
            ? serverInfo.version_info
            : '新版有許多新特性，舊版APP可能會在某時刻不可用，現在前往更新嗎？🥺';
    Alert.alert(`ARK ${serverInfo.app_version} 現可更新！！`, message, [
        {
            text: 'No',
            style: 'cancel',
        },
        {
            text: 'Yes',
            style: 'default',
            isPreferred: true,
            onPress: () => {
                trigger();
                const url = getPrimaryAppUpdateUrl();
                openAppUpdateUrl(url);
            },
        },
    ]);
}

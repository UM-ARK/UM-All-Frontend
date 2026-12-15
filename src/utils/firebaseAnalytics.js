import { Platform } from 'react-native';
import { getAnalytics, logEvent } from '@react-native-firebase/analytics';


// Firebase Analytics 事件封裝
// - logToFirebase(eventName, optionObj)：上報自訂事件（對 screen_view 會補齊 screen_name／screen_class）
// - logScreenViewToFirebase(screenName, extraParams)：上報標準 screen_view 頁面瀏覽事件
// - 每筆事件強制帶 client（web / ios / android），供 GA4 拆 App 與網頁來源
export const ANALYTICS_CLIENT = Platform.OS === 'web' ? 'web' : Platform.OS;

const normalizeScreenParam = value => {
    if (typeof value !== 'string') {
        return '';
    }
    return value.trim().slice(0, 100);
};

function withClient(optionObj) {
    return {
        ...(optionObj && typeof optionObj === 'object' ? optionObj : {}),
        client: ANALYTICS_CLIENT,
    };
}

// 傳輸到Firebase事件
export async function logToFirebase(eventName, optionObj) {
    try {
        let normalizedOptionObj = optionObj;
        if (eventName === 'screen_view') {
            const normalizedScreenName = normalizeScreenParam(
                optionObj?.screen_name,
            );
            if (!normalizedScreenName) {
                return;
            }
            normalizedOptionObj = {
                ...(optionObj && typeof optionObj === 'object'
                    ? optionObj
                    : {}),
                screen_name: normalizedScreenName,
                screen_class:
                    normalizeScreenParam(optionObj?.screen_class) ||
                    normalizedScreenName,
            };
        } else if (
            eventName === 'checkCourse' &&
            optionObj &&
            Object.prototype.hasOwnProperty.call(optionObj, 'profName')
        ) {
            normalizedOptionObj = {...optionObj};
            delete normalizedOptionObj.profName;
        }
        const a = getAnalytics();
        logEvent(a, eventName, withClient(normalizedOptionObj));
    } catch (_error) {
        // Analytics 失敗不可阻塞主要操作
    }
}

// 上報標準 screen_view 頁面瀏覽事件
export async function logScreenViewToFirebase(screenName, extraParams) {
    const normalizedName = normalizeScreenParam(screenName);
    if (!normalizedName) {
        return;
    }

    const payload = {
        ...(extraParams && typeof extraParams === 'object' ? extraParams : {}),
        screen_name: normalizedName,
        screen_class:
            normalizeScreenParam(extraParams?.screen_class) || normalizedName,
    };

    try {
        const a = getAnalytics();
        logEvent(a, 'screen_view', withClient(payload));
    } catch (_error) {
        // Analytics 失敗不可阻塞主要操作
    }
}

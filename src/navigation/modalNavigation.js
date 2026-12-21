import { Platform } from 'react-native';
import { StackActions } from '@react-navigation/native';

// 與 sharedScreens.js 中 iPhone 維持 modal 呈現的路由保持一致
export const IPHONE_MODAL_ROUTE_NAMES = new Set([
    'CarPark',
    'EatingSchedule',
    'UMOrg',
    'AllEvents',
]);

// 等待 iOS native modal 退場動畫結束後再推入 card，避免 UIKit 轉場衝突
export const IOS_MODAL_DISMISS_DELAY_MS = 320;
const ANDROID_MODAL_DISMISS_DELAY_MS = 50;

/**
 * 判斷指定路由目前是否以 Modal／TransparentModal 形式呈現。
 */
export function isModalPresentationRoute(route) {
    if (!route?.name) {
        return false;
    }
    if (route.name === 'LocalCourseSheet') {
        return true;
    }
    if (
        route.name === 'HarborComposer' &&
        route.params?.mode === 'reply'
    ) {
        return true;
    }
    return (
        Platform.OS === 'ios' &&
        !Platform.isPad &&
        IPHONE_MODAL_ROUTE_NAMES.has(route.name)
    );
}

/**
 * 計算由目前頂端回退至最高一層 Modal 所需彈出的路由數量
 * （保留索引 0 的根路由不彈出；亦涵蓋 Modal 上方誤疊 card 的情況）。
 */
export function getTrailingModalPopCount(state) {
    const routes = state?.routes;
    if (!Array.isArray(routes) || routes.length <= 1) {
        return 0;
    }
    const activeIndex = Number.isInteger(state?.index)
        ? Math.min(state.index, routes.length - 1)
        : routes.length - 1;
    if (activeIndex <= 0) {
        return 0;
    }

    for (let i = activeIndex; i >= 1; i -= 1) {
        if (isModalPresentationRoute(routes[i])) {
            return activeIndex - i + 1;
        }
    }
    return 0;
}

const getNavigationState = navigation => (
    navigation?.getRootState?.() ?? navigation?.getState?.() ?? null
);

// 只沿當前分頁往下找。根層面板關閉後，底下的分頁仍可能有回覆彈窗。
const getModalDismissals = state => {
    const dismissals = [];
    let current = state;
    while (current?.routes?.length) {
        const stack = !current.type || current.type === 'stack';
        const index = current.index ?? (stack ? current.routes.length - 1 : 0);
        const count = stack ? getTrailingModalPopCount(current) : 0;
        if (count > 0) {
            dismissals.push({ target: current.key, count });
        }
        current = current.routes[index - count]?.state;
    }
    return dismissals;
};

/**
 * 若目前 Stack 頂端有 Modal 頁且目標非 Modal 頁，先退掉所有頂端 Modal 再執行導航回調。
 */
export function dismissModalsAndRun(
    navigation,
    callback,
    { targetRouteName, targetParams, force = false, delayMs } = {},
) {
    if (typeof callback !== 'function') {
        return false;
    }
    if (!navigation) {
        callback();
        return false;
    }
    if (
        targetRouteName &&
        !force &&
        isModalPresentationRoute({
            name: targetRouteName,
            params: targetParams,
        })
    ) {
        callback();
        return false;
    }

    const dismissals = getModalDismissals(getNavigationState(navigation));
    if (!dismissals.length) {
        callback();
        return false;
    }

    const resolvedDelay = typeof delayMs === 'number'
        ? delayMs
        : Platform.OS === 'ios'
            ? IOS_MODAL_DISMISS_DELAY_MS
            : ANDROID_MODAL_DISMISS_DELAY_MS;

    const dismissNext = () => {
        const next = dismissals.shift();
        if (!next) {
            callback();
            return;
        }
        if (typeof navigation.dispatch === 'function') {
            const action = StackActions.pop(next.count);
            navigation.dispatch(next.target ? { ...action, target: next.target } : action);
        } else if (typeof navigation.pop === 'function') {
            navigation.pop(next.count);
        } else {
            navigation.goBack?.();
        }
        if (resolvedDelay <= 0) {
            dismissNext();
        } else {
            setTimeout(dismissNext, resolvedDelay);
        }
    };
    dismissNext();
    return true;
}

/**
 * 從可能處於 iOS Modal 的頁面安全導航至目標頁：必要時先退出 Modal 再 navigate。
 */
export function navigateAfterDismissingModals(
    navigation,
    routeName,
    params,
    options,
) {
    return dismissModalsAndRun(
        navigation,
        () => {
            if (params === undefined) {
                navigation?.navigate?.(routeName);
            } else {
                navigation?.navigate?.(routeName, params);
            }
        },
        {
            ...options,
            targetRouteName: routeName,
            targetParams: params,
        },
    );
}

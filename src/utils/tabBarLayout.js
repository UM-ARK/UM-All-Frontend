import { Platform } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';

const IOS_TAB_BAR_CONTENT_HEIGHT = 49;

/**
 * iOS 原生 Bottom Tab 疊在場景上（液態玻璃與非液態玻璃皆然），
 * 絕對定位的懸浮控件需自行抬高。
 * Android／Web 的 JS Tab 已把內容推到 Tab 上方，回傳 0。
 *
 * Native tabs 常不提供 BottomTabBarHeightContext，且 opaque Tab 可能讓
 * 頁面 insets.bottom 為 0；此時用視窗 Home Indicator + 49 當下限。
 */
export function overlayTabBarOffset(tabBarHeight = 0) {
    if (Platform.OS !== 'ios') {
        return 0;
    }
    const windowBottomInset = initialWindowMetrics?.insets.bottom ?? 0;
    return Math.max(
        tabBarHeight,
        IOS_TAB_BAR_CONTENT_HEIGHT + windowBottomInset,
    );
}

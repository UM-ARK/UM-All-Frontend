// 首頁和論壇共用原生搜尋列，顏色及取消操作交由系統搜尋控制器處理。
export const nativeSearchBarOptions = (theme, options) => ({
    hideWhenScrolling: false,
    hideNavigationBar: false,
    obscureBackground: false,
    placement: 'integratedButton',
    allowToolbarIntegration: false,
    tintColor: theme.themeColor,
    textColor: theme.black.main,
    hintTextColor: theme.black.third,
    ...options,
});

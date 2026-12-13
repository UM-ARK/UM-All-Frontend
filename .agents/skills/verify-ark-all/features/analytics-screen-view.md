# 頁面瀏覽與事件埋點

確認路由切換、非路由子視圖與外鏈點擊的 Firebase Analytics `screen_view`／`funcUse` 埋點準確，且無原生重複上報或高基數雜訊。

## 涵蓋行為

Jest 單元與靜態慣例測試、冷啟動 `InfoHome`、`PagerView` 四分頁、五個底部主分頁及返回重訪、Stack 推入／彈出（含連續切換 `HarborTopicDetail`）、外鏈以 `funcUse` 上報而非 `screen_view`，以及寬屏 `CourseSplit`／分欄右側 `HarborTopicDetail`。

## 使用入口

- Jest 測試：執行 `pnpm exec jest src/utils/__tests__/firebaseAnalytics.test.js src/utils/__tests__/navigationAnalytics.test.js src/utils/__tests__/analyticsConventions.test.js plugins/__tests__/withFirebaseScreenReporting.test.js --watchman=false`。
- Firebase DebugView：iOS 可用 `agent-device open one.umall --relaunch --launch-args -FIRDebugEnabled` 啟動並帶入除錯參數；Android 執行 `adb shell setprop debug.firebase.analytics.app one.umall` 後於 Firebase Console 的 DebugView 觀察即時事件。

## 驗收方式

- 先執行上述 4 組 Jest 測試，確認路由對映、參數長度上限、去重邏輯、靜態守門（無 `openPage`／棄用 `logScreenView`／越權手動 `screen_view`）與原生設定測試全數通過。
- 打開 Firebase DebugView 依序操作冷啟動（`InfoHome`）、資訊頁 `PagerView` 四分頁、五個主分頁與返回、Stack 進出（連續開啟不同 `HarborTopicDetail` 可直接連續執行 `agent-device open "one.umall://app/harbor/topic/<id1>"` 與 `<id2>`）以及寬屏分欄（`CourseSplit`／右側 `HarborTopicDetail`），確認每筆 `screen_view` 均同時帶出 `screen_name` 與 `screen_class`，且沒有 `RNSScreen` 或 `MainActivity` 等未命名重複事件。
- 點擊 Moodle、Harbor Web 等外鏈入口，確認上報 `funcUse`（如 `moodle`、`harbor_web`）而非 `screen_view`。
- 在同一頁面觸發 `setParams` 更新參數時，確認不會重複上報 `screen_view`。

## 容易踩坑的地方

- 修改原生自動上報關閉設定（`app.json` 或 `plugins/withFirebaseScreenReporting.js`）後，須重新執行 `expo prebuild` 並重建原生 App 才會生效。
- GA4 後台切勿將已淘汰的 `openPage` 標記為 Key Event；程式碼亦禁止重新引入 `openPage` 或呼叫已棄用的 `logScreenView`。
- iOS Native Tabs 預先掛載未聚焦分頁時，不得觸發非 focused 狀態的 `screen_view`。

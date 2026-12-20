---
name: rn-debugging
description: 排查 React Native / Expo CNG 開發、卡片轉場後原生頂欄與狀態列重疊、安全區間距異常、Worklets 版本不符、Metro 快取與埠號、Jest Watchman 權限錯誤、iOS 預編譯依賴下載失敗、模擬器控制台日誌讀取與截圖狀態列覆寫。
---

# React Native 與 Expo CNG 除錯排雷手冊

## 一、Jest 遭遇 Watchman 權限錯誤

在 sandbox、Cursor Agent 或本機 Watchman socket 異常時，直接跑 `jest` 可能報：
`fchmod(.../watchman/...-state, 2700): Operation not permitted` 或 `watchman --no-pretty get-sockname returned with exit code=1`。

**解法**：加上 `--watchman=false`（改用 Node 端掃描，測試結果完全等價，無需為此改動 `package.json`）：

```bash
pnpm exec jest <測試檔案路徑> --watchman=false
# 或不產出覆蓋率以加速
pnpm exec jest <測試檔案路徑> --no-coverage --watchman=false
```

## 二、讀取日誌、狀態與效能排查（`agent-device` / Metro）

優先使用 `agent-device` 內建除錯命令（詳見 `agent-device help react-native`、`help cdp`、`help debugging`）：

- **即時控制台／App 日誌**：`agent-device logs start` / `logs path` / `logs doctor`；網路請求記錄看 `agent-device network dump`。
- **React 元件樹與重繪效能**：`agent-device react-devtools find <Component>`、`react-devtools inspect @cN`，或以 `react-devtools profile start` / `stop` 抓慢渲染。
- **JS Heap 與全域狀態檢查（Metro CDP）**：先 `agent-device cdp target list --url http://127.0.0.1:8081` 再 `cdp target select <id>`，接著可用 `cdp runtime eval --expr '<全域運算式>' --await`（僅能讀掛載於全域的值，如手動暴露的開發引用），或用 `cdp memory usage` / `snapshot` 查記憶體洩漏。
- **備援 MCP**：若工作區額外掛載了 `react-native-debugger-mcp`，也可透過 `getConnectedApps({ metroServerPort: 8081 })` 與 `readConsoleLogsFromApp` 讀取日誌（App 重啟後需重抓連線）。

## 三、iOS `prebuild` 預編譯依賴下載失敗（HTTP 403）

若 iOS 編譯出現找不到 `ReactNativeFeatureFlagsDefaults.h`、`react_native_assert.h` 或 `folly/dynamic.h`，通常是網路訪問 Maven Central 檢查預編譯依賴回傳 HTTP 403 導致 CocoaPods 退回源碼編譯。

**解法**（勿改 `node_modules` 或 Pod header search paths）：

```bash
env ENTERPRISE_REPOSITORY=https://maven.aliyun.com/repository/central npx expo prebuild --clean --platform ios
```

確認 `ios/Podfile.lock` 包含 `React-Core-prebuilt` 與 `ReactNativeDependencies`：

```bash
grep -nE "React-Core-prebuilt \(|ReactNativeDependencies \(" ios/Podfile.lock
```

之後以同一環境變數啟動：

```bash
env ENTERPRISE_REPOSITORY=https://maven.aliyun.com/repository/central pnpm iosNew
```

## 四、Metro、Dev Menu 與 Firebase 除錯

- **啟動 Metro**：日常用 `pnpm start`（8081），本機聯測用 `pnpm start:sandbox`（8082），真機用 `pnpm start:lan:sandbox`。明確指定的 `--port` 優先於 `RCT_METRO_PORT` 和預設值。修改 `.env`、Babel、Metro 設定或依賴後，先在原終端停止自己啟動的舊服務，再用相同模式重啟。
- **開啟 React DevTools**：於 Metro 終端按 `j`。
- **開啟 Dev Menu / Tools button**：
  - Metro 終端按 `m`；或 iOS 模擬器按 `⌘ + D`（選單 `Device → Shake`）；真機搖晃設備。
  - 進入 `Dev Menu → Tools button → 開啟` 顯示浮動工具鈕。
- **Firebase Analytics 即時事件**：依 [Firebase DebugView](https://firebase.google.com/docs/analytics/debugview) 啟用偵錯模式後於控制台查看 `logToFirebase` 上報。

### Worklets JavaScript 與 Babel 插件版本不符

例如 `Mismatch between JavaScript code version and Worklets Babel plugin version (0.13.3 vs. 0.13.0)`。第二個版本來自已編譯的 worklet，可能和磁碟上目前的插件不同。曾遇到舊 Metro 出錯，改用新進程及獨立快取後恢復，單靠這個結果無法區分舊進程和快取殘留。

1. 確認 App 實際連接的埠號。需要診斷時在前端根目錄執行 `pnpm doctor:metro`，沙盒用 `pnpm doctor:metro --sandbox`，真機再加 `--lan`，自訂埠例如 `pnpm doctor:metro --sandbox --port 8095`。只查指定的本機埠，不會啟動或停止服務。
2. 工具顯示本機依賴、快取目錄和進程啟動時的版本。若無法辨認服務或識別碼不符，先確認原啟動終端。舊版或直接執行 Expo 的 Metro 沒有專案識別碼。保留別人的進程，可另用 `pnpm start:sandbox --port 8095`，再以綁定裝置的 agent-device 執行 `open one.umall --relaunch --metro-port 8095`。不要只看 `/status` 回覆 running。
3. 啟動腳本按工作區、分支、模式、Worklets、Reanimated、Babel、Expo 版本和編譯設定分隔快取。同一組設定可重用。若重啟後仍有舊編譯結果，停止目標進程再執行 `pnpm start:sandbox --clear`，日常版用 `pnpm start --clear`。不需要清 App 資料或刪除全機的 Metro 快取。
4. 若新進程及乾淨快取仍報錯，從錯誤中的 worklet 片段追查已預編譯的依賴及重複安裝的版本。若訊息明確指向 JavaScript 與原生部分不符，另查開發版內的原生依賴及建置版本。不要自動修改 node_modules 或重建原生工程。參考 [Worklets 官方排錯指南](https://docs.swmansion.com/react-native-worklets/docs/guides/troubleshooting/)。

## 五、iOS 模擬器截圖狀態列覆寫

製作發版或 README 截圖前覆寫乾淨狀態列：

```bash
xcrun simctl status_bar booted override \
  --time "9:41" \
  --cellularMode active \
  --cellularBars 4 \
  --wifiMode active \
  --wifiBars 3 \
  --batteryState charged \
  --batteryLevel 100
```

完成後復原：

```bash
xcrun simctl status_bar booted clear
```

## 六、卡片展開後頂欄與狀態列重疊

- 返回和分享同時偏高時，先追查進入詳情的路徑。由卡片展開、一般推入和 Deep Link 直達可以共用同一頁，卻由不同的導覽容器排頂欄。
- 從 `useHomeCardTransition` 追到 `HomeCardDetail`，找出所有共用入口。縮放中的原生導覽棧可能漏算頂部安全區。分清外層的 `insets.top`、包含安全區的頂欄總高度和封面留白，避免重複加高或移動海報來補償按鈕位置。
- 卡片首層的共用修正放在 `getHomeCardHeaderOptions`，以 `fromHomeCard` 區分首層與後續推入的頁面。保留各頁標題、透明度和操作按鈕，按平台及液態玻璃支援情況選擇頂欄，避免寫死機型高度或逐頁列名。
- 獲授權驗收時，按[卡片轉場與頂部安全區](../verify-ark-all/features/navigation.md#卡片轉場與頂部安全區)從實際入口操作。

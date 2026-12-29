# iOS App Store 評價邀請

## 開發版驗收

使用含 `ExpoStoreReview` 的 iOS 開發版。沿用本機測試服務，避免改動日常 Metro、登入資料或真實冷卻紀錄。

1. 在前端執行 `EXPO_PUBLIC_STORE_REVIEW_PREVIEW=1 pnpm start:local --port 8095`，再用 Device 面板提供的綁定指令執行 `open one.umall --relaunch --metro-port 8095`。此開關只在開發版模擬符合活躍及冷卻要求，保留真實的操作、等待、取消和 StoreKit 流程。毋須改動環境檔或清除本機資料。
2. 在資訊首頁停留，確認沒有彈窗。打開活動卡片，隨即返回，等候三秒仍不應彈出。再打開活動，等內容載入後停留至少八秒，返回原列表後立即捲動，確認邀請取消。
3. 再閱讀一次，返回原列表後不操作。約兩秒後應出現 Apple 原生評分視窗。保留截圖，點「以後」，不要評星或提交。重複同一流程，確認本次啟動沒有第二次邀請。若要重試其他入口，重新啟動此開發版。
4. 可替代入口包括完整匯入課表後收起面板、成功儲存課表圖片，以及修改常用服務並按「完成」。部分匯入、取消分享、儲存失敗、只進入編輯再退出都不應觸發。若改動常用服務，完成後恢復原本內容與次序。
5. 在「我的 → 設置 → 關於」找「為 ARK ALL 評分」。真機點選應開啟該 App 的撰寫評論頁。模擬器若轉往 Safari，分開記錄手動跳轉與原生邀請結果。TestFlight 不顯示自動邀請，正式版由系統決定是否展示。
6. 停止這次啟動的測試服務。Android 與 Web 不應出現評分入口或執行資格檢查。

## 回歸測試

```sh
pnpm exec jest --watchman=false --runInBand src/utils/__tests__/storeReview.test.js src/utils/__tests__/customFrequentFeatures.test.js src/utils/__tests__/browser.test.js src/pages/TabbarPages/course/__tests__/timetableImportReview.test.js src/components/__tests__/ControlledActionSheet.test.js
```

- 覆蓋澳門日期跨日、最近 30 天內活躍 7 日、安裝滿 14 日、同版本去重、跨版本 120 日冷卻、觸碰／鍵盤／面板／切頁／離開前景取消，以及首頁卡片先載入內容才通知導覽變更的次序。
- 改動原生依賴時，以 `pnpm exec expo-modules-autolinking resolve --platform apple` 和 `--platform android` 分別檢查，只有 Apple 清單應包含 `expo-store-review`。
- `store_review_request` 只表示請求，不能當作展示、評分或提交。預覽不記錄此事件。

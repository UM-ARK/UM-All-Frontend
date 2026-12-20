# Harbor 與方舟百科帖子直達驗收

直接開啟指定的 Harbor 話題或方舟百科超長文（`HarborTopicDetail`），驗收正文排版、章節導航與樓層互動，無須從論壇搜尋逐層點入。

## 涵蓋行為

以 Deep Link 直達目標帖子、確認標題與正文載入，並檢查該輪改動的帖內互動（例如側邊標題導航、目錄面板、回覆或分享）。

涉及氣泡選單或側邊章節預覽的震動時，按[觸覺回饋與滑選刻度](haptics.md)區分直接點選、連續滑選及取消。

## 使用入口

- App Deep Link：`one.umall://app/harbor/topic/<topicId>`（可附 `/<postNumber>` 指定跳轉樓層）。
- 對應路由定義於 `src/utils/appLinks.js`（`APP_LINKING.config.screens.HarborTopicDetail`）；在 `EXPO_PUBLIC_HARBOR_ENV=local` 開發版下同樣適用並會直連本機 `http://localhost:4200`。

## 用 agent-device 驗收

- 若已知 `topicId`，直接執行：

  ```sh
  agent-device open "one.umall://app/harbor/topic/<topicId>"
  ```

- 若只知帖子標題或課號（例如 `CISC1000`），在本機沙盒環境先以一次 HTTP 查詢取得 `topic_id`（例如 `curl -s 'http://localhost:4200/search.json?q=CISC1000'` 讀取 `topics[0].id`），再用上方 `open "one.umall://app/harbor/topic/<topicId>"` 一步直達，避免耗費多輪搜尋與點擊步驟。
- 到達頁面後用 `agent-device snapshot -i` 或互動指令直接驗收帖內功能；結束時保留不發測試帖、不上傳檔案的原則。

## 容易踩坑的地方

- 若只測帖內功能，直接用 Deep Link 進帖最省步數與 token；只有當本次改動包含「Harbor 搜尋頁」或「分類列表跳轉」本身時，才走 UI 搜尋路徑。
- 本機開發版直連 `http://localhost:4200` 需確認 `harbor-local` 容器已啟動且目前 App build 啟用了 `EXPO_PUBLIC_HARBOR_ENV=local`。

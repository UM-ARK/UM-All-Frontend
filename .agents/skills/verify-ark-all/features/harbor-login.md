# Harbor 登入及回跳

按使用者授權範圍分開記錄每一層。論壇有頭像只代表網頁已登入。App「我的」顯示正確帳戶、重新開啟仍能載入個人資料，才算完成。

## 從前端根目錄執行

- `pnpm exec jest src/utils/harbor/__tests__/harborAuth.test.js src/utils/__tests__/pathMap.test.js --watchman=false --runInBand` 覆蓋取址、環境隔離及授權參數。
- 本機 Harbor 已運行時用 `python3 -B .agents/skills/verify-ark-all/harbor-origin.py`。向本機閘道送出不同 Host，並在 loopback 臨時載入同級 harbor-local 的真機代理。這一步不測 Wi-Fi、裝置瀏覽器或密碼。
- 正式站唯讀入口用 `python3 -B .agents/skills/verify-ark-all/harbor-origin.py --production`。只發匿名 GET，使用即棄公鑰，不跟隨跳轉。兩種模式均要求跳往同源 /login，destination_url 解碼一次後等於原授權路徑及完整查詢，Cookie 可用於登入路徑。若改用 SSO，另查實際流程，不可直接略過失敗。

獲准建立本機會話時，可執行 `python3 -B .agents/skills/verify-ark-all/harbor-origin.py --login`。首次在 harbor-local 用 `TEST_USERNAME=ark_cookie_probe make setup-user-api-login` 建立獨立普通帳戶，勿重設共用帳戶。腳本模擬表單提交，確認伺服器將原查詢帶回授權頁並回應 200，不批准 API Key。它不執行瀏覽器 JavaScript，不能代替裝置驗收。

## 裝置驗收

| 環境 | 授權入口 | 回跳 |
| --- | --- | --- |
| iOS 模擬器 | localhost:4200 | one.umall://auth/discourse |
| Android 模擬器 | 10.0.2.2:4200 | 同上 |
| iOS、Android 真機本機版 | pnpm start:local 顯示的 Mac 私網 IP:4200 | 同上 |
| 正式版 | https://harbor.umall.one | Android 及 iOS 17.4 起用 https://umall.one/auth/discourse，其餘 iOS 用自訂協議 |

1. 使用隔離測試帳戶及獲准的裝置。真機只在可信網絡用本機測試帳密。正式站登入會建立會話及 API Key，須獲授權，切勿帶入本機憑證。
2. 分別測試瀏覽器未登入及已有會話。在「我的」按「登入 Harbor」。首次輸入密碼後應回到 /user-api-key/new，已有會話可直接到授權頁。若落在首頁，先查每次 Location、Cookie 主機及 POST /login 的 redirect，勿反覆提交密碼。
3. 同意授權後應自動回到 App，驗收帳戶與重開結果。另測取消授權，確認不會誤顯示已登入。正式版另記錄實際 build、作業系統及連結是否交回 App。
4. 只記錄主機、路徑、狀態碼及結果。不要保存完整 URL、Cookie、密碼、nonce、payload 或 API Key。逐環境列出通過、失敗、未測及原因。

# 文件說明
- `preenrollCatalog.json`：隨 APP 打包的 Pre-enrollment v2 catalog
- `adddropCatalog.json`：隨 APP 打包的本科 Add Drop v2 catalog，保留完整 Section／Day／Time
- `adddropCatalogPG.json`：隨 APP 打包的研究生 Add Drop v2 catalog
- `undergraduateCredits.json`：本科課節與預選目錄均缺學分時使用。更新內置本科課表時，從課程服務 `/v2/course-catalog/UG` 的 `catalogRows` 取得 `courseCode` 和 `credits`，課號去空白轉大寫，保留零學分及小數。目錄本身不分學期，`academicYear` 和 `sem` 記錄打包時對應的增退選學期，跨學期使用時標示為估算。
- `courseCatalogs.js`：統一匯出上述 bundled catalogs
- `courseOfferings.json`：歷史開課索引，由 `course-data-parse` 的 `worker/data/course-offerings.json` 原樣複製。更新隨 App 打包的正式課表時，一併帶入對應版本的索引。


# 流程設計
1. 冷啟動優先讀取 v2 cache；cache 不存在或不合法時使用上述 bundled catalogs。
2. 每六小時向 `/v2/catalog/preenroll` 與 `/v2/catalog/adddrop` 發 conditional request。
3. 伺服器返回 304 時保留現有 cache；返回合法 catalog 時先寫 catalog，最後寫 metadata／ETag。
4. v2 暫時不可用時，adapter 集中 fallback：Pre-enrollment 使用舊 `/adddrop`，Add Drop 使用舊 `/timetable`。
5. 課程級 Add Drop 清單由完整 `adddropCatalog.Courses` 按 `Course Code` 衍生，不再打包去重版 JSON。

## 培養計劃的歷史開課紀錄

培養計劃先以所選學期的正式班別判斷是否開課，再用 `src/utils/courseOfferings.js` 查更早的常規學期。索引從 2018/19 第一學期開始，不含老師、課室、上課時間或個人資料。本科新舊課號沿已確認的別名查詢，班別詳情使用當年實際課號。

索引獨立於課表的六小時刷新。頁面取得焦點時先用內置資料及 `ARK_CourseOfferings_v1`，只有缺少所選學期之前的紀錄才向 `/v2/course-offerings` 發請求。請求會合併，未補齊時在本次工作階段退避五分鐘。資料未齊時不推斷沒有開課。點選某期班別才讀取完整歷史課表，僅供參考。

歷史班別從 `/v2/catalog/historical/{year}/{sem}/{level}` 取得，級別為 `UG`、`PG` 或 `unclassified`。快照中的學分來自生成時的課程目錄，未必等同當年學分。舊版課表只從 `/v2/course-catalog/{level}` 補回欠缺的學分，保留已有學分和班別，離線時仍可使用原有課表。



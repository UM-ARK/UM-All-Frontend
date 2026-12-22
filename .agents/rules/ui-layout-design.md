# UI 設計與寬屏響應式規範

## 一、配色、文字與圖標

- **禁止硬編碼色值**（`#fff`、`rgba(...)` 等）：所有顏色一律取自 `useTheme()`（鍵名以 `src/components/ThemeContext.js` 為準）。
- **Tonal 淺色層級優先**：日常按鈕／容器用 `theme.tonal` 淺色調底配原色前景。選中態沿用 `themeColor`，大按鈕的實心藍底由 `SheetActionButton` 統一提供。
- **陰影與圓角**：卡片圓角常用 `scale(12)`–`scale(16)`；跨平台陰影一律用 `theme.viewShadow`，取代舊版手寫 `shadowColor`／`elevation`。
- **文字基線與縮放**：文字套用 `uiStyle.defaultText`；尺寸用 `react-native-size-matters`（`scale`／`verticalScale`／`moderateScale`），但 `scale()` 絕不可用於寬屏佈局判斷。
- **Phosphor 圖標權重**：功能／語義圖標預設 `weight="duotone"`（搭 `theme.featureIconTones`）；列表箭頭、折疊指示器等純指示圖標強制 `weight="regular"`，避免 `duotone` 畫成實心三角。

### 大按鈕的操作層級

表單、空狀態、面板和頁底的大按鈕共用 `src/components/SheetActionButton.js`。列表列、工具列圖標、分段切換和篩選標籤沿用各自的元件。

| 操作 | `variant` | 例子 |
| --- | --- | --- |
| 主要下一步，最多一個 | `primary`（預設） | 加入、匯入、儲存、知道了 |
| 輔助入口 | `tonal` | 從剪貼板貼上、重新匯入、前往 Harbor |
| 並排取消 | `secondary` | 取消、複製連結 |
| 有損失風險，保留原有確認步驟 | `destructive` | 停止共享、更換邀請連結 |
| 同級輸出中的綠色操作 | `positive` | 課表分享中的儲存圖片 |
| 獨佔一行的低優先操作 | `text` | 稍後再說、關閉、取消 |

- 以 `style` 設定外距、寬度或 flex。預設最小高度 50，三鍵並排或短屏可用 `compact`（最小高度 44）。長文案容許換行，動態人名可用 `numberOfLines` 並保留完整無障礙標籤。
- `busy` 只給正在執行的操作，互斥操作用 `disabled`。多種同級輸出可全部用淺底。資料可提交時用主色，成功才顯示完成剔號。失敗保留輸入並提示重試。
- 元件只處理按壓的視覺回饋，重要提交的觸覺回饋由處理結果的回調負責。圖標用 `leadingIcon`／`trailingIcon`，分享、連結和外連優先用 `AnimatedActionIcon`。

## 二、按壓、動效與液態玻璃

- **按壓回饋**：一般按鈕、列表列、側欄用 `ScalePressable`（自訂縮放用 `TouchableScale`）；**禁止按下時鋪淺藍底或切換主題底色**（持續選取／展開／未讀態除外）。第三方元件需要中性按壓底色時用 `theme.pressOverlay`。
- **減少動態效果**：自訂 Reanimated 動畫或過渡須讀取 `useAppReducedMotion()`（`src/contexts/ReducedMotionContext.js`）做簡化退化。
- **底部 ActionSheet 生命週期與 Modal 切換**：一律透過 `ControlledActionSheet`（`src/components/ControlledActionSheet.js`）使用 `react-native-actions-sheet`（由狀態機防止在 `closed`/`closing` 時重複呼叫 `hide()` 觸發 ~700ms 動畫／`onDismiss` 鎖並吞掉下一次 `show()`）；從 Sheet 內跳轉頁面、開 `AppShareSheet`／`WebBrowser`／系統分享前，必須先 `hide()` 並於 `onClose` 後才執行後續切換，禁止在 `ActionSheet` 仍呈現在畫面上時直接 `navigate()` 或僅等一幀 `requestAnimationFrame` 搶開第二個原生 Modal。
- **液態玻璃克制原則**：僅用於每頁 **2–4 個關鍵懸浮點**（導覽列、底部 Tabbar、懸浮 FAB、圖片檢視器疊加鈕），**不可用於列表卡片內、小 Badge、輸入框或整頁背景**。`isLiquidGlassSupported === false` 時必須手動提供實色／半透明背景（`theme.white`／`theme.glass`）與 `theme.viewShadow`。

### 捲動頂欄柔化

- 一般列表參考 `src/pages/TabbarPages/info/home/index.js`。將列表放入 `ScrollEdgeContent`，傳入含安全區和固定工具列的 `headerHeight`，以及該列表的 `scrollY`。頂部留白、跳樓和閱讀位置要避開同一段懸浮區。左右分欄各自綁定，參考搵課。
- 頂欄與列表分開渲染時，先掛載 `<ScrollEdgeTarget target={target}>` 包住捲動內容，再於外面渲染 `<TopScrollEdgeBackdrop blurTarget={target} ... />`。兩者共用同一個穩定的 ref。固定標題、搜尋、返回、回覆欄和遮罩本身留在取樣範圍外。
- iOS 17／18 也支援模糊。Android 12 起由共用元件指定原生取樣方法，較舊版本由 Expo 自動降級。頁面沿用共用強度和漸變，避免再疊一層白底或壁紙藍色。卡片、海報和獨立按鈕的局部效果另行處理。
- 視覺判斷見[捲動頂欄驗收](../skills/verify-ark-all/features/scroll-edge.md)。半透明仍可能看清背後細字，單靠截圖顏色變淡不足以證明有模糊。
- [捲動指示器](../skills/verify-ark-all/features/scroll-indicator.md)的軌道只扣除覆蓋列表的固定區域。iOS 手動傳入完整 `scrollIndicatorInsets` 時關閉 `automaticallyAdjustsScrollIndicatorInsets`。Android 原生捲動條忽略此間距，滿版列表參考論壇首頁。若列表外層已避開頂欄或底欄，勿再扣一次。

## 三、觸覺回饋語意（`trigger()`）

- 一般互動預設不震動。導覽、分段、篩選、開關、普通選單、讚好、複製和表單按鈕只提供視覺回饋，不在 `onPressIn` 觸發震動，也不疊加原生控制項的回饋。
- 自訂長按功能生效用 `longPress`，開始拖曳或塗抹用 `dragStart`，進入索引預覽用 `preview`。一次手勢只給一次開始回饋。組隊時間塗抹、橫向捲動表情列均不逐格震動。
- 只在手指連續操控且有效目標改變時加刻度。相同目標、停用項、離開範圍、放手、取消及程式化移動均不補震。保留精確的高亮和落點，僅由 [trigger.js](../../src/utils/trigger.js) 分類限頻，快速略過的刻度不排隊。
- **重要提交只在結果確定後回饋一次**。建立話題、建立組隊、匯入課表等成功用 `success`，部分提交失敗用 `warning`，重要提交失敗或資料衝突用 `error`。普通回覆、日常儲存及載入失敗沿用畫面提示。

| 刻度 | 觸發時機 | 最短間隔 |
| --- | --- | --- |
| `menuTick` | 從氣泡滑入首個可選項或滑到另一項。重新落指點選只高亮，跨項才震。 | 60 ms |
| `snap` | 常用服務或發帖圖片的排序目標換格。拿起、刪除區和放下均無換位刻度。 | 80 ms |
| `indexTick` | 方舟百科側欄已有預覽，手指移至另一章節。首次預覽只用 `preview`。 | 100 ms |

新增或修改觸覺時，同步維護[行為測試與真機驗收流程](../skills/verify-ark-all/features/haptics.md)。模擬器只能觀察手勢和畫面，實際震感由真機判斷。

## 四、寬屏響應式佈局與 `.web.js` 邊界

- **唯一尺寸來源**：一律使用 `useWindowSizeClass()`（`src/utils/windowSizeClass.js`：`compact < 600`、`medium 600–839`、`expanded 840–1199`、`large ≥ 1200` 及 `TOP_TAB_STRIP_MAX_WIDTH`、`WIDE_CONTENT_MAX_WIDTH`），禁止自寫 `width > 900` 或頂層 `Dimensions.get`。
- **分殼不分內容**：同一組子元件只寫一次，由外層按 `isExpanded` 決定單欄或左右分欄。左欄固定手機寬度（360）時，內容元件無須感知寬屏。網格／多欄用 `onLayout` 量測自身容器，勿從窗口寬度扣減左欄。多欄分類卡複用 `src/utils/balanceColumns.js`。
- **跨尺寸視覺一致**：iPad、摺疊屏及其他寬屏可增加詳情欄、調整欄寬與間距，或在空間足夠時增加網格欄數。共用元件統一處理背景、分隔線、載入骨架、按壓回饋及動效，更新時涵蓋中等寬度和分欄內的單欄內容。
  - 例如 Harbor 在手機點帖會開啟詳情頁，寬屏可在右欄顯示詳情。兩者的單欄列表都用整行高亮，只有實際排成雙欄瀑布流時才用卡片。
  - 勿因 `isCompact` 為 `false` 就把單欄列表換成舊卡片或停用按壓動效。窗口寬度無法代表分欄後每個列表的可用空間。
- **`.web.js` 嚴格邊界**：一般頁面與業務元件**不分叉 `.web.js`**；僅當平台 API 或純原生元件完全不支援 Web（如路由殼子 `Nav.web.js`、`Tabbar.web.js`、`src/web-stubs/`、使用 `@expo/ui/community/menu` 的 `SettingPage.web.js`）才可分叉。

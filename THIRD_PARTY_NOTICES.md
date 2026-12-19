# 第三方授權與署名

第三方程式庫、圖示及字體的權利由各自的權利人保留。**即使 ARK 採用非商業授權，你仍可按第三方的原有條款使用其作品**。例如，某個程式庫採用 MIT 授權，你可以在遵守該授權的前提下將它用於商業產品。這項許可只涵蓋該程式庫，不會延伸至 ARK 的原創程式碼或官方 API。

本文件用於列明來源及署名。列出項目或作者名稱，不代表作者認可或贊助 ARK ALL。ARK 的[社群授權協議](./LICENSE)不改變第三方原有授權。

## 如何查閱授權

- **在 App 或 Web 版查閱**。前往「設定 → 關於 → 第三方授權」，按項目名稱或授權名稱搜尋，即可閱讀該版本收錄的文字。
- **在倉庫查閱**。下表列出直接使用的套件、素材及其授權。套件版本可查閱 [pnpm 鎖定檔](./pnpm-lock.yaml)。[離線清單](./src/static/thirdPartyNotices.json)亦收錄部分由其他套件引入的間接依賴。
- **準備再分發時**。請按實際使用的版本查閱原始授權及版權聲明。各平台所含的組件可能不同，本清單未涵蓋所有原生組件及內嵌素材。

## 圖示及字體

| 項目 | 署名及來源 | 授權文字 |
| --- | --- | --- |
| Twemoji | Twitter, Inc. 及其他貢獻者。[原專案](https://github.com/jdecked/twemoji)及[七張未修改的 Harbor 回應圖片來源](./src/static/Twemoji/README.md) | [CC BY 4.0](./src/static/Twemoji/LICENSE-GRAPHICS) |
| Noto Sans TC Regular / Bold | Adobe，保留字體名稱 Source。隨附字體檔的聲明見右欄 | [SIL OFL 1.1](./src/static/fonts/NotoSansTC-OFL.txt) |
| Ant Design Icons | [Ant UED](https://github.com/ant-design/ant-design-icons) | [MIT](./scripts/third-party/ant-design.txt) |
| Evil Icons | [Alexander Madyankin、Roman Shamin](https://github.com/evil-icons/evil-icons) | [MIT](./scripts/third-party/evil-icons.txt) |
| Feather | [Feather contributors](https://github.com/feathericons/feather) | [MIT](./scripts/third-party/feather.txt) |
| Font Awesome Free | [Fonticons, Inc.](https://github.com/FortAwesome/Font-Awesome) | [字體 OFL 1.1、圖示 CC BY 4.0、程式碼 MIT](./scripts/third-party/fontawesome.txt) |
| Ionicons | [Ionic](https://github.com/ionic-team/ionicons) | [MIT](./scripts/third-party/ionicons.txt) |
| Material Design Icons | [Pictogrammers](https://github.com/Templarian/MaterialDesign-Webfont) | [Pictogrammers Free License](./scripts/third-party/material-design-icons.txt) |
| Material Symbols | [Google](https://github.com/google/material-design-icons)，經 Expo 套件提供 | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)，另附套件 NOTICE |

同一套件中的程式碼、圖案及字體可能採用不同授權。例如，Font Awesome Free 的程式碼採 MIT，字體採 OFL 1.1，圖示採 CC BY 4.0。使用品牌圖案時，還須另行考慮商標權。

## 直接依賴

點選套件名稱可前往 npm 專案頁。授權欄只列簡稱，使用時請以實際安裝版本的授權原文為準。

| 常見授權 | 分發時要留意的條件摘要 |
| --- | --- |
| [MIT](https://opensource.org/license/mit) | 分發軟件副本或其中實質部分時，須一併保留原有版權及許可聲明 |
| ISC、BSD | 按適用版本保留版權聲明、使用條件及免責聲明。[BSD 3-Clause](https://opensource.org/license/bsd-3-clause) 另有限制，未經事先書面許可，不得借用權利人或貢獻者的名義推薦或推廣衍生產品 |
| [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) | 向收件人提供授權全文，在已修改的檔案中清楚標明改動，並依第 4 條保留適用的署名及 `NOTICE` 內容 |

| 套件 | 授權 |
| --- | --- |
| [@expo/material-symbols](https://www.npmjs.com/package/@expo/material-symbols) | MIT |
| [@expo/ui](https://www.npmjs.com/package/@expo/ui) | MIT |
| [@gorhom/bottom-sheet](https://www.npmjs.com/package/@gorhom/bottom-sheet) | MIT |
| [@native-html/render](https://www.npmjs.com/package/@native-html/render) | MIT |
| [@react-native-async-storage/async-storage](https://www.npmjs.com/package/@react-native-async-storage/async-storage) | MIT |
| [@react-native-community/datetimepicker](https://www.npmjs.com/package/@react-native-community/datetimepicker) | MIT |
| [@react-native-community/slider](https://www.npmjs.com/package/@react-native-community/slider) | MIT |
| [@react-native-firebase/analytics](https://www.npmjs.com/package/@react-native-firebase/analytics) | Apache-2.0 |
| [@react-native-firebase/app](https://www.npmjs.com/package/@react-native-firebase/app) | Apache-2.0 |
| [@react-native-menu/menu](https://www.npmjs.com/package/@react-native-menu/menu) | MIT |
| [@react-native-vector-icons/ant-design](https://www.npmjs.com/package/@react-native-vector-icons/ant-design) | MIT |
| [@react-native-vector-icons/evil-icons](https://www.npmjs.com/package/@react-native-vector-icons/evil-icons) | MIT |
| [@react-native-vector-icons/feather](https://www.npmjs.com/package/@react-native-vector-icons/feather) | MIT |
| [@react-native-vector-icons/fontawesome6](https://www.npmjs.com/package/@react-native-vector-icons/fontawesome6) | MIT |
| [@react-native-vector-icons/ionicons](https://www.npmjs.com/package/@react-native-vector-icons/ionicons) | MIT |
| [@react-native-vector-icons/material-design-icons](https://www.npmjs.com/package/@react-native-vector-icons/material-design-icons) | MIT |
| [@react-navigation/bottom-tabs](https://www.npmjs.com/package/@react-navigation/bottom-tabs) | MIT |
| [@react-navigation/drawer](https://www.npmjs.com/package/@react-navigation/drawer) | MIT |
| [@react-navigation/elements](https://www.npmjs.com/package/@react-navigation/elements) | MIT |
| [@react-navigation/material-top-tabs](https://www.npmjs.com/package/@react-navigation/material-top-tabs) | MIT |
| [@react-navigation/native](https://www.npmjs.com/package/@react-navigation/native) | MIT |
| [@react-navigation/native-stack](https://www.npmjs.com/package/@react-navigation/native-stack) | MIT |
| [@rneui/base](https://www.npmjs.com/package/@rneui/base) | MIT |
| [@rneui/themed](https://www.npmjs.com/package/@rneui/themed) | MIT |
| [@shopify/flash-list](https://www.npmjs.com/package/@shopify/flash-list) | MIT |
| [axios](https://www.npmjs.com/package/axios) | MIT |
| [expo](https://www.npmjs.com/package/expo) | MIT |
| [expo-application](https://www.npmjs.com/package/expo-application) | MIT |
| [expo-blur](https://www.npmjs.com/package/expo-blur) | MIT |
| [expo-build-properties](https://www.npmjs.com/package/expo-build-properties) | MIT |
| [expo-camera](https://www.npmjs.com/package/expo-camera) | MIT |
| [expo-clipboard](https://www.npmjs.com/package/expo-clipboard) | MIT |
| [expo-crypto](https://www.npmjs.com/package/expo-crypto) | MIT |
| [expo-dev-client](https://www.npmjs.com/package/expo-dev-client) | MIT |
| [expo-device](https://www.npmjs.com/package/expo-device) | MIT |
| [expo-file-system](https://www.npmjs.com/package/expo-file-system) | MIT |
| [expo-font](https://www.npmjs.com/package/expo-font) | MIT |
| [expo-glass-effect](https://www.npmjs.com/package/expo-glass-effect) | MIT |
| [expo-haptics](https://www.npmjs.com/package/expo-haptics) | MIT |
| [expo-image](https://www.npmjs.com/package/expo-image) | MIT |
| [expo-image-manipulator](https://www.npmjs.com/package/expo-image-manipulator) | MIT |
| [expo-image-picker](https://www.npmjs.com/package/expo-image-picker) | MIT |
| [expo-keep-awake](https://www.npmjs.com/package/expo-keep-awake) | MIT |
| [expo-linear-gradient](https://www.npmjs.com/package/expo-linear-gradient) | MIT |
| [expo-media-library](https://www.npmjs.com/package/expo-media-library) | MIT |
| [expo-notifications](https://www.npmjs.com/package/expo-notifications) | MIT |
| [expo-quick-actions](https://www.npmjs.com/package/expo-quick-actions) | MIT |
| [expo-secure-store](https://www.npmjs.com/package/expo-secure-store) | MIT |
| [expo-sharing](https://www.npmjs.com/package/expo-sharing) | MIT |
| [expo-splash-screen](https://www.npmjs.com/package/expo-splash-screen) | MIT |
| [expo-status-bar](https://www.npmjs.com/package/expo-status-bar) | MIT |
| [expo-system-ui](https://www.npmjs.com/package/expo-system-ui) | MIT |
| [expo-web-browser](https://www.npmjs.com/package/expo-web-browser) | MIT |
| [firebase](https://www.npmjs.com/package/firebase) | Apache-2.0 |
| [i18next](https://www.npmjs.com/package/i18next) | MIT |
| [intl-pluralrules](https://www.npmjs.com/package/intl-pluralrules) | ISC |
| [lodash](https://www.npmjs.com/package/lodash) | MIT |
| [moment](https://www.npmjs.com/package/moment) | MIT |
| [moment-timezone](https://www.npmjs.com/package/moment-timezone) | MIT |
| [opencc-js](https://www.npmjs.com/package/opencc-js) | MIT AND Apache-2.0 |
| [phosphor-react-native](https://www.npmjs.com/package/phosphor-react-native) | MIT |
| [qs](https://www.npmjs.com/package/qs) | BSD-3-Clause |
| [react](https://www.npmjs.com/package/react) | MIT |
| [react-dom](https://www.npmjs.com/package/react-dom) | MIT |
| [react-i18next](https://www.npmjs.com/package/react-i18next) | MIT |
| [react-native](https://www.npmjs.com/package/react-native) | MIT |
| [react-native-actions-sheet](https://www.npmjs.com/package/react-native-actions-sheet) | MIT |
| [react-native-context-menu-view](https://www.npmjs.com/package/react-native-context-menu-view) | MIT |
| [react-native-countdown-circle-timer](https://www.npmjs.com/package/react-native-countdown-circle-timer) | MIT |
| [react-native-easy-toast](https://www.npmjs.com/package/react-native-easy-toast) | MIT |
| [react-native-gallery-preview](https://www.npmjs.com/package/react-native-gallery-preview) | MIT |
| [react-native-gesture-handler](https://www.npmjs.com/package/react-native-gesture-handler) | MIT |
| [react-native-html-parser](https://www.npmjs.com/package/react-native-html-parser) | MIT（選用，見下文） |
| [react-native-hyperlink](https://www.npmjs.com/package/react-native-hyperlink) | MIT |
| [react-native-image-header-scroll-view](https://www.npmjs.com/package/react-native-image-header-scroll-view) | MIT |
| [react-native-keyboard-controller](https://www.npmjs.com/package/react-native-keyboard-controller) | MIT |
| [react-native-localize](https://www.npmjs.com/package/react-native-localize) | MIT |
| [react-native-modal](https://www.npmjs.com/package/react-native-modal) | MIT |
| [react-native-modal-datetime-picker](https://www.npmjs.com/package/react-native-modal-datetime-picker) | MIT |
| [react-native-nitro-modules](https://www.npmjs.com/package/react-native-nitro-modules) | MIT |
| [react-native-pager-view](https://www.npmjs.com/package/react-native-pager-view) | MIT |
| [react-native-quick-crypto](https://www.npmjs.com/package/react-native-quick-crypto) | MIT |
| [react-native-reanimated](https://www.npmjs.com/package/react-native-reanimated) | MIT |
| [react-native-safe-area-context](https://www.npmjs.com/package/react-native-safe-area-context) | MIT |
| [react-native-screens](https://www.npmjs.com/package/react-native-screens) | MIT |
| [react-native-share](https://www.npmjs.com/package/react-native-share) | MIT |
| [react-native-simple-toast](https://www.npmjs.com/package/react-native-simple-toast) | MIT |
| [react-native-size-matters](https://www.npmjs.com/package/react-native-size-matters) | MIT |
| [react-native-super-grid](https://www.npmjs.com/package/react-native-super-grid) | MIT |
| [react-native-svg](https://www.npmjs.com/package/react-native-svg) | MIT |
| [react-native-tab-view](https://www.npmjs.com/package/react-native-tab-view) | MIT |
| [react-native-toast-message](https://www.npmjs.com/package/react-native-toast-message) | MIT |
| [react-native-view-shot](https://www.npmjs.com/package/react-native-view-shot) | MIT |
| [react-native-web](https://www.npmjs.com/package/react-native-web) | MIT |
| [react-native-webview](https://www.npmjs.com/package/react-native-webview) | MIT |
| [react-native-worklets](https://www.npmjs.com/package/react-native-worklets) | MIT |

## 套件附註及原文來源

### 有多份授權時怎樣理解？

- **可選其一**。[react-native-html-parser](https://www.npmjs.com/package/react-native-html-parser) 隨附的 `LICENSE 2` 明列 MIT 和 LGPL 兩個選項。ARK 在此授權下選用 MIT。離線清單收錄原選項、作者及貢獻者姓名和 MIT 許可文字。其他版本須另看各自的聲明。
- **各部分分別適用**。[opencc-js](https://github.com/nk2028/opencc-js) 的程式碼採 MIT，隨附的 [opencc-data](https://github.com/nk2028/opencc-data) 字典資料採 Apache 2.0。兩者一同分發時，須分別遵守相應條款。離線頁收錄 `LICENSE` 和 `THIRD_PARTY_LICENSES.md`。
- **程式庫及服務分開處理**。[Firebase JS SDK](https://github.com/firebase/firebase-js-sdk) 的 Apache 2.0 許可及 [React Native Firebase](https://github.com/invertase/react-native-firebase) 的隨附聲明分開保留。使用 Firebase 線上服務時，仍須遵守帳戶及服務用量等規定。

### 補充授權文件

部分 Expo 套件未附獨立的 MIT 授權文件。離線清單以 Expo 隨附的 MIT 文字作補充。`@expo/material-symbols` 另附 Google 圖示的 `NOTICE` 及 Apache 2.0 全文。

| 套件 | 原專案 | 倉庫內的授權副本 |
| --- | --- | --- |
| React Native Slider | [callstack/react-native-slider](https://github.com/callstack/react-native-slider) | [slider.txt](./scripts/third-party/slider.txt) |
| React Native Elements（`@rneui/base` 及 `@rneui/themed`） | [react-native-elements/react-native-elements](https://github.com/react-native-elements/react-native-elements) | [elements.txt](./scripts/third-party/elements.txt) |
| React Countdown Circle Timer | [vydimitrov/react-countdown-circle-timer](https://github.com/vydimitrov/react-countdown-circle-timer) | [countdown.txt](./scripts/third-party/countdown.txt) |
| React Native Quick Crypto | [margelo/react-native-quick-crypto](https://github.com/margelo/react-native-quick-crypto) | [quick-crypto.txt](./scripts/third-party/quick-crypto.txt) |

## 維護離線清單

1. 只更新套件版本時，毋須改動本文件。增減套件或素材，或授權、署名及來源有變時，再更新相應項目。套件缺少授權文件時，請向原專案取得該版本的文件。套件列出的作者未必持有全部著作權。
2. `pnpm install` 完成安裝後，`postinstall` 會執行[生成腳本](./scripts/generateThirdPartyNotices.js)，從已安裝的套件讀取名稱、版本及授權聲明，連同素材和補充原文寫入 App 離線清單。若停用了安裝腳本或只更換素材，可執行 `node scripts/generateThirdPartyNotices.js` 更新清單。
3. App 在打開授權頁時才載入清單。清單以 `entries` 記錄各項目，`ids` 指向共用的 `texts` 原文，從 0 起算。第三方原文保留原語言。

**仍需按發佈版本處理的範圍**

- 清單可能包括只用於建置或只適用於其他平台的套件。請按各平台實際分發的內容處理授權。
- 部分套件只列出授權名稱。即使腳本已補入通用 MIT 許可文字或 Apache 2.0 全文，仍可能缺少原作者的版權聲明、`NOTICE`、子目錄或內嵌程式碼的個別聲明。
- 透過 CocoaPods 或 Gradle 引入的組件、原生 SDK、手動複製或改編的程式碼、其他美術素材及獨立載入的內容，須另行整理。請按相應版本補齊署名、授權原文、修改紀錄及須提供的原始碼或取得方式。來源或使用權未釐清的部分不納入 ARK 自訂授權。
- 社群文章、校方資料及第三方數據集按[資料使用政策](./DATA_POLICY.md)及各自的原始條款處理。

如需更正署名或補充授權，請附上項目名稱、版本、原文及相關位置，電郵至 [umacark@gmail.com](mailto:umacark@gmail.com)。

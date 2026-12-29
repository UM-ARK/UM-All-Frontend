# 校園地圖資料

本目錄的地點、步行路網及本機底圖由 ARK 從 [OpenStreetMap](https://www.openstreetmap.org/copyright) 擷取及整理。三份資料庫均按 [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供，使用時請保留 © OpenStreetMap contributors 署名及授權連結。

- `places.json` 收錄地點、樓號、分類、位置說明、常規營業時間及澳大相關網站。分店以各自的 OSM 物件區分。建築物以外框中心或獨立標記定位，E21A 和 E21B 以所屬學院的位置作參考，無法指示課室或室內路線。營業時間未涵蓋所有假期及臨時安排。
- `walking.json` 保存路點、可步行路段、梯級及已連接路網的樓宇入口。缺少入口資料的樓宇只能指示附近路段。

- `basemap.json` 與步行路網共用上游資料，保存樓宇、車路及步道的輪廓，只供繪圖。步行路線仍以已篩選的路網計算。

各檔案的 `asOf` 均是上游資料時間。App 內置三份資料和 `manifest.json` 供首次離線使用。進入校園地圖時，每隔至少 24 小時向 `/api/v2/campus-map/manifest.json` 檢查一次，按版本下載有變動的檔案，整組成功儲存後才切換。手機毋須直接請求 Overpass。先顯示本機底圖，線上圖磚載入後再切換。校巴及車位資訊另行載入。

## 更新資料

日常由 UM-All-Backend 的 `sync_campus_map` 生成線上資料，地點每日更新，底圖及路網每月一起更新。若需要更新 App 內置資料，在專案根目錄以 Python 3 執行以下指令。首三個腳本可在指令末尾附上本機 Overpass JSON，底圖及路網可共用同一份原始檔。更新任何一份內置檔案後，最後須執行 `manifest.py` 重新生成版本清單。地點 ID 對照須與後端同步。

```sh
python3 scripts/campusMap/places.py
python3 scripts/campusMap/walking.py
python3 scripts/campusMap/basemap.py
python3 scripts/campusMap/manifest.py
```

## 地圖引擎

`maplibre.json` 隨 App 打包，含 MapLibre GL JS 標準版及 CSS。標準版在 WebView 內建立 Blob Worker。引擎啟動不需要 Harbor，線上圖磚及字形仍從 OpenFreeMap 取得。

更新時，從 [npm 的 maplibre-gl 發行包](https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-5.6.2.tgz) 取得指定版本的壓縮檔，在專案根目錄執行以下指令，並同步更新第三方授權清單。

```sh
python3 scripts/campusMap/maplibre.py /path/to/maplibre-gl-5.6.2.tgz
```

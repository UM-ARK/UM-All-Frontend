#!/bin/sh
# 本機通知驗收。doctor 只讀 8019，測試使用獨立沙盒紀錄，不操作 App 或發送推送。
set -eu
cd "$(dirname "$0")/.."

doctor() {
    python3 - <<'PY'
from http.client import HTTPConnection
import json

conn = HTTPConnection('127.0.0.1', 8019, timeout=5)
try:
    conn.request('GET', '/api/v2/push/preferences')
    response = conn.getresponse()
    if response.status != 200 or response.getheader('Cache-Control') != 'no-store':
        raise SystemExit(f'通知偏好 API 未就緒，HTTP {response.status}，請確認已重啟 8019 沙盒。')
    data = json.load(response)
except (OSError, ValueError) as error:
    raise SystemExit(f'無法讀取 8019 沙盒，請先執行 sh api/um_events/sandbox.sh serve。{error}')
finally:
    conn.close()

seen = set()
for group in data['groups']:
    print(group['title']['zh-HK'])
    for item in group['items']:
        key = item['id']
        if key in seen or type(item['enabled']) is not bool or not all(
                item['title'].get(locale) for locale in ('zh-HK', 'en')):
            raise SystemExit(f'通知項目格式有誤或重複：{key}')
        seen.add(key)
        print(f'  {key}  {item["title"]["zh-HK"]}  {"開" if item["enabled"] else "關"}')
if not seen:
    raise SystemExit('通知目錄為空')
if data['current'] is not True:
    raise SystemExit('目前只可瀏覽。請在本機後端執行 sh api/um_events/sandbox.sh sandbox_user --user 1')
print(f'本機沙盒已就緒，共 {len(seen)} 項。')
PY
}

tests() {
    node_modules/.bin/jest notificationPreferences.test.js pushNavigation.test.js \
        pushRegistration.test.js pushStorage.test.js pushApi.test.js \
        umBulletins.test.js bulletinDisplay.test.js campusTimeline.test.js --watchman=false --runInBand
    (
        cd ../UM-All-Backend
        CAMPUS_SANDBOX=1 sh api/um_events/local.sh test \
            api.um_events.test_notification_preferences api.um_events.test_feed.SandboxBulletinTest --verbosity 2
    )
}

case "${1:-all}" in
    doctor) doctor ;;
    test) tests ;;
    all) doctor; tests ;;
    *) echo '用法：sh scripts/verify-notification-preferences.sh [doctor|test|all]' >&2; exit 2 ;;
esac

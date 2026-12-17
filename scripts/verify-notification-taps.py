"""為 8019 沙盒 App 準備可重複點擊的本機通知。"""

import argparse
import json
import re
import subprocess
from pathlib import Path
from uuid import uuid4


BACKEND = Path(__file__).resolve().parents[2] / 'UM-All-Backend'
CASES = {
    'um-event': (r'[0-9a-fA-F]{24}', 'um', 'UMEventDetail'),
    'ark-event': (r'[a-zA-Z0-9_-][a-zA-Z0-9_:-]{0,127}', 'ark', 'EventDetail'),
    'um-bulletin': (r'[1-9][0-9]*', 'um_bulletin', 'BulletinDetail'),
    'campus-topic': (r'[1-9][0-9]*', 'harbor', 'HarborTopicDetail'),
    'harbor-review': (r'[1-9][0-9]*', None, 'HarborReviewDetail'),
    'harbor-review-legacy': (r'[1-9][0-9]*', None, 'HarborInbox'),
    'harbor-review-fallback': (None, None, 'HarborInbox'),
}

WRITE_NOTIFICATION = """
import json
from django.conf import settings
from pymongo.errors import DuplicateKeyError
from api.um_events.sandbox import db, only_local
from harbor_auth.services.refresh_sessions import utc_now

only_local()
if settings.MONGODB_URI != 'mongodb://127.0.0.1:27028/ark_campus_sandbox':
    raise SystemExit('找不到 8019 專用沙盒資料庫')
payload = json.loads(INPUT)
notifications = db().sandbox_notifications
current = notifications.find_one({'_id': 1})
if payload is None:
    if not current or 'tap_fixture' not in current:
        raise SystemExit('目前沒有可還原的點擊案例，已保留收件槽內容')
    query = {'_id': 1, 'tap_fixture': current['tap_fixture']}
    previous = current['tap_previous']
    if previous is None:
        changed = notifications.delete_one(query).deleted_count
    else:
        changed = notifications.replace_one(query, previous).matched_count
    if not changed:
        raise SystemExit('收件槽已有其他通知，已保留新內容')
else:
    row = {
        '_id': 1, 'payload': payload, 'at': utc_now(),
        'tap_fixture': payload['body'],
        'tap_previous': current.get('tap_previous', current) if current else None,
    }
    if current is None:
        try:
            notifications.insert_one(row)
        except DuplicateKeyError:
            raise SystemExit('收件槽已有其他通知，已保留新內容')
    else:
        query = {'_id': 1, 'at': current['at'], 'payload': current['payload']}
        if not notifications.replace_one(query, row).matched_count:
            raise SystemExit('收件槽已有其他通知，已保留新內容')
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('case', choices=(*CASES, 'restore'))
    parser.add_argument('id', nargs='?', help='本機活動、通告、話題或審核項目 ID')
    parser.add_argument('--harbor-user', type=int, help='App 已登入的本機 Harbor 帳號 ID')
    args = parser.parse_args()
    payload = None
    expected = None
    if args.case == 'restore':
        if args.id is not None or args.harbor_user is not None:
            parser.error('restore 毋須 ID 或 --harbor-user')
    else:
        pattern, prefix, expected = CASES[args.case]
        if pattern and not re.fullmatch(pattern, args.id or ''):
            parser.error('請提供符合所選案例的本機項目 ID')
        if pattern is None and args.id is not None:
            parser.error('此案例毋須項目 ID')
        if pattern == r'[1-9][0-9]*' and int(args.id) >= 2**53:
            parser.error('項目 ID 超出 App 支援範圍')
        if prefix:
            if args.harbor_user is not None:
                parser.error('此案例毋須 --harbor-user')
            data = {'source': 'activity', 'type': 'campus_event', 'key': f'{prefix}:{args.id}'}
        elif args.case == 'harbor-review-legacy':
            if args.harbor_user is not None:
                parser.error('舊通知沒有收件人欄位')
            data = {'source': 'harbor', 'type': 'harbor_review', 'reviewableId': int(args.id)}
        else:
            if not args.harbor_user or not 0 < args.harbor_user < 2**53:
                parser.error('請提供有效的 --harbor-user')
            data = {'source': 'harbor', 'type': 'harbor_review', 'harborUserId': args.harbor_user}
            if args.id is not None:
                data['reviewableId'] = int(args.id)
        payload = {
            'tapFixture': True,
            'title': f'本機通知 · {args.case}',
            'body': f'點擊開啟 {expected} · {args.id or "收件匣"} · {uuid4().hex[:8]}',
            'data': data,
        }

    command = 'INPUT = ' + repr(json.dumps(payload)) + '\n' + WRITE_NOTIFICATION
    result = subprocess.run(
        ['sh', 'api/um_events/local.sh', 'shell', '-c', command], cwd=BACKEND,
    )
    if result.returncode:
        raise SystemExit(result.returncode)
    if payload is None:
        print('已還原放入點擊案例前的收件槽。')
        return
    print(f'預期頁面 {expected} · {args.id or "收件匣"}')
    print(json.dumps(payload, ensure_ascii=False))
    print('請讓連接 8019 的 App 保持前景，等待本機通知，再從通知中心點擊。')


if __name__ == '__main__':
    main()

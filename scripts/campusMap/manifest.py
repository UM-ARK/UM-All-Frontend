"""本機重新匯出地圖後，為內置版本建立與後端相同的檔案描述。"""
import hashlib
import json
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / 'src/static/campusMap'


def main():
    files = {}
    for name in ('places', 'basemap', 'walking'):
        data = json.loads((ROOT / f'{name}.json').read_bytes())
        body = json.dumps(data, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(',', ':'))
        version = hashlib.sha256(body.encode()).hexdigest()
        files[name] = {'version': version, 'schemaVersion': 1, 'url': f'{name}-{version}.json',
                       'source': data['source'], 'asOf': data['asOf']}
    revision = int(max(datetime.fromisoformat(item['asOf']) for item in files.values()).timestamp() * 1000)
    result = {'revision': revision, 'files': files}
    (ROOT / 'manifest.json').write_text(json.dumps(result, ensure_ascii=False, indent=4) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()

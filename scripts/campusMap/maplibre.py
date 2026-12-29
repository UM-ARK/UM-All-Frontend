"""從 MapLibre 的 npm 發行包取出 WebView 用的程式、樣式及授權。"""

import json
import re
import sys
import tarfile
from pathlib import Path


DESTINATION = Path(__file__).resolve().parents[2] / "src/static/campusMap"


def inline_asset(archive, filename, tag):
    source = archive.extractfile("package/dist/" + filename).read().decode("utf-8")
    # 標準版內置 Blob Worker。移除開發用的外部 source map，避免額外請求。
    source = re.sub(r"(?m)^//# sourceMappingURL=.*$|/\*# sourceMappingURL=[^*]*\*/", "", source)
    return source.replace("</" + tag, "<\\/" + tag)


if __name__ == "__main__":
    with tarfile.open(sys.argv[1], "r:gz") as archive:
        assets = {
            "version": json.load(archive.extractfile("package/package.json"))["version"],
            "script": inline_asset(archive, "maplibre-gl.js", "script"),
            "css": inline_asset(archive, "maplibre-gl.css", "style"),
        }
        licence = archive.extractfile("package/LICENSE.txt").read()
    (DESTINATION / "maplibre.json").write_text(json.dumps(assets, indent=4) + "\n", encoding="utf-8")
    (DESTINATION / "MapLibre-LICENSE.txt").write_bytes(licence)

"""從校園步行路網的同一份 OSM 原始資料，整理離線底圖。"""

import json
from pathlib import Path

from walking import BOUNDS, FOOTWAYS, read_source

DESTINATION = Path(__file__).resolve().parents[2] / "src/static/campusMap/basemap.json"


def make_map(data):
    # 以十萬分之一度為單位保存相對座標，避免在 App 包內重複儲存整串經緯度。
    south, west, north, east = BOUNDS
    nodes = {item["id"]: item for item in data["elements"] if item["type"] == "node"}
    layers = {"building": [], "road": [], "path": []}
    for item in data["elements"]:
        if item["type"] != "way":
            continue
        tags = item.get("tags", {})
        highway = tags.get("highway")
        if tags.get("building") and tags["building"] != "no":
            kind = "building"
        elif highway in FOOTWAYS or highway == "cycleway":
            kind = "path"
        elif highway in {"service", "residential", "primary", "secondary", "tertiary", "unclassified"}:
            kind = "road"
        else:
            continue
        line = []
        for node_id in item["nodes"]:
            node = nodes[node_id]
            x, y = node["lon"], node["lat"]
            if not (west - .002 <= x <= east + .002 and south - .002 <= y <= north + .002):
                if kind == "building":
                    line = []
                    break
                if len(line) >= 4:
                    layers[kind].append(line)
                line = []
                continue
            pair = [round((x - west) * 100000), round((north - y) * 100000)]
            if pair != line[-2:]:
                line.extend(pair)
        if len(line) >= (6 if kind == "building" else 4):
            layers[kind].append(line)
    return {
        "source": "© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright",
        "asOf": data["osm3s"]["timestamp_osm_base"],
        "bounds": BOUNDS,
        **layers,
    }


if __name__ == "__main__":
    base = make_map(read_source())
    DESTINATION.write_text(json.dumps(base, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

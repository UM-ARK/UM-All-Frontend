"""用 python3 scripts/campusMap/walking.py [本機 Overpass JSON] 更新校園步行路網。

© OpenStreetMap contributors, ODbL 1.0
https://www.openstreetmap.org/copyright
"""

import json
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen


DESTINATION = Path(__file__).resolve().parents[2] / "src/static/campusMap/walking.json"
BOUNDS = (22.1195, 113.5393, 22.1367, 113.5480)
QUERY = (
    f"[out:json][timeout:35][bbox:{','.join(map(str, BOUNDS))}];"
    "(way[highway];way[building];node[entrance];node[barrier];node[highway];);"
    "(._;>;);out body qt;"
)
FOOTWAYS = {"footway", "pedestrian", "path", "steps", "living_street"}
SHARED = {"residential", "service", "unclassified", "cycleway"}
PERMITTED = {"yes", "designated", "permissive", "official"}


def read_source():
    if len(sys.argv) > 1:
        return json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    request = Request(
        "https://overpass-api.de/api/interpreter?" + urlencode({"data": QUERY}),
        headers={
            "User-Agent": "ARK-ALL-CampusMap-Walking/0.1 (https://umall.one/)",
            "Accept": "application/json",
        },
    )
    with urlopen(request, timeout=60) as response:
        return json.load(response)


def allows_walking(tags):
    # 行人專用標記優先，避免把車輛通行證要求套用到開放的行人路。
    if tags.get("foot:conditional") or tags.get("access:conditional"):
        return False
    if "foot" in tags:
        return tags["foot"] in PERMITTED
    return tags.get("access", "yes") in PERMITTED


def walkable_way(tags):
    kind = tags.get("highway")
    if not allows_walking(tags) or tags.get("oneway:foot", "no") != "no":
        return False
    return kind in FOOTWAYS or (kind in SHARED and tags.get("foot") in PERMITTED)


def walkable_node(node):
    south, west, north, east = BOUNDS
    tags = node.get("tags", {})
    if not (south <= node["lat"] <= north and west <= node["lon"] <= east):
        return False
    if tags.get("barrier") not in (None, "entrance", "bollard") and tags.get("foot") not in PERMITTED:
        return False
    return allows_walking(tags)


def build_network(data):
    if data.get("remark"):
        raise ValueError(data["remark"])
    elements = data["elements"]
    nodes = {e["id"]: e for e in elements if e["type"] == "node"}
    ways = sorted((e for e in elements if e["type"] == "way"), key=lambda way: way["id"])
    points, paths, stairs = [], [], []
    index = {}

    def save_path(ids, target):
        if len(ids) < 2:
            return
        for node_id in ids:
            if node_id not in index:
                node = nodes[node_id]
                index[node_id] = len(points)
                points.append([round(node["lon"], 6), round(node["lat"], 6)])
        target.append([index[node_id] for node_id in ids])

    for way in ways:
        tags = way["tags"]
        if not walkable_way(tags):
            continue
        target = stairs if tags["highway"] == "steps" else paths
        chain = []
        for node_id in way["nodes"]:
            if walkable_node(nodes[node_id]):
                chain.append(node_id)
            else:
                # 截斷受限路段，不能跨過閘口連接兩端。
                save_path(chain, target)
                chain = []
        save_path(chain, target)

    entrances = {}
    for way in ways:
        tags = way["tags"]
        code = tags.get("addr:housenumber") or tags.get("ref")
        if not code or "building" not in tags:
            continue
        for node_id in way["nodes"]:
            if node_id in index and nodes[node_id].get("tags", {}).get("entrance") in {"yes", "main"}:
                entrances.setdefault(code.upper(), set()).add(index[node_id])

    return {
        "source": "© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright",
        "asOf": data["osm3s"]["timestamp_osm_base"],
        "bounds": BOUNDS,
        "points": points,
        "paths": paths,
        "stairs": stairs,
        "entrances": {code: sorted(ids) for code, ids in sorted(entrances.items())},
    }


if __name__ == "__main__":
    network = build_network(read_source())
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    DESTINATION.write_text(json.dumps(network, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

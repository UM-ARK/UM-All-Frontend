"""從 OpenStreetMap 匯出澳大校園地點。只取公開地標，沒有用戶定位。"""

import json
import re
import sys
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

TARGET = Path(__file__).resolve().parents[2] / "src/static/campusMap/places.json"
QUERY = (
    '[out:json][timeout:25][bbox:22.1200,113.5398,22.1364,113.5478];'
    '(nwr["name"];nwr["name:zh"];nwr["name:en"];);out center;'
)
BUILDING = re.compile(r"(?<![A-Za-z0-9])([ENSW]\d{1,2}[AB]?)(?![A-Za-z0-9])")
SHUTTLE = {"PGH", "E4", "N2", "N6", "E11", "E21", "E32", "S4"}
FOOD = {"bakery", "restaurant", "cafe", "fast_food", "food_court", "ice_cream"}


def load_source():
    if len(sys.argv) > 1:
        return json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    url = "https://overpass-api.de/api/interpreter?" + urlencode({"data": QUERY})
    request = Request(url, headers={
        "User-Agent": "ARK-ALL-CampusMap-Places/0.1 (https://umall.one/)",
        "Accept": "application/json",
    })
    with urlopen(request, timeout=40) as response:
        return json.load(response)


def clean(value):
    return " ".join(value.split())


def website(tags):
    url = tags.get("website", "")
    parts = urlsplit(url)
    if parts.scheme == "https" and (parts.hostname or "").endswith((".um.edu.mo", ".umac.mo")):
        return url
    return ""


def category_for(tags, name, code, is_building, stop):
    amenity = tags.get("amenity")
    shop = tags.get("shop")
    leisure = tags.get("leisure")
    if is_building:
        if "書院" in name:
            return "college"
        if "宿舍" in name:
            return "dorm"
        if code in {"N8", "N9"}:
            return "sport"
        return "building"
    if tags.get("internet_access:ssid") == "UM_PUBLIC_WIFI":
        return "wifi"
    if stop or (tags.get("highway") == "bus_stop" and re.match(r"T55\d", name)):
        return "bus"
    if amenity in {"parking", "parking_entrance"} and re.match(r"P\d", name):
        return "parking"
    if amenity == "printing":
        return "print"
    if shop in FOOD or amenity in FOOD:
        return "food"
    if shop and shop != "mall":
        return "shop"
    if amenity == "sport" or leisure in {"fitness_centre", "swimming_pool", "pitch"}:
        return "sport"
    if amenity == "administration" or tags.get("office") == "university":
        return "office"
    if (amenity in {"atm", "bank", "post_office", "clinic", "toilets", "childcare", "shelter"}
            or leisure in {"park", "garden"} or tags.get("tourism") == "artwork"
            or name in {"蓮花廣場", "數列橋", "燒烤區", "澳門大學行人隧道出入口"}):
        return "other"
    return None


def to_place(element):
    tags = element.get("tags", {})
    osm_id = f"{element['type']}/{element['id']}"
    name = clean(tags.get("name:zh") or tags.get("name") or tags.get("name:en", ""))
    english = clean(tags.get("name:en", ""))
    # 複合樓宇改用各座的地點。運動場和北區公廁各只保留一個有樓號或雙語名稱的物件。
    if not name or osm_id in {"relation/7786319", "relation/7786320", "way/288151233", "way/1213759110"}:
        return
    if osm_id == "node/14071807275" and "(FIC)" in english:
        # 這筆資料的 name:zh 誤填成另一學院，沿用 name 及 name:en 的名稱。
        name = "信息學院 (FIC)"
    if osm_id == "node/11530199273":
        name, english = "E11", "E11"
    name = name.replace("祟文樓", "崇文樓").replace("用户", "用戶")
    english = english.replace("Postgarduate", "Postgraduate")
    description = re.sub(r"^所在位置[:：]\s*", "", clean(tags.get("description:zh", "")))
    description_en = re.sub(r"^Location:\s*", "", clean(tags.get("description:en", "")))
    if osm_id == "node/2931448428":
        description = description.replace("工商管理學院(E21)", "工商管理學院(E22)")
    if osm_id == "node/11675123415":
        # 來源的中英文室號不同，只列出樓宇。
        description = description_en = "E11"
    ref = tags.get("ref", "")
    stop = ref if ref in SHUTTLE and (tags.get("highway") == "bus_stop" or tags.get("amenity") == "bus_station") else ""
    building_numbers = BUILDING.findall(" ".join([
        tags.get("addr:housenumber", ""), name, description, description_en,
    ]))
    code = building_numbers[0] if building_numbers else ""
    if not code:
        if "行政樓" in description:
            code = "N6"
        elif "綜合體育館" in description:
            code = "N8"
    is_building = bool(code and (tags.get("building") or
                       (tags.get("office") == "university" and re.search(r"\(E[3-7][)）]", name))))
    category = category_for(tags, name, code, is_building, stop)
    if not category:
        return
    if is_building:
        # 大樓本身的搜尋結果不應把人帶到個別辦公室。
        description = description_en = ""
        suffix = rf"\s*[(（]{code}[)）]$|\s+{code}$"
        name = re.sub(suffix, "", name)
        english = re.sub(suffix, "", english)
    elif category == "parking":
        code = ""
    elif stop:
        code = stop if stop != "PGH" else ""
    hours = tags.get("opening_hours", "")
    if not re.search(r"\d{2}:\d{2}", hours) and hours != "24/7":
        hours = ""
    # 銀行的自助區開放時間不適用於櫃位。
    if tags.get("amenity") == "bank":
        hours = ""
    centre = element.get("center", element)
    place = {
        "id": osm_id, "lat": centre["lat"], "lng": centre["lon"],
        "category": category, "isBuilding": is_building, "code": code,
        "name": name, "nameEn": english, "description": description,
        "descriptionEn": description_en, "hours": hours, "website": website(tags),
        "stopCode": stop, "parkingCode": re.match(r"P\d+[AB]?", name)[0] if category == "parking" else "",
    }
    return {k: v for k, v in place.items() if v != "" and v is not False}


def main():
    data = load_source()
    if data.get("remark") or not data.get("elements"):
        raise SystemExit(data.get("remark") or "沒有收到地點資料")
    rows = []
    for element in data["elements"]:
        place = to_place(element)
        if place:
            rows.append(place)
            # E21A/B 共用一個建築外框，以各自的學院位置標示兩座，另保留辦公室資料。
            if place["id"] in {"node/11328837806", "node/11379224679"}:
                rows.append({
                    "id": place["id"] + "/building", "lat": place["lat"], "lng": place["lng"],
                    "category": "building", "isBuilding": True, "code": place["code"],
                    "name": place["name"].split(" (")[0], "nameEn": place["nameEn"].split(" (")[0],
                })
    rows.sort(key=lambda row: (not row.get("isBuilding"), row["category"], row["id"]))
    date = data["osm3s"]["timestamp_osm_base"]
    content = ",\n".join("        " + json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows)
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(
        '{\n    "source": "© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright",\n'
        f'    "asOf": "{date}",\n    "places": [\n{content}\n    ]\n}}\n',
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()

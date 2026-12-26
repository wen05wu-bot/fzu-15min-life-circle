"""在校园路网预处理完成后运行。保留原始点位编号，避免旧分享链接指向其他商户。"""
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "dist"
VERSION = "qishan-20261226-1"


def within(node, boundary):
    x, y = node["x"], node["y"]
    inside = False
    for ring in boundary:
        for (a, b), (c, d) in zip(ring, ring[-1:] + ring[:-1]):
            if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a:
                inside = not inside
    return inside


def encode(obj, pretty=False):
    return json.dumps(obj, ensure_ascii=False, indent=2 if pretty else None,
                      separators=None if pretty else (",", ":"))


def refresh(data, report):
    # 图书馆东侧环路与人行道的交点。只使用现有节点，不穿过建筑添加捷径。
    target = (119.193604, 26.0621957)
    node = next(n for n in data["nodes"] if (n["lon"], n["lat"]) == target)
    assert within(node, data["boundary"])
    facilities = [p for p in data["facilities"] if "动物医疗" not in p["category"] and not p.get("library")]
    assert not any(p["id"] == 1677 for p in facilities), "图书馆固定编号被占用，请核对上游数据"
    facilities.append({
        "id": 1677, "name": "福州大学图书馆", "type": "culture", "node": node["id"],
        "snap": 0, "sourceId": "FZU-QISHAN-LIBRARY", "category": "文化服务;图书馆",
        "lon": node["lon"], "lat": node["lat"], "library": True,
        "positionNote": "图书馆东侧环路人行道参考点，未核实实际入口",
        "aliases": ["图书馆", "福大图书馆", "旗山校区图书馆", "福州大学旗山校区图书馆", "校图书馆",
                    "图书馆正门", "福大图书馆正门", "福州大学图书馆正门"],
    })
    for point in facilities:
        point["inside"] = within(data["nodes"][point["node"]], data["boundary"])
        if point["type"] == "medical":
            # 同时带有诊所和药房标签的记录，两个筛选均可匹配，汇总时只计一次。
            point["services"] = [tag for tag, match in (
                ("pharmacy", "药房" in point["category"]),
                ("clinic", any(k in point["category"] for k in ("医院", "诊所", "卫生", "急救", "疾病"))),
            ) if match]
            assert point["services"]
    data["facilities"] = facilities
    adj = defaultdict(list)
    for e in data["edges"]:
        adj[e["a"]].append(e["b"])
        adj[e["b"]].append(e["a"])
    seen = set()
    stack = [d["node"] for d in data["dorms"]]
    while stack:
        p = stack.pop()
        if p not in seen:
            seen.add(p)
            stack.extend(adj[p])
    assert node["id"] in seen
    summary = {
        "version": VERSION, "facilities": len(facilities),
        "categories": dict(Counter(p["type"] for p in facilities)),
        "campusCategories": dict(Counter(p["type"] for p in facilities if p["inside"])),
        "unreachablePois": sum(p["node"] not in seen for p in facilities),
        "libraryNote": facilities[-1]["positionNote"],
        "facilityNotes": "保留历史编号，移除 4 条动物医疗记录。图书馆计入文化设施，可作个人和会合起点，不纳入 69 个等权起点。",
        "surroundingMethod": "保留现有路网及标记的补全路段。仅校内按设施位置筛选，不限制路线经过校外。",
    }
    data["meta"].update(summary)
    report.update(summary)
    geo = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]},
         "properties": {k: v for k, v in p.items() if k not in ("lon", "lat", "node")}}
        for p in facilities
    ]}
    return geo


if __name__ == "__main__":
    source = ROOT / "fzu-data.js"
    data = json.loads(source.read_text(encoding="utf-8").removeprefix("window.FZU_DATA=").strip().rstrip(";"))
    report_path = ROOT / "data-report.json"
    report = json.loads(report_path.read_text(encoding="utf-8"))
    geo = refresh(data, report)
    source.write_text("window.FZU_DATA=" + encode(data) + ";\n", encoding="utf-8")
    report_path.write_text(encode(report, True) + "\n", encoding="utf-8")
    (ROOT / "facilities.geojson").write_text(encode(geo), encoding="utf-8")
    print(VERSION, report["categories"], report["unreachablePois"])

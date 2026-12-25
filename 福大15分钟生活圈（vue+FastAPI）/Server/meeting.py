"""多人会合的目的过滤、时间约束、策略排序及帕累托前沿。"""

from math import floor, hypot, inf, isfinite
import re

from campus import DATA, NODES, ORIGINS, FACILITIES, CANDIDATES, SPEEDS, distances

PURPOSES = {
    "meal": "约饭", "food": "全部餐饮", "chinese": "中餐", "fast": "快餐",
    "canteen": "食堂", "drink": "饮品", "sports": "运动", "commerce": "购物",
    "culture": "书屋", "gate": "校门集合", "any": "全部设施",
}
STRATEGIES = {"fair": "公平", "efficient": "效率", "sync": "同步"}
FILTERS = {
    "meal": re.compile("中餐厅|快餐厅"), "chinese": re.compile("中餐厅"),
    "fast": re.compile("快餐厅"), "canteen": re.compile("食堂|餐厅.*食堂"),
    "drink": re.compile("咖啡|奶茶|茶饮|饮品|冷饮|果汁|茶坊|茶艺|蜜雪|瑞幸|茶百道"),
}
GATES = [{**d, "id": -1 - d["id"]} for d in ORIGINS if d["kind"] == "gate"]

# 沿用旧链接的三段 ID：楼栋/校门、POI、模拟候选点。
STARTS = {d["id"]: d for d in ORIGINS}
STARTS.update((1000 + f["id"], f) for f in FACILITIES)
STARTS.update((3000 + p["id"], p) for p in CANDIDATES)


def in_campus(node):
    x, y = node["x"], node["y"]
    inside = False
    for ring in DATA["boundary"]:
        for (a, b), (c, d) in zip(ring, ring[-1:] + ring[:-1]):
            if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a:
                inside = not inside
    return inside


INSIDE = {f["id"] for f in FACILITIES if in_campus(NODES[f["node"]])}


def places(purpose, scope):
    if purpose == "gate":
        yield from GATES
        return
    pattern = FILTERS.get(purpose)
    for f in FACILITIES:
        if scope != "all" and (f["id"] in INSIDE) != (scope == "in"):
            continue
        if purpose in ("any", f["type"]):
            yield f
        elif pattern and f["type"] == "food":
            text = f["category"] + (f["name"] if purpose in ("drink", "canteen") else "")
            if pattern.search(text):
                yield f


def minutes(value):
    return int(value[:2]) * 60 + int(value[3:])


def clock(value):
    time = floor(value) % 1440
    return ("前日 " if value < 0 else "") + f"{time // 60:02}:{time % 60:02}"


def rank(rows, strategy, extra):
    first, second = {"fair": ("max", "sum"), "efficient": ("sum", "max"), "sync": ("gap", "sum")}[strategy]
    cap = min((r["sum"] for r in rows), default=inf) * (1 + extra / 100) if strategy == "sync" else inf
    return sorted((r for r in rows if r["sum"] <= cap + 1e-8),
                  key=lambda r: (r[first], r[second], r["f"]["id"]))


def group_choices(rows):
    # 使用 UTM 米制坐标，将距离代表点 12 米内的商户归在一起。
    groups = []
    for row in rows:
        node = NODES[row["f"]["node"]]
        for first, ids in groups:
            if hypot(node["east"] - first["east"], node["north"] - first["north"]) <= 12:
                ids.append(row["f"]["id"])
                break
        else:
            if len(groups) < 3:
                groups.append((node, [row["f"]["id"]]))
    return [ids for _, ids in groups]


def solve(config):
    arrival = minutes(config.arrival)
    team = []
    for member in config.members:
        if member.id not in STARTS:
            raise ValueError(f"未知会合起点 {member.id}")
        ds = distances(STARTS[member.id]["node"], member.mode)
        available = arrival - minutes(member.early) - config.buffer if config.custom and member.early else inf
        team.append({
            "id": member.id, "mode": member.mode, "speed": SPEEDS[member.mode],
            "available": available, "budget": min(member.limit if config.custom else config.limit, available),
            "ds": ds,
        })

    rows = []
    threshold = inf
    connected = 0
    for facility in places(config.type, config.scope):
        times = [p["ds"][facility["node"]] / p["speed"] for p in team]
        maximum = max(times)
        if not isfinite(maximum):
            continue
        connected += 1
        if any(t > p["available"] for t, p in zip(times, team)):
            continue
        threshold = min(threshold, maximum)
        if any(t > p["budget"] for t, p in zip(times, team)):
            continue
        rows.append({
            "f": facility, "times": times, "max": maximum, "sum": sum(times),
            "gap": maximum - min(times), "departures": [clock(arrival - config.buffer - t) for t in times],
        })

    ranked = {key: rank(rows, key, config.extra) for key in STRATEGIES}
    front = []
    best = inf
    for row in ranked["efficient"]:
        if row["max"] < best:
            best = row["max"]
            front.append(row["f"]["id"])
    # 通过设施 ID 引用 rows，避免为三个策略重发同一套记录。
    return {
        "team": team, "rows": rows, "connected": connected, "threshold": threshold, "front": front,
        "choices": {key: [r["f"]["id"] for r in items] for key, items in ranked.items()},
        "groups": {key: group_choices(items) for key, items in ranked.items()},
    }

"""校园路网、生活圈评价与选址枚举。距离单位为米，评价时间单位为分钟。"""

from array import array
from functools import lru_cache
from heapq import heappop, heappush
from itertools import combinations
import json
from math import inf, isfinite
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "data"
DATA = json.loads((DATA_DIR / "campus.json").read_text(encoding="utf-8"))
NODES = DATA["nodes"]
EDGES = DATA["edges"]
ORIGINS = DATA["dorms"]
FACILITIES = DATA["facilities"]
CANDIDATES = DATA["candidates"]
TYPES = [
    {"id": "food", "name": "餐饮", "color": "#c89557", "weight": 30},
    {"id": "medical", "name": "医疗", "color": "#cc896d", "weight": 20},
    {"id": "sports", "name": "体育", "color": "#879d69", "weight": 10},
    {"id": "commerce", "name": "商业", "color": "#b59a66", "weight": 20},
    {"id": "culture", "name": "文化", "color": "#819b9b", "weight": 20},
]
TYPE_IDS = tuple(t["id"] for t in TYPES)
POPULATION = sum(d["pop"] for d in ORIGINS)
SPEEDS = {"walk": 80, "bike": 200}
MINUTES = 15
LIBRARY = next(p for p in FACILITIES if p.get("library"))
# 图书馆可作个人查询起点，覆盖率分母仍为 64 栋楼和 5 个校门。
START_POINTS = [*ORIGINS, {**LIBRARY, "id": len(ORIGINS), "group": "教学区", "kind": "library"}]
ADJACENCY = [[] for _ in NODES]
for edge in EDGES:
    a, b, meters, bike = (edge[k] for k in ("a", "b", "meters", "bike"))
    ADJACENCY[a].append((b, meters, bike))
    ADJACENCY[b].append((a, meters, bike))


@lru_cache(maxsize=192)
def distances(source, mode):
    """使用双精度数组保存单源最短路。缓存结果保持只读，避免重复跑 Dijkstra。"""
    result = array("d", [inf]) * len(NODES)
    result[source] = 0
    queue = [(0, source)]
    while queue:
        cost, u = heappop(queue)
        if cost != result[u]:
            continue
        for v, length, bike in ADJACENCY[u]:
            if mode == "bike" and not bike:
                continue
            travel = cost + length
            if travel < result[v]:
                result[v] = travel
                heappush(queue, (travel, v))
    return result


@lru_cache(maxsize=6)
def facility_set(scope="all", medical="all"):
    return tuple(p for p in FACILITIES if (scope == "all" or p["inside"]) and (
        p["type"] != "medical" or medical == "all" or medical in p["services"]
    ))


@lru_cache(maxsize=12)
def service_times(mode, scope, medical):
    """按出行方式和设施范围缓存距离，修改分钟档位无需重跑最短路。"""
    points = facility_set(scope, medical)
    closest = {p["id"]: inf for p in points}
    rows = []
    for origin in START_POINTS:
        ds = distances(origin["node"], mode)
        nearest = dict.fromkeys(TYPE_IDS, inf)
        for p in points:
            time = ds[p["node"]] / SPEEDS[mode]
            nearest[p["type"]] = min(nearest[p["type"]], time)
            if origin["id"] < len(ORIGINS):
                closest[p["id"]] = min(closest[p["id"]], time)
        rows.append(nearest)
    return rows, closest


@lru_cache(maxsize=48)
def baseline(mode, minutes=MINUTES, scope="all", medical="all"):
    rows, closest = service_times(mode, scope, medical)
    times = rows[:len(ORIGINS)]
    coverage = {
        kind: 100 * sum(d["pop"] for d, row in zip(ORIGINS, times) if row[kind] <= minutes)
        / POPULATION for kind in TYPE_IDS
    }
    return times, coverage, sorted(key for key, time in closest.items() if time <= minutes)


def normalize(weights):
    total = sum(weights.values())
    return {k: weights.get(k, 0) / total for k in TYPE_IDS} if total else {}


def metrics(times, scores, travel_scores, minutes=MINUTES):
    # 将分数排序后累积加权差值，等价于对每对出发点计算基尼差。
    weighted_time = sum(t * p["pop"] for t, p in zip(times, ORIGINS) if isfinite(t))
    covered = sum(p["pop"] for t, p in zip(times, ORIGINS) if t <= minutes)
    disconnected = sum(p["pop"] for t, p in zip(times, ORIGINS) if not isfinite(t))
    weighted_score = 0
    previous_weight = 0
    differences = 0
    for score, weight in sorted(zip(travel_scores, (p["pop"] for p in ORIGINS))):
        differences += weight * (score * previous_weight - weighted_score)
        previous_weight += weight
        weighted_score += score * weight
    gini = differences / (POPULATION * weighted_score) if weighted_score else None
    return {
        "times": times, "scores": scores, "travelScores": travel_scores,
        "covered": covered, "coverage": 100 * covered / POPULATION,
        "avg": None if disconnected else weighted_time / POPULATION,
        "maxTime": max(times), "gini": gini,
        "fairness": None if gini is None else (1 - gini) * 100,
        "disconnected": disconnected,
    }


def evaluate(rows, kind, weights, minutes=MINUTES):
    requested = [k for k, w in weights.items() if w]
    # 个性化覆盖要求所有有权重类别均可达，因此使用其中最长的最近设施用时。
    times = [row[kind] if kind else max(row[k] for k in requested) for row in rows]
    scores = [sum(weights[k] for k in requested if row[k] <= minutes) for row in rows]
    travel_scores = [sum(weights[k] / (1 + row[k] / minutes) for k in requested) for row in rows]
    return metrics(times, scores, travel_scores, minutes)


def analyze(origin, mode, kind, weights, minutes=MINUTES, scope="all", medical="all", include_distances=True):
    rows, coverage, covered_facilities = baseline(mode, minutes, scope, medical)
    nearest = service_times(mode, scope, medical)[0][origin]
    fractions = normalize(weights)
    result = {
        "metrics": evaluate(rows, kind, fractions, minutes),
        "nearest": nearest, "coverageByType": coverage,
        "personalScore": 100 * sum(fractions[t] for t in TYPE_IDS if nearest[t] <= minutes),
        "coveredFacilityIds": covered_facilities,
    }
    if include_distances:
        result["distances"] = distances(START_POINTS[origin]["node"], mode)
    return result


def summarize(result):
    return {k: result[k] for k in ("covered", "coverage", "avg", "maxTime", "fairness", "disconnected")}


def better(candidate, previous):
    # 浮点误差阈值及候选顺序与原版一致，统计量并列时保留最早的组合。
    for a, b in zip(candidate, previous):
        if a == b:
            continue
        if a < b - 1e-9:
            return True
        if a > b + 1e-9:
            return False
    return False


def optimize(kind, mode, weights, count, minutes=MINUTES, scope="all", medical="all"):
    rows = baseline(mode, minutes, scope, medical)[0]
    fractions = normalize(weights)
    base = evaluate(rows, kind, fractions, minutes)
    existing = {f["node"] for f in facility_set(scope, medical) if f["type"] == kind}
    origin_distances = [distances(d["node"], mode) for d in ORIGINS]
    eligible = []
    candidate_trace = []
    speed = SPEEDS[mode]

    def evaluate_with(columns):
        # 只替换新增类别的最近设施时间，其他类别的需求得分照旧计算。
        adjusted = [
            {**row, kind: min(row[kind], *(col[i] for col in columns))}
            for i, row in enumerate(rows)
        ]
        return evaluate(adjusted, kind, fractions, minutes)

    for point in CANDIDATES:
        node = point["node"]
        column = [ds[node] / speed for ds in origin_distances]
        reason = "已有同类设施" if node in existing else "所有出发点均不可达"
        allowed = node not in existing and any(map(isfinite, column))
        if allowed:
            eligible.append((point, column))
        candidate_trace.append({
            "point": point, "eligible": allowed, "reason": "可参与组合" if allowed else reason,
            "metrics": summarize(evaluate_with([column])) if allowed else None,
        })

    if len(eligible) < count:
        raise ValueError("没有足够的可行候选点，请减少新增数量")

    unserved = [i for i, time in enumerate(base["times"]) if time > minutes]
    winners = dict.fromkeys(("coverage", "time", "fair"))
    rounds = []
    for number, selected in enumerate(combinations(eligible, count), 1):
        points, columns = zip(*selected)
        result = evaluate_with(columns)
        times = result["times"]
        total = sum(t * p["pop"] for t, p in zip(times, ORIGINS) if isfinite(t))
        original_total = sum(times[i] * ORIGINS[i]["pop"] for i in unserved if isfinite(times[i]))
        covered, disconnected = result["covered"], result["disconnected"]
        objectives = {
            "coverage": [-covered, disconnected, original_total, total],
            "time": [disconnected, total, -covered],
            "fair": [disconnected, max(filter(isfinite, times), default=-inf),
                     -(result["fairness"] or 0), -covered, total],
        }
        improved = []
        for key, objective in objectives.items():
            if winners[key] is None or better(objective, winners[key]["objective"]):
                winners[key] = {
                    "key": key, "objective": objective, "points": points,
                    "metrics": result, "newCovered": covered - base["covered"],
                }
                improved.append(key)
        rounds.append({
            "number": number, "points": points, "metrics": summarize(result),
            "objectives": objectives, "improved": improved,
        })

    if base["covered"] == POPULATION:
        winners["coverage"] = {
            "key": "coverage", "points": [], "metrics": base, "newCovered": 0,
            "noNeed": True, "message": "当前已全部覆盖，无新增覆盖需求",
        }

    return {
        "base": base, "plans": winners, "combinations": len(rounds),
        "type": kind, "mode": mode, "count": count, "weights": weights,
        "minutes": minutes, "scope": scope, "medical": medical,
        "trace": {"candidates": candidate_trace, "rounds": rounds},
    }

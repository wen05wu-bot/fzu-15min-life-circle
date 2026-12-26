"use strict";
(function (root) {
  const M = root.CampusModel;
  const purposes = {
    meal: "约饭",
    food: "全部餐饮",
    chinese: "中餐",
    fast: "快餐",
    library: "图书馆",
    drink: "饮品",
    sports: "运动",
    commerce: "购物",
    culture: "书屋",
    gate: "校门集合",
    any: "全部设施",
  };
  const strategies = { fair: "公平", efficient: "效率", sync: "同步" };
  const filters = {
    meal: /中餐厅|快餐厅/,
    chinese: /中餐厅/,
    fast: /快餐厅/,
    drink: /咖啡|奶茶|茶饮|饮品|冷饮|果汁|茶坊|茶艺|蜜雪|瑞幸|茶百道/,
  };
  const gates = M.dorms.filter((d) => d.kind === "gate").map((d) => ({ ...d, id: -1 - d.id }));
  const inside = new Set();
  function inCampus({ x, y }) {
    let odd = false;
    for (const poly of M.data.boundary)
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [a, b] = poly[i],
          [c, d] = poly[j];
        if (b > y != d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd;
      }
    return odd;
  }
  for (const f of M.facilities) if (inCampus(M.nodes[f.node])) inside.add(f.id);
  // 起点编号与会合目的地编号独立。沿用原楼栋、校门 ID，旧分享链接仍有效。
  const categories = {
    all: "全部点位",
    building: "楼栋",
    gate: "校门",
    ...Object.fromEntries(M.types.map((t) => [t.id, t.name])),
    plan: "候选点（模拟）",
  };
  const origins = [
    ...M.dorms.map((d) => ({ ...d, detail: d.group })),
    ...[...M.facilities]
      .sort((a, b) => Number(inside.has(b.id)) - Number(inside.has(a.id)))
      .map((f) => ({
        ...f,
        id: 1000 + f.id,
        kind: f.type,
        detail: f.library ? "校内 · 图书馆东侧路口（参考）" : [categories[f.type], inside.has(f.id) ? "校内" : "校外", "POI " + f.id].join(" · "),
      })),
    ...M.candidates.map((f) => ({
      ...f,
      id: 3000 + f.id,
      kind: "plan",
      name: f.name + "（模拟）",
      detail: "校内路网采样 · 非现有设施",
    })),
  ];
  const byId = new Map(origins.map((d) => [d.id, d]));
  const originById = (id) => byId.get(id);
  const normalize = (s) => s.normalize("NFKC").replace(/\s/g, "").toLowerCase();
  const searchIndex = origins.map((d) => ({
    d,
    key: normalize(d.name + " " + d.detail + " " + (d.category || "") + " " + (d.aliases || []).join(" ")),
  }));
  const originGroup = d => d.kind === "plan" ? "模拟候选点" : d.inside === false ? "校外设施" : "校内地点与校门";
  function searchOrigins(query, kind = "all") {
    const key = normalize(query);
    const matches = searchIndex
      .filter(({ d, key: text }) => (kind === "all" || d.kind === kind) && text.includes(key))
      .map((item) => item.d);
    if (!key) return matches;
    const exact = resolveOrigin(query, matches);
    return exact ? [exact, ...matches.filter((d) => d !== exact)] : matches;
  }
  function resolveOrigin(query, list = origins) {
    const key = normalize(query);
    if (!key) return;
    const matches = list.filter((d) => normalize(d.name) === key || d.aliases?.some((alias) => normalize(alias) === key) || (d.number && String(d.number) === key));
    if (matches.length === 1) return matches[0];
  }
  function places(type, scope) {
    if (type === "gate") return gates;
    return M.facilities.filter(
      (f) =>
        (scope === "all" || inside.has(f.id) === (scope === "in")) &&
        (type === "any" ||
          (type === "library" && f.library) ||
          (f.type === type && !f.library) ||
          (f.type === "food" &&
            filters[type]?.test(f.category + (type === "drink" ? f.name : "")))),
    );
  }
  const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  function clock(n) {
    const t = ((Math.floor(n) % 1440) + 1440) % 1440;
    return (
      (n < 0 ? "前日 " : "") + [Math.floor(t / 60), t % 60].map((i) => String(i).padStart(2, "0")).join(":")
    );
  }
  const orders = { fair: ["max", "sum"], efficient: ["sum", "max"], sync: ["gap", "sum"] };
  function rank(rows, strategy, extra = 20) {
    const cap = strategy === "sync" ? Math.min(...rows.map((r) => r.sum)) * (1 + extra / 100) : Infinity;
    const [a, b] = orders[strategy];
    return rows
      .filter((r) => r.sum <= cap + 1e-8)
      .sort((x, y) => x[a] - y[a] || x[b] - y[b] || x.f.id - y.f.id);
  }
  // 相距 12 米以内视为同一位置，所有商户仍可单独选择。
  function group(rows) {
    const groups = [];
    for (const r of rows) {
      const n = M.nodes[r.f.node];
      const g = groups.find(([p]) => {
        const q = M.nodes[p.f.node];
        return Math.hypot(n.east - q.east, n.north - q.north) <= 12;
      });
      if (g) g.push(r);
      else groups.push([r]);
    }
    return groups;
  }
  function frontier(rows) {
    const sorted = rank(rows, "efficient"),
      out = [];
    let best = Infinity;
    for (const r of sorted)
      if (r.max < best) {
        best = r.max;
        out.push(r);
      }
    return out;
  }
  function solve(config) {
    const { members, arrival, buffer, type, scope, limit, custom, extra } = config;
    const team = members.map((p) => {
      const origin = originById(p.id),
        speed = M.speed(p.mode),
        ds = M.distancesFrom(origin.node, p.mode);
      const available = p.early ? minutes(arrival) - minutes(p.early) - buffer : Infinity;
      return { ...p, origin, speed, ds, available, budget: Math.min(custom ? p.limit : limit, available) };
    });
    const all = [];
    for (const f of places(type, scope)) {
      const times = team.map((p) => p.ds[f.node] / p.speed);
      const max = Math.max(...times);
      if (!Number.isFinite(max)) continue;
      const sum = times.reduce((a, b) => a + b, 0);
      const departures = times.map((t) => clock(minutes(arrival) - buffer - t));
      all.push({ f, times, max, sum, departures, gap: max - Math.min(...times) });
    }
    const allowed = all.filter((r) => team.every((p, i) => r.times[i] <= p.available));
    const rows = allowed.filter((r) => team.every((p, i) => r.times[i] <= p.budget));
    const choices = {},
      groups = {};
    for (const key in strategies) {
      choices[key] = rank(rows, key, extra);
      groups[key] = group(choices[key]).slice(0, 3);
    }
    const threshold = Math.min(...allowed.map((r) => r.max));
    return { team, rows, all, choices, groups, threshold, front: frontier(rows) };
  }
  // 沿距离严格递减的最短路边回溯，复用主模型缓存，不改动原有距离数组。
  let adj;
  function route(p, target) {
    if (!adj) {
      adj = M.nodes.map(() => []);
      for (const e of M.edges) {
        adj[e.a].push(e);
        adj[e.b].push(e);
      }
    }
    if (!Number.isFinite(p.ds[target])) return [];
    const path = [];
    let u = target;
    while (true) {
      path.push({ ...M.nodes[u], time: p.ds[u] / p.speed });
      if (u === p.origin.node) break;
      const edge = adj[u].find((e) => {
        const v = e.a === u ? e.b : e.a;
        return (
          (p.mode !== "bike" || e.bike) &&
          p.ds[v] < p.ds[u] &&
          Math.abs(p.ds[v] + e.meters - p.ds[u]) < 1e-6
        );
      });
      if (!edge) throw Error("最短路不连续");
      path.at(-1).assumed = !!edge.assumed;
      path.at(-1).connector = !!edge.connector;
      u = edge.a === u ? edge.b : edge.a;
    }
    return path.reverse();
  }
  // 将双端可达区间拆为事件。先合并同一成员的重叠区间，每段只计一次。
  function intervals(e, team, time, emit) {
    const events = [];
    for (const p of team) {
      if (p.mode === "bike" && !e.bike) continue;
      const d = Math.min(p.budget, time) * p.speed;
      const left = (d - p.ds[e.a]) / e.meters,
        right = 1 - (d - p.ds[e.b]) / e.meters;
      if (left >= right || left >= 1 || right <= 0) events.push([0, 1], [1, -1]);
      else {
        if (left > 0) events.push([0, 1], [left, -1]);
        if (right < 1) events.push([right, 1], [1, -1]);
      }
    }
    let count = 0,
      last = 0;
    for (const [x, change] of events.sort((a, b) => a[0] - b[0])) {
      if (count && x > last) emit(last, x, count);
      count += change;
      last = x;
    }
  }
  function firstRoad(team, edges) {
    const has = (t) =>
      edges.some((e) => {
        let yes = false;
        intervals(e, team, t, (_a, _b, k) => {
          if (k === team.length) yes = true;
        });
        return yes;
      });
    let lo = 0,
      hi = Math.max(...team.map((p) => p.budget));
    if (!has(hi)) return Infinity;
    while (hi - lo > 0.005) {
      const mid = (hi + lo) / 2;
      if (has(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }
  const api = {
    origins,
    originGroup,
    categories,
    originById,
    searchOrigins,
    resolveOrigin,
    purposes,
    strategies,
    places,
    minutes,
    clock,
    rank,
    frontier,
    solve,
    route,
    intervals,
    firstRoad,
  };
  root.MeetModel = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window === "undefined" ? globalThis : window);

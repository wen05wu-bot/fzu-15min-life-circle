// 地图点位检索、最短路回溯、可达路段绘制。距离和推荐均来自 FastAPI。
export function meetingGeometry(M) {
  const inside = new Set(M.inside);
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

  return { origins, originGroup, categories, originById, searchOrigins, resolveOrigin, route, intervals, firstRoad }
}

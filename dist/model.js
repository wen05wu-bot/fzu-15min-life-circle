(function(root) {
  "use strict";
  /* 服务分类与默认需求权重。顺序也用于归一化权重数组。 */
  const types = [{ id: "food", name: "餐饮", icon: "♨", color: "#c89557", weight: 30 }, { id: "medical", name: "医疗", icon: "✚", color: "#cc896d", weight: 20 }, { id: "sports", name: "体育", icon: "◇", color: "#879d69", weight: 10 }, { id: "commerce", name: "商业", icon: "▱", color: "#b59a66", weight: 20 }, { id: "culture", name: "文化", icon: "▤", color: "#819b9b", weight: 20 }];
  const data = root.FZU_DATA;
  /* 浏览器入口是 FZU_DATA。dorms 同时包含楼栋与校门，字段名沿用早期版本。 */
  const { nodes, edges, dorms, facilities, candidates } = data;
  const blocked = () => false;
  // 图书馆单独供个人查询。总览、均衡度和选址始终使用原来的 69 个起点。
  const facilityById = new Map(facilities.map((f) => [f.id, f]));
  const library = facilities.find((f) => f.library);
  const origins = [...dorms, { ...library, id: dorms.length, group: "教学区", kind: "library" }];
  let minutes = 15, scope = "all", medical = "all", active = facilities;
  function configure(options = {}) {
    const next = options.minutes ?? 15, range = options.scope ?? "all", care = options.medical ?? "all";
    if (![5, 10, 15, 20].includes(next) || !["all", "in"].includes(range) ||
        !["all", "pharmacy", "clinic"].includes(care)) throw Error("分析参数无效");
    minutes = next;
    if (range === scope && medical === care) return;
    scope = range;
    medical = care;
    active = facilities.filter((f) => (scope === "all" || f.inside) &&
      (f.type !== "medical" || medical === "all" || f.services.includes(medical)));
    nearCache.clear();
  }
  /* 将路段拆成两条邻接记录。记录依次保存邻点、长度（米）、骑行属性和道路补全标记。 */
  const adjacency = nodes.map(() => []);
  edges.forEach((e) => {
    adjacency[e.a].push([e.b, e.meters, e.bike, !!e.assumed]);
    adjacency[e.b].push([e.a, e.meters, e.bike, !!e.assumed]);
  });
  /* 按起点节点和出行方式缓存单源距离。结果按节点编号索引，单位为米。 */
  const cache = /* @__PURE__ */ new Map();
  /* 二叉最小堆实现 Dijkstra。每次扩展当前最短节点，旧堆条目通过代价判断跳过。 */
  function distancesFrom(source, mode = "walk") {
    const key = source + ":" + mode;
    if (cache.has(key)) return cache.get(key);
    const d = new Float64Array(nodes.length).fill(Infinity);
    d[source] = 0;
    const heap = [];
    /* 堆条目为 [累计路长, 节点编号]。插入向上调整，取出后由末尾元素向下调整。 */
    function push(pair) {
      let i = heap.length;
      heap.push(pair);
      while (i) {
        let p = i - 1 >> 1;
        if (heap[p][0] <= pair[0]) break;
        heap[i] = heap[p];
        i = p;
      }
      heap[i] = pair;
    }
    function pop() {
      const first = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let c = i * 2 + 1;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[i] = heap[c];
          i = c;
        }
        heap[i] = last;
      }
      return first;
    }
    /* 松弛相邻边时，骑行跳过 bike 为假的路段。无法到达的节点距离保留为 Infinity。 */
    push([0, source]);
    while (heap.length) {
      const [cost, u] = pop();
      if (cost !== d[u]) continue;
      for (const [v, len, bike, assumed] of adjacency[u]) {
        if (mode === "bike" && !bike) continue;
        const alt = cost + len;
        if (alt < d[v]) {
          d[v] = alt;
          push([alt, v]);
        }
      }
    }
    // 多人会合允许从全部 POI 出发，限制缓存，避免连续换点时累积数百 MB。
    if (cache.size >= 192) cache.delete(cache.keys().next().value);
    cache.set(key, d);
    return d;
  }
  /* 兼容旧的 distances[节点编号] 调用。默认查询步行距离。 */
  const distances = new Proxy({}, { get: (_, key) => distancesFrom(Number(key)) });
  const distance = (a, b, mode = "walk") => distancesFrom(a, mode)[b];
  const nearCache = /* @__PURE__ */ new Map();
  /* 当前每个出发点的 pop 均为 1，所以 population 表示等权点数。速度单位为米/分钟。 */
  const population = dorms.reduce((s, d) => s + d.pop, 0);
  const speed = (mode) => mode === "bike" ? 200 : 80;
  /* 将各类需求权重归一化为比例。全部为零时返回 null，由调用方处理。 */
  function normalize(weights) {
    const w = types.map((t) => Math.max(0, Number(weights[t.id]) || 0)), sum = w.reduce((a, b) => a + b, 0);
    return sum > 0 ? w.map((v) => v / sum) : null;
  }
  /* 缓存现有同类设施的最短距离。临时新增的 extra 节点只参与本次比较，最后把米换成分钟。 */
  function nearest(node, type, mode = "walk", extra = []) {
    const key = node + ":" + type + ":" + mode;
    let m = nearCache.get(key);
    if (m === void 0) {
      m = Infinity;
      const ds = distancesFrom(node, mode);
      for (const f of active) if (f.type === type) m = Math.min(m, ds[f.node]);
      nearCache.set(key, m);
    }
    for (const n of extra) m = Math.min(m, distance(node, n, mode));
    return m / speed(mode);
  }
  /* 按出发点权重累加成对得分差，再归一化为基尼系数。所有得分为零时返回 null。 */
  function weightedGini(scores) {
    const mean = scores.reduce((s, v, i) => s + v * dorms[i].pop, 0) / population;
    if (mean <= 0) return null;
    let n = 0;
    for (let i = 0; i < dorms.length; i++) for (let j = 0; j < dorms.length; j++) n += dorms[i].pop * dorms[j].pop * Math.abs(scores[i] - scores[j]);
    return n / (2 * population * population * mean);
  }
  /* 按 1 / (1 + 时间 / minutes) 计算连续服务便利度，与需求权重相乘后求和。该得分用于均衡度。 */
  function serviceScores(mode, weights, type = null, extra = []) {
    const w = normalize(weights);
    if (!w) throw new Error("请至少设置一项非零需求权重");
    return dorms.map((d) => types.reduce((sum, t, i) => sum + (w[i] ? w[i] / (1 + nearest(d.node, t.id, mode, t.id === type ? extra : []) / minutes) : 0), 0));
  }
  /* 在同一组出发点上评价某一类设施。统计 所选时限覆盖、平均与最远时间，并按连续得分计算均衡度。 */
  function evaluate(type, mode, weights, extra = []) {
    const w = normalize(weights);
    if (!w) throw new Error("请至少设置一项非零需求权重");
    const times = dorms.map((d) => nearest(d.node, type, mode, extra));
    const scores = dorms.map((d) => types.reduce((s, t, i) => s + (nearest(d.node, t.id, mode, t.id === type ? extra : []) <= minutes ? w[i] : 0), 0));
    const covered = dorms.reduce((s, d, i) => s + (times[i] <= minutes ? d.pop : 0), 0);
    const disconnected = dorms.reduce((s, d, i) => s + (!Number.isFinite(times[i]) ? d.pop : 0), 0);
    /* 总体平均时间包含超过 所选时限的可达点。存在不连通点时返回 null。 */
    const avg = disconnected ? null : times.reduce((s, t, i) => s + t * dorms[i].pop, 0) / population;
    const travelScores = serviceScores(mode, weights, type, extra), gini = weightedGini(travelScores);
    return { times, scores, travelScores, maxTime: Math.max(...times), covered, coverage: covered / population * 100, avg, gini, fairness: gini === null ? null : (1 - gini) * 100, disconnected };
  }
  /* 单个起点的个人指数是 所选时限内可达类别的归一化权重之和，再换算至百分制。 */
  function personal(dormId, mode, weights) {
    const w = normalize(weights);
    if (!w) return null;
    return types.reduce((s, t, i) => s + (nearest(origins[dormId].node, t.id, mode) <= minutes ? w[i] : 0), 0) * 100;
  }
  /* 从校内候选点中选择 1–3 处。每组都保留现有设施，同时比较覆盖、时间和公平目标。 */
  function optimize(type, mode, weights, count) {
    if (!Number.isInteger(count) || count < 1 || count > 3) throw new Error("新增设施数量应为1至3个");
    const base = evaluate(type, mode, weights);
    const existing = new Set(active.filter((f) => f.type === type).map((f) => f.node));
    /* 候选节点须能从至少一个出发点到达，且该节点上没有现有同类设施。 */
    const eligible = candidates.filter((c) => !existing.has(c.node) && dorms.some((d) => Number.isFinite(distance(d.node, c.node, mode))));
    if (eligible.length < count) throw new Error("没有足够的可行候选点，请减少新增数量");
    const unserved = dorms.map((d, i) => i).filter((i) => base.times[i] > minutes);
    const best = { coverage: null, time: null, fair: null };
    let combinations = 0;
    const summary = (m) => ({ covered: m.covered, coverage: m.coverage, avg: m.avg, maxTime: m.maxTime, fairness: m.fairness, disconnected: m.disconnected });
    /* trace 记录候选点筛选、逐点指标和组合评价，供过程面板回放。 */
    const trace = { candidates: candidates.map((c) => ({ point: c, eligible: eligible.includes(c), reason: existing.has(c.node) ? "已有同类设施" : !eligible.includes(c) ? "所有出发点均不可达" : "可参与组合", metrics: eligible.includes(c) ? summary(evaluate(type, mode, weights, [c.node])) : null })), rounds: [] };
    /* 逐项最小化目标数组。需要最大化的指标取负值，误差在阈值内的项按并列处理。 */
    function better(a, b) {
      for (let i = 0; i < a.length; i++) {
        if (a[i] === b[i]) continue;
        if (a[i] < b[i] - 1e-9) return true;
        if (a[i] > b[i] + 1e-9) return false;
      }
      return false;
    }
    function consider(chosen) {
      combinations++;
      const m = evaluate(type, mode, weights, chosen.map((c) => c.node));
      /* 时间总量只累加可达点。不可达数量使用独立指标比较。 */
      const finiteTotal = m.times.reduce((sum, t, i) => sum + (Number.isFinite(t) ? t * dorms[i].pop : 0), 0);
      const unservedTotal = unserved.reduce((sum, i) => sum + (Number.isFinite(m.times[i]) ? m.times[i] * dorms[i].pop : 0), 0);
      /* 覆盖先比覆盖数量；时间先比不连通数量再比总时间；公平先比不连通数量再比最远可达时间。 */
      const objectives = {
        coverage: [-m.covered, m.disconnected, unservedTotal, finiteTotal],
        time: [m.disconnected, finiteTotal, -m.covered],
        fair: [m.disconnected, Math.max(...m.times.filter(Number.isFinite)), -(m.fairness ?? 0), -m.covered, finiteTotal]
      };
      const improved = [];
      for (const key of Object.keys(best)) if (!best[key] || better(objectives[key], best[key].objective)) {
        best[key] = { key, objective: objectives[key], points: [...chosen], metrics: m, newCovered: m.covered - base.covered };
        improved.push(key);
      }
      trace.rounds.push({ number: combinations, points: [...chosen], metrics: summary(m), objectives, improved });
    }
    /* 每次只从上一个索引之后选点。索引递增可以枚举无序组合并避免重复。 */
    function visit(start, chosen) {
      if (chosen.length === count) {
        consider(chosen);
        return;
      }
      for (let i = start; i <= eligible.length - (count - chosen.length); i++) visit(i + 1, [...chosen, eligible[i]]);
    }
    visit(0, []);
    /* 所有出发点已有 所选时限覆盖时，覆盖方案采用现状，其他目标照常给出组合。 */
    if (base.covered === population) best.coverage = { key: "coverage", points: [], metrics: base, newCovered: 0, noNeed: true, message: "当前已全部覆盖，无新增覆盖需求" };
    return { base, plans: best, combinations, type, mode, count, minutes, scope, medical, weights: { ...weights }, trace };
  }
  /* 同一套模型供浏览器页面和 Node.js 回归检查使用。 */
  const api = { configure, origins, library, facilityById, get active() { return active; }, types, nodes, edges, distances, dorms, facilities, candidates, population, normalize, nearest, weightedGini, serviceScores, evaluate, personal, optimize, speed, blocked, distance, distancesFrom, data };
  root.CampusModel = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

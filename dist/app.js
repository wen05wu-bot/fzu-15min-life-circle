"use strict";
/* 页面控制器。CampusModel 由 model.js 提供，$ 用页面元素的 ID 查找 DOM。 */
const M = CampusModel, $ = (id) => document.getElementById(id);
/* 保存已生效的分析条件与地图视口。调整滑块只更新 draftWeights，点击重新计算才应用。 */
const state = { dorm: 5, type: "medical", personalized: false, mode: "walk", weights: Object.fromEntries(M.types.map((t) => [t.id, t.weight])), layer: true, view: "overview", simulation: null, plan: "coverage", zoom: 2.8, panX: 0, panY: 0 };
let draftWeights = { ...state.weights };
const names = { meeting: "多人会合", overview: "生活圈总览", personal: "我的生活圈", simulation: "智能选址模拟", comparison: "方案对比" };
const titles = { meeting: "一起去哪儿？", overview: "生活圈总览", personal: "我的生活圈", simulation: "智能选址", comparison: "方案对比" };
const subtitles = { meeting: "", overview: "", personal: "64栋楼与5个校门 · 出发点等权评价", simulation: "", comparison: "相同参数下的现状与选址结果" };
const objectiveNames = { coverage: "覆盖优先", time: "时间优先", fair: "公平优先" };
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => Math.round(n).toLocaleString("zh-CN"), fixed = (n) => n === null || !Number.isFinite(n) ? "-" : n.toFixed(1);
let toastTimer, popupTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3500);
}
/* 同步顶部导航、页面标题、滚动目标和 URL 的片段。 */
function setView(view, scroll = true) {
  state.view = view;
  $("meet").hidden = view !== "meeting";
  $("mainContent").hidden = view === "meeting";
  document.querySelector(".skip-link").href = view === "meeting" ? "#meet" : "#workbench";
  document.body.dataset.view = view;
  // 选址评估全部出发点，隐藏仅影响个人地图预览的控件，保留原选择。
  document.querySelector(".origin-group").hidden = view === "simulation";
  $("settingsTitle").textContent = view === "simulation" ? "选址设置" : "生活圈设置";
  if (view === "personal") $("preferences").open = true;
  document.querySelectorAll(".site-nav [data-view]").forEach((b) => {
    const active = b.dataset.view === view;
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  $("crumb").textContent = names[view];
  $("pageTitle").textContent = titles[view];
  $("pageSubtitle").textContent = subtitles[view];
  $("pageSubtitle").hidden = !subtitles[view];
  if (scroll) {
    if (view === "comparison") $("comparisonSection").scrollIntoView({ behavior: "smooth", block: "start" });
    else if (view === "simulation") document.querySelector(".controls").scrollIntoView({ behavior: "smooth", block: "start" });
    else if (view === "personal") $("preferences").scrollIntoView({ behavior: "smooth", block: "center" });
    else {
      document.querySelector(".sidebar").scrollTop = 0;
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }
  if (scroll || view !== "meeting") history.replaceState(null, "", "#" + view);
  window.dispatchEvent(new CustomEvent("atlas-view", {detail: view}));
}
/* 服务类别、出行方式或偏好发生变化后，清空按旧条件计算的方案。 */
function clearSimulation() {
  if (state.simulation) {
    state.simulation = null;
    renderComparison();
    toast("参数已更新，请重新运行选址模拟");
  }
}
function changed() {
  clearSimulation();
  update();
}
/* 按生活区分组生成出发点选项，并匹配楼号或分区名。筛选时保留当前选择。 */
function renderOriginOptions(query = "") {
  const entries = window.BUILDING_CATALOG.buildings.map((b) => ({ value: b.originId === null ? "pending:" + b.number : String(b.originId), name: b.name, group: b.schematicGroup, label: b.name })).concat(M.dorms.filter((d) => d.kind !== "building").map((d) => ({ value: String(d.id), name: d.name, group: "校门", label: d.name })));
  const matches = (d) => !query || (d.name + d.group).includes(query);
  const groups = [...new Set(entries.map((d) => d.group))];
  $("dorm").innerHTML = groups.map((group) => {
    const items = entries.filter((d) => d.group === group && (d.value === String(state.dorm) || matches(d)));
    return items.length ? '<optgroup label="' + esc(group) + '">' + items.map((d) => '<option value="' + d.value + '">' + esc(d.label) + "</option>").join("") + "</optgroup>" : "";
  }).join("");
  $("dorm").value = String(state.dorm);
  const hits = entries.filter(matches).length;
  $("originSearchHint").textContent = hits ? "匹配 " + hits + " 项 · 所有楼栋均可选作出发点" : "未找到该楼号，已保留当前出发点";
}
renderOriginOptions();
$("originSearch").oninput = (e) => renderOriginOptions(e.target.value.trim());
/* 地图视图预设只更新缩放和平移。移动视口时无需重算最短距离。 */
function focusResidential() {
  const v = M.data.residentialView;
  state.zoom = Math.min(4, 740 / (v.height + 75));
  state.panX = v.cx - 500;
  state.panY = v.cy - 370;
  applyViewport();
}
$("residentialView").onclick = focusResidential;
$("surroundingsView").onclick = () => {
  const [a, b] = M.data.surroundings.bounds;
  state.panX = (a[0] + b[0]) / 2 - 500;
  state.panY = (a[1] + b[1]) / 2 - 370;
  state.zoom = 740 / (Math.abs(b[1] - a[1]) + 40);
  applyViewport();
};
$("campusView").onclick = () => {
  state.zoom = 1.6;
  state.panX = 0;
  state.panY = 0;
  applyViewport();
};
$("expandMap").onclick = () => {
  const expanded = document.querySelector(".map-column").classList.toggle("expanded-map");
  $("expandMap").textContent = expanded ? "退出大图" : "展开地图";
  $("expandMap").setAttribute("aria-pressed", expanded);
  applyViewport();
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.querySelector(".map-column").classList.remove("expanded-map");
    $("expandMap").textContent = "展开地图";
    $("expandMap").setAttribute("aria-pressed", "false");
  }
});
/* 按模型定义创建五类设施按钮和权重滑块。单类分析和个性化分析互斥。 */
$("categories").innerHTML = M.types.map((t) => `<button class="category ${t.id === state.type ? "selected" : ""}" data-type="${t.id}" aria-pressed="${t.id === state.type}">${uiIcon(t.id, 18)}${t.name}</button>`).join("");
$("weights").innerHTML = M.types.map((t) => `<label class="weight-row"><span>${t.name}</span><input type="range" min="0" max="100" value="${t.weight}" id="weight-${t.id}" aria-label="${t.name}需求权重"><output id="weight-out-${t.id}" for="weight-${t.id}">${t.weight}%</output></label>`).join("");
$("dorm").addEventListener("change", (e) => {
  state.dorm = Number(e.target.value);
  update();
  const n = M.nodes[M.dorms[state.dorm].node];
  state.panX = n.x - 500;
  state.panY = n.y - 370;
  applyViewport();
});
document.querySelectorAll("[data-type]").forEach((b) => b.addEventListener("click", () => {
  state.type = b.dataset.type;
  state.personalized = false;
  $("preferences").open = false;
  changed();
}));
function setMode(mode) {
  state.mode = mode;
  changed();
}
$("walk").onclick = () => setMode("walk");
$("bike").onclick = () => setMode("bike");
M.types.forEach((t) => $("weight-" + t.id).addEventListener("input", (e) => {
  draftWeights[t.id] = Number(e.target.value);
  renderWeightDraft();
}));
function restoreWeights(apply = false) {
  draftWeights = Object.fromEntries(M.types.map((t) => [t.id, t.weight]));
  M.types.forEach((t) => $("weight-" + t.id).value = t.weight);
  if (apply) {
    state.weights = { ...draftWeights };
    changed();
  } else renderWeightDraft();
}
$("defaultWeights").onclick = () => restoreWeights();
/* 把校验通过的草稿权重应用到模型，并切换到个性化需求模式。 */
$("recalculate").onclick = () => {
  if (!M.normalize(draftWeights)) {
    toast("请至少设置一项非零需求权重");
    return;
  }
  state.weights = { ...draftWeights };
  state.personalized = true;
  changed();
  $("weightMessage").textContent = "个性化模式已应用，设施类别已取消选中";
  toast("生活圈已重新计算，地图仅显示15分钟内可达设施");
};
$("reset").onclick = () => {
  Object.assign(state, { dorm: 5, type: "medical", personalized: false, mode: "walk", layer: true, zoom: 2.8, panX: 0, panY: 0 });
  $("originSearch").value = "";
  renderOriginOptions();
  focusResidential();
  $("dorm").value = state.dorm;
  $("count").value = 3;
  $("objective").value = "coverage";
  restoreWeights(true);
  toast("已恢复默认分析设置");
};
$("layers").onclick = () => {
  state.layer = !state.layer;
  $("layers").setAttribute("aria-pressed", state.layer);
  drawMap();
};
document.querySelectorAll(".site-nav [data-view]").forEach((b) => b.onclick = () => setView(b.dataset.view));
document.querySelector(".brand").onclick = (e) => {
  e.preventDefault();
  setView("overview");
};
for (const id of ["help", "methodNav", "methodFooter"]) $(id).onclick = () => $("methodDialog").showModal();
for (const id of ["closeDialog", "understood"]) $(id).onclick = () => $("methodDialog").close();
$("methodDialog").addEventListener("click", (e) => {
  if (e.target === $("methodDialog")) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
  }
});
$("minus").onclick = () => $("count").value = Math.max(1, (Number($("count").value) || 1) - 1);
$("plus").onclick = () => $("count").value = Math.min(3, (Number($("count").value) || 1) + 1);
$("count").addEventListener("change", () => {
  const n = Number($("count").value);
  if (!Number.isInteger(n) || n < 1 || n > 3) {
    $("count").value = Math.max(1, Math.min(3, Math.round(n) || 1));
    toast("演示版支持新增1至3个设施");
  }
});
$("startSim").onclick = () => {
  setView("simulation");
  $("simulate").focus({ preventScroll: true });
};
/* 运行单类设施选址。先让加载状态呈现，再计算三种目标的最优组合。 */
$("simulate").onclick = async () => {
  if (state.personalized) {
    toast("选址模拟需先选择一个设施类别");
    return;
  }
  if (!M.normalize(state.weights)) {
    toast("请至少设置一项非零需求权重");
    return;
  }
  const count = Number($("count").value);
  if (!Number.isInteger(count) || count < 1 || count > 3) {
    toast("新增设施数量应为1至3个");
    $("count").focus();
    return;
  }
  $("simulate").disabled = true;
  $("simulate").innerHTML = '<span class="loading-dot"></span>正在比较候选方案…';
  await new Promise((r) => setTimeout(r, 80));
  try {
    state.simulation = M.optimize(state.type, state.mode, activeWeights(), count);
    state.plan = $("objective").value;
    renderComparison();
    drawMap();
    toast(`已比较 ${fmt(state.simulation.combinations)} 种组合，选择方案后返回地图查看推荐位置`);
    setView("comparison");
  } catch (e) {
    toast(e.message);
  } finally {
    $("simulate").disabled = false;
    $("simulate").innerHTML = "运行选址模拟 " + uiIcon("arrow");
  }
};
/* 百分比显示归一化后的预览。pending 用来提示当前设置尚未应用。 */
function renderWeightDraft() {
  const w = M.normalize(draftWeights), pending = M.types.some((t) => draftWeights[t.id] !== state.weights[t.id]);
  M.types.forEach((t, i) => $("weight-out-" + t.id).textContent = w ? Math.round(w[i] * 100) + "%" : "0%");
  $("weightMessage").textContent = !w ? "请至少设置一项非零权重" : pending ? "偏好已调整，点击下方按钮应用" : state.personalized ? "当前使用个性化偏好" : "当前使用设施类别；点击按钮切换为个性化";
  $("weightMessage").classList.toggle("error-message", !w);
  $("recalculate").disabled = !w;
}
/* 单类模式下仅选中类别有权重。个性化模式按已生效的权重计算。 */
function activeWeights() {
  return state.personalized ? state.weights : Object.fromEntries(M.types.map((t) => [t.id, t.id === state.type ? 100 : 0]));
}
function matchesService(f) {
  return state.personalized ? state.weights[f.type] > 0 : f.type === state.type;
}
/* 个性化覆盖要求所有正权重类别均可达，所以取各类最近设施的最长时间判定。 */
function currentMetrics() {
  const weights = activeWeights();
  if (!state.personalized) return M.evaluate(state.type, state.mode, weights);
  const requested = M.types.filter((t) => weights[t.id] > 0);
  const times = M.dorms.map((d) => Math.max(...requested.map((t) => M.nearest(d.node, t.id, state.mode))));
  const scores = M.dorms.map((d) => M.personal(d.id, state.mode, weights) / 100);
  const covered = M.dorms.reduce((sum, d, i) => sum + (times[i] <= 15 ? d.pop : 0), 0);
  const disconnected = times.some((t) => !Number.isFinite(t));
  const gini = M.weightedGini(M.serviceScores(state.mode, weights));
  return { times, scores, covered, coverage: covered / M.population * 100, avg: disconnected ? null : times.reduce((sum, t, i) => sum + t * M.dorms[i].pop, 0) / M.population, gini, fairness: gini === null ? null : (1 - gini) * 100 };
}
function update() {
  const w = M.normalize(state.weights);
  renderWeightDraft();
  document.querySelectorAll("[data-type]").forEach((b) => {
    const yes = !state.personalized && b.dataset.type === state.type;
    b.classList.toggle("selected", yes);
    b.setAttribute("aria-pressed", yes);
  });
  $("walk").classList.toggle("selected", state.mode === "walk");
  $("bike").classList.toggle("selected", state.mode === "bike");
  $("walk").setAttribute("aria-pressed", state.mode === "walk");
  $("bike").setAttribute("aria-pressed", state.mode === "bike");
  const metrics = currentMetrics();
  $("coverage").textContent = metrics ? fixed(metrics.coverage) : "-";
  $("coverageTrack").style.width = metrics ? metrics.coverage + "%" : "0%";
  $("covered").textContent = metrics ? fmt(metrics.covered) : "-";
  $("totalStudents").textContent = fmt(M.population);
  $("avgTime").textContent = metrics ? fixed(metrics.avg) : "-";
  $("fairness").textContent = metrics ? fixed(metrics.fairness) : "-";
  $("fairUnit").textContent = metrics?.fairness === null ? "服务缺失" : "/ 100";
  const type = state.personalized ? { name: "个性化服务" } : M.types.find((t) => t.id === state.type);
  $("covNote").textContent = state.personalized ? "所需类别均可达" : type.name + "设施";
  $("avgTimeNote").textContent = state.personalized ? "到所需各类最近设施的最长时间，按出发点取平均" : "到最近同类设施的最短路网时间";
  $("coverageExplain").textContent = state.personalized ? "所需各类服务均在15分钟内才算覆盖。" : "15分钟内到达至少一处该类设施即算覆盖。";
  $("uncoveredCount").textContent = M.population - metrics.covered;
  $("coveredExplain").textContent = state.personalized ? "未覆盖：至少一种所需服务超时或路网不连通。" : "未覆盖：到最近该类设施超过15分钟或路网不连通。";
  $("avgTimeNote").textContent = state.personalized ? "先取每个出发点到所需各类最近设施的最长时间，再对全部" + M.population + "点取平均。" : "全部" + M.population + "个出发点到最近该类设施的路网时间平均值，包含超过15分钟的点。";
  if (metrics.avg === null) $("avgTimeNote").textContent += "存在路网不连通，无法计算完整平均值。";
  $("selectedDormText").textContent = M.dorms[state.dorm].group + " " + M.dorms[state.dorm].name;
  const p = M.personal(state.dorm, state.mode, activeWeights());
  $("personalScore").innerHTML = (p === null ? "-" : Math.round(p)) + "<small>/100</small>";
  const missing = M.types.filter((t) => activeWeights()[t.id] > 0 && M.nearest(M.dorms[state.dorm].node, t.id, state.mode) > 15).map((t) => t.name);
  $("personalComment").textContent = p === null ? "设置需求权重后计算" : missing.length ? "有待改善：" + missing.join("、") : "所选服务均在15分钟范围内";
  /* 先计算当前起点到相关设施的路网时间，再用 15 分钟阈值同时约束列表和地图。 */
  const nearby = M.facilities.filter(matchesService).map((f) => ({ ...f, time: M.distance(M.dorms[state.dorm].node, f.node, state.mode) / M.speed(state.mode) })).sort((a, b) => (state.personalized ? state.weights[b.type] - state.weights[a.type] : 0) || a.time - b.time || a.id - b.id);
  const reachable = nearby.filter((f) => Number.isFinite(f.time) && f.time <= 15);
  $("mapDescription").textContent = type.name + " " + reachable.length + "处可达 · " + (state.mode === "walk" ? "步行" : "骑行") + "15分钟路网 · 周边通行情景";
  $("reachableCount").textContent = reachable.length;
  document.getElementById("facilityHint").textContent = "显示当前出发点15分钟内可达的全部 " + reachable.length + " 处，" + (state.personalized ? "按类别权重由高到低，同权重按通行时间排序；零权重类别不显示。" : "按通行时间排序。");
  $("facilityList").innerHTML = reachable.map((f) => `<div class="facility-item"><div class="facility-icon">${uiIcon(f.type, 20)}</div><div><strong>${esc(f.name)}</strong><p>${state.personalized ? esc(M.types.find((t) => t.id === f.type).name) + " · 偏好 " + Math.round(M.normalize(state.weights)[M.types.findIndex((t) => t.id === f.type)] * 100) + "%" : "生活圈内 · 可达"}</p></div><span>${fixed(f.time)}′</span></div>`).join("") || '<div class="facility-empty">当前出发点15分钟内暂无此类设施。</div>';
  $("layers").setAttribute("aria-pressed", state.layer);
  drawMap();
}
/* 从同一个模拟结果生成现状和三种方案。切换方案时复用计算并重新标注推荐点。 */
function renderComparison() {
  const sim = state.simulation;
  if (window.renderProcessEntry) window.renderProcessEntry(sim);
  if (!sim) {
    $("comparisonState").textContent = "运行模拟后查看完整对比";
    $("comparisonContent").innerHTML = '<div class="empty-state"><span class="empty-symbol">' + uiIcon("pin") + '</span><div><h3>还没有模拟方案</h3><p>选择设施类别和新增数量，即可同时比较覆盖、时间与公平性。</p></div><button class="button secondary" id="startSim">开始模拟 →</button></div>';
    $("startSim").onclick = () => setView("simulation");
    return;
  }
  const type = M.types.find((t) => t.id === sim.type);
  $("comparisonState").textContent = `${type.name} · 新增${sim.count}个 · ${fmt(sim.combinations)}种组合`;
  $("comparisonContent").innerHTML = '<div class="table-scroll"><table class="comparison-table"><thead><tr><th scope="col">方案</th><th scope="col">覆盖率</th><th scope="col">覆盖出发点</th><th scope="col">平均时间</th><th scope="col">最远时间</th><th scope="col">公平性</th><th scope="col">推荐位置</th><th scope="col">地图</th></tr></thead><tbody>' + [["baseline", { metrics: sim.base, points: [] }], ...Object.entries(sim.plans)].map(([key, p]) => '<tr class="' + (key === state.plan ? "selected" : "") + '"><th scope="row">' + (key === "baseline" ? "现状基线" : objectiveNames[key]) + "</th><td>" + fixed(p.metrics.coverage) + "%</td><td>" + fmt(p.metrics.covered) + " 个</td><td>" + fixed(p.metrics.avg) + " 分钟</td><td>" + fixed(p.metrics.maxTime) + " 分钟</td><td>" + fixed(p.metrics.fairness) + "</td><td>" + (p.noNeed ? esc(p.message) : p.points.map((x) => x.name).join("、")) + "</td><td>" + (key === "baseline" ? "对照" : p.noNeed ? "无需新增" : '<button class="text-button" data-plan="' + key + '">' + (key === state.plan ? "已选中 · 查看" : "查看位置") + "</button>") + "</td></tr>").join("") + "</tbody></table></div>";
  document.querySelectorAll("[data-plan]").forEach((b) => {
    if (b.dataset.plan === "baseline") return;
    b.onclick = () => {
      state.plan = b.dataset.plan;
      renderComparison();
      drawMap();
      setView("simulation", false);
      toast("地图已显示" + objectiveNames[state.plan] + "方案的推荐位置");
    };
  });
}
function popup(title, body) {
  $("mapPopup").innerHTML = `<strong>${title}</strong><p>${body}</p>`;
  $("mapPopup").hidden = false;
  clearTimeout(popupTimer);
  popupTimer = setTimeout(() => $("mapPopup").hidden = true, 5e3);
}
/* 用 SVG 分层绘制校界、底图、道路、可达线段和标记点。limit 是 15 分钟对应的米制预算。 */
function drawMap() {
  const ds = M.distancesFrom(M.dorms[state.dorm].node, state.mode), limit = 15 * M.speed(state.mode), plan = state.simulation?.plans[state.plan];
  $("mapPlanBanner").hidden = !plan;
  if (plan) $("mapPlanBanner").innerHTML = "<strong>" + objectiveNames[state.plan] + "</strong><span>" + (plan.noNeed ? esc(plan.message) : "新增" + plan.points.length + "个 · 出发点覆盖率 " + fixed(plan.metrics.coverage) + "%") + "</span>";
  let s = '<rect x="-3000" y="-3000" width="7000" height="7000" fill="#f1f3ef"/>';
  const path = (pts) => pts.map((p, i) => (i ? "L" : "M") + p[0] + " " + p[1]).join(" ") + "Z";
  s += '<path d="' + M.data.boundary.map(path).join(" ") + '" fill="#e1ebde" fill-rule="evenodd" stroke="#66846d" stroke-width="2" stroke-dasharray="7 4"/>';
  for (const p of M.data.surroundings.polygons) s += '<path d="' + path(p.points) + '" fill="#e3e7e4" stroke="#c5cfca" stroke-width=".35"/>';
  let contextRoads = "";
  for (const r of M.data.surroundings.northeastRoads || []) contextRoads += r.points.map((p, i) => (i ? "L" : "M") + p[0] + " " + p[1]).join(" ");
  s += '<path d="' + contextRoads + '" fill="none" stroke="#b0bdb5" stroke-width="2" vector-effect="non-scaling-stroke"/>';
  /* 底图绘制跳过接入边。每条可通行道路从两端分别判断，按剩余距离预算插值绘制可达部分。 */
  let roads = "", reach = "";
  for (const e of M.edges) {
    if (e.connector) continue;
    const a = M.nodes[e.a], b = M.nodes[e.b];
    roads += "M" + a.x + " " + a.y + "L" + b.x + " " + b.y;
    if (!state.layer || state.mode === "bike" && !e.bike) continue;
    for (const [u, v] of [[e.a, e.b], [e.b, e.a]]) {
      if (ds[u] > limit) continue;
      const from = M.nodes[u], to = M.nodes[v], t = Math.min(1, (limit - ds[u]) / e.meters);
      reach += "M" + from.x + " " + from.y + "L" + (from.x + (to.x - from.x) * t) + " " + (from.y + (to.y - from.y) * t);
    }
  }
  s += '<path d="' + roads + '" fill="none" stroke="#b0bdb5" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linecap="round"/><path d="' + roads + '" fill="none" stroke="#f8faf7" stroke-width="1.1" vector-effect="non-scaling-stroke"/>';
  s += '<path d="' + reach + '" fill="none" stroke="#34815b" stroke-width="2.2" vector-effect="non-scaling-stroke" opacity=".8" stroke-linecap="round"/>';
  for (const l of M.data.surroundings.labels) {
    if (l.kind === "road" && !["旗山大道", "浦兴路", "建平路", "明德路", "广兴路", "国宾大道", "高新大道", "福州大学城上街大道", "溪源宫路", "工贸路", "新上街", "邱阳东路", "邱阳西路", "沙墩路", "杨桥西路", "闽江大道"].includes(l.name)) continue;
    s += `<text class="context-label ${l.kind}" x="${l.xy[0]}" y="${l.xy[1]}" fill="${l.kind === "road" ? "#7b684d" : "#52695f"}" paint-order="stroke" stroke="#f7faf5" text-anchor="middle" pointer-events="none">${esc(l.name)}</text>`;
  }
  for (const f of M.facilities) {
    if (!matchesService(f) || !Number.isFinite(ds[f.node]) || ds[f.node] > limit) continue;
    const n = M.nodes[f.node];
    s += `<g class="map-marker" data-facility="${f.id}" tabindex="0" role="button" aria-label="查看${esc(f.name)}"><title>${esc(f.name)}</title><circle cx="${n.x}" cy="${n.y}" r="4" fill="var(--existing-facility-color)" stroke="white" stroke-width="1"/></g>`;
  }
  for (const d of M.dorms) {
    const n = M.nodes[d.node], selected = d.id === state.dorm, isBuilding = d.kind === "building";
    s += `<g class="map-marker" data-dorm="${d.id}" tabindex="0" role="button" aria-label="切换到${d.group}${d.name}"><title>${d.group} ${d.name}</title><circle cx="${n.x}" cy="${n.y}" r="${selected ? 4.5 : 2.4}" fill="${selected ? "#164a34" : isBuilding ? "#517986" : "#486e5c"}" stroke="white" stroke-width=".7"/><text x="${n.x + 3.3}" y="${n.y + 1.6}" font-size="${selected ? 5 : 4}" fill="#193b2a" paint-order="stroke" stroke="#fff" stroke-width="1.3">${isBuilding ? d.number : d.name}</text></g>`;
  }
  if (plan) for (const [i, p] of plan.points.entries()) {
    const n = M.nodes[p.node];
    s += `<g class="map-marker" data-proposed="${p.id}" tabindex="0" role="button" aria-label="查看推荐点P${i + 1}"><circle cx="${n.x}" cy="${n.y}" r="12" fill="#526db4" stroke="white" stroke-width="2"/><text x="${n.x}" y="${n.y + 4}" text-anchor="middle" font-size="10" fill="white">P${i + 1}</text></g>`;
  }
  s += '<text id="campusMapLabel" x="500" y="370" text-anchor="middle" font-size="17" fill="#4a6550" paint-order="stroke" stroke="#f5f7f2" stroke-width="3" pointer-events="none">福州大学旗山校区</text>';
  $("map").innerHTML = s;
  applyViewport();
}
/* 用标记元素的 data 属性区分出发点、现有设施和推荐点，供鼠标与键盘共用。 */
function markerAction(target) {
  const g = target.closest("[data-dorm],[data-facility],[data-proposed]");
  if (!g) return;
  if (g.dataset.dorm !== void 0) {
    state.dorm = Number(g.dataset.dorm);
    $("originSearch").value = "";
    renderOriginOptions();
    $("dorm").value = state.dorm;
    update();
    return;
  }
  if (g.dataset.facility !== void 0) {
    const f = M.facilities[Number(g.dataset.facility)], time = M.distance(M.dorms[state.dorm].node, f.node, state.mode) / M.speed(state.mode);
    popup(esc(f.name), `${M.dorms[state.dorm].name}出发<br>${state.mode === "walk" ? "步行" : "骑行"} ${fixed(time)} 分钟 · ${!Number.isFinite(time) ? "路网不连通" : time <= 15 ? "15分钟内可达" : "超出15分钟生活圈"}`);
  }
  if (g.dataset.proposed !== void 0) {
    const p = M.candidates[Number(g.dataset.proposed)], plan = state.simulation.plans[state.plan], time = M.distance(M.dorms[state.dorm].node, p.node, state.mode) / M.speed(state.mode);
    popup(esc(p.name) + " · " + objectiveNames[state.plan], `模拟新增${M.types.find((t) => t.id === state.type).name}设施<br>当前起点到达时间 ${fixed(time)} 分钟<br>方案覆盖率 ${fixed(plan.metrics.coverage)}%`);
  }
}
$("map").addEventListener("click", (e) => {
  if (!drag?.moved) markerAction(e.target);
});
$("map").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    markerAction(e.target);
  }
});
/* 根据容器宽高比与缩放状态设置 SVG viewBox，并抵消地名和楼号随地图缩放的变化。 */
function applyViewport() {
  if ($("mainContent").hidden) return;
  const rect = $("map").getBoundingClientRect(), h = 740 / state.zoom, w = h * (rect.width / Math.max(1, rect.height));
  $("map").setAttribute("viewBox", `${(1e3 - w) / 2 + state.panX} ${(740 - h) / 2 + state.panY} ${w} ${h}`);
  if ($("campusMapLabel")) $("campusMapLabel").style.display = state.zoom > 2 ? "none" : "";
  const r = $("map").getBoundingClientRect(), sf = Math.min(r.width / w, r.height / h) || 1;
  document.querySelectorAll("#map .context-label").forEach((t) => {
    t.setAttribute("font-size", 11 / sf);
    t.setAttribute("stroke-width", 3 / sf);
    t.style.display = state.zoom < 1.3 && !t.classList.contains("road") ? "none" : "";
  });
  document.querySelectorAll("#map [data-dorm] text").forEach((t) => {
    t.setAttribute("font-size", 8 / sf);
    t.setAttribute("stroke-width", 2 / sf);
  });
}
$("zoomIn").onclick = () => {
  state.zoom = Math.min(10, state.zoom + 0.6);
  applyViewport();
};
$("zoomOut").onclick = () => {
  state.zoom = Math.max(0.5, state.zoom - 0.6);
  if (state.zoom <= 1) {
    state.panX = 0;
    state.panY = 0;
  }
  applyViewport();
};
$("locate").onclick = focusResidential;
/* 从地名或标记按下时仍允许拖图，超过 4 个屏幕像素后不再触发选点。 */
let drag = null;
$("map").addEventListener("pointerdown", (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  e.preventDefault();
  const map = $("map");
  drag = {
    id: e.pointerId, x: e.clientX, y: e.clientY,
    px: state.panX, py: state.panY, scale: map.getScreenCTM().a, moved: false
  };
  // 点击时保留标记为事件目标，平移时再由地图接管。
  (e.target.closest(".map-marker") || map).setPointerCapture(e.pointerId);
});
$("map").addEventListener("pointermove", (e) => {
  if (drag?.id !== e.pointerId || !e.buttons) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) <= 4) return;
    drag.moved = true;
    $("map").setPointerCapture(e.pointerId);
  }
  state.panX = Math.max(-350, Math.min(350, drag.px - dx / drag.scale));
  state.panY = Math.max(-260, Math.min(260, drag.py - dy / drag.scale));
  applyViewport();
});
$("map").addEventListener("pointerup", (e) => {
  if (drag?.id !== e.pointerId) return;
  const finished = drag;
  setTimeout(() => { if (drag === finished) drag = null; }, 0);
});
$("map").addEventListener("pointercancel", (e) => {
  if (drag?.id === e.pointerId) drag = null;
});
/* 报告包含当前参数、权重、方案指标和逐出发点结果。 */
$("export").onclick = () => {
  if (!M.normalize(state.weights)) {
    toast("请先设置有效的需求权重");
    return;
  }
  const type = state.personalized ? { name: "个性化服务" } : M.types.find((t) => t.id === state.type), base = currentMetrics();
  const rows = [["福州大学旗山校区15分钟生活圈分析报告"], ["数据性质", "用户提供的OSM校区边界/路网、校门SHP及闽侯县WGS84 POI；候选设施为模拟"], ["设施类别", type.name], ["出行方式", state.mode === "walk" ? "步行" : "骑行"], ["速度(米/分钟)", M.speed(state.mode)], ["阈值(分钟)", 15], ["周边道路通行情景", "默认启用：旗山大道中心线近似通行，未核实人行道和过街"], ["分析起点", M.dorms[state.dorm].name], ["等权出发点总数", M.population], ["起点服务指数", fixed(M.personal(state.dorm, state.mode, activeWeights()))], [], ["类别", "归一化权重"]];
  const weights = M.normalize(activeWeights());
  M.types.forEach((t, i) => rows.push([t.name, (weights[i] * 100).toFixed(2) + "%"]));
  rows.push([], ["方案", "覆盖率(%)", "覆盖出发点(个)", "平均到达时间(分钟)", "最远到达时间(分钟)", "出发点服务均衡度(0-100)", "新增候选点"]);
  const add = (name, m, points = [], note = "") => rows.push([name, fixed(m.coverage), m.covered, fixed(m.avg), fixed(m.maxTime ?? Math.max(...m.times)), fixed(m.fairness), note || points.map((p) => p.name + " " + p.area).join("；")]);
  add("现状", base);
  if (state.simulation) {
    rows.push(["新增设施数", state.simulation.count], ["枚举组合数", state.simulation.combinations]);
    for (const [key, p] of Object.entries(state.simulation.plans)) add(objectiveNames[key], p.metrics, p.points, p.message || "");
  }
  rows.push([], ["出发点", "等权权重", "现状服务到达时间(分钟)", "现状15分钟内可达", "五类综合服务得分"]);
  M.dorms.forEach((d, i) => rows.push([d.name, d.pop, fixed(base.times[i]), base.times[i] <= 15 ? "是" : "否", fixed(base.scores[i] * 100)]));
  rows.push([], ["方法", "路网最短路径；出发点等权覆盖率与平均时间；个人指数为需求加权的二元可达性；均衡度使用1/(1+时间/15)的需求加权服务得分及等权基尼系数。"], ["数据限制", "文化类POI仅1条，路网存在断开；未提供宿舍人口。64栋楼为用户截图地标配准参考定位，非实测入口；5个校门保留源记录编号。POI接入道路使用不超过150米的直线近似，未核实围墙、门禁与营业状态。"], ["公平优先目标", "先减少不连通出发点，再最小化最远出发点通行时间；并列时依次提高均衡度、覆盖数、降低总通行时间。"]);
  /* 用 UTF-8 BOM 便于 Excel 识别中文，并将字段内的双引号按 CSV 规则转义。 */
  const csv = "\uFEFF" + rows.map((row) => row.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
  a.href = url;
  a.download = "大学城生活圈_" + type.name + "_分析报告.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
  toast("分析报告已导出，可用Excel打开");
};
/* 页面启动后恢复导航片段，绘制默认结果，并应用本机保存的外观。 */
const initial = location.hash.slice(1).split("?")[0];
if (names[initial]) setView(initial, false);
update();
/* 保存系统、浅色或深色选项。主题事件也会同步 Fluent 按钮的亮度。 */
const themeSelect = document.getElementById("theme");
themeSelect.value = localStorage.getItem("campus-theme") || "system";
function applyTheme() {
  const mode = themeSelect.value;
  document.documentElement.dataset.theme = mode === "system" ? matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" : mode;
  localStorage.setItem("campus-theme", mode);
  window.dispatchEvent(new Event("campus-theme"));
}
themeSelect.onchange = applyTheme;
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
applyTheme();
focusResidential();
new ResizeObserver(() => applyViewport()).observe($("mapCanvas"));
$("map").addEventListener("wheel", (e) => {
  if (!document.querySelector(".map-column").classList.contains("expanded-map")) return;
  e.preventDefault();
  const map = $("map"), matrix = map.getScreenCTM();
  if (!matrix) return;
  const point = map.createSVGPoint();
  point.x = e.clientX;
  point.y = e.clientY;
  /* 先求指针对应的 SVG 坐标；改变缩放后调整平移量，使这个点继续留在指针下。 */
  const anchor = point.matrixTransform(matrix.inverse()), oldZoom = state.zoom;
  const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? map.clientHeight : 1);
  const nextZoom = Math.max(0.5, Math.min(10, oldZoom * Math.exp(-Math.max(-200, Math.min(200, delta)) * 2e-3)));
  const ratio = oldZoom / nextZoom;
  state.panX = anchor.x + (500 + state.panX - anchor.x) * ratio - 500;
  state.panY = anchor.y + (370 + state.panY - anchor.y) * ratio - 370;
  state.zoom = nextZoom;
  applyViewport();
}, { passive: false });

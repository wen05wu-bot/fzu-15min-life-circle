"use strict";
/* 页面控制器。CampusModel 由 model.js 提供，$ 用页面元素的 ID 查找 DOM。 */
const M = CampusModel,
  $ = (id) => document.getElementById(id);
/* 保存已生效的分析条件与地图视口。调整滑块只更新 draftWeights，点击重新计算才应用。 */
const state = {
  dorm: 20,
  type: "culture",
  personalType: null,
  allPlaces: false,
  personalized: false,
  mode: "walk",
  weights: Object.fromEntries(M.types.map((t) => [t.id, t.weight])),
  layer: true,
  view: "overview",
  simulation: null,
  plan: "coverage",
  minutes: 15,
  scope: "all",
  medical: "all",
  zoom: 2.8,
  panX: 0,
  panY: 0,
};
let draftWeights = { ...state.weights };
const names = {
  meeting: "多人会合",
  overview: "生活圈总览",
  personal: "我的生活圈",
  simulation: "智能选址模拟",
  comparison: "方案对比",
};
const titles = {
  meeting: "一起去哪儿？",
  overview: "生活圈总览",
  personal: "我的生活圈",
  simulation: "智能选址",
  comparison: "方案对比",
};
const objectiveNames = { coverage: "覆盖优先", time: "时间优先", fair: "公平优先" };
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const fmt = (n) => Math.round(n).toLocaleString("zh-CN"),
  fixed = (n) => (n === null || !Number.isFinite(n) ? "-" : n.toFixed(1));
let toastTimer, popupTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3500);
}
/* 同步顶部导航、页面标题、滚动目标和 URL 的片段。 */

const find = (selector) => document.querySelector(selector);
const isPersonal = () => state.view === "personal";
const mobileLayout = matchMedia("(max-width:760px)");
const navOpen = (open) => {
  $("navToggle").setAttribute("aria-expanded", String(open));
  $("navigation").classList.toggle("open", open);
};
const toolsOpen = (open) => {
  $("toolToggle").setAttribute("aria-expanded", String(open));
  find(".map-actions").hidden = !open;
};
$("navToggle").onclick = () => navOpen(!$("navigation").classList.contains("open"));
$("toolToggle").onclick = () => toolsOpen(find(".map-actions").hidden);
document.addEventListener("click", (e) => {
  if (!e.target.closest(".site-nav,#navToggle")) navOpen(false);
  if (!e.target.closest("#toolToggle")) toolsOpen(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    navOpen(false);
    toolsOpen(false);
  }
});
$("showMetrics").onclick = () => $("metricsDialog").showModal();
$("hideMetrics").onclick = () => $("metricsDialog").close();
for (const id of ["downloadReport", "saveReport"]) $(id).onclick = () => $("export").click();
$("searchToggle").onclick = () => {
  const show = $("searchGroup").hidden;
  $("searchGroup").hidden = !show;
  $("searchToggle").textContent = show ? "收起查找" : "查找地点";
  $("searchToggle").setAttribute("aria-expanded", String(show));
  if (show) $("originSearch").focus();
  else {
    $("originSearch").value = "";
    renderOriginOptions();
  }
};
function setSheet(expanded) {
  $("workbench").classList.toggle("sheet-open", expanded);
  $("sheetToggle").setAttribute("aria-expanded", String(expanded));
  $("sheetToggle").setAttribute("aria-label", expanded ? "收起面板" : "展开面板");
}
$("sheetToggle").onclick = () => setSheet(!$("workbench").classList.contains("sheet-open"));
let swipeStart;
$("sheetToggle").onpointerdown = (e) => {
  swipeStart = e.clientY;
  $("sheetToggle").setPointerCapture(e.pointerId);
};
$("sheetToggle").onpointerup = (e) => {
  if (Math.abs(swipeStart - e.clientY) > 20) {
    setSheet(e.clientY < swipeStart);
    $("sheetToggle").addEventListener("click", (e) => e.stopImmediatePropagation(), {
      capture: true,
      once: true,
    });
  }
};
function setView(view, scroll = true) {
  setSheet(false);
  navOpen(false);
  toolsOpen(false);
  if (state.view === "comparison" && view !== "comparison") $("toast").classList.remove("show");
  state.view = view;
  $("mainContent").hidden = view === "meeting";
  $("meet").hidden = view !== "meeting";
  $("workbench").hidden = view === "comparison";
  $("comparisonSection").hidden = view !== "comparison";
  find(".skip-link").href =
    view === "meeting" ? "#meet" : view === "comparison" ? "#comparisonSection" : "#workbench";
  document.body.dataset.view = view;
  find(".origin-group").hidden = !isPersonal();
  $("pageTitle").textContent = titles[view];
  document.querySelectorAll(".site-nav [data-view]").forEach((b) => {
    const active = b.dataset.view === view;
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  $("mapPopup").hidden = true;
  if (scroll) history.replaceState(null, "", "#" + view);
  if (!["meeting", "comparison"].includes(view)) {
    state.layer = true;
    find(".rail-content").scrollTop = 0;
    focusDefault(false);
    update();
  } else if (view === "comparison") {
    renderComparison();
    $("comparisonSection").scrollTop = 0;
  }
  window.dispatchEvent(new CustomEvent("atlas-view", { detail: view }));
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
  if (!isPersonal() || state.simulation?.mode !== state.mode ||
      state.simulation && Object.keys(Circle.params(state)).some(key => state[key] !== state.simulation[key])) clearSimulation();
  update();
}
/* 按生活区分组生成出发点选项，并匹配楼号或分区名。筛选时保留当前选择。 */
function renderOriginOptions(query = "") {
  const entries = window.BUILDING_CATALOG.buildings
    .map((b) => ({
      value: b.originId === null ? "pending:" + b.number : String(b.originId),
      name: b.name,
      number: b.number,
      group: b.schematicGroup,
      label: b.name,
    }))
    .concat(
      M.dorms
        .filter((d) => d.kind !== "building")
        .map((d) => ({ value: String(d.id), name: d.name, group: "校门", label: d.name })),
      M.origins.filter((d) => d.library).map((d) => ({ ...d, value: String(d.id), label: d.name })),
    );
  const matches = (d) => Circle.matches(d, query);
  const groups = [...new Set(entries.map((d) => d.group))];
  $("dorm").innerHTML = groups
    .map((group) => {
      const items = entries.filter(
        (d) => d.group === group && (d.value === String(state.dorm) || matches(d)),
      );
      return items.length
        ? '<optgroup label="' +
            esc(group) +
            '">' +
            items.map((d) => '<option value="' + d.value + '">' + esc(d.label) + "</option>").join("") +
            "</optgroup>"
        : "";
    })
    .join("");
  $("dorm").value = String(state.dorm);
  const hits = entries.filter(matches).length;
  $("originSearchHint").textContent = hits
    ? "匹配 " + hits + " 项 · 所有楼栋均可选作出发点"
    : "未找到该地点，已保留当前出发点";
}
renderOriginOptions();
$("originSearch").oninput = (e) => renderOriginOptions(e.target.value.trim());
/* 地图视图预设只更新缩放和平移。移动视口时无需重算最短距离。 */

function fitMap(x, y, spanX, spanY, draw = true) {
  const aspect = $("map").clientWidth / Math.max(1, $("map").clientHeight);
  state.panX = x - 500;
  state.panY = y - 370;
  state.zoom = 740 / Math.max(spanY, spanX / (aspect || 1));
  if (draw) applyViewport();
}
function focusDefault(draw = true) {
  if (isPersonal()) {
    const n = M.nodes[M.origins[state.dorm].node];
    const span = (state.mode === "bike" ? 550 : 310) * Math.max(0.55, state.minutes / 15);
    fitMap(n.x, n.y, span * 0.86, span, draw);
  } else if (mobileLayout.matches) fitMap(463, 442, 320, 312, draw);
  else fitMap(486, 403, 355, 351, draw);
}
function focusResidential() {
  fitMap(399, 440, 172, 262);
}
$("residentialView").onclick = focusResidential;
$("teachingView").onclick = () => {
  const map = $("map").getBoundingClientRect();
  const legend = find(".map-legend").getBoundingClientRect();
  // 让南门与科技园落在图例上方，小屏同时为顶部的图层切换留空。
  const top = mobileLayout.matches ? 65 : 12;
  const bottom = legend.height ? map.bottom - legend.top + 8 : 12;
  const height = Math.max(map.height * 0.76, map.height - top - bottom);
  const scale = Math.max(0.68, Math.min(map.width / 244, height / 360));
  fitMap(552, 362 + (bottom - top) / (2 * scale), 244, map.height / scale);
};
$("surroundingsView").onclick = () => {
  const [[a, b], [c, d]] = M.data.surroundings.bounds;
  fitMap((a + c) / 2, (b + d) / 2, Math.abs(c - a) + 40, Math.abs(d - b) + 40);
};
$("campusView").onclick = () => fitMap(501, 370, 383, 425);
function expandMap(open) {
  find(".map-column").classList.toggle("expanded-map", open);
  $("expandMap").textContent = open ? "退出大图" : "展开地图";
  $("expandMap").setAttribute("aria-pressed", String(open));
  $("leaveMap").hidden = !open;
  applyViewport();
}
$("expandMap").onclick = () => expandMap(!find(".map-column").classList.contains("expanded-map"));
$("leaveMap").onclick = () => expandMap(false);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && find(".expanded-map")) expandMap(false);
});
/* 按模型定义创建五类设施按钮和权重滑块。单类分析和个性化分析互斥。 */
$("categories").innerHTML = M.types
  .map(
    (t) =>
      `<button class="category ${t.id === state.type ? "selected" : ""}" data-type="${t.id}" aria-pressed="${t.id === state.type}">${uiIcon(t.id, 18)}${t.name}</button>`,
  )
  .join("");
$("weights").innerHTML = M.types
  .map(
    (t) =>
      `<label class="weight-row"><span>${t.name}</span><input type="range" min="0" max="100" value="${t.weight}" id="weight-${t.id}" aria-label="${t.name}需求权重"><output id="weight-out-${t.id}" for="weight-${t.id}">${t.weight}%</output></label>`,
  )
  .join("");

function selectDorm(id) {
  setSheet(false);
  state.dorm = id;
  $("originSearch").value = "";
  renderOriginOptions();
  if (!$("searchGroup").hidden) $("searchToggle").click();
  if (!isPersonal()) setView("personal");
  else {
    focusDefault(false);
    update();
  }
}
$("dorm").onchange = (e) => selectDorm(Number(e.target.value));
$("originSearch").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing) return;
  const q = e.target.value.trim();
  const match = M.origins.find((d) => Circle.matches(d, q, true));
  if (match) selectDorm(match.id);
});
$("categories").onclick = (e) => {
  const b = e.target.closest("[data-type]");
  if (!b) return;
  if (isPersonal()) {
    state.personalType = !state.personalized && state.personalType === b.dataset.type ? null : b.dataset.type;
    state.personalized = false;
    state.allPlaces = false;
    $("preferences").open = false;
    update();
  } else {
    state.type = b.dataset.type;
    changed();
  }
};
function setMode(mode) {
  state.mode = mode;
  if (isPersonal()) focusDefault(false);
  changed();
}
for (const key of ["minutes", "scope", "medical"]) {
  $(key).onchange = () => {
    state[key] = key === "minutes" ? Number($(key).value) : $(key).value;
    if (isPersonal()) focusDefault(false);
    changed();
  };
}
$("walk").onclick = () => setMode("walk");
$("bike").onclick = () => setMode("bike");
M.types.forEach((t) =>
  $("weight-" + t.id).addEventListener("input", (e) => {
    draftWeights[t.id] = Number(e.target.value);
    renderWeightDraft();
  }),
);
function restoreWeights(apply = false) {
  draftWeights = Object.fromEntries(M.types.map((t) => [t.id, t.weight]));
  M.types.forEach((t) => ($("weight-" + t.id).value = t.weight));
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
  state.allPlaces = true;
  changed();
  $("weightMessage").textContent = "个性化模式已应用，设施类别已取消选中";
  toast(`生活圈已重新计算，地图仅显示${state.minutes}分钟内可达设施`);
};
$("reset").onclick = () => {
  Object.assign(state, {
    dorm: 20,
    type: "culture",
    personalType: null,
    allPlaces: false,
    personalized: false,
    mode: "walk",
    minutes: 15,
    scope: "all",
    medical: "all",
    plan: "coverage",
    layer: true,
    zoom: 2.8,
    panX: 0,
    panY: 0,
  });
  $("originSearch").value = "";
  renderOriginOptions();
  $("preferences").open = false;
  focusDefault(false);
  $("dorm").value = state.dorm;
  $("count").value = 3;
  $("objective").value = "coverage";
  clearSimulation();
  restoreWeights(true);
  toast("已恢复默认分析设置");
};

function setLayer(layer) {
  state.layer = layer;
  drawMap();
}
$("layers").onclick = () => setLayer(true);
$("facilitiesMode").onclick = () => setLayer(false);
$("allPlaces").onclick = () => {
  if (state.personalType || state.personalized) {
    state.personalized = false;
    state.personalType = null;
    state.allPlaces = false;
  } else state.allPlaces = !state.allPlaces;
  update();
};
$("methodNav").onclick = () => $("methodDialog").showModal();
document
  .querySelectorAll(".site-nav [data-view]")
  .forEach((b) => (b.onclick = () => setView(b.dataset.view)));
document.querySelector(".brand").onclick = (e) => {
  e.preventDefault();
  setView("overview");
};
for (const id of ["closeDialog", "understood"]) $(id).onclick = () => $("methodDialog").close();
$("methodDialog").addEventListener("click", (e) => {
  if (e.target === $("methodDialog")) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      e.target.close();
  }
});
function updateCount(delta) {
  $("count").value = Math.min(3, Math.max(1, (Number($("count").value) || 1) + delta));
  invalidateCount();
}
function invalidateCount() {
  if (state.simulation && state.simulation.count !== Number($("count").value)) changed();
}
$("minus").onclick = () => updateCount(-1);
$("plus").onclick = () => updateCount(1);
$("count").addEventListener("input", invalidateCount);
$("objective").onchange = () => {
  state.plan = $("objective").value;
  update();
};
$("count").addEventListener("change", () => {
  const n = Number($("count").value);
  if (!Number.isInteger(n) || n < 1 || n > 3) {
    $("count").value = Math.max(1, Math.min(3, Math.round(n) || 1));
    toast("演示版支持新增1至3个设施");
  }
  invalidateCount();
});
$("startSim").onclick = () => {
  setView("simulation");
  $("simulate").focus({ preventScroll: true });
};
/* 运行单类设施选址。先让加载状态呈现，再计算三种目标的最优组合。 */
$("simulate").onclick = async () => {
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
    if (state.view !== "simulation" || count !== Number($("count").value)) return;
    state.simulation = M.optimize(state.type, state.mode, activeWeights(), count);
    state.plan = $("objective").value;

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
  const w = M.normalize(draftWeights),
    pending = M.types.some((t) => draftWeights[t.id] !== state.weights[t.id]);
  M.types.forEach((t, i) => ($("weight-out-" + t.id).textContent = w ? Math.round(w[i] * 100) + "%" : "0%"));
  $("weightMessage").textContent = !w
    ? "请至少设置一项非零权重"
    : pending
      ? "偏好已调整，点击下方按钮应用"
      : customMode()
        ? "当前使用个性化偏好"
        : "当前使用设施类别；点击按钮切换为个性化";
  $("weightMessage").classList.toggle("error-message", !w);
  $("recalculate").disabled = !w;
}
/* 单类模式下仅选中类别有权重。个性化模式按已生效的权重计算。 */
function activeWeights() {
  if (customMode()) return state.weights;
  const category = isPersonal() ? state.personalType : state.type;
  return Object.fromEntries(M.types.map((t) => [t.id, !category || t.id === category ? 100 : 0]));
}

function customMode() {
  return isPersonal() && state.personalized;
}
function selectedType() {
  return !isPersonal()
    ? M.types.find((t) => t.id === state.type)
    : customMode()
      ? { name: "个性化服务" }
      : M.types.find((t) => t.id === state.personalType) || { name: "全部类别" };
}
function currentMetrics() {
  const weights = activeWeights();
  if (!isPersonal() || (!customMode() && state.personalType))
    return M.evaluate(isPersonal() ? state.personalType : state.type, state.mode, weights);
  const requested = M.types.filter((t) => weights[t.id] > 0);
  const times = M.dorms.map((d) => Math.max(...requested.map((t) => M.nearest(d.node, t.id, state.mode))));
  const scores = M.dorms.map((d) => M.personal(d.id, state.mode, weights) / 100);
  const covered = M.dorms.reduce((sum, d, i) => sum + (times[i] <= state.minutes ? d.pop : 0), 0);
  const disconnected = times.some((t) => !Number.isFinite(t));
  const gini = M.weightedGini(M.serviceScores(state.mode, weights));
  return {
    times,
    scores,
    covered,
    coverage: (covered / M.population) * 100,
    avg: disconnected ? null : times.reduce((sum, t, i) => sum + t * M.dorms[i].pop, 0) / M.population,
    gini,
    fairness: gini === null ? null : (1 - gini) * 100,
  };
}
function update() {
  M.configure(state);
  for (const key of ["minutes", "scope", "medical"]) $(key).value = state[key];
  find(".medical-filter").hidden = selectedType().id !== "medical" && state.medical === "all";
  const hint = Circle.dataHint(state.type, M.active.filter(f => f.type === state.type).length);
  $("coverageHint").textContent = hint;
  find(".simulation-intro p").textContent = hint + "。按 64 栋楼和 5 个校门等权评估。";
  const plan = state.simulation?.plans[state.plan];
  $("impact").hidden = !plan;
  if (plan) {
    const result = Circle.changeList(state.simulation, plan, M.dorms);
    $("impact").innerHTML = "<summary>" + objectiveNames[state.plan] + " · 新增覆盖 " + result.improved.length +
      " 个</summary><p>现状 " + state.simulation.base.covered + " → 方案 " + plan.metrics.covered + " ／ " + M.population +
      " 个起点</p><p>新增覆盖 " + result.improved.length + " 个<br>" + esc(result.improved.join("、") || "无") +
      "</p><p>仍未覆盖 " + result.missing.length + " 个<br>" + esc(result.missing.join("、") || "无") + "</p>";
  } else $("impact").open = false;
  renderWeightDraft();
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
  const type = selectedType();
  $("covNote").textContent =
    customMode() || (isPersonal() && !state.personalType) ? "所需类别均可达" : type.name + "设施";
  $("avgTimeNote").textContent =
    customMode() || (isPersonal() && !state.personalType)
      ? "到所需各类最近设施的最长时间，按出发点取平均"
      : "到最近同类设施的最短路网时间";
  $("coverageExplain").textContent =
    customMode() || (isPersonal() && !state.personalType)
      ? `所需各类服务均在${state.minutes}分钟内才算覆盖。`
      : `${state.minutes}分钟内到达至少一处该类设施即算覆盖。`;
  $("uncoveredCount").textContent = M.population - metrics.covered;
  $("coveredExplain").textContent =
    customMode() || (isPersonal() && !state.personalType)
      ? "未覆盖：至少一种所需服务超时或路网不连通。"
      : `未覆盖：到最近该类设施超过${state.minutes}分钟或路网不连通。`;
  $("avgTimeNote").textContent =
    customMode() || (isPersonal() && !state.personalType)
      ? "先取每个出发点到所需各类最近设施的最长时间，再对全部" + M.population + "点取平均。"
      : "全部" + M.population + `个出发点到最近该类设施的路网时间平均值，包含超过${state.minutes}分钟的点。`;
  if (metrics.avg === null) $("avgTimeNote").textContent += "存在路网不连通，无法计算完整平均值。";
  const p = M.personal(state.dorm, state.mode, activeWeights());
  $("personalScore").innerHTML = (p === null ? "-" : Math.round(p)) + "<small>/100</small>";
  const missing = M.types
    .filter((t) => activeWeights()[t.id] > 0 && M.nearest(M.origins[state.dorm].node, t.id, state.mode) > state.minutes)
    .map((t) => t.name);
  $("personalComment").textContent =
    p === null
      ? "设置需求权重后计算"
      : missing.length
        ? "有待改善：" + missing.join("、")
        : `所选服务均在${state.minutes}分钟范围内`;

  const origin = M.origins[state.dorm],
    ds = M.distancesFrom(origin.node, state.mode),
    speed = M.speed(state.mode);
  $("originName").textContent = origin.name;
  $("originArea").textContent = origin.group;
  $("originNote").textContent = isPersonal() && origin.library ? "图书馆按东侧环路估算，入口未实测。" : "";
  const all = M.active
    .filter((f) => ds[f.node] <= state.minutes * speed)
    .sort((a, b) => ds[a.node] - ds[b.node] || a.id - b.id);
  const byType = new Map(M.types.map((t) => [t.id, all.filter((f) => f.type === t.id)]));
  $("categoryLabel").textContent = isPersonal() ? state.minutes + " 分钟内可达" : state.view === "simulation" ? "现状覆盖率" : "设施覆盖率";
  $("serviceNote").textContent = isPersonal() ? `共 ${all.length} 处设施` : "";
  $("categories")
    .querySelectorAll("button")
    .forEach((b, i) => {
      const t = M.types[i],
        on = isPersonal() ? !customMode() && t.id === state.personalType : t.id === state.type;
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("selected", on);
      if (isPersonal())
        b.innerHTML = `<span class="kind ${t.id}">${uiIcon(t.id, 21)}</span>${t.name}<b>${byType.get(t.id).length}</b>`;
      else {
        const ratio =
          (M.dorms.filter((d) => M.nearest(d.node, t.id, state.mode) <= state.minutes).length * 100) / M.dorms.length;
        b.innerHTML = `${uiIcon(t.id, 19)}${t.name}<span class="ratio"><i style="width:${ratio}%"></i></span><b>${Number(fixed(ratio))}%</b>`;
      }
    });
  $("serviceTitle").textContent = type.name + "设施";
  $("coverageNumber").innerHTML = `${Number(fixed(metrics.coverage))}<small>%</small>`;
  $("coverageSummary").innerHTML = `<b>${metrics.covered} / ${M.dorms.length}</b> 个起点可达`;
  const groups = [...new Set(M.dorms.filter((d) => d.kind === "building").map((d) => d.group)), "校门"];
  $("areaBreakdown").innerHTML = groups
    .map((group) => {
      const origins = M.dorms.filter((d) => d.group === group);
      const count = origins.filter((d) => metrics.times[d.id] <= state.minutes).length;
      return `<div>${esc(group.split(" · ").pop())}<span><b>${count}</b> / ${origins.length}</span></div>`;
    })
    .join("");
  const weights = activeWeights(),
    places = all.filter((f) => weights[f.type] > 0);
  if (customMode()) places.sort((a, b) => weights[b.type] - weights[a.type]);
  const nearest = places.filter((f) => byType.get(f.type)[0] === f);
  const condensed = !state.personalType && !customMode() && !state.allPlaces;
  const visible = condensed ? nearest : places;
  $("facilityList").classList.toggle("long-list", visible.length > 6);
  $("facilityList").scrollTop = 0;
  $("allPlaces").textContent =
    state.personalType || customMode() ? "显示全部类别" : state.allPlaces ? "只看最近" : "全部设施 ›";
  $("nearbyTitle").textContent = condensed ? "各类最近设施" : type.name + " · " + places.length + " 处";
  $("facilityList").innerHTML =
    visible
      .map(
        (f) =>
          `<button class="facility-item" data-place="${f.id}" title="${esc(f.name)}"><span class="kind ${f.type}">${uiIcon(f.type, 18)}</span><span><b>${esc(f.name)}</b><small>${Math.round(ds[f.node])} 米${customMode() ? " · 偏好 " + Math.round(M.normalize(weights)[M.types.findIndex((t) => t.id === f.type)] * 100) + "%" : ""}</small></span><span>${fixed(ds[f.node] / speed)} 分钟</span>${uiIcon("right", 14)}</button>`,
      )
      .join("") || `<p>当前出发点 ${state.minutes} 分钟内暂无此类设施。</p>`;
  $("facilityHint").textContent = customMode() ? "按类别权重、路网用时排序。" : "按路网用时排序。";
  $("facilityHint").hidden = condensed;
  $("mainAction").innerHTML = isPersonal()
    ? uiIcon("share", 19) + "分享生活圈"
    : uiIcon("target", 19) + "查看我的生活圈";
  $("mapPopup").hidden = true;
  drawMap();
}
$("facilityList").onclick = (e) => {
  const btn = e.target.closest("[data-place]");
  if (!btn) return;
  setSheet(false);
  showFacility(M.facilityById.get(+btn.dataset.place));
};
$("mainAction").onclick = () => {
  if (!isPersonal()) {
    setView("personal");
    return;
  }
  const params = new URLSearchParams({ dorm: state.dorm, mode: state.mode });
  if (customMode()) params.set("weights", M.types.map((t) => state.weights[t.id]).join(","));
  else if (state.personalType) params.set("type", state.personalType);
  Circle.saveOptions(params, state);
  const origin = M.origins[state.dorm];
  const previewOnly = Circle.isLocal() && (origin.library || state.minutes !== 15 || state.scope !== "all" || state.medical !== "all");
  $("personalURL").value = (previewOnly ? "" : Circle.shareBase()) + "#personal?" + params;
  $("copyPersonal").textContent = previewOnly ? "复制预览参数" : "复制线上链接";
  $("shareSummary").textContent = origin.name + " · " + Circle.scopeText(state) + " · " + selectedType().name;
  $("shareNotice").textContent = "链接包含你的出发点和偏好，请仅分享给可信的人。";
  $("shareLocal").textContent = Circle.localNotice(origin.library || state.minutes !== 15 || state.scope !== "all" || state.medical !== "all");
  $("savePersonal").onclick = () => {
    const ds = M.distancesFrom(origin.node, state.mode), weights = activeWeights(), speed = M.speed(state.mode);
    const places = M.active.filter(f => ds[f.node] <= state.minutes * speed && weights[f.type] > 0)
      .map(f => ({ ...f, time: ds[f.node] / speed, distance: ds[f.node] }))
      .sort((a,b) => (customMode() && weights[b.type] - weights[a.type]) || a.distance - b.distance || a.id - b.id);
    Circle.savePersonal(origin, state, selectedType().name, places);
  };
  $("shareDialog").showModal();
};
$("copyPersonal").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("personalURL").value);
    $("shareNotice").textContent = $("personalURL").value.startsWith("#") ? "参数已复制。在本地预览地址的 # 处替换即可还原。" : "链接已复制。";
  } catch {
    $("personalURL").focus();
    $("personalURL").select();
    $("shareNotice").textContent = "已选中链接，请复制。";
  }
};
/* 从同一个模拟结果生成现状和三种方案。切换方案时复用计算并重新标注推荐点。 */
function renderComparison() {
  const sim = state.simulation;
  $("compareConditions").textContent = sim ? Circle.scopeText(sim) + " · " + M.population + " 个等权起点" : "在相同参数下，比较现状与三种选址方案。";
  $("saveReport").hidden = !sim;
  if (window.renderProcessEntry) window.renderProcessEntry(sim);
  if (!sim) {
    $("comparisonState").textContent = "运行模拟后查看完整对比";
    $("comparisonContent").innerHTML =
      '<div class="empty-state"><span class="empty-symbol">' +
      uiIcon("pin") +
      '</span><div><h3>还没有模拟方案</h3><p>选择设施类别和新增数量，即可同时比较覆盖、时间与公平性。</p></div><button class="button secondary" id="startSim">开始模拟 →</button></div>';
    $("startSim").onclick = () => setView("simulation");
    return;
  }
  const type = M.types.find((t) => t.id === sim.type);
  $("comparisonState").textContent = `${type.name} · 新增${sim.count}个 · ${fmt(sim.combinations)}种组合`;
  $("comparisonContent").innerHTML =
    '<div class="table-scroll"><table class="comparison-table"><thead><tr><th scope="col">方案</th><th scope="col">覆盖率</th><th scope="col">覆盖出发点</th><th scope="col">平均时间</th><th scope="col">最远时间</th><th scope="col">公平性</th><th scope="col">推荐位置</th><th scope="col">地图</th></tr></thead><tbody>' +
    [["baseline", { metrics: sim.base, points: [] }], ...Object.entries(sim.plans)]
      .map(
        ([key, p]) =>
          '<tr class="' +
          (key === state.plan ? "selected" : "") +
          '"><th scope="row">' +
          (key === "baseline" ? "现状基线" : objectiveNames[key]) +
          "</th><td>" +
          fixed(p.metrics.coverage) +
          "%</td><td>" +
          fmt(p.metrics.covered) +
          " 个" + (key === "baseline" ? "" : '<small class="gain">新增覆盖 ' + p.newCovered + " 个</small>") +
          "</td><td>" +
          fixed(p.metrics.avg) +
          " 分钟</td><td>" +
          fixed(p.metrics.maxTime) +
          " 分钟</td><td>" +
          fixed(p.metrics.fairness) +
          "</td><td>" +
          (p.noNeed ? esc(p.message) : p.points.map((x) => x.name).join("、")) +
          "</td><td>" +
          (key === "baseline"
            ? "对照"
            : p.noNeed
              ? "无需新增"
              : '<button class="text-button" data-plan="' +
                key +
                '">' +
                (key === state.plan ? "已选中 · 查看" : "查看位置") +
                "</button>") +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></div>";
  const table = find(".comparison-table");
  for (const row of table.tBodies[0].rows)
    for (const cell of row.cells) cell.dataset.label = table.tHead.rows[0].cells[cell.cellIndex].textContent;
  document.querySelectorAll("[data-plan]").forEach((b) => {
    if (b.dataset.plan === "baseline") return;
    b.onclick = () => {
      state.plan = b.dataset.plan;
      $("count").value = sim.count;
      $("objective").value = state.plan;
      renderComparison();

      setView("simulation");

    };
  });
}
$("mapPopup").onclick = () => ($("mapPopup").hidden = true);
function popup(title, body) {
  $("mapPopup").innerHTML = `<strong>${title}</strong><p>${body}</p>`;
  $("mapPopup").hidden = false;
  clearTimeout(popupTimer);
  popupTimer = setTimeout(() => ($("mapPopup").hidden = true), 5e3);
}

/* 到达时间只由路网决定。浅色范围在可达路段附近绘制，虚线为概化边缘。 */
function reachArea(distances, limit) {
  const step = 4,
    cells = new Set(),
    lines = [];
  const key = (x, y) => x + "," + y;
  function sample(x, y, r) {
    const i0 = Math.floor(x / step),
      j0 = Math.floor(y / step),
      size = Math.ceil(r / step);
    for (let i = i0 - size; i <= i0 + size; i++)
      for (let j = j0 - size; j <= j0 + size; j++)
        if (((i + 0.5) * step - x) ** 2 + ((j + 0.5) * step - y) ** 2 <= r * r) cells.add(key(i, j));
  }
  for (const e of M.edges) {
    if (e.connector || (state.mode === "bike" && !e.bike)) continue;
    for (const [u, v] of [
      [e.a, e.b],
      [e.b, e.a],
    ]) {
      if (distances[u] >= limit) continue;
      const a = M.nodes[u],
        b = M.nodes[v],
        budget = limit - distances[u],
        t = Math.min(1, budget / e.meters);
      const dx = (b.x - a.x) * t,
        dy = (b.y - a.y) * t;
      lines.push(`M${a.x} ${a.y}l${dx} ${dy}`);
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 6));
      for (let i = 0; i <= steps; i++)
        sample(
          a.x + (dx * i) / steps,
          a.y + (dy * i) / steps,
          Math.max(6, Math.min(20, (budget - (e.meters * t * i) / steps) / M.data.metersPerPixel)),
        );
      if (t === 1) break;
    }
  }
  const border = new Map();
  for (const loc of cells) {
    const [i, j] = loc.split(",").map(Number);
    const add = (a, b, x, y) => {
      const k = key(a, b);
      if (!border.has(k)) border.set(k, []);
      border.get(k).push([x, y]);
    };
    if (!cells.has(key(i, j - 1))) add(i, j, i + 1, j);
    if (!cells.has(key(i + 1, j))) add(i + 1, j, i + 1, j + 1);
    if (!cells.has(key(i, j + 1))) add(i + 1, j + 1, i, j + 1);
    if (!cells.has(key(i - 1, j))) add(i, j + 1, i, j);
  }
  let area = "";
  while (border.size) {
    let start = border.keys().next().value,
      from = start,
      ring = [];
    do {
      const options = border.get(from),
        [x, y] = options.pop();
      if (!options.length) border.delete(from);
      ring.push([x * step, y * step]);
      from = key(x, y);
    } while (from !== start);
    if (ring.length < 6) continue;
    const points = ring.filter((_, i) => i % 3 === 0);
    const mid = ([x, y], [a, b]) => [(x + a) / 2, (y + b) / 2].join(" ");
    area +=
      "M" +
      mid(points.at(-1), points[0]) +
      points.map((p, i) => "Q" + p.join(" ") + " " + mid(p, points[(i + 1) % points.length])).join("") +
      "Z";
  }
  return `<path class="reach-area" d="${area}" fill-rule="evenodd"/><path class="reach-lines" d="${lines.join("")}"/>`;
}
let areaCache = {},
  pins = [];
let visibleBuildings = []
const libraryStart = M.origins.find(d => d.library)
const trip = RouteTools.create({
  map: $("map"), info: $("routeInfo"), state, applyViewport,
  selectOrigin: () => selectDorm(libraryStart.id)
})
function drawMap() {
  trip.clear()
  $("mapPopup").hidden = true
  const personal = isPersonal(),
    mode = state.mode;
  const plan = state.view === "simulation" ? state.simulation?.plans[state.plan] : null;
  const metrics = plan?.metrics || currentMetrics();
  const origin = M.origins[state.dorm],
    ds = M.distancesFrom(origin.node, mode),
    limit = state.minutes * M.speed(mode);
  const filter = activeWeights();
  $("mapPlanBanner").hidden = !plan;
  if (plan)
    $("mapPlanBanner").innerHTML =
      `<strong>${objectiveNames[state.plan]}</strong>　${plan.noNeed ? esc(plan.message) : "新增 " + plan.points.length + " 个 · 覆盖率 " + fixed(metrics.coverage) + "% · 新增覆盖 " + plan.newCovered + " 个"}`;
  $("layers").textContent = personal ? "可达范围" : "覆盖情况";
  $("layers").setAttribute("aria-pressed", state.layer);
  $("facilitiesMode").setAttribute("aria-pressed", !state.layer);
  const legend = find(".map-legend");
  legend.innerHTML = !state.layer
    ? '<i class="key-facility"></i>现有设施'
    : personal
      ? `<i class="key-range"></i>${mode === "walk" ? "步行" : "骑行"} ${state.minutes} 分钟可达范围示意`
      : (plan ? '<i class="yes"></i>原已覆盖<i class="improved"></i>新增覆盖<i class="no"></i>未覆盖'
          : '<i class="yes"></i>' + state.minutes + ' 分钟内可达<i class="no"></i>超时或不连通');
  if (plan?.points.length) legend.innerHTML += '<i class="proposed"></i>推荐点';
  let s = "";
  if (personal && state.layer) {
    const key = origin.id + mode + "-" + state.minutes;
    if (areaCache.key !== key) areaCache = { key, markup: reachArea(ds, limit) };
    s = areaCache.markup;
  }
  const pin = (node, attr, id, label, content, cls = "") => {
    const { x, y } = M.nodes[node];
    s += `<g class="map-marker ${cls}" data-${attr}="${id}" transform="translate(${x} ${y})" tabindex="0" role="button" aria-label="${esc(label)}"><title>${esc(label)}</title><g class="fixed-size">${content}</g></g>`;
  };
  const named = new Set();
  const facilities = M.active
    .filter(
      (f) =>
        filter[f.type] &&
        (!state.layer ||
          (personal ? ds[f.node] <= limit : M.dorms.some((d) => M.distance(d.node, f.node, mode) <= limit))),
    )
    .sort((a, b) => ds[a.node] - ds[b.node]);
  for (const f of facilities) {
      if (personal && origin.library && f.library) continue;
    const nearest = !named.has(f.type);
    named.add(f.type);
    const label = personal ? nearest && ds[f.node] <= limit : facilities.length <= 2;
    const short = f.name.split(/[（(]/)[0];
    const name = short.length > 10 ? short.slice(0, 9) + "…" : short;
    pin(
      f.node,
      "facility",
      f.id,
      "查看" + f.name,
      label
        ? `<rect x="0" y="-14" width="${name.length * 14 + 30}" height="28" rx="14"/><text x="19" y="5">${esc(name)}</text><circle r="14"/><g transform="translate(-8 -8)">${uiIcon(f.type, 16)}</g>`
        : '<circle r="5.6"/>',
      "place " + f.type + (label ? " closest" : ""),
    );
  }
  if (!personal && state.layer)
    for (const d of M.dorms) {
      const ok = metrics.times[d.id] <= state.minutes;
      const previous = plan?.metrics && state.simulation.base.times[d.id];
        const gain = plan && ok && (!Number.isFinite(previous) || previous > state.minutes);
        const label = d.number || "门" + (d.id + 1);
      pin(
        d.node,
        "dorm",
        d.id,
        d.name + " · " + (gain ? "新增覆盖" : ok ? "可达" : "未覆盖"),
        `<circle r="${d.number ? 8 : 11}"/><text text-anchor="middle" y="3.6">${label}</text>`,
        "origin " + (gain ? "improved" : ok ? "yes" : "no"),
      );
    }
  if (personal) {
    for (const d of M.dorms)
      if (d !== origin)
        pin(
          d.node,
          "dorm",
          d.id,
          "切换到" + d.name,
          `<circle r="9"/><text y="3.5" text-anchor="middle">${d.number || "门"}</text>`,
          "building",
        );
    pin(
      origin.node,
      "dorm",
      origin.id,
      origin.name,
      `<circle r="21" opacity=".18"/><circle r="10"/><rect x="-${origin.library ? 60 : 40}" y="25" width="${origin.library ? 120 : 80}" height="30" rx="8"/><text y="45" text-anchor="middle">${esc(origin.name)}</text>`,
      "active-origin",
    );
  }
  if (plan)
    plan.points.forEach((p, i) =>
      pin(
        p.node,
        "proposed",
        p.id,
        "查看推荐点" + p.name,
        `<circle r="16"/><text y="4" text-anchor="middle">P${i + 1}</text>`,
        "proposed",
      ),
    );
  $("map").innerHTML = s;
  pins = [...$("map").querySelectorAll(".map-marker")]
    .map((el) => {
      const { e: x, f: y } = el.transform.baseVal.getItem(0).matrix;
      const has = (c) => el.classList.contains(c);
      const priority =
        has("active-origin") || has("proposed")
          ? 0
          : has("origin")
            ? 1
            : has("closest")
              ? 2
              : has("building")
                ? 4
                : 3;
      return { el, x, y, priority, offset: el.dataset.dorm === "44" ? 4 : el.dataset.dorm === "46" ? -4 : 0 };
    })
    .sort((a, b) => a.priority - b.priority);
  applyViewport();
}
function libraryActions() {
  const panel = $("mapPopup")
  const button = document.createElement("button")
  button.className = "text-button"
  button.textContent = "从图书馆出发"
  button.onclick = () => selectDorm(libraryStart.id)
  panel.append(button)
}
function showFacility(f) {
  if (!f) return
  const origin = M.origins[state.dorm]
  const mode = state.mode, ds = M.distancesFrom(origin.node, mode), speed = M.speed(mode)
  if (!ds) return
  const time = ds[f.node] / speed
  if (isPersonal() && Number.isFinite(time)) {
    $("mapPopup").hidden = true
    const route = window.MeetModel.route({ origin, ds, mode, speed }, f.node)
    trip.show(origin, f, route, ds[f.node], speed)
    return
  }
  const details = [f.inside ? "校内" : "校外"]
  if (f.library) details.push("东侧环路参考点，入口未实测")
  if (f.type === "medical") details.push(f.services.map(s => s === "clinic" ? "医院与诊所" : "药房").join("、"))
  if (isPersonal()) details.push("当前路网不连通")
  else if (Number.isFinite(time)) details.push(esc(origin.name) + "出发 · " +
    (mode === "walk" ? "步行" : "骑行") + " " + fixed(time) + " 分钟")
  popup(esc(f.name), details.join(" · "))
  if (f.library) libraryActions()
}
function inspectBuilding(e) {
  const map = $("map"), box = map.getBoundingClientRect()
  const px = e.clientX - box.left, py = e.clientY - box.top
  const label = visibleBuildings.find(t => Math.abs(px-t.px) <= t.dx && Math.abs(py-t.py) <= t.dy)
  const matrix = map.getScreenCTM()
  if (!matrix || matrix.a <= 0.6) return
  const world = new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
  const name = label?.text || CampusPlan.identify(world.x,world.y)
  if (!name) {
    $("mapPopup").hidden = true
    return
  }
  if (name === "图书馆") return showFacility(M.facilities.find(f => f.library))
  popup(esc(name), "校园总平面图参考位置 · 建筑入口未核实")
}
/* 用标记元素的 data 属性区分出发点、现有设施和推荐点，供鼠标与键盘共用。 */
function markerAction(target) {
  const g = target.closest("[data-dorm],[data-facility],[data-proposed]");
  if (!g) return;
  if (g.dataset.dorm != null) {
    selectDorm(+g.dataset.dorm);
    return;
  }
  if (g.dataset.facility != null) showFacility(M.facilityById.get(+g.dataset.facility));
  if (g.dataset.proposed !== void 0) {
    const p = M.candidates[Number(g.dataset.proposed)],
      plan = state.simulation.plans[state.plan],
      time = M.distance(M.origins[state.dorm].node, p.node, state.mode) / M.speed(state.mode);
    popup(
      esc(p.name) + " · " + objectiveNames[state.plan],
      `模拟新增${M.types.find((t) => t.id === state.type).name}设施<br>当前起点到达时间 ${fixed(time)} 分钟<br>方案覆盖率 ${fixed(plan.metrics.coverage)}%`,
    );
  }
}
$("map").addEventListener("click", (e) => {
  if (drag?.moved) return
    if (e.target.closest(".map-marker")) markerAction(e.target)
    else inspectBuilding(e)
});
$("map").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    markerAction(e.target);
  }
});

function applyViewport() {
  const map = $("map"),
    w = map.clientWidth,
    h = map.clientHeight;
  if (!w || !h) return;
  const k = (state.zoom * h) / 740,
    x = 500 + state.panX,
    y = 370 + state.panY;
  map.setAttribute("viewBox", `${x - w / 2 / k} ${y - h / 2 / k} ${w / k} ${h / k}`);
  map.style.setProperty("--inverse", 1 / k);
  map.classList.toggle("small-labels", k < 2.2);
  const ctx = AtlasMap.canvas($("planMap"), k, x, y);
  AtlasMap.ruler(find(".map-scale"), k);
  // 先为工具、起点和推荐点留出空间，再安排地点名、普通点和参考楼号。
  const reserved = [];
  const bounds = map.getBoundingClientRect();
  for (const el of document.querySelectorAll(
    ".map-tools,.map-switch,.map-legend,#routeInfo:not([hidden]),#mapPlanBanner:not([hidden]),#leaveMap:not([hidden])",
  )) {
    const b = el.getBoundingClientRect();
    reserved.push([
      b.left - bounds.left + b.width / 2,
      b.top - bounds.top + b.height / 2,
      b.width / 2,
      b.height / 2,
    ]);
  }
  const collides = (x, y, dx, dy) =>
    reserved.some(([a, b, r, s]) => Math.abs(a - x) < dx + r && Math.abs(b - y) < dy + s);
  for (const p of pins) {
    const px = (p.x - x) * k + w / 2,
      py = (p.y - y) * k + h / 2;
    let show = px >= 0 && py >= 0 && px <= w && py <= h;
    if (show)
      switch (p.priority) {
        case 0:
          reserved.push([px, py, 19, 19]);
          if (p.el.classList.contains("active-origin")) reserved.push([px, py + 39, p.el.dataset.dorm === String(libraryStart.id) ? 64 : 43, 17]);
          break;
        case 1:
          if (p.offset) {
            const dy = k < 4 ? p.offset : 0;
            p.el.setAttribute("transform", "translate(" + p.x + " " + (p.y + dy / k) + ")");
          }
          reserved.push([px, py, 9, 9]);
          break;
        case 2: {
          const icon = p.el.querySelector(".fixed-size");
          const tw = Number(icon.firstChild.getAttribute("width"));
          const tx = tw / 2 - 6;
          let chosen;
          // 密集商圈中依次尝试左右和上下方，通过短引线标明偏移。
          for (const dy of [0, -32, 32, -58, 58]) {
            for (const side of px < w / 2 ? [-1, 1] : [1, -1]) {
              const mid = px + side * tx;
              if (
                mid - tw / 2 < 9 ||
                mid + tw / 2 > w - 9 ||
                py + dy < 17 ||
                py + dy > h - 17 ||
                collides(mid, py + dy, tw / 2 + 11, 16)
              )
                continue;
              chosen = { dy, side, mid };
              break;
            }
            if (chosen) break;
          }
          if (!p.el.querySelector(".leader")) {
            p.el.insertAdjacentHTML(
              "afterbegin",
              '<path class="leader" fill="none" stroke="var(--spot)" stroke-width="1.6" vector-effect="non-scaling-stroke" pointer-events="none"/>',
            );
          }
          const leader = p.el.querySelector(".leader");
          p.el.classList.toggle("compact", !chosen);
          const dy = chosen?.dy || 0;
          icon.style.translate = "0 " + dy / k + "px";
          leader.setAttribute("d", dy ? "M0 0V" + dy / k : "");
          if (chosen) {
            const left = chosen.side < 0;
            icon.firstChild.setAttribute("x", left ? -tw : 0);
            const text = icon.querySelector("text");
            text.setAttribute("x", left ? -19 : 19);
            text.setAttribute("text-anchor", left ? "end" : "start");
            reserved.push([chosen.mid, py + dy, tw / 2 + 10, 16]);
          } else show = !collides(px, py, 6, 6);
          reserved.push([px, py, 6, 6]);
          break;
        }
        case 3: {
          const radius = k < 4 ? 10 : 6;
          show = !collides(px, py, radius, radius);
          if (show) reserved.push([px, py, radius, radius]);
          break;
        }
        case 4:
          show = k >= 2.25 && !collides(px, py, 8, 7);
          if (show) reserved.push([px, py, 8, 7]);
          break;
      }
    const display = show ? "" : "none";
    if (p.el.style.display !== display) p.el.style.display = display;
  }
  visibleBuildings = AtlasMap.names(ctx, w, h, k, x, y, reserved);
}
$("zoomIn").onclick = () => {
  state.zoom = Math.min(16, state.zoom + 0.6);
  applyViewport();
};
$("zoomOut").onclick = () => {
  state.zoom = Math.max(0.5, state.zoom - 0.6);
  if (state.zoom <= 1 && !isPersonal()) {
    state.panX = 0;
    state.panY = 0;
  }
  applyViewport();
};
$("locate").onclick = () => focusDefault();
/* 从地名或标记按下时仍允许拖图，超过 4 个屏幕像素后不再触发选点。 */
let drag = null;
RouteTools.pinch($("map"), () => { drag = null }, (from,to,factor) => {
  const w = $("map").clientWidth, h = $("map").clientHeight
  const old = state.zoom * h / 740
  state.zoom = Math.min(16,Math.max(0.5,state.zoom * factor))
  const next = state.zoom * h / 740
  state.panX += (from.x - w/2) / old - (to.x - w/2) / next
  state.panY += (from.y - h/2) / old - (to.y - h/2) / next
  applyViewport()
})

$("map").addEventListener("pointerdown", (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  e.preventDefault();
  const map = $("map");
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    px: state.panX,
    py: state.panY,
    scale: map.getScreenCTM().a,
    moved: false,
  };
  // 点击时保留标记为事件目标，平移时再由地图接管。
  (e.target.closest(".map-marker") || map).setPointerCapture(e.pointerId);
});
$("map").addEventListener("pointermove", (e) => {
  if (drag?.id !== e.pointerId || !e.buttons) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) <= 4) return;
    drag.moved = true;
    $("map").setPointerCapture(e.pointerId);
  }
  state.panX = Math.max(-900, Math.min(900, drag.px - dx / drag.scale));
  state.panY = Math.max(-800, Math.min(800, drag.py - dy / drag.scale));
  applyViewport();
});
$("map").addEventListener("pointerup", (e) => {
  if (drag?.id !== e.pointerId) return;
  const finished = drag;
  setTimeout(() => {
    if (drag === finished) drag = null;
  }, 0);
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
  const type = selectedType(),
    base = currentMetrics();
  const rows = [
    ["福州大学旗山校区15分钟生活圈分析报告"],
    ["数据性质", "用户提供的OSM校区边界/路网、校门SHP及闽侯县WGS84 POI；候选设施为模拟"],
    ["设施类别", type.name],
    ["出行方式", state.mode === "walk" ? "步行" : "骑行"],
    ["速度(米/分钟)", M.speed(state.mode)],
    ["阈值(分钟)", state.minutes],
    ["设施范围", Circle.ranges[state.scope], "仅筛选设施，路线仍可经过校外道路"],
    ["医疗类型", Circle.careTypes[state.medical]],
    ["范围内匹配设施数", M.facilities.filter(f => Circle.include(f, state) && activeWeights()[f.type] > 0).length],
    ["周边道路通行情景", "默认启用：旗山大道中心线近似通行，未核实人行道和过街"],
    ["分析起点", isPersonal() ? M.origins[state.dorm].name : "全部等权起点"],
    ["等权出发点总数", M.population],
    ["起点服务指数", isPersonal() ? fixed(M.personal(state.dorm, state.mode, activeWeights())) : "—"],
    [],
    ["类别", "归一化权重"],
  ];
  const weights = M.normalize(activeWeights());
  M.types.forEach((t, i) => rows.push([t.name, (weights[i] * 100).toFixed(2) + "%"]));
  rows.push(
    [],
    [
      "方案",
      "覆盖率(%)",
      "覆盖出发点(个)",
      "平均到达时间(分钟)",
      "最远到达时间(分钟)",
      "出发点服务均衡度(0-100)",
      "新增覆盖(个)",
      "仍未覆盖(个)",
      "新增候选点",
    ],
  );
  const add = (name, m, points = [], note = "") =>
    rows.push([
      name,
      fixed(m.coverage),
      m.covered,
      fixed(m.avg),
      fixed(m.maxTime ?? Math.max(...m.times)),
      fixed(m.fairness),
      m.covered - base.covered,
      M.population - m.covered,
      note || points.map((p) => p.name + " " + p.area).join("；"),
    ]);
  add("现状", base);
  if (state.simulation && !isPersonal()) {
    rows.push(["新增设施数", state.simulation.count], ["枚举组合数", state.simulation.combinations]);
    for (const [key, p] of Object.entries(state.simulation.plans))
      add(objectiveNames[key], p.metrics, p.points, p.message || "");
  }
  const plans = Object.entries((!isPersonal() && state.simulation?.plans) || {});
  rows.push([], ["出发点", "等权权重", "现状服务到达时间(分钟)", "现状" + state.minutes + "分钟内可达", "所选服务得分",
    ...plans.flatMap(([key]) => [objectiveNames[key] + "用时(分钟)", objectiveNames[key] + "覆盖变化"])]);
  const reached = t => Number.isFinite(t) && t <= state.minutes;
  M.dorms.forEach((d, i) =>
    rows.push([
      d.name,
      d.pop,
      fixed(base.times[i]),
      base.times[i] <= state.minutes ? "是" : "否",
      fixed(base.scores[i] * 100),
      ...plans.flatMap(([, p]) => [fixed(p.metrics.times[i]), !reached(p.metrics.times[i]) ? "仍未覆盖" :
        reached(base.times[i]) ? "原已覆盖" : "新增覆盖"]),
    ]),
  );
  rows.push(
    [],
    [
      "方法",
      "路网最短路径；出发点等权覆盖率与平均时间；个人指数为需求加权的二元可达性；均衡度使用1/(1+时间/所选分钟数)的需求加权服务得分及等权基尼系数。",
    ],
    [
      "数据限制",
      "文化类仅含图书馆和大梦书屋。图书馆按东侧环路参考点估算，未核实入口。已排除宠物医疗。路网存在断开，未提供宿舍人口。64栋楼为用户截图地标配准参考定位，非实测入口；5个校门保留源记录编号。POI接入道路使用不超过150米的直线近似，未核实围墙、门禁与营业状态。",
    ],
    [
      "公平优先目标",
      "先减少不连通出发点，再最小化最远出发点通行时间；并列时依次提高均衡度、覆盖数、降低总通行时间。",
    ],
  );
  /* 用 UTF-8 BOM 便于 Excel 识别中文，并将字段内的双引号按 CSV 规则转义。 */
  const csv =
    "\uFEFF" +
    rows.map((row) => row.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })),
    a = document.createElement("a");
  a.href = url;
  a.download = "大学城生活圈_" + type.name + "_分析报告.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
  toast("分析报告已导出，可用Excel打开");
};
const themeSelect = document.getElementById("theme");
themeSelect.value = localStorage.getItem("campus-theme") || "system";
function applyTheme() {
  const mode = themeSelect.value;
  document.documentElement.dataset.theme =
    mode === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
  localStorage.setItem("campus-theme", mode);
  applyViewport();
  window.dispatchEvent(new Event("campus-theme"));
}
themeSelect.onchange = applyTheme;
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
applyTheme();

function openSection() {
  const [view, query] = location.hash.slice(1).split("?");
  if (view === "personal" && query) {
    const p = new URLSearchParams(query);
    if (!p.get("dorm") || !M.origins[+p.get("dorm")] || !["walk", "bike"].includes(p.get("mode"))) {
      toast("个人链接无效");
      return setView("personal");
    }
    const options = Circle.parseOptions(p);
    if (state.mode !== p.get("mode") || Object.keys(options).some(key => state[key] !== options[key])) clearSimulation();
    Object.assign(state, options);
    state.dorm = +p.get("dorm");
    state.mode = p.get("mode");
    state.personalType = M.types.find((t) => t.id === p.get("type"))?.id || null;
    state.personalized = false;
    const weights = p.get("weights")?.split(",").map(Number);
    if (
      weights?.length === M.types.length &&
      weights.every((v) => Number.isInteger(v) && v >= 0 && v <= 100) &&
      weights.some(Boolean)
    ) {
      M.types.forEach((t, i) => {
        state.weights[t.id] = weights[i];
        $("weight-" + t.id).value = weights[i];
      });
      draftWeights = { ...state.weights };
      state.personalized = true;
    }
    renderOriginOptions();
  }
  setView(Object.hasOwn(names, view) ? view : "overview", false);
}
openSection();
window.addEventListener("hashchange", () => {
  if (!location.hash.startsWith("#meeting?")) openSection();
});
mobileLayout.addEventListener("change", () => {
  navOpen(false);
  focusDefault();
});
new ResizeObserver(() => applyViewport()).observe($("mapCanvas"));
$("map").addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const map = $("map"),
      matrix = map.getScreenCTM();
    if (!matrix) return;
    const point = map.createSVGPoint();
    point.x = e.clientX;
    point.y = e.clientY;
    /* 先求指针对应的 SVG 坐标；改变缩放后调整平移量，使这个点继续留在指针下。 */
    const anchor = point.matrixTransform(matrix.inverse()),
      oldZoom = state.zoom;
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? map.clientHeight : 1);
    const nextZoom = Math.max(
      0.5,
      Math.min(16, oldZoom * Math.exp(-Math.max(-200, Math.min(200, delta)) * 2e-3)),
    );
    const ratio = oldZoom / nextZoom;
    state.panX = anchor.x + (500 + state.panX - anchor.x) * ratio - 500;
    state.panY = anchor.y + (370 + state.panY - anchor.y) * ratio - 370;
    state.zoom = nextZoom;
    applyViewport();
  },
  { passive: false },
);

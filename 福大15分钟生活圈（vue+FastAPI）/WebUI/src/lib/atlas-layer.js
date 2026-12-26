import * as RouteTools from './route-tools'
import { include } from './circle'
import { CampusPlan } from './campus-plan'
import { meetingGeometry } from './meeting-geometry'
import { AtlasMap } from './atlas-map'
import { uiIcon } from './icons'
import { esc, fixed, objectiveNames } from './format'

// Vue 管理控件和分析状态，地图模块只访问组件内部的绘制节点。
export function createAtlasLayer(element, M, { state, getAnalysis, getWeights, selectDorm }) {
  const baseMap = AtlasMap(M)
  const find = (selector) => element.querySelector(selector)
  const $ = (id) => find('#' + id)
  const isPersonal = () => state.view === 'personal'
  const mobileLayout = matchMedia('(max-width:760px)')
  let popupTimer
  function popup(title, body) {
    $("mapPopup").innerHTML = `<strong>${title}</strong><p>${body}</p>`
    $("mapPopup").hidden = false
    clearTimeout(popupTimer)
    popupTimer = setTimeout(hidePopup, 5000)
  }
  function hidePopup() { $("mapPopup").hidden = true }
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
  function focusTeaching() {
    const map = $("map").getBoundingClientRect();
    const legend = find(".map-legend").getBoundingClientRect();
    // 让南门与科技园落在图例上方，小屏同时为顶部的图层切换留空。
    const top = mobileLayout.matches ? 65 : 12;
    const bottom = legend.height ? map.bottom - legend.top + 8 : 12;
    const height = Math.max(map.height * 0.76, map.height - top - bottom);
    const scale = Math.max(0.68, Math.min(map.width / 244, height / 360));
    fitMap(552, 362 + (bottom - top) / (2 * scale), 244, map.height / scale);
  };
  function focusSurroundings() {
    const [[a, b], [c, d]] = M.data.surroundings.bounds;
    fitMap((a + c) / 2, (b + d) / 2, Math.abs(c - a) + 40, Math.abs(d - b) + 40);
  };
  function focusCampus() { fitMap(501, 370, 383, 425); }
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
  let geometry
  function drawMap() {
    trip.clear()
    $("mapPopup").hidden = true
    const personal = isPersonal(),
      mode = state.mode;
    const plan = state.view === "simulation" ? state.simulation?.plans[state.plan] : null;
    const metrics = plan?.metrics || getAnalysis()?.metrics;
    const origin = M.origins[state.dorm],
      ds = getAnalysis()?.distances,
      limit = state.minutes * M.speeds[mode];
    const filter = getWeights();
    const covered = getAnalysis()?.coveredFacilityIds;
    if (!ds || !metrics || !covered) {
      $("map").replaceChildren();
      $("mapPlanBanner").hidden = true;
      pins = [];
      applyViewport();
      return;
    }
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
    const facilities = M.facilities
      .filter(
        (f) =>
          include(f,state) && filter[f.type] &&
          (!state.layer ||
            (personal ? ds[f.node] <= limit : covered.has(f.id))),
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
        const ok = metrics.times[d.id] !== null && metrics.times[d.id] <= state.minutes;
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
    const mode = state.mode, ds = getAnalysis()?.distances, speed = M.speeds[mode]
    if (!ds) return
    const time = ds[f.node] / speed
    if (isPersonal() && Number.isFinite(time)) {
      $("mapPopup").hidden = true
      const route = (geometry ??= meetingGeometry(M)).route({ origin, ds, mode, speed }, f.node)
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
        time = (getAnalysis()?.distances[p.node] ?? Infinity) / M.speeds[state.mode];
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
    const ctx = baseMap.canvas($("planMap"), k, x, y);
    baseMap.ruler(find(".map-scale"), k);
    // 先为工具、起点和推荐点留出空间，再安排地点名、普通点和参考楼号。
    const reserved = [];
    const bounds = map.getBoundingClientRect();
    for (const el of element.querySelectorAll(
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
    visibleBuildings = baseMap.names(ctx, w, h, k, x, y, reserved);
  }
  function zoomIn() {
    state.zoom = Math.min(16, state.zoom + 0.6);
    applyViewport();
  };
  function zoomOut() {
    state.zoom = Math.max(0.5, state.zoom - 0.6);
    if (state.zoom <= 1 && !isPersonal()) {
      state.panX = 0;
      state.panY = 0;
    }
    applyViewport();
  };
  
  /* 从地名或标记按下时仍允许拖图，超过 4 个屏幕像素后不再触发选点。 */
  let drag = null;
  const stopPinch = RouteTools.pinch($("map"), () => { drag = null }, (from,to,factor) => {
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
  const observer = new ResizeObserver(applyViewport)
  observer.observe($("map"))
  mobileLayout.addEventListener('change', focusDefault)
  window.addEventListener('campus-theme', applyViewport)
  function showPlace(f) {
    showFacility(f)
  }
  return {
    drawMap, hidePopup, focusDefault, focusResidential, focusTeaching, focusSurroundings, focusCampus,
    applyViewport, zoomIn, zoomOut, showPlace,
    destroy() {
      clearTimeout(popupTimer)
      observer.disconnect()
      trip.destroy()
      stopPinch()
      mobileLayout.removeEventListener('change', focusDefault)
      window.removeEventListener('campus-theme', applyViewport)
    },
  }
}

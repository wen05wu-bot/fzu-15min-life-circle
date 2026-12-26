"use strict";
(() => {
  const B = MeetModel,
    root = $("meet"),
    letter = (i) => String.fromCharCode(65 + i);
  const defaults = () => ({
    members: [5, 42, 59].map((id) => ({ id, mode: "walk", early: "", limit: 15 })),
    scope: "all",
    type: "meal",
    custom: false,
    limit: 15,
    arrival: "18:30",
    buffer: 0,
    extra: 20,
    strategy: "fair",
  });
  let c = MeetShare.restore() || defaults(),
    result,
    current,
    layer = "route",
    picking = -1,
    playing = null,
    elapsed = 0,
    expanded = 0,
    ready = false;
  const purposeIcons = {
    meal: "food",
    food: "food",
    chinese: "food",
    fast: "food",
    library: "culture",
    any: "layers",
    sports: "sports",
    commerce: "commerce",
    culture: "culture",
    gate: "pin",
  };
  function purposeIcon(key) {
    if (key === "drink")
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h1a3 3 0 0 1 0 6h-1M8 3v3m5-3v3"/></svg>';
    return uiIcon(purposeIcons[key], 16);
  }
  const buttons = (obj, attr) =>
    Object.entries(obj)
      .map(
        ([v, t]) =>
          `<button data-${attr}="${v}" title="${{ personal: "个人生活圈", count: "可达人数", route: "多人路线" }[v] || t}">${t}</button>`,
      )
      .join("");
  const options = (obj, v) =>
    Object.entries(obj)
      .map(([k, t]) => `<option value="${esc(k)}" ${String(v) === k ? "selected" : ""}>${esc(t)}</option>`)
      .join("");
  root.className = "meet-ui";
  root.tabIndex = -1;
  root.innerHTML = `
<aside class="m-rail">
 <div class="m-scroll" id="meScroll">
 <div class="m-line m-heading"><h1>多人会合</h1>
 <button class="m-link" id="meReset">${uiIcon("reset", 17)}重置</button>
 <button class="m-link" id="meJumpSettings" aria-controls="meSettings">${uiIcon("tune", 17)}会合设置</button></div>
 <section id="meSettings" aria-label="会合设置">
 <div class="m-line"><h2>出行成员 <small id="meCount"></small></h2><button id="meAdd" class="m-link">${uiIcon("plus", 16)}添加成员</button></div>
 <div id="meTeam"></div>
 <div class="m-pair">
 <label>会合目的<span class="m-field"><span id="mePurpose"></span><select id="meType" aria-label="会合目的">${options(B.purposes)}</select>${uiIcon("chevron", 16)}</span></label>
 <label>会合时间<span class="m-field">${uiIcon("clock", 17)}<input type="time" id="meArrival" required></span></label>
 </div>
 <details id="meOptions">
 <summary class="m-line"><h2>推荐偏好</h2><span class="m-link">${uiIcon("tune", 16)}<span id="meLimitText"></span></span></summary>
 <div class="m-tuning">
 <div class="m-pair">
 <label>空间范围<select id="meScope"><option value="all">范围不限</option><option value="in">仅校内</option><option value="out">仅校外</option></select></label>
 <label>提前到达<select id="meBuffer">${options({ 0: "不预留", 2: "2 分钟", 5: "5 分钟", 10: "10 分钟" })}</select></label>
 </div>
 <label class="m-check"><input type="checkbox" id="meCustom">分别设置时限与最早出发时间</label>
 <div id="meBudget"><div class="m-line"><label for="meLimit">个人时间上限</label><strong id="meValue"></strong></div>
 <input id="meLimit" type="range" min="1" max="30" step=".1"></div>
 <details><summary>计算口径与数据说明</summary><p>按双向路网估算，步行 80 米/分，骑行 200 米/分。按分钟向前取整出发，最早时间按会合当天计算。约饭筛选中餐与快餐，饮品按名称或分类筛选。图书馆使用东侧环路人行道参考点，未核实实际入口。校内按设施坐标与校界判断。楼栋定位、接入线和补全道路为估算，未核查门禁、停车与营业情况。底图参照 2023 年生活区与 2024 年教学区公示图。地图 © OpenStreetMap contributors。</p></details>
 </div>
 </details>
 <div class="m-tabs" id="meStrategies">${buttons({ fair: "公平优先", efficient: "效率优先", sync: "同步到达" }, "strategy")}</div>
 <div id="meStrategyHint"></div>
 </section>
 <section id="meResults" aria-label="会合推荐">
 <div class="m-line m-title"><span id="meResultLabel">推荐会合点</span><button id="meTotal" class="m-link" aria-controls="meDetails" aria-expanded="false"></button></div>
 <div id="meOutput" aria-live="polite"></div>
 </section>
 </div>
 <div class="m-actions">
 <button id="meShare" class="m-primary">${uiIcon("share", 19)}分享会合方案</button>
 <button id="meJumpResults" class="m-primary">查看会合推荐${uiIcon("arrow", 17)}</button>
 </div>
</aside>
<section class="m-center" id="meCenter" aria-label="地图与模拟出行">
 <div class="m-stage">
 <canvas id="meetCanvas" aria-label="多人会合地图，支持拖动、双指或滚轮缩放"></canvas><canvas id="meetDots" aria-hidden="true"></canvas>
 <div id="meSafe" aria-hidden="true"></div>
 <div id="meMapNote"></div>
 <div class="m-zoom">
 <button id="meExpand" class="m-float" title="展开地图" aria-label="展开地图" aria-pressed="false">
 <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg></button>
 <div class="m-float m-tools"><button id="meIn" aria-label="放大">${uiIcon("plus")}</button><button id="meOut" aria-label="缩小">${uiIcon("minus")}</button><button id="meFit" title="还原地图" aria-label="还原地图">${uiIcon("target")}</button></div>
 <button id="meShowPlayer" class="m-float" aria-label="显示或收起模拟出行" aria-controls="mePlayer" aria-expanded="false">${uiIcon("go", 18)}</button>
 </div>
 <div class="m-tabs m-float" id="meLayers">${buttons({ route: "会合路线", personal: "个人范围", count: "人数覆盖" }, "layer")}</div>
 <div id="meScale"></div><div class="m-credit">© OpenStreetMap 贡献者　·　2023 / 2024 校园规划图参考</div>
 </div>
 <div class="m-dock">
 <div id="meLegend"></div>
 <div class="m-player m-float" id="mePlayer">
 <div class="m-line"><button id="mePlay" title="按同时出发模拟">${uiIcon("go", 14)}模拟出行</button><input id="meTime" type="range" value="0" min="0" step=".001" aria-label="时间进度"><output id="meClock">00:00</output><select id="meRate" aria-label="播放速度">${options({ 1: "1×", 5: "5×", 20: "20×", 60: "60×" }, 20)}</select></div>
 <div id="meStatus" aria-live="off"></div>
 </div>
 </div>
</section>`;
  function pointButtons(list) {
    return list
      .map(
        (d) =>
          `<button type="button" data-origin="${d.id}"><b>${esc(d.name)}</b><small>${esc(d.detail)}</small></button>`,
      )
      .join("");
  }
  function setOrigin(i, id) {
    c.members[i].id = id;
    picking = -1;
    teamUI();
    compute();
  }
  const map = MeetMap($("meetCanvas"), $("meetDots"), (id, hits) => {
    if (picking >= 0) {
      if (hits.length === 1 && (id < 1000 || B.originById(id)?.library)) {
        setOrigin(picking, id);
        return;
      }
      const list = $("meHits");
      list.innerHTML = pointButtons(hits);
      list.scrollTop = 0;
    } else choose(id);
  });
  function active(attr, val) {
    root
      .querySelectorAll("[data-" + attr + "]")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset[attr] === val));
  }
  function sync() {
    for (const name of ["Type", "Scope", "Arrival", "Buffer", "Limit"])
      $("me" + name).value = c[name.toLowerCase()];
    $("meCustom").checked = c.custom;
    $("meLimit").max = Math.max(30, c.limit);
    $("meLimit").value = c.limit;
    teamUI();
    compute(c.selected);
  }
  function teamUI() {
    chooser = null;
    $("meCount").textContent = c.members.length + " / 8";
    $("meBudget").hidden = c.custom;
    $("meAdd").disabled = c.members.length >= 8;
    $("meTeam").innerHTML = c.members
      .map(
        (p, i) => `<div class="m-person" data-i="${i}">
 <div class="m-line"><button style="--dot:var(--member-${i})" class="m-initial" data-pick="${i}" title="从地图选择${letter(i)}的起点" aria-label="地图选点 ${letter(i)}">${letter(i)}</button>
 <span class="m-origin">
 <input data-key="id" type="search" placeholder="楼号、图书馆或商户" aria-label="${letter(i)}的起点" value="${esc(B.originById(p.id).name)}" title="${esc(B.originById(p.id).name + " · " + B.originById(p.id).detail)}" autocomplete="off">
 <span class="m-origin-display"><b>${esc(B.originById(p.id).name)}</b>${p.id < 1000 ? "<small>" + esc(B.originById(p.id).detail.split(" · ").pop().replace("附近", "")) + "</small>" : ""}${uiIcon("chevron", 15)}</span>
 </span>
 <span class="m-mode">${uiIcon(p.mode, 18)}<select data-key="mode" aria-label="${letter(i)}的方式">${options({ walk: "步行", bike: "骑行" }, p.mode)}</select>${uiIcon("chevron", 15)}</span>
 <button data-remove="${i}" aria-label="移除${letter(i)}" ${c.members.length <= 2 ? "disabled" : ""}>×</button></div>
 ${p.id >= 1000 ? `<small class="m-origin-summary">${esc(B.originById(p.id).name)} · ${esc(B.originById(p.id).detail)}</small>` : ""}
 ${c.custom ? `<div class="m-pair"><label>上限 / 分钟<input data-key="limit" type="number" min="1" max="120" step=".1" value="${p.limit}"></label><label>最早出发<input data-key="early" type="time" value="${p.early}"></label></div>` : ""}</div>`,
      )
      .join("");
  }
  let chooser;
  function closePicker() {
    if (!chooser) return;
    const { input, index, box } = chooser;
    chooser = null;
    input.value = B.originById(c.members[index].id).name;
    input.parentElement.classList.remove("searching");
    box.remove();
  }
  function openPicker(input) {
    if (chooser?.input === input) return;
    closePicker();
    const person = input.closest(".m-person"),
      index = +person.dataset.i;
    const box = document.createElement("div");
    box.className = "m-search-panel";
    box.innerHTML = `<div class="m-line"><select aria-label="起点类别">${options(B.categories, "all")}</select><small aria-live="polite"></small><button type="button" aria-label="关闭起点列表">收起</button></div><div class="m-point-list"></div>`;
    person.firstElementChild.after(box);
    const filter = box.querySelector("select"),
      list = box.querySelector(".m-point-list");
    let query = "",
      matches = [],
      count = 0;
    function page() {
      const batch = matches.slice(count, count + 50).map((d,i) => {
        const group = B.originGroup(d), previous = matches[count+i-1];
        const heading = !previous || group !== B.originGroup(previous) ? '<span class="search-section">' + group + '</span>' : '';
        return heading + pointButtons([d]);
      });
      list.insertAdjacentHTML("beforeend", batch.join(""));
      count += 50;
    }
    function render() {
      matches = B.searchOrigins(query, filter.value);
      count = 0;
      box.querySelector("small").textContent = matches.length + " 个";
      list.innerHTML = matches.length ? "" : "<p>没有匹配的点位，请换个关键词或类别。</p>";
      list.scrollTop = 0;
      page();
    }
    function select(d) {
      closePicker();
      setOrigin(index, d.id);
    }
    list.onscroll = () => {
      if (count < matches.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 50) page();
    };
    filter.onchange = () => {
      render();
      input.focus();
      input.select();
    };
    box.querySelector("button").onclick = closePicker;
    list.onclick = (e) => {
      const b = e.target.closest("[data-origin]");
      if (b) select(B.originById(+b.dataset.origin));
    };
    chooser = {
      index,
      input,
      box,
      search() {
        query = input.value;
        render();
      },
      commit() {
        const d = B.resolveOrigin(query, matches);
        if (d) select(d);
        else if (matches.length) box.querySelector("small").textContent = "请点选地点或按 ↓ 选择";
      },
    };
    input.parentElement.classList.add("searching");
    input.value = "";
    render();
  }
  document.addEventListener(
    "click",
    (e) => {
      if (chooser && e.target !== chooser.input && !chooser.box.contains(e.target)) closePicker();
    },
    true,
  );
  $("meTeam").addEventListener("focusin", (e) => {
    if (e.target.dataset.key === "id") openPicker(e.target);
    else if (chooser && !chooser.box.contains(e.target) && e.target.matches(":focus-visible")) closePicker();
  });
  $("meTeam").oninput = (e) => {
    if (e.target === chooser?.input) chooser.search();
  };
  $("meTeam").onkeydown = (e) => {
    if (!chooser || e.isComposing) return;
    if (e.key === "Escape") {
      closePicker();
      e.preventDefault();
    } else if (e.target === chooser.input && e.key === "Enter") {
      e.preventDefault();
      chooser.commit();
    } else if (e.target === chooser.input && e.key === "ArrowDown") {
      e.preventDefault();
      chooser.box.querySelector("[data-origin]")?.focus();
    } else if (e.target === chooser.input && e.key === "Tab") {
      const d = B.resolveOrigin(
        e.target.value,
        B.searchOrigins(e.target.value, chooser.box.querySelector("select").value),
      );
      if (d) {
        e.preventDefault();
        const i = chooser.index;
        closePicker();
        setOrigin(i, d.id);
        $("meTeam").querySelectorAll("[data-key=mode]")[i].focus();
      }
    }
  };
  $("meTeam").onchange = (e) => {
    const field = e.target,
      key = field.dataset.key;
    if (!key) return;
    const p = c.members[+field.closest("[data-i]").dataset.i];
    if (key === "id") return;
    if (key === "limit") {
      p.limit = Math.max(1, Math.min(120, Math.round(+field.value * 10) / 10));
      field.value = p.limit;
    } else {
      p[key] = field.value;
      if (key === "mode") field.previousElementSibling.outerHTML = uiIcon(p.mode, 18);
    }
    compute();
  };
  $("meTeam").onclick = (e) => {
    if (e.target.dataset.key === "id") {
      openPicker(e.target);
      chooser.box.scrollIntoView({ block: "nearest" });
    }
    const { pick, remove } = e.target.dataset;
    if (remove != null) {
      c.members.splice(+remove, 1);
      teamUI();
      compute();
    }
    if (pick != null) {
      picking = picking === +pick ? -1 : +pick;
      showMap();
    }
  };
  $("meAdd").onclick = () => {
    if (c.members.length >= 8) return;
    c.members.push({
      id: M.dorms.find((d) => d.kind === "building" && !c.members.some((p) => p.id === d.id)).id,
      limit: c.limit,
      early: "",
      mode: "walk",
    });
    teamUI();
    compute();
  };
  $("meReset").onclick = () => {
    c = defaults();
    $("meOptions").open = false;
    layer = "route";
    sync();
  };
  $("meCustom").onchange = (e) => {
    c.custom = e.target.checked;
    teamUI();
    compute();
  };
  $("meLimit").oninput = (e) => {
    c.limit = +e.target.value;
    compute();
  };
  for (const name of ["Type", "Scope", "Arrival", "Buffer"]) {
    $("me" + name).onchange = (e) => {
      if (!e.target.value) {
        e.target.value = c.arrival;
        return;
      }
      c[name.toLowerCase()] = name === "Buffer" ? +e.target.value : e.target.value;
      compute();
    };
  }
  $("meStrategies").onclick = (e) => {
    if (e.target.dataset.strategy) {
      c.strategy = e.target.dataset.strategy;
      choose();
    }
  };
  $("meLayers").onclick = (e) => {
    if (e.target.dataset.layer) {
      layer = e.target.dataset.layer;
      picking = -1;
      showMap();
    }
  };
  function compute(id) {
    picking = -1;
    $("mePurpose").innerHTML = purposeIcon(c.type);
    $("meLimitText").textContent = c.custom ? "个人时限" : "每人 " + c.limit + " 分钟";
    $("meType").value = c.type;
    if (c.type === "library" && c.scope === "out") c.scope = "in";
    $("meScope").value = c.scope;
    $("meScope").disabled = c.type === "gate" || c.type === "library";
    $("meValue").textContent = c.limit + " 分钟";
    result = B.solve({ ...c, members: c.members.map((p) => ({ ...p, early: c.custom ? p.early : "" })) });
    choose(id);
  }
  const delta = (v) => (v > 0 ? "+" : "") + fixed(v);
  function choose(id) {
    picking = -1;
    const { rows, choices, team, groups, threshold } = result,
      top = choices[c.strategy][0];
    current = rows.find((v) => v.f.id === id) || top;
    c.selected = current?.f.id;
    active("strategy", c.strategy);
    $("meTotal").hidden = !current;
    $("meTotal").setAttribute("aria-expanded", "false");
    $("meTotal").innerHTML = "全部 " + rows.length + " 处" + uiIcon("right", 15);
    $("meResultLabel").textContent = current ? (current === top ? "推荐会合点" : "自选会合点") : "会合推荐";
    $("meStrategyHint").hidden = c.strategy !== "sync";
    $("meStrategyHint").innerHTML = {
      fair: "优先缩短最远成员的用时",
      efficient: "优先减少所有人的总用时",
      sync: `同时出发时的预计到达时差 · ${choices.sync.length}/${rows.length} 处参与<br>总耗时增幅不超过 <select id="meExtra" aria-label="总耗时增幅">${options({ 0: "0%", 10: "10%", 20: "20%", 30: "30%", 50: "50%" }, c.extra)}</select>`,
    }[c.strategy];
    if (c.strategy !== "sync")
      $("meStrategies").querySelector('[aria-pressed="true"]').title = $("meStrategyHint").textContent;
    if ($("meExtra"))
      $("meExtra").onchange = (e) => {
        c.extra = +e.target.value;
        compute();
      };
    $("meShare").disabled = !current;
    const out = $("meOutput");
    if (!current) {
      const next = Math.ceil(threshold * 10) / 10;
      out.innerHTML = `<div class="m-empty"><h2>暂无共同地点</h2><p>${isFinite(next) ? "在当前出发安排下，全员到达同一地点至少需约 " + next + " 分钟。" : result.all.length ? "最早出发时间与会合时间冲突，请延后会合或减少预留时间。" : "没有符合范围且全员连通的记录。请尝试扩大范围、切换类别或出行方式。"}</p>${next <= 120 ? `<button id="meRelax" class="m-primary">放宽不足的时限至 ${next} 分钟</button>` : ""}</div>`;
      if ($("meRelax"))
        $("meRelax").onclick = () => {
          if (c.custom) c.members.forEach((p) => (p.limit = Math.max(p.limit, next)));
          else c.limit = next;
          c.selected = null;
          sync();
        };
      showMap();
      return;
    }
    const v = current;
    const alt = c.strategy === "fair" ? choices.efficient[0] : choices.fair[0];
    const compare = v !== top ? top : alt;
    const note =
      v === compare
        ? v === choices.efficient[0]
          ? "此处同时满足效率和公平最优。"
          : "同步与公平策略推荐同一地点。"
        : `与${esc(compare.f.name)}相比，总耗时 ${delta(v.sum - compare.sum)}，最远用时 ${delta(v.max - compare.max)}，到达时间差 ${delta(v.gap - compare.gap)} 分钟。`;
    out.innerHTML = `
 <article class="m-best">
 <h2>${esc(v.f.name)}</h2>
 <small class="m-summary">${team.length} 人${B.purposes[c.type]}　·　${c.arrival} 会合　·　${B.strategies[c.strategy]}${c.strategy === "sync" ? "到达" : "优先"}</small>
 <div class="m-stats">${[
   ["最长用时", v.max, "从出发到全员到齐所需的时间"],
   ["人均用时", v.sum / team.length, "所有成员的出行用时之和除以人数"],
   ["同时出发时差", v.gap, "假设一起出发时，最早和最晚到达的时间差"],
 ]
   .map(([a, n, hint]) => `<div title="${hint}"><b>${fixed(n)}</b><small>${a} / 分</small></div>`)
   .join("")}</div>
 </article>
 <p class="m-route-note" id="routeNotice" hidden></p>
 <h3 class="m-depart">按时集合的建议出发时间</h3>
 ${team
   .map(
     (
       p,
       i,
     ) => `<div class="m-trip" tabindex="0" data-trip="${i}" style="--dot:var(--member-${i})" title="${esc(p.origin.name)} · ${p.mode === "bike" ? "骑行" : "步行"} ${fixed(v.times[i])} 分钟">
 <b class="m-badge">${letter(i)}</b><span class="m-name">${esc(p.origin.name)}</span><span class="m-track"><i style="width:${(100 * v.times[i]) / (v.max || 1)}%"></i></span><small>${fixed(v.times[i])} 分</small><time>${v.departures[i]}</time></div>`,
   )
   .join("")}
 <details id="meDetails">
 <summary>更多地点与对比</summary>
 <p>${c.arrival} 集合，已预留 ${c.buffer} 分钟。到达时差按同时出发估算。</p>
 <p>${note}</p>
 <h3>推荐地点</h3>
 ${groups[c.strategy].map((g, i) => `<button data-row="${g[0].f.id}" class="m-place" aria-pressed="${v === g[0]}"><b>0${i + 1}</b><span>${esc(g[0].f.name)}${g.length > 1 ? " · 附近 " + g.length + " 家" : ""}</span><small>最远 ${fixed(g[0].max)} 分</small></button>`).join("")}
 <select id="meAll" aria-label="自选地点对比">${optionsForRows(rows, v)}</select>
 <details id="mePareto"><summary>效率与公平 · 帕累托前沿</summary><div id="mePlot"></div><div id="meComparison"></div><p>横轴为总耗时，纵轴为最远用时，单位为分钟。越靠左下越好。蓝色折线连接不被其他方案同时改进的点，金色为当前选择。点击圆点查看路线，重叠点可重复点击轮换。</p></details>
 <div id="meWarning"></div></details>`;
    $("meDetails").ontoggle = () =>
      $("meTotal").setAttribute("aria-expanded", String($("meDetails")?.open || false));
    out.querySelectorAll(".m-trip").forEach((el) => {
      el.onmouseenter = el.onfocus = () => map.highlight(+el.dataset.trip);
      el.onmouseleave = el.onblur = () => map.highlight(-1);
    });
    $("meAll").onchange = (e) => {
      choose(+e.target.value);
      $("meResults").scrollIntoView({ block: "nearest" });
    };
    $("meShare").onclick = () => {
      layer = "route";
      showMap();
      MeetShare.open(c, result, v, map);
    };
    plot();
    showMap();
  }
  function optionsForRows(rows, v) {
    return B.rank(rows, "fair")
      .map(
        (t) =>
          `<option value="${t.f.id}" ${t === v ? "selected" : ""}>自选 · ${esc(t.f.name)} / ${fixed(t.max)} 分</option>`,
      )
      .join("");
  }
  function plot() {
    $("meComparison").innerHTML =
      '<div class="m-line"><b>各策略首选</b><small>总计 / 最远 / 时间差（分）</small></div>' +
      Object.entries(B.strategies)
        .map(([k, label]) => {
          const v = result.choices[k][0];
          return `<button class="m-compare" data-row="${v.f.id}"><b>${label} · ${esc(v.f.name)}</b><span>${fixed(v.sum)} / ${fixed(v.max)} / ${fixed(v.gap)}</span></button>`;
        })
        .join("");
    const { rows, front } = result;
    const axis = (key, start, end) => {
      const values = rows.map((v) => v[key]),
        lo = Math.min(...values),
        hi = Math.max(...values);
      return { lo, hi, pos: (v) => start + (end - start) * (hi === lo ? 0.5 : (v[key] - lo) / (hi - lo)) };
    };
    const x = axis("sum", 45, 256),
      y = axis("max", 141, 16);
    $("mePlot").innerHTML = `<svg viewBox="0 0 280 175" aria-label="横轴总耗时，纵轴最远用时">
 <path d="M36 8V150H268" stroke="currentColor" fill="none"/>
 <g font-size="11" fill="currentColor"><text x="0" y="20">${fixed(y.hi)}</text><text x="0" y="145">${fixed(y.lo)}</text><text x="36" y="167">${fixed(x.lo)}</text><text x="234" y="167">${fixed(x.hi)}</text></g>
 <polyline points="${front.map((t) => x.pos(t) + "," + y.pos(t)).join(" ")}" stroke="var(--green)" stroke-width="2" fill="none"/>
 ${rows.map((t) => `<circle data-row="${t.f.id}" cx="${x.pos(t)}" cy="${y.pos(t)}" r="${t === current ? 6 : 4}" fill="${t === current ? "#d78012" : front.includes(t) ? "var(--green)" : "#97aab6"}"><title>${esc(t.f.name)} · 总计 ${fixed(t.sum)} / 最远 ${fixed(t.max)}</title></circle>`).join("")}</svg>`;
  }
  $("meOutput").onclick = (e) => {
    const el = e.target.closest("[data-row]");
    if (!el) return;
    const keep = $("mePareto").open;
    // 重合点可反复点选轮换，也可从完整列表精确选择。
    const hits =
      el.tagName === "circle"
        ? [...$("mePlot").querySelectorAll("circle")].filter(
            (n) =>
              Math.hypot(n.cx.baseVal.value - el.cx.baseVal.value, n.cy.baseVal.value - el.cy.baseVal.value) <
              5,
          )
        : [el];
    const pos = hits.findIndex((n) => +n.dataset.row === current.f.id);
    choose(+hits[(pos + 1) % hits.length].dataset.row);
    $("meDetails").open = keep;
    $("mePareto").open = keep;
    if (!keep) $("meResults").scrollIntoView({ block: "nearest" });
  };

  function stop() {
    cancelAnimationFrame(playing);
    playing = null;
    $("mePlay").innerHTML = uiIcon("go", 14) + (layer === "route" ? "模拟出行" : "模拟扩张");
  }
  function showMap() {
    stop();
    elapsed = 0;
    expanded = 0;
    active("layer", layer);
    const pick = picking >= 0;
    $("meMapNote").hidden = !pick && layer === "route" && !!current;
    $("meCenter").classList.toggle("m-picking", pick);
    $("meCenter").dataset.layer = layer;
    $("meLegend").hidden = !pick && layer === "route";
    const paths = map.show(result, current, layer, pick, c.arrival);
    const notice = $("routeNotice");
    if (notice) {
      const notes = [];
      if (paths.some(path => path.some(n => n.assumed))) notes.push("路线包含补全道路");
      if (current?.f.library || result.team.some(p => p.origin.library)) notes.push("图书馆按东侧路口估算");
      notice.textContent = notes.join(" · ");
      notice.hidden = !notes.length;
    }
    if ($("meWarning"))
      $("meWarning").textContent =
        (paths.some((path) => path.some((n) => n.assumed)) ? "含补全道路。" : "") +
        "路线含近似接入线，请确认门禁和营业情况。";
    $("meMapNote").innerHTML = pick
      ? `${letter(picking)} 起点 <select id="mePickType" aria-label="地图起点类别">${options({ base: "楼栋、校门与图书馆", ...B.categories }, "base")}</select> <button id="meCancel">取消</button><div class="m-point-list" id="meHits"></div>`
      : current
        ? "★ " + esc(current.f.name)
        : "尝试调整筛选条件";
    if (!pick && layer === "personal") {
      $("meMapNote").innerHTML =
        '查看个人范围 <select aria-label="选择成员" id="meWho">' +
        result.team
          .map((p, i) => `<option value="${i}">${letter(i)} · ${esc(p.origin.name)}</option>`)
          .join("") +
        "</select>";
      $("meWho").onchange = (e) => map.personal(+e.target.value);
    }
    if (pick) {
      $("mePickType").onchange = (e) => {
        $("meHits").replaceChildren();
        map.filterOrigins(e.target.value);
      };
      $("meHits").onclick = (e) => {
        const b = e.target.closest("[data-origin]");
        if (b) setOrigin(picking, +b.dataset.origin);
      };
    }
    if (pick)
      $("meCancel").onclick = () => {
        picking = -1;
        showMap();
      };
    $("meLegend").innerHTML = pick
      ? "切换类别后点击地图标记选点"
      : {
          personal: '<span>彩色路段 · 个人可达</span><span><i class="m-sample"></i>共同地点</span>',
          route: '<span><i class="m-sample"></i>可选地点 · 点选对比</span><span><b>★</b>会合点</span>',
          count: '<span><i class="m-count"></i>人数递增</span><span><i class="m-shared"></i>全员可达</span>',
        }[layer];
    const route = layer === "route";
    $("meShowPlayer").hidden = $("meStatus").hidden = $("mePlayer").hidden = pick || (route && !current);
    if ($("mePlayer").hidden) return;
    expanded = route ? 0 : Math.max(0, ...result.team.map((p) => p.budget));
    $("meTime").max = route ? current.max : expanded;
    $("mePlay").disabled = +$("meTime").max === 0;
    if (!route) result.road ??= B.firstRoad(result.team, map.roads);
    tick(expanded);
  }
  function tick(t) {
    elapsed = t;
    $("meTime").value = t;
    const clock = (time) =>
      [Math.floor(time), Math.floor(time * 60) % 60].map((n) => String(n).padStart(2, "0")).join(":");
    $("meClock").textContent = clock(t) + " / " + clock(+$("meTime").max);
    $("meStatus").hidden = layer === "route" && t === 0;
    if (layer === "route") {
      map.move(t);
      $("meStatus").textContent =
        t === 0
          ? "同时出发模拟 · 按时集合请看出发安排"
          : t >= current.max
            ? "全员到达 · 最早到达者等待 " + fixed(current.gap) + " 分钟"
            : current.times
                .map((time, i) => letter(i) + (time <= t ? " 等待" : " 还需 " + fixed(time - t) + " 分"))
                .join("　");
    } else {
      map.expand(t);
      if (layer !== "personal") {
        const first = result.choices.fair[0];
        $("meMapNote").textContent =
          !first || t < first.max
            ? "暂未出现共同地点"
            : current.max <= t
              ? "★ " + current.f.name
              : "首个地点 · " + first.f.name;
      }
      const n = result.rows.filter((v) => v.max <= t).length;
      const prev = result.rows.filter((v) => v.max <= t - 1).length;
      $("meStatus").textContent =
        "共同地点 " +
        n +
        " 个 · 近 1 分钟 +" +
        (n - prev) +
        " · 首段 " +
        fixed(result.road) +
        " 分 · 首个地点 " +
        fixed(result.choices.fair[0]?.max) +
        " 分";
    }
  }
  $("meTime").oninput = (e) => {
    stop();
    tick(+e.target.value);
  };
  $("mePlay").onclick = () => {
    if (playing) {
      stop();
      return;
    }
    const max = +$("meTime").max;
    if (elapsed >= max) tick(0);
    const start = elapsed,
      first = result.choices.fair[0]?.max;
    let last = performance.now();
    function frame(now) {
      if (layer !== "route" && now - last < 60) {
        playing = requestAnimationFrame(frame);
        return;
      }
      const t = Math.min(max, elapsed + ((now - last) / 60000) * +$("meRate").value);
      last = now;
      if (layer !== "route" && start < first && t >= first) {
        tick(first);
        stop();
        if (layer !== "personal")
          $("meMapNote").textContent = "首次可会合 · " + result.choices.fair[0].f.name;
        toast("首个共同地点已出现");
        return;
      }
      tick(t);
      if (t >= max) stop();
      else playing = requestAnimationFrame(frame);
    }
    $("mePlay").textContent = "Ⅱ 暂停";
    playing = requestAnimationFrame(frame);
  };
  function expandMap(on) {
    root.classList.toggle("m-expanded", on);
    $("meExpand").title = on ? "退出大图" : "展开地图";
    $("meExpand").setAttribute("aria-label", $("meExpand").title);
    $("meExpand")
      .querySelector("path")
      .setAttribute(
        "d",
        on ? "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5" : "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
      );
    $("meExpand").setAttribute("aria-pressed", String(on));
    map.fit();
  }
  matchMedia("(max-width:760px)").addEventListener("change", () => {
    if (root.classList.contains("m-expanded")) expandMap(false);
  });
  $("meExpand").onclick = () => expandMap(!root.classList.contains("m-expanded"));
  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      root.classList.contains("m-expanded") &&
      !document.querySelector("dialog[open]")
    )
      expandMap(false);
  });
  function edit(on) {
    closePicker();
    root.classList.toggle("m-editing", on);
    $("meScroll").scrollTop = 0;
    if (!on && picking >= 0) {
      picking = -1;
      showMap();
    }
  }
  $("meJumpSettings").onclick = () => edit(true);
  $("meJumpResults").onclick = () => edit(false);
  const playerWidth = matchMedia("(min-width: 761px)");
  function syncPlayer() {
    $("meCenter").classList.toggle("m-playing", playerWidth.matches);
    $("meShowPlayer").setAttribute("aria-expanded", String(playerWidth.matches));
    $("meShowPlayer").title = playerWidth.matches ? "收起播放栏" : "显示播放栏";
    if (!playerWidth.matches) stop();
  }
  playerWidth.addEventListener("change", syncPlayer);
  syncPlayer();
  $("meShowPlayer").onclick = () => {
    const shown = $("meCenter").classList.toggle("m-playing");
    $("meShowPlayer").setAttribute("aria-expanded", String(shown));
    $("meShowPlayer").title = shown ? "收起播放栏" : "显示播放栏";
    if (!shown) stop();
  };
  $("meTotal").onclick = () => {
    const details = $("meDetails");
    if (!details) return;
    details.open = !details.open;
    if (details.open) details.scrollIntoView({ block: "start" });
  };
  $("meFit").onclick = map.fit;
  $("meIn").onclick = () => map.zoom(1.4);
  $("meOut").onclick = () => map.zoom(1 / 1.4);
  function view() {
    closePicker();
    if (state.view !== "meeting") {
      if (root.classList.contains("m-expanded")) expandMap(false);
      stop();
      return;
    }
    if (!ready) {
      sync();
      ready = true;
    } else map.fit();
  }
  window.addEventListener("atlas-view", view);
  window.addEventListener("hashchange", () => {
    if (!location.hash.startsWith("#meeting?")) return;
    c = MeetShare.restore() || defaults();
    layer = "route";
    ready = false;
    setView("meeting", false);
  });
  view();
})();

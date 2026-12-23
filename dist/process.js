(() => {
  /* 运行选址后才显示入口。弹窗按候选点评估、组合比较、胜出依据组织计算记录。 */
  const entry = document.createElement("button");
  entry.id = "processEntry";
  entry.className = "button secondary";
  entry.textContent = "查看选址过程";
  entry.hidden = true;
  $("comparisonSection").querySelector(".section-title").append(entry);
  const dialog = document.createElement("dialog");
  dialog.id = "processDialog";
  dialog.setAttribute("aria-labelledby", "processTitle");
  dialog.innerHTML = '<header class="process-head"><div><h2 id="processTitle">选址算法过程</h2><p id="processContext"></p></div><button id="processClose" class="map-button" aria-label="关闭选址过程">关闭 ×</button></header><nav class="process-steps" aria-label="算法阶段"><button data-stage="0">1 候选点评估</button><button data-stage="1">2 组合比较</button><button data-stage="2">3 胜出依据</button></nav><div class="process-goal"><label for="processGoal">比较目标</label><select id="processGoal"><option value="coverage">覆盖优先</option><option value="time">时间优先</option><option value="fair">公平优先</option></select></div><div id="processBody"></div>';
  document.body.append(dialog);
  let sim, stage = 0, goal = "coverage", round = 1, timer = null;
  /* 这里的指标解释顺序与 model.js 的目标数组一一对应。 */
  const rules = { coverage: ["覆盖出发点最多", "不连通出发点最少", "原未覆盖点总时间最短", "全部可达点总时间最短"], time: ["不连通出发点最少", "全部可达点总时间最短", "覆盖出发点最多"], fair: ["不连通出发点最少", "最远可达点时间最短", "均衡度最高", "覆盖出发点最多", "全部可达点总时间最短"] };
  const names = (points) => points.map((p) => esc(p.name)).join("、");
  const n = (v) => v === null || !Number.isFinite(v) ? "—" : Number(v).toFixed(2);
  /* 按模型相同的逐项逻辑比较向量，供排行榜与当前最优状态使用。 */
  function cmp(a, b) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] < b[i] - 1e-9) return -1;
      if (a[i] > b[i] + 1e-9) return 1;
    }
    return 0;
  }
  function stop() {
    clearInterval(timer);
    timer = null;
  }
  /* app.js 在模拟状态变更时调用这里。清空模拟会关闭弹窗并停止计时器。 */
  window.renderProcessEntry = (result) => {
    entry.hidden = !result;
    if (!result) {
      stop();
      dialog.close();
      sim = null;
    }
  };
  entry.onclick = () => {
    sim = state.simulation;
    if (!sim?.trace) return;
    goal = state.plan;
    stage = 0;
    round = 1;
    $("processGoal").value = goal;
    $("processContext").textContent = `${M.types.find((t) => t.id === sim.type).name} · ${sim.mode === "bike" ? "骑行" : "步行"} · 新增 ${sim.count} 个 · ${M.dorms.length} 个出发点等权`;
    render();
    dialog.showModal();
  };
  $("processClose").onclick = () => dialog.close();
  dialog.addEventListener("close", stop);
  $("processGoal").onchange = (e) => {
    stop();
    goal = e.target.value;
    render();
  };
  dialog.querySelectorAll("[data-stage]").forEach((b) => b.onclick = () => {
    stop();
    stage = Number(b.dataset.stage);
    render();
  });
  function table(rows) {
    return '<div class="process-table-wrap"><table class="process-table"><thead><tr><th>组合 / 候选点</th><th>覆盖点</th><th>平均时间</th><th>最远时间</th><th>均衡度</th></tr></thead><tbody>' + rows.map((r) => "<tr><th>" + r.label + "</th><td>" + r.metrics.covered + "</td><td>" + n(r.metrics.avg) + " 分</td><td>" + n(r.metrics.maxTime) + " 分</td><td>" + n(r.metrics.fairness) + "</td></tr>").join("") + "</tbody></table></div>";
  }
  function render() {
    dialog.querySelectorAll("[data-stage]").forEach((b) => b.setAttribute("aria-current", Number(b.dataset.stage) === stage ? "step" : "false"));
    $("processGoal").parentElement.hidden = stage === 0;
    if (stage === 0) candidateView();
    else if (stage === 1) combinationView();
    else winnerView();
  }
  /* 逐点展示可行性与单独新增的结果。多个点一起加入时会重新评估组合覆盖。 */
  function candidateView() {
    const all = sim.trace.candidates, eligible = all.filter((c) => c.eligible);
    $("processBody").innerHTML = '<div class="process-flow"><div><b>' + all.length + "</b><span>原始候选点</span></div><span>→</span><div><b>" + eligible.length + "</b><span>通过可行性筛选</span></div><span>→</span><div><b>" + fmt(sim.combinations) + "</b><span>枚举 " + sim.count + ' 点组合</span></div></div><p>先排除已有同类设施的节点、所有出发点均不可达的节点。每个可行点单独加入现状路网，重新计算到最近同类设施的最短时间。</p><p class="process-note">下方是“只新增这一个点”的效果；组合会重新计算，覆盖数不会直接相加。绿色为原有覆盖，棕色为新增覆盖。</p><div class="candidate-grid">' + all.map((c) => '<article class="candidate-row"><div><strong>' + esc(c.point.name) + "</strong><span>" + c.reason + "</span></div>" + (c.metrics ? '<div class="candidate-bar" aria-hidden="true"><i style="width:' + sim.base.coverage + '%"></i><em style="width:' + (c.metrics.coverage - sim.base.coverage) + '%"></em></div><p>覆盖 ' + c.metrics.covered + "/" + M.population + " · 新增 " + (c.metrics.covered - sim.base.covered) + " 个<br>平均 " + n(c.metrics.avg) + " 分钟 · 比现状缩短 " + (sim.base.avg === null || c.metrics.avg === null ? "—" : n(sim.base.avg - c.metrics.avg)) + " 分钟</p>" : "<p>不参与后续组合枚举</p>") + "</article>").join("") + "</div>";
  }
  function ruleStrip() {
    return '<ol class="process-rules">' + rules[goal].map((s) => "<li>" + s + "</li>").join("") + '</ol><p class="process-note">按以上顺序逐项比较；上一项相同时才比较下一项。全部相同则保留先枚举的组合。</p>';
  }
  /* 回放只读取 trace.rounds，支持播放、单步、跳转以及按当前目标查看前 20 组。 */
  function combinationView() {
    $("processBody").innerHTML = ruleStrip() + '<div class="process-replay"><button class="map-button" id="processPlay">播放回放</button><button class="map-button" id="processNext">下一组</button><label for="processRound">枚举进度 <output id="processRoundLabel"></output></label><input id="processRound" type="range" min="1" max="' + sim.combinations + '" value="' + round + '"></div><p class="process-note">回放已完成的真实计算记录，每次推进一组；拖动进度可跳到任意组合。</p><div id="processRoundResult" aria-live="off"></div><h3>全部组合分布</h3><p class="process-note">横轴：平均到达时间（越左越短）；纵轴：覆盖出发点（越高越多）。浅色点为尚未回放组合，棕色为当前组，绿色描边为当前最优。平均时间不可计算的组合不绘入图中。</p><div id="processScatter"></div><details><summary>查看该目标排名前 20 的组合（完整枚举后）</summary><div id="processRanking"></div></details>';
    $("processRound").oninput = (e) => {
      stop();
      round = Number(e.target.value);
      updateRound();
    };
    $("processNext").onclick = () => {
      stop();
      round = Math.min(sim.combinations, round + 1);
      updateRound();
    };
    $("processPlay").onclick = () => {
      if (timer) {
        stop();
        updateRound();
        return;
      }
      if (round === sim.combinations) round = 1;
      timer = setInterval(() => {
        round = Math.min(sim.combinations, round + 1);
        if (round === sim.combinations) stop();
        updateRound();
      }, 450);
      updateRound();
    };
    const ranked = [...sim.trace.rounds].sort((a, b) => cmp(a.objectives[goal], b.objectives[goal]));
    $("processRanking").innerHTML = table(ranked.slice(0, 20).map((r, i) => ({ label: i + 1 + ". " + names(r.points) + " <small>（第 " + r.number + " 组）</small>", metrics: r.metrics })));
    updateRound();
  }
  /* 扫描当前轮次以前的记录得到阶段最优，把平均时间与覆盖点数映射为散点坐标。 */
  function updateRound() {
    const rounds = sim.trace.rounds, current = rounds[round - 1];
    let best = rounds[0];
    for (let i = 1; i < round; i++) if (cmp(rounds[i].objectives[goal], best.objectives[goal]) < 0) best = rounds[i];
    $("processRound").value = round;
    $("processRoundLabel").textContent = round + " / " + sim.combinations;
    $("processPlay").textContent = timer ? "暂停" : "播放回放";
    $("processNext").disabled = round === sim.combinations;
    $("processRoundResult").innerHTML = '<p class="process-verdict">第 ' + round + " 组：" + (current.improved.includes(goal) ? "成为当前最优" : "未替换当前最优") + "</p>" + table([{ label: "当前组合：" + names(current.points), metrics: current.metrics }, { label: "当前最优（第 " + best.number + " 组）：" + names(best.points), metrics: best.metrics }]);
    const plotted = rounds.filter((r) => Number.isFinite(r.metrics.avg));
    if (!plotted.length) {
      $("processScatter").textContent = "所有组合均存在不连通点，无法绘制平均时间分布。";
      return;
    }
    const xs = plotted.map((r) => r.metrics.avg), ys = plotted.map((r) => r.metrics.covered), xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.max(0, Math.min(...ys) - 1), ymax = Math.min(M.population, Math.max(...ys) + 1);
    const x = (r) => 55 + (r.metrics.avg - xmin) / (xmax - xmin || 1) * 640, y = (r) => 175 - (r.metrics.covered - ymin) / (ymax - ymin || 1) * 145;
    $("processScatter").innerHTML = '<svg viewBox="0 0 740 215" role="img" aria-label="全部组合的平均时间与覆盖点数分布"><path d="M55 20V175H695" fill="none" stroke="currentColor"/><text x="3" y="25">' + ymax + '点</text><text x="3" y="175">' + ymin + '点</text><text x="55" y="200">' + n(xmin) + '分</text><text x="650" y="200">' + n(xmax) + "分</text>" + plotted.map((r) => '<circle cx="' + x(r) + '" cy="' + y(r) + '" r="3" fill="' + (r.number <= round ? "#719887" : "#dce3df") + '"><title>第' + r.number + "组：" + names(r.points) + "；覆盖" + r.metrics.covered + "点；平均" + n(r.metrics.avg) + "分钟</title></circle>").join("") + [current, best].filter((r) => Number.isFinite(r.metrics.avg)).map((r, i) => '<circle cx="' + x(r) + '" cy="' + y(r) + '" r="' + (i ? 8 : 5) + '" fill="' + (i ? "none" : "#bd8b65") + '" stroke="' + (i ? "#236549" : "#fff") + '" stroke-width="2"/>').join("") + "</svg>";
  }
  /* 选择最优组和次优组，找出目标向量首个不同的指标，展示决定胜出的原因。 */
  function winnerView() {
    const ranked = [...sim.trace.rounds].sort((a, b) => cmp(a.objectives[goal], b.objectives[goal])), winner = ranked[0], runner = ranked[1], plan = sim.plans[goal];
    const ties = ranked.filter((r) => cmp(r.objectives[goal], winner.objectives[goal]) === 0).length;
    let reason = "仅有一个可行组合，无其他组合可比较。";
    if (runner) {
      const first = winner.objectives[goal].findIndex((v, i) => Math.abs(v - runner.objectives[goal][i]) > 1e-9);
      reason = first < 0 ? "排名前两组在全部比较指标上并列，保留先枚举的组合。" : "与下一名比较，前 " + first + " 项相同；第 " + (first + 1) + " 项“" + rules[goal][first] + "”决定胜出（比较值 " + n(Math.abs(winner.objectives[goal][first])) + " 对 " + n(Math.abs(runner.objectives[goal][first])) + "）。";
    }
    $("processBody").innerHTML = ruleStrip() + '<div class="process-winner"><span>' + objectiveNames[goal] + " · 最终结论</span><h3>" + (plan.noNeed ? "无需新增设施" : names(plan.points)) + "</h3><p>" + (plan.noNeed ? "现状已覆盖全部 " + M.population + " 个出发点，按覆盖需求规则不推荐新增。下面仍保留指定数量的组合评估结果，供比较。" : reason) + "</p>" + (plan.noNeed ? "" : "<p>共比较 " + fmt(sim.combinations) + " 组；" + ties + " 组与最优组全部指标并列。" + (ties > 1 ? "当前选择不代表唯一最优。" : "") + "</p>") + "</div>" + table([{ label: "现状基线", metrics: sim.base }, { label: "最终方案" + (plan.noNeed ? "（不新增）" : ""), metrics: plan.metrics }]) + "<h3>组合胜出过程</h3><p>" + reason + "</p>" + table(ranked.slice(0, 2).map((r, i) => ({ label: (i ? "下一名：" : "最优组合：") + names(r.points), metrics: r.metrics }))) + '<p class="process-note">三个目标独立选择最优解，可能得到相同组合。公平优先首先减少不连通、缩短最远可达时间，再比较均衡度；不会把多个指标加成一个虚构总分。时间总量仅统计可达点，不连通数单独参与比较。</p>';
  }
})();

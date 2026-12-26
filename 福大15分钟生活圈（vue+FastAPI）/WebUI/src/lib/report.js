import * as Circle from './circle'
import { fixed, normalize, objectiveNames } from './format'

// 使用当前分析响应生成 CSV，报告与页面共享同一套指标。
export function exportReport(M, state) {
  const { mode, origin, type, base, weights, simulation, personalScore } = state
  const rows = [
    ["福州大学旗山校区15分钟生活圈分析报告"],
    ["数据性质", "用户提供的OSM校区边界/路网、校门SHP及闽侯县WGS84 POI；候选设施为模拟"],
    ["设施类别", type.name],
    ["出行方式", mode === "walk" ? "步行" : "骑行"],
    ["速度(米/分钟)", M.speeds[mode]],
    ["阈值(分钟)", state.minutes],
    ["设施范围", Circle.ranges[state.scope], "仅筛选设施，路线仍可经过校外道路"],
    ["医疗类型", Circle.careTypes[state.medical]],
    ["范围内匹配设施数", M.facilities.filter(f => Circle.include(f, state) && weights[f.type] > 0).length],
    ["周边道路通行情景", "默认启用：旗山大道中心线近似通行，未核实人行道和过街"],
    ["分析起点", personalScore == null ? "全部等权起点" : M.origins[origin].name],
    ["等权出发点总数", M.population],
    ["起点服务指数", personalScore == null ? "—" : fixed(personalScore)],
    [],
    ["类别", "归一化权重"],
  ];
  const fractions = normalize(weights);
  M.types.forEach((t) => rows.push([t.name, (fractions[t.id] * 100).toFixed(2) + "%"]));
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
      fixed(m.maxTime),
      fixed(m.fairness),
      m.covered - base.covered,
      M.population - m.covered,
      note || points.map((p) => p.name + " " + p.area).join("；"),
    ]);
  add("现状", base);
  if (simulation) {
    rows.push(["新增设施数", simulation.count], ["枚举组合数", simulation.combinations]);
    for (const [key, p] of Object.entries(simulation.plans))
      add(objectiveNames[key], p.metrics, p.points, p.message || "");
  }
  const plans = Object.entries(simulation?.plans || {});
  rows.push([], ["出发点", "等权权重", "现状服务到达时间(分钟)", "现状" + state.minutes + "分钟内可达", "所选服务得分",
    ...plans.flatMap(([key]) => [objectiveNames[key] + "用时(分钟)", objectiveNames[key] + "覆盖变化"])]);
  const reached = t => Number.isFinite(t) && t <= state.minutes;
  M.dorms.forEach((d, i) =>
    rows.push([
      d.name,
      d.pop,
      fixed(base.times[i]),
      base.times[i] !== null && base.times[i] <= state.minutes ? "是" : "否",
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
}

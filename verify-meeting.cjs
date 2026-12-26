"use strict";
const assert = require("node:assert/strict");
global.window = global;
require("./dist/fzu-data.js");
const M = require("./dist/model.js"),
  B = require("./dist/meeting-model.js");
const c = {
  members: [5, 42, 59].map((id) => ({ id, mode: "walk", limit: 15 })),
  limit: 15,
  type: "meal",
  scope: "all",
  arrival: "18:30",
  buffer: 0,
  extra: 20,
};
// 检查起点目录、重名处理与分享编号兼容性。
assert.equal(B.origins.length, 1767);
assert.equal(new Set(B.origins.map((d) => d.id)).size, B.origins.length);
for (const d of B.origins) {
  assert.ok(M.nodes[d.node]);
  assert.equal(B.originById(d.id).node, d.node);
}
for (const d of M.dorms) assert.equal(B.originById(d.id).name, d.name);
assert.equal(B.searchOrigins("", "plan").length, 24);
assert.equal(B.searchOrigins("", "commerce").length, 443);
assert.equal(B.resolveOrigin("１９").id, 23);
const repeated = M.facilities.find((f) => M.facilities.some((g) => g.name === f.name && g.id !== f.id));
assert.equal(B.resolveOrigin(repeated.name), undefined);
assert.ok(B.searchOrigins(repeated.name).length >= 2);
const mixed = B.solve({
  ...c,
  members: [1392, 2259, 5].map((id, i) => ({ id, mode: i ? "walk" : "bike" })),
});
assert.equal(mixed.team[0].origin.node, M.facilities.find(f => f.id === 392).node);
assert.equal(mixed.rows.find((v) => v.f.id === 1259).times[1], 0);
for (const p of mixed.team) {
  const end = mixed.choices.fair[0].f.node;
  const route = B.route(p, end);
  assert.equal(route[0].id, p.origin.node);
  assert.equal(route.at(-1).time, M.distance(p.origin.node, end, p.mode) / p.speed);
}
const result = B.solve(c);
assert.equal(result.rows.length, 18);
assert.equal(result.choices.fair[0].f.name, "猪角·猪脚饭大王");
assert.match(result.choices.efficient[0].f.name, /酷乐普斯蛋包饭/);
assert.match(result.choices.sync[0].f.name, /袁小饺/);
assert.deepEqual(result.choices.fair[0].departures, ["18:20", "18:22", "18:21"]);
assert.equal(B.clock(-1), "前日 23:59");
assert.equal(B.solve({ ...c, limit: 9.1 }).rows.length, 0);
assert.equal(B.solve({ ...c, limit: 9.2 }).rows.length, 1);
assert.equal(
  B.solve({ ...c, custom: true, members: c.members.map((p) => ({ ...p, limit: 1 })) }).rows.length,
  0,
);
assert.equal(B.solve({ ...c, members: c.members.map((p) => ({ ...p, early: "18:22" })) }).rows.length, 0);
assert.equal(B.solve({ ...c, buffer: 2 }).choices.fair[0].departures[0], "18:18");
assert.equal(B.places("food", "in").length + B.places("food", "out").length, 845);
assert.equal(B.places("gate", "all").length, 5);
const first = B.firstRoad(
  result.team,
  M.edges.filter((e) => !e.connector),
);
assert.ok(first > 7.4 && first < 7.5);
const edge = { a: 0, b: 1, meters: 100, bike: true };
const people = [
  [0, 100],
  [100, 0],
].map((ds) => ({ ds, speed: 1, budget: 60, mode: "walk" }));
const parts = [];
B.intervals(edge, people, 60, (...piece) => parts.push(piece));
assert.deepEqual(parts, [
  [0, 0.4, 1],
  [0.4, 0.6, 2],
  [0.6, 1, 1],
]);
B.intervals({ ...edge, bike: false }, [{ ...people[0], mode: "bike" }], 60, () =>
  assert.fail("禁止骑行路段"),
);
const edgeSet = new Set();
for (const e of M.edges)
  for (const [a, b] of [
    [e.a, e.b],
    [e.b, e.a],
  ]) {
    edgeSet.add([a, b, "walk", Math.round(e.meters * 1000)].join());
    if (e.bike) edgeSet.add([a, b, "bike", Math.round(e.meters * 1000)].join());
  }
let checked = 0;
for (const n of [2, 3, 8]) {
  const members = Array.from({ length: n }, (_, i) => ({ id: 5 + i * 7, mode: i % 2 ? "walk" : "bike" }));
  for (const type of ["meal", "gate", "sports", "commerce", "drink", "any"]) {
    const r = B.solve({ ...c, members, type, limit: 30 });
    assert.ok(r.rows.length);
    const { fair, efficient, sync } = r.choices;
    for (const row of r.rows) {
      assert.ok(row.max >= fair[0].max && row.sum >= efficient[0].sum);
      if (row.sum <= 1.2 * efficient[0].sum) assert.ok(row.gap >= sync[0].gap);
    }
    for (const row of r.front)
      assert.ok(
        !r.rows.some((v) => v.max <= row.max && v.sum <= row.sum && (v.max < row.max || v.sum < row.sum)),
      );
    for (const row of [fair[0], efficient[0], sync[0]])
      r.team.forEach((p, i) => {
        const path = B.route(p, row.f.node);
        assert.equal(path[0].id, p.origin.node);
        assert.equal(path.at(-1).id, row.f.node);
        assert.equal(path.at(-1).time, row.times[i]);
        for (let j = 1; j < path.length; j++) {
          const a = path[j - 1],
            b = path[j];
          assert.ok(
            edgeSet.has([a.id, b.id, p.mode, Math.round((b.time - a.time) * p.speed * 1000)].join()),
          );
        }
        checked++;
      });
  }
}
console.log("多人会合测试通过，核验 " + checked + " 条路径。");

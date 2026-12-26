"use strict";
const assert = require("node:assert/strict");
global.window = global;
require("./dist/fzu-data.js");
const M = require("./dist/model.js");
const B = require("./dist/meeting-model.js");
require("./dist/circle.js");

assert.equal(M.origins.length, 70);
assert.equal(M.dorms.length, 69);
assert.equal(M.origins[69].node, M.library.node);
assert.equal(M.facilityById.size, M.facilities.length);
assert.equal(M.facilityById.get(1677).name, "福州大学图书馆");
assert.ok(M.facilities.every(f => !f.category.includes("动物医疗")));
for (const text of ["图书馆", "福大图书馆", "福州大学图书馆", "图书馆正门", "福大图书馆正门"]) {
  assert.equal(B.searchOrigins(text)[0].id, 2677);
  assert.equal(B.resolveOrigin(text).id, 2677);
  assert.ok(Circle.matches(M.origins[69], text, true));
}
assert.equal(B.resolveOrigin("江夏学院图书馆"), undefined);
assert.equal(B.resolveOrigin("图书"), undefined);
assert.deepEqual(B.places("library", "in").map(f => f.id), [1677]);
assert.equal(B.places("culture", "all").length, 1);
assert.ok(!Object.values(B.purposes).includes("食堂"));
for (const [minutes, expected] of [[5, 1], [10, 3], [15, 37], [20, 61]]) {
  M.configure({ minutes });
  assert.equal(M.evaluate("culture", "walk", { culture: 1 }).covered, expected);
  assert.equal(M.personal(69, "walk", { culture: 1 }), 100);
}
for (const [medical, expected] of [["all", 67], ["pharmacy", 59], ["clinic", 66]]) {
  M.configure({ scope: "in", medical });
  assert.ok(M.active.every(p => p.inside));
  assert.ok(M.active.every(p => Circle.include(p, { scope: "in", medical })));
  assert.equal(M.evaluate("medical", "walk", { medical: 1 }).covered, expected);
}
M.configure();
assert.equal(M.evaluate("medical", "walk", { medical: 1 }).covered, 69);
const result = M.optimize("culture", "walk", { culture: 1 }, 1);
for (const plan of Object.values(result.plans)) {
  const { improved, missing } = Circle.changeList(result, plan, M.dorms);
  assert.equal(improved.length, plan.newCovered);
  assert.equal(missing.length + plan.metrics.covered, 69);
}
const ds = M.distancesFrom(M.origins[20].node, "walk");
const path = B.route({origin: M.origins[20], ds, mode:"walk", speed:80}, M.library.node);
assert.equal(path.at(-1).time, ds[M.library.node] / 80);
assert.ok(path.some(n => n.connector));
console.log("已验证图书馆、搜索别名、医疗分类、时限、校界、路线及新增覆盖。");

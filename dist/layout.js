"use strict";
(() => {
  const el = (s) => document.querySelector(s);
  /* 保持现有元素的 ID 和事件入口，将表单字段整理成布局分组。 */
  const controls = el(".controls");
  function groupBetween(first, last, name) {
    const a = el(first), b = el(last), g = document.createElement("div");
    g.className = "dock-group " + name;
    a.before(g);
    let n = a;
    while (n) {
      let next = n.nextSibling;
      g.append(n);
      if (n === b) break;
      n = next;
    }
    return g;
  }
  groupBetween('label[for="originSearch"]', "#dorm", "origin-group");
  groupBetween(".origin-group + .field-label", ".time-label", "travel-group");
  groupBetween("#categoryLabel", "#categories", "service-group");
  /* 把指标移入地图工作台，便于桌面侧栏和移动端规则共同控制。 */
  el(".workspace").append(el(".metrics"));
})();

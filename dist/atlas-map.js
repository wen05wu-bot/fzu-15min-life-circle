"use strict";
Object.assign(UIIcons, {
  moon: '<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>',
  share: '<path d="M12 15V3M7 8l5-5 5 5M5 11H4v10h16V11h-1"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  tune: '<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
  go: '<path d="M6 4l13 8-13 8z" fill="currentColor"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/>',
  compass: '<path fill="currentColor" stroke="none" d="M12 1l8 20-8-5-8 5z"/>',
  swap: '<path d="M4 8h16l-4-4m4 12H4l4 4"/>',
});

window.AtlasMap = (() => {
  const { data, nodes, edges } = CampusModel;
  const groups = new Map(),
    palette = {
      trunk: 3.3,
      primary: 3,
      secondary: 2.8,
      tertiary: 2.5,
      unclassified: 2,
      residential: 1.9,
      footway: 0.92,
      path: 0.86,
      service: 1.46,
      cycleway: 1.2,
      steps: 0.82,
    };
  for (const e of edges) {
    if (e.connector) continue;
    let width = palette[e.highway] || 1.56;
    if (!groups.has(width)) groups.set(width, new Path2D());
    let path = groups.get(width),
      a = nodes[e.a],
      b = nodes[e.b];
    path.moveTo(a.x, a.y);
    path.lineTo(b.x, b.y);
  }
  const backdrop = new Path2D();
  for (const road of data.surroundings.northeastRoads || [])
    road.points.forEach(([x, y], i) => (i ? backdrop.lineTo(x, y) : backdrop.moveTo(x, y)));
  const area = (points) => new Path2D("M" + points.map((p) => p.join(" ")).join("L") + "Z");
  const boundary = data.boundary.map(area),
    zones = data.surroundings.polygons
      .filter((p) => p.name && !p.name.startsWith("福州大学旗山"))
      .map((p) => ({ path: area(p.points), name: p.name }));
  const labels = [
    [357, 371, "研究生公寓"],
    [448, 375, "明德苑"],
    [445, 430, "至诚苑"],
    [443, 517, "博学苑"],
    [397, 514, "远志苑"],
    [526, 416, "福州大学"],
    [305, 425, "福建农林大学"],
    [403, 341, "岐安福大学生街"],
    [374, 470, "岐安小学"],
    ...CampusPlan.labels.map(([x, y, name, min]) => [x, y, name, null, min]),
    [333, 391, "源 江 路", 87],
    [355, 454, "源 江 路", 56],
    [469, 414, "学 府 南 路", 86],
    [493, 487, "西 环 路", 0],
    [357, 537, "建 平 路", 16],
    [645, 329, "旗 山 大 道", 72],
    [319, 352, "溪 源 宫 路", 3],
    [479, 445, "校医院"],
  ];
  for (const l of data.surroundings.labels)
    if (
      !labels.some((p) => p[2].replaceAll(" ", "").includes(l.name)) &&
      (l.xy[0] < 305 || l.xy[0] > 680 || l.xy[1] < 185 || l.xy[1] > 555)
    )
      labels.push([...l.xy, l.name, l.kind === "road" ? 0 : undefined]);
  // 复用同一套底图。重播人数覆盖时不重复绘制静态图层。
  const cache = new WeakMap();
  function base(ctx, w, h, k, x, y) {
    const dark = document.documentElement.dataset.theme === "dark";
    const stamp = [w, h, k, x, y, dark, ctx.canvas.width, ctx.canvas.height].join("/");
    let entry = cache.get(ctx);
    if (!entry || stamp !== entry.stamp) {
      const bitmap = entry?.bitmap || document.createElement("canvas");
      bitmap.width = ctx.canvas.width;
      bitmap.height = ctx.canvas.height;
      const c = bitmap.getContext("2d");
      c.scale(bitmap.width / w, bitmap.height / h);
      c.lineCap = c.lineJoin = "round";
      c.fillStyle = "#f5f4ef";
      c.fillRect(0, 0, w, h);
      c.translate(w / 2 - x * k, h / 2 - y * k);
      c.scale(k, k);
      for (const { path, name } of zones) {
        c.fillStyle =
          { 福建江夏学院: "#ebeaf4", 闽侯县上街岐安小学: "#f5e8ce", 福建农林大学旗山校区: "#e1eee8" }[name] ||
          "#e8eee9";
        c.fill(path);
      }
      boundary.forEach((p, i) => {
        c.fillStyle = i ? "#f6f4ed" : "#eff3f2";
        c.fill(p);
        c.setLineDash([1.6, 1.5]);
        c.strokeStyle = i ? "#c8b89c" : "#9cb6c9";
        c.lineWidth = 0.34;
        c.stroke(p);
        c.setLineDash([]);
      });
      if (k > 0.6) CampusPlan.paint(c);
      c.lineWidth = 1 / k;
      c.strokeStyle = "#d2d7d8";
      c.stroke(backdrop);
      for (let border of [true, false])
        for (const [size, path] of groups) {
          c.lineWidth = Math.max(1 / k, size) + (border ? Math.max(0.42, 1 / k) : 0);
          c.strokeStyle = border ? "#c8cecd" : "#fff";
          c.stroke(path);
        }
      cache.set(ctx, { stamp, bitmap });
      entry = cache.get(ctx);
    }
    ctx.save();
    if (dark) ctx.filter = "invert(90%) hue-rotate(180deg) brightness(1.24)";
    ctx.drawImage(entry.bitmap, 0, 0, w, h);
    ctx.restore();
  }
  function canvas(el, k, x, y) {
    const w = el.clientWidth,
      h = el.clientHeight,
      ratio = Math.min(devicePixelRatio, 2);
    if (!w || !h) return;
    if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
    }
    const c = el.getContext("2d");
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    base(c, w, h, k, x, y);
    return c;
  }
  function names(ctx, w, h, k, cx, cy, reserved = [], dorms = false, omitted = new Set()) {
    const dark = document.documentElement.dataset.theme === "dark";
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const visible = []
    function label(x, y, text, angle, num) {
      const px = (x - cx) * k + w / 2,
        py = (y - cy) * k + h / 2;
      const font = num ? 11 : angle != null ? 12 : w < 600 ? 12 : 14;
      const a = ((angle || 0) * Math.PI) / 180;
      const len = font * String(text).length * 0.52,
        dx = Math.abs(Math.cos(a)) * len + 5,
        dy = Math.abs(Math.sin(a)) * len + 10;
      if (
        px < dx ||
        py < dy ||
        px > w - dx ||
        py > h - dy ||
        reserved.some(([x, y, r, s]) => Math.abs(x - px) < dx + r && Math.abs(y - py) < dy + s)
      )
        return;
      reserved.push([px, py, dx, dy]);
      if (!num && angle == null && CampusPlan.labels.some(item => item[2] === text)) visible.push({px,py,dx,dy,text});
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.font = (num || angle == null ? "600 " : "400 ") + font + 'px "Microsoft YaHei",sans-serif';
      ctx.lineWidth = num ? 1 : 3;
      ctx.strokeStyle = dark ? "#172333" : "#ffffffdc";
      ctx.fillStyle = dark ? "#c7d9eb" : angle != null ? "#687481" : "#53687d";
      ctx.strokeText(text, 0, 0);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
    for (const [x, y, t, a, minimum] of labels)
      if (
        !omitted.has(t) &&
        (k >= (minimum ?? 1.5) || a != null || ["福州大学", "福建农林大学", "大学科技园"].includes(t))
      )
        label(x, y, t, a);
    if (dorms && k >= 2.65)
      for (let [id, [x, y]] of Object.entries(CampusPlan.centres)) label(x, y, id, null, true);
    ctx.restore();
    return visible
  }
  function ruler(el, k) {
    const metres =
      [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
        .filter((m) => (m * k) / data.metersPerPixel <= 98)
        .pop() || 5;
    el.style.width = (metres * k) / data.metersPerPixel + "px";
    el.textContent = metres >= 1000 ? metres / 1000 + " 公里" : metres + " 米";
  }
  return { canvas, base, names, ruler };
})();

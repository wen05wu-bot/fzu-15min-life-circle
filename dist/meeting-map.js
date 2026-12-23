"use strict";
window.MeetMap = function (canvas, overlay, onPick) {
  const M = CampusModel,
    B = MeetModel;
  // 路线和分享文字保留原色。成员圆标与时间条独立跟随界面主题。
  const colors = ["#2266ce", "#c05413", "#8550c6", "#00826c", "#bd306b", "#664331", "#536415", "#4146ac"];
  let badges, badgeInk;
  const roads = M.edges.filter((e) => !e.connector);
  let cx = 500,
    cy = 370,
    k = 2,
    w,
    h,
    r,
    selected,
    paths = [],
    layer = "route",
    elapsed = 0,
    focus = -1,
    picking = false,
    pickList = M.dorms,
    drag,
    frame,
    phase = Infinity;
  const node = (id) => M.nodes[id];
  const xy = (n) => [(n.x - cx) * k + w / 2, (n.y - cy) * k + h / 2];
  let ctx = canvas.getContext("2d"),
    anim = overlay.getContext("2d");
  function size() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const res = Math.min(devicePixelRatio, 2);
    for (const c of [canvas, overlay]) {
      c.width = Math.round(w * res);
      c.height = Math.round(h * res);
      c.getContext("2d").scale(res, res);
    }
  }
  // 桌面底图延伸到面板下方，计算路线视口时只使用面板之间的空白区域。
  const safe = document.getElementById("meSafe");
  function viewport() {
    return {
      x: safe.offsetLeft + safe.offsetWidth / 2,
      y: safe.offsetTop + safe.offsetHeight / 2,
      width: safe.offsetWidth,
      height: safe.offsetHeight,
    };
  }
  function fit(exporting = false) {
    if (!r || !canvas.clientWidth) return;
    if (exporting !== true) size();
    const pts = r.team.map((p) => node(p.origin.node));
    if (picking) pts.splice(0, pts.length, ...pickList.map((d) => node(d.node)));
    else if (layer === "route" && selected) pts.push(...paths.flat());
    else pts.push(...r.rows.map((v) => node(v.f.node)), ...M.dorms.map((d) => node(d.node)));
    const xs = pts.map((n) => n.x),
      ys = pts.map((n) => n.y);
    cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const area = exporting === true ? { x: w / 2, y: h / 2, width: w - 88, height: h - 124 } : viewport();
    k = Math.max(
      0.01,
      Math.min(
        area.width / Math.max(65, Math.max(...xs) - Math.min(...xs)),
        area.height / Math.max(65, Math.max(...ys) - Math.min(...ys)),
        6,
      ),
    );
    cx += (w / 2 - area.x) / k;
    cy += (h / 2 - area.y) / k;
    draw();
  }
  function stroke(points, color, width, dash = []) {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...xy(p));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function dot(c, x, y, color, rad, text = "", border = "#fff", textColor = "#fff") {
    c.beginPath();
    c.arc(x, y, rad, 0, 2 * Math.PI);
    c.fillStyle = color;
    c.fill();
    c.lineWidth = 1.7;
    c.strokeStyle = border;
    c.stroke();
    if (text) {
      c.font = "bold " + (text.length > 1 ? 10 : 13) + "px Arial";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = textColor;
      c.fillText(text, x, y + 0.5);
    }
  }
  function draw() {
    if (!r || !canvas.clientWidth) return;
    const theme = getComputedStyle(canvas);
    badges = colors.map((_, i) => theme.getPropertyValue("--member-" + i).trim());
    badgeInk = theme.getPropertyValue("--member-ink").trim();

    const token = (name) => theme.getPropertyValue("--" + name).trim();
    const bg = token("paper"),
      ink = token("ink");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    function polygons(list, fill, border) {
      ctx.beginPath();
      for (const points of list) {
        points.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](...xy({ x, y })));
        ctx.closePath();
      }
      ctx.fillStyle = fill;
      ctx.fill("evenodd");
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    polygons(
      M.data.surroundings.polygons.map((p) => p.points),
      token("map-area"),
      bg,
    );
    ctx.setLineDash([6, 4]);
    polygons(M.data.boundary, token("map-area"), token("map-boundary"));
    ctx.setLineDash([]);
    const base = new Path2D(),
      levels = Array.from({ length: r.team.length }, () => new Path2D());
    for (const e of roads) {
      const [ax, ay] = xy(node(e.a)),
        [bx, by] = xy(node(e.b));
      if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > w || Math.max(ay, by) < 0 || Math.min(ay, by) > h)
        continue;
      base.moveTo(ax, ay);
      base.lineTo(bx, by);
      if (picking || layer === "route") continue;
      const segment = (a, b, i) => {
        levels[i].moveTo(ax + a * (bx - ax), ay + a * (by - ay));
        levels[i].lineTo(ax + b * (bx - ax), ay + b * (by - ay));
      };
      if (layer === "personal") {
        const who = focus < 0 ? 0 : focus;
        B.intervals(e, [r.team[who]], phase, (a, b) => segment(a, b, who));
      } else if (layer === "count") {
        B.intervals(e, r.team, phase, (a, b, n) => segment(a, b, n - 1));
      }
    }
    ctx.strokeStyle = token("map-road");
    ctx.lineWidth = 3.2;
    ctx.stroke(base);
    ctx.strokeStyle = bg;
    ctx.lineWidth = 1.7;
    ctx.stroke(base);
    levels.forEach((path, i) => {
      ctx.strokeStyle =
        layer === "personal"
          ? colors[i]
          : i + 1 === r.team.length
            ? "#008478"
            : "hsl(205 65% " + (83 - (40 * (i + 1)) / r.team.length) + "%)";
      ctx.lineWidth = 3.4;
      ctx.stroke(path);
    });
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "11px Microsoft YaHei";
    const occupied = [];
    for (const l of M.data.surroundings.labels) {
      const [x, y] = xy({ x: l.xy[0], y: l.xy[1] });
      if (
        (k < 1.4 && l.kind !== "road") ||
        x < 30 ||
        y < 10 ||
        x > w - 10 ||
        y > h - 10 ||
        occupied.some((p) => Math.abs(x - p[0]) < 90 && Math.abs(y - p[1]) < 24)
      )
        continue;
      occupied.push([x, y]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = bg;
      ctx.strokeText(l.name, x, y);
      ctx.fillStyle = ink;
      ctx.fillText(l.name, x, y);
    }
    if (!picking) {
      for (const row of r.rows) if (row.max <= phase) dot(ctx, ...xy(node(row.f.node)), "#12867f", 4);
      if (layer === "route") {
        // 后画的路线采用分段虚线，共用路段仍能看到下方成员的颜色。
        for (const path of paths) stroke(path, "#fff", 7);
        paths.forEach((path, i) => {
          ctx.globalAlpha = focus < 0 || i === focus ? 1 : 0.22;
          stroke(path, colors[i], 4, i ? [10 + i * 2, 5 + i] : []);
        });
        ctx.globalAlpha = 1;
        if (paths[focus]) stroke(paths[focus], colors[focus], 5);
      }
    }
    for (const d of picking ? pickList : M.dorms) {
      const [x, y] = xy(node(d.node));
      if (!picking && k < 1.6) continue;
      if (picking) {
        if (x < 0 || x > w || y < 0 || y > h) continue;
        if (d.kind === "building" || d.kind === "gate")
          dot(ctx, x, y, "#246874", 11, d.number ? String(d.number) : "门" + (d.id + 1));
        else {
          dot(ctx, x, y, d.kind === "plan" ? "#8054ba" : "#007b72", k < 1 ? 4 : 6);
          if (k >= 4 || pickList.length <= 15) {
            ctx.lineWidth = 3;
            ctx.strokeStyle = bg;
            ctx.strokeText(d.name, x, y - 15);
            ctx.fillStyle = ink;
            ctx.fillText(d.name, x, y - 15);
          }
        }
      } else {
        ctx.lineWidth = 3;
        ctx.strokeStyle = bg;
        ctx.strokeText(d.number || d.name, x, y);
        ctx.fillStyle = ink;
        ctx.fillText(d.number || d.name, x, y);
      }
    }
    if (!picking) {
      const mark = selected?.max <= phase ? selected : r.choices.fair[0];
      const counts = new Map();
      r.team.forEach((p, i) => {
        const id = p.origin.node,
          [x, y] = xy(node(id)),
          offset = counts.get(id) || 0;
        const count = r.team.filter((t) => t.origin.node === id).length;
        const angle = (2 * Math.PI * offset) / count - Math.PI / 2;
        const radius = count > 1 || mark?.f.node === id ? Math.max(30, count * 4) : 0;
        dot(
          ctx,
          x + radius * Math.cos(angle),
          y + radius * Math.sin(angle),
          badges[i],
          12,
          String.fromCharCode(65 + i),
          bg,
          badgeInk,
        );
        counts.set(id, offset + 1);
      });
      if (mark && mark.max <= phase) {
        const [x, y] = xy(node(mark.f.node));
        dot(ctx, x, y, "#a45904", 14, "★");
      }
    }
    move(elapsed);
  }
  function move(time) {
    elapsed = time;
    anim.clearRect(0, 0, w, h);
    if (layer !== "route" || picking || time <= 0) return;
    paths.forEach((path, i) => {
      const j = path.findIndex((n) => n.time > time);
      if (j < 1) return;
      const a = path[j - 1],
        b = path[j],
        q = (time - a.time) / (b.time - a.time);
      dot(
        anim,
        ...xy({ x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q }),
        badges[i],
        9,
        String.fromCharCode(65 + i),
        badgeInk,
        badgeInk,
      );
    });
  }
  function zoom(factor, x = viewport().x, y = viewport().y) {
    const old = k;
    k = Math.min(42, Math.max(0.01, k * factor));
    cx += (x - w / 2) * (1 / old - 1 / k);
    cy += (y - h / 2) * (1 / old - 1 / k);
    schedule();
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(-Math.sign(e.deltaY) * 0.17), e.offsetX, e.offsetY);
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, cx, cy };
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    cx = drag.cx - (e.clientX - drag.x) / k;
    cy = drag.cy - (e.clientY - drag.y) / k;
    schedule();
  };
  canvas.onpointercancel = () => (drag = null);
  canvas.onpointerup = (e) => {
    if (!drag) return;
    const tap = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6;
    drag = null;
    if (!tap) return;
    if (picking) {
      const hits = pickList
        .map((d) => {
          const [x, y] = xy(node(d.node));
          return { d, dist: Math.hypot(x - e.offsetX, y - e.offsetY) };
        })
        .filter((v) => v.dist < 16)
        .sort((a, b) => a.dist - b.dist);
      if (hits.length)
        onPick(
          hits[0].d.id,
          hits.map((v) => v.d),
        );
      return;
    }
    let hit = null,
      best = 16;
    for (const f of r.rows.filter((v) => v.max <= phase).map((v) => v.f)) {
      const [x, y] = xy(node(f.node)),
        dist = Math.hypot(x - e.offsetX, y - e.offsetY);
      if (dist < best) {
        best = dist;
        hit = f;
      }
    }
    if (hit) onPick(hit.id);
  };
  const observer = new ResizeObserver(() => fit());
  observer.observe(canvas);
  observer.observe(safe);
  window.addEventListener("campus-theme", schedule);
  function snapshot() {
    // 按导出尺寸重新计算视口，避免拉伸手机竖屏地图。
    const img = document.createElement("canvas");
    img.width = 1392;
    img.height = 840;
    const old = [ctx, w, h, k, cx, cy];
    try {
      ctx = img.getContext("2d");
      ctx.scale(2, 2);
      w = 696;
      h = 420;
      fit(true);
    } finally {
      [ctx, w, h, k, cx, cy] = old;
    }
    return img;
  }
  return {
    colors,
    roads,
    fit,
    zoom,
    move,
    draw,
    snapshot,
    filterOrigins(kind) {
      pickList = kind === "base" ? M.dorms : B.searchOrigins("", kind);
      fit();
    },
    show(result, row, mode, pick) {
      pickList = M.dorms;
      r = result;
      selected = row;
      layer = mode;
      picking = pick;
      phase = Infinity;
      elapsed = 0;
      focus = -1;
      paths = row ? r.team.map((p) => B.route(p, row.f.node)) : [];
      fit();
      return paths;
    },
    highlight(i) {
      if (layer === "route") {
        focus = i;
        schedule();
      }
    },
    personal(i) {
      focus = i;
      schedule();
    },
    expand(t) {
      phase = t;
      schedule();
    },
  };
};

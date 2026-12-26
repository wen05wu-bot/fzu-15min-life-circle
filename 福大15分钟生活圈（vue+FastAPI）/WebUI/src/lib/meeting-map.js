import { pinch } from "./route-tools"
import { uiIcon } from "./icons"
import { AtlasMap as createAtlasMap } from "./atlas-map"
export function createMeetingMap(canvas, overlay, onPick, M, B) {
  const AtlasMap = createAtlasMap(M);
  const baseOrigins = [...M.dorms, ...B.origins.filter(d => d.library)]
  const colors = ["#406eaf", "#cf8147", "#8871b1", "#308181", "#ad547a", "#805d3e", "#78804b", "#4d558f"];
  let pixels = [],
    arrival = "";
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
    pickList = baseOrigins,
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
  // 以可用区域为准，避开地图模式、播放条和缩放控件。
  const safe = document.getElementById("meSafe");
  function viewport() {
    const bounds = canvas.getBoundingClientRect()
    const padding = bounds.width < 550 ? 24 : 34
    let top = safe.offsetTop, bottom = top + safe.offsetHeight
    const left = safe.offsetLeft
    let right = left + safe.offsetWidth
    for (const el of document.querySelectorAll("#mePlayer,#meLegend,#meLayers,#meMapNote,.m-zoom")) {
      const box = el.getBoundingClientRect()
      if (!box.height || !box.width) continue
      if (el.matches("#mePlayer,#meLegend")) bottom = Math.min(bottom,box.top-bounds.top-padding)
      else if (el.matches(".m-zoom")) right = Math.min(right,box.left-bounds.left-padding)
      else top = Math.max(top, Math.min(bounds.height*.39, box.bottom-bounds.top+padding))
    }
    if (bottom - top < 60) top = Math.max(padding, bottom - 60)
    return { x: (left+right)/2, y: (top+bottom)/2, width: Math.max(60,right-left), height: Math.max(60,bottom-top) }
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
  // 共线成员共享路段中心，按成员顺序沿法线并排。仅移动显示像素，保留原有时间与节点。
  function routePixels() {
    const usage = new Map();
    const segments = paths.map((path, i) =>
      path.slice(1).map((b, j) => {
        const a = path[j],
          key = Math.min(a.id, b.id) + ":" + Math.max(a.id, b.id);
        if (!usage.has(key)) usage.set(key, []);
        const members = usage.get(key);
        members.push(i);
        const dx = b.x - a.x,
          dy = b.y - a.y,
          length = Math.hypot(dx, dy) || 1;
        return { nx: -dy / length, ny: dx / length, members };
      }),
    );
    const width = Math.min(w < 550 ? 3.8 : 5.6, 22 / r.team.length);
    const lines = paths.map((path, i) => {
      const offsets = segments[i].map(({ nx, ny, members }) => {
        const step = (width + 1) * (members.indexOf(i) - (members.length - 1) / 2);
        return [nx * step, ny * step];
      });
      return path.map((p, j) => {
        const [x, y] = xy(p);
        const a = offsets[j - 1] || [0, 0],
          b = offsets[j] || [0, 0];
        return [x + (a[0] + b[0]) / 2, y + (a[1] + b[1]) / 2];
      });
    });
    return { lines, width };
  }
  function drawRoutes(lines, width, border) {
    const traces = lines.map((points) => {
      const path = new Path2D();
      points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
      return path;
    });
    ctx.save();
    ctx.lineWidth = width + 3.6;
    ctx.strokeStyle = border;
    for (const trace of traces) ctx.stroke(trace);
    ctx.lineWidth = width;
    traces.forEach((trace, i) => {
      ctx.globalAlpha = focus < 0 || i === focus ? 1 : 0.25;
      ctx.strokeStyle = colors[i];
      ctx.stroke(trace);
    });
    ctx.restore();
  }
  function dot(c, x, y, color, rad, text = "", border = "#fff", ink = "#fff") {
    c.beginPath();
    c.arc(x, y, rad, 0, 2 * Math.PI);
    c.fillStyle = color;
    c.fill();
    c.lineWidth = rad >= 15 ? 3 : 1.7;
    c.strokeStyle = border;
    c.stroke();
    if (text) {
      c.font = "bold " + (text.length > 1 ? 10 : Math.min(18, rad + 2)) + "px Arial";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = ink;
      c.fillText(text, x, y + 0.5);
    }
  }
  function coverage() {
    const levels = r.team.map(() => new Path2D());
    const who = focus < 0 ? 0 : focus;
    const team = layer === "personal" ? [r.team[who]] : r.team;
    for (const e of roads) {
      const [ax, ay] = xy(node(e.a)),
        [bx, by] = xy(node(e.b));
      if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > w || Math.max(ay, by) < 0 || Math.min(ay, by) > h)
        continue;
      B.intervals(e, team, phase, (a, b, n) => {
        const line = levels[layer === "personal" ? who : n - 1];
        line.moveTo(ax + a * (bx - ax), ay + a * (by - ay));
        line.lineTo(ax + b * (bx - ax), ay + b * (by - ay));
      });
    }
    levels.forEach((path, i) => {
      ctx.strokeStyle =
        layer === "personal"
          ? colors[i]
          : i + 1 === r.team.length
            ? "#234e85"
            : "hsl(209 61% " + (88 - (43 * (i + 1)) / r.team.length) + "%)";
      ctx.lineWidth = 3.5;
      ctx.stroke(path);
    });
  }
  function bubble(x, y, width, height, radius, fill) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - height / 2, width, height, radius);
    ctx.fillStyle = fill;
    ctx.shadowBlur = 11;
    ctx.shadowOffsetY = 2;
    ctx.shadowColor = "#15273a26";
    ctx.fill();
    ctx.restore();
  }
  const shapes = new Map();
  function glyph(type, x, y, size, ink) {
    // 复用站点 Tabler 图标，导出图片不依赖系统 emoji 字体。
    if (!shapes.has(type)) {
      const svg = new DOMParser().parseFromString(uiIcon(type), "image/svg+xml");
      const icon = new Path2D();
      for (const el of svg.querySelectorAll("path:not([stroke=none])"))
        icon.addPath(new Path2D(el.getAttribute("d")));
      shapes.set(type, icon);
    }
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.9;
    ctx.stroke(shapes.get(type));
    ctx.restore();
  }
  function pin(x, y, size, type) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 22, size / 22);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-15.56, -15.44);
    ctx.arc(0, -31, 22, Math.PI * 0.75, Math.PI * 2.25);
    ctx.closePath();
    ctx.fillStyle = "#233f69";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.5;
    ctx.fill();
    ctx.stroke();
    glyph(type || "pin", 0, -31, 25, "#fff");
    ctx.restore();
  }
  // 只取项目已有的设施和校门坐标。地标标签不作为会合候选点。
  const landmarks = [
    ["福州大学旗山校区第二田径场", "第二田径场"],
    ["福州大学医院旗山校区门诊部", "校医院"],
    ["福州大学旗山校区健身馆", "健身馆"],
    ["福州大学旗山校区篮球场", "篮球场"],
    ["福州大学旗山校区宏晖文体综合馆", "宏晖文体综合馆"],
    ["福州大学旗山校区游泳池", "游泳馆"],
    ["宅客超市(福大店)", "宅客超市"],
    ["悦动健身俱乐部", "悦动健身"],
    ["拾里水岸漫街", "拾里水岸漫街"],
    ["国飞诊所", "国飞诊所"],
    ["大梦书屋(福州大学店)", "大梦书屋"],
  ]
    .map(([name, title]) => ({ point: M.facilities.find((f) => f.name === name), title }))
    .concat(M.dorms.filter((d) => d.kind === "gate").map((point) => ({ point, title: point.name })));
  function drawLandmarks(reserved, dark, omitted) {
    if (k < 1.75 || w < 620) return;
    const palette = { medical: "#be746f", sports: "#759d92", commerce: "#8a79a0" };
    ctx.save();
    ctx.font = '500 13px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = dark ? "#ccdae9" : "#53677a";
    ctx.textAlign = "left";
    for (const { point, title } of landmarks) {
      if (!point) continue;
      const [x, y] = xy(node(point.node));
      const size = ctx.measureText(title).width,
        reverse = x < w * 0.2 || x > w * 0.82;
      const edge = reverse ? x - size - 15 : x + 15;
      const mid = x + ((reverse ? -1 : 1) * (size + 5)) / 2,
        len = size / 2 + 15;
      if (mid - len < 4 || mid + len > w - 4 || y < 16 || y > h - 16) continue;
      if (reserved.some(([a, b, rx, ry]) => Math.abs(a - mid) < rx + len && Math.abs(b - y) < ry + 12))
        continue;
      reserved.push([mid, y, len, 11]);
      omitted.add(title);
      dot(ctx, x, y, palette[point.type] || "#8099ae", 10);
      glyph(point.type || "pin", x, y, 14, "#fff");
      ctx.fillStyle = dark ? "#ccdae9" : "#53677a";
      ctx.lineWidth = 3;
      ctx.strokeStyle = dark ? "#172333" : "#ffffffea";
      ctx.strokeText(title, edge, y);
      ctx.fillText(title, edge, y);
    }
    ctx.restore();
  }
  function roadLabels(reserved, mark, ink, bg, muted) {
    const small = w < 550,
      radius = small ? 14 : 18,
      size = small ? 12 : 14;
    const font = (n) => "600 " + n + 'px "Microsoft YaHei",sans-serif';
    function clip(t, max) {
      if (ctx.measureText(t).width <= max) return t;
      let s = "";
      for (const ch of t) {
        if (ctx.measureText(s + ch + "…").width > max) break;
        s += ch;
      }
      return s + "…";
    }
    const within = (x, y, rx, ry) => x - rx > 4 && y - ry > 4 && x + rx < w - 4 && y + ry < h - 4;
    const free = (x, y, rx, ry) =>
      within(x, y, rx, ry) &&
      !reserved.some(([a, b, u, v]) => Math.abs(x - a) < rx + u + 2 && Math.abs(y - b) < ry + v + 2);
    // 只挪动符号。短引线指回真实起点，已经占用的控件、会合点及成员均需避让。
    const blocked = reserved.filter(([, , u, v]) => u > 3 || v > 3)
    if (mark) {
      const [x, y] = xy(node(mark.f.node))
      blocked.push([x, y - (small ? 19 : 26), small ? 18 : 24, small ? 23 : 31])
    }
    const members = r.team.map((p, i) => {
      const [ax, ay] = xy(node(p.origin.node))
      let x = ax, y = ay
      if (ax < -radius || ay < -radius || ax > w+radius || ay > h+radius) return null
      const vacant = (px, py) => within(px,py,radius+2,radius+2) &&
        !blocked.some(([a,b,u,v]) => Math.abs(px-a) < u+radius+4 && Math.abs(py-b) < v+radius+4)
      if (!vacant(x,y)) {
        search: for (let d = 10; d < 240; d += 7) {
          const count = Math.max(12, Math.ceil(2*Math.PI*d/10))
          for (let j=0; j<count; j++) {
            const angle = (j/count + i/8) * Math.PI * 2
            const px = ax + Math.cos(angle)*d, py = ay + Math.sin(angle)*d
            if (!vacant(px,py)) continue
            x = px
            y = py
            break search
          }
        }
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(ax,ay)
        ctx.lineTo(x,y)
        ctx.strokeStyle = bg
        ctx.lineWidth = 3.5
        ctx.stroke()
        ctx.strokeStyle = colors[i]
        ctx.lineWidth = 1.8
        ctx.stroke()
        dot(ctx,ax,ay,colors[i],3.2)
        ctx.restore()
      }
      blocked.push([x,y,radius,radius])
      reserved.push([x,y,radius,radius])
      return { x, y, i, name: p.origin.name }
    }).filter(Boolean)
    if (mark) {
      const [x, y] = xy(node(mark.f.node)),
        rad = small ? 16 : 21,
        center = y - rad * 1.41;
      const sx = small ? 12 : 16;
      ctx.font = font(sx);
      const title = clip(mark.f.name, Math.min(w * 0.38, small ? 126 : 190));
      const width = ctx.measureText(title).width + (small ? 20 : 30),
        height = small ? 30 : 65;
      const gap = width / 2 + rad + 8;
      const opts = [
        [x + gap, center],
        [x - gap, center],
        [x, center - rad - height / 2 - 8],
        [x, y + height / 2 + 10],
      ];
      const chosen = opts.find(([a, b]) => free(a, b, width / 2, height / 2));
      if (chosen) {
        const [a, b] = chosen;
        bubble(a, b, width, height, small ? 7 : 10, bg);
        reserved.push([a, b, width / 2, height / 2]);
        ctx.fillStyle = ink;
        ctx.textAlign = "left";
        const left = a - width / 2 + (small ? 10 : 15);
        ctx.fillText(title, left, b - (small || !arrival ? 0 : 11));
        if (!small && arrival) {
          ctx.font = '13px "Microsoft YaHei",sans-serif';
          ctx.fillStyle = muted;
          ctx.fillText(arrival + " 会合", left, b + 12);
        }
        ctx.textAlign = "center";
      }
      pin(x, y, rad, mark.f.type);
      reserved.push([x, center, rad, rad + 5]);
    }
    // 标签靠近出发点。局部过密时保留字母，优先保证目的地和出发点可见。
    for (const { x, y, i, name } of members) {
      ctx.font = font(size);
      const title = clip(name, small ? 80 : 140);
      const length = ctx.measureText(title).width + 18;
      const height = small ? 25 : 32;
      const side = x >= w / 2 ? 1 : -1;
      const dir = [side, -side].find((s) =>
        free(x + s * (radius + length / 2 + 3), y, length / 2, height / 2),
      );
      if (dir) {
        const mid = x + dir * (radius + length / 2);
        bubble(x + (dir * (length + radius)) / 2, y, length + radius, height, height / 2, bg);
        ctx.fillStyle = ink;
        ctx.fillText(title, mid, y + 0.5);
        reserved.push([mid, y, length / 2, height / 2]);
      }
      dot(ctx, x, y, colors[i], radius, String.fromCharCode(65 + i));
    }
    if (!mark || layer !== "route") return;
    // 分钟标签优先放在路线起段，避让已有气泡，拥挤位置不重复显示。
    pixels.forEach((points, i) => {
      if (points.length < 2) return;
      const title = mark.times[i].toFixed(1) + " 分";
      ctx.font = font(small ? 11 : 13);
      const width = ctx.measureText(title).width + 14,
        height = small ? 22 : 26;
      const side = i % 2 ? 1 : -1;
      for (const f of [0.3, 0.45, 0.65, 0.2, 0.8]) {
        const t = mark.times[i] * f;
        const j = paths[i].findIndex((p) => p.time >= t);
        if (j < 1) continue;
        const a = points[j - 1],
          b = points[j],
          q = (t - paths[i][j - 1].time) / (paths[i][j].time - paths[i][j - 1].time || 1);
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          x = a[0] + dx * q,
          y = a[1] + dy * q;
        const off = Math.abs(dx) > Math.abs(dy) ? [0, side * (height / 2 + 6)] : [side * (width / 2 + 7), 0];
        for (const d of [1, -1]) {
          const px = x + d * off[0],
            py = y + d * off[1];
          if (!free(px, py, width / 2, height / 2)) continue;
          bubble(px, py, width, height, 6, bg);
          ctx.fillStyle = bg === "#fff" ? ["#305d98", "#99511f", "#755294"][i] || colors[i] : ink;
          ctx.fillText(title, px, py);
          reserved.push([px, py, width / 2, height / 2]);
          return;
        }
      }
    });
  }
  function draw() {
    if (!r || !canvas.clientWidth || !w || !h) return;
    const dark = document.documentElement.dataset.theme === "dark";
    const bg = dark ? "#203248" : "#fff",
      ink = dark ? "#eef5ff" : "#1c324d",
      muted = dark ? "#c6d1e3" : "#566982";
    const exporting = ctx.canvas !== canvas;
    ctx.lineCap = ctx.lineJoin = "round";
    AtlasMap.base(ctx, w, h, k, cx, cy);
    const reserved = [],
      omitted = new Set();
    if (!exporting) {
      const ruler = document.getElementById("meScale");
      if (ruler) AtlasMap.ruler(ruler, k);
      const box = canvas.getBoundingClientRect();
      for (const control of document.querySelectorAll(
        "#meLayers,#meExpand,#meMapNote,#mePlayer,#meLegend,.m-zoom,#meScale",
      )) {
        const rect = control.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        reserved.push([
          rect.x - box.x + rect.width / 2,
          rect.y - box.y + rect.height / 2,
          rect.width / 2,
          rect.height / 2,
        ]);
      }
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "12px Microsoft YaHei";
    if (picking) {
      AtlasMap.names(ctx, w, h, k, cx, cy, reserved);
      for (const d of pickList) {
        const [x, y] = xy(node(d.node));
        if (x < 0 || x > w || y < 0 || y > h) continue;
        if (d.kind === "building" || d.kind === "gate")
          dot(ctx, x, y, "#315984", 11, d.number ? String(d.number) : "门" + (d.id + 1));
        else {
          dot(ctx, x, y, d.kind === "plan" ? "#8054ba" : "#3975a9", k < 1 ? 4 : 6);
          if (d.library || k >= 4 || pickList.length <= 15) {
            ctx.lineWidth = 3;
            ctx.strokeStyle = bg;
            ctx.strokeText(d.name, x, y - 16);
            ctx.fillStyle = ink;
            ctx.fillText(d.name, x, y - 16);
          }
        }
      }
    } else {
      if (layer !== "route") coverage();
      const mark = selected?.max <= phase ? selected : r.choices.fair[0];
      for (const row of r.rows) {
        if (row.max > phase || row === mark) continue;
        const [x, y] = xy(node(row.f.node));
        if (x < 0 || y < 0 || x > w || y > h) continue;
        dot(ctx, x, y, layer === "route" ? "#7293b6" : "#23598d", layer === "route" ? 3.3 : 4.5, "", bg);
      }
      if (layer === "route") {
        const { lines, width } = routePixels();
        pixels = lines;
        drawRoutes(lines, width, bg);
        // 给路线保留标注避让空间，限定采样的像素范围以适应大幅放大。
        for (const line of lines) {
          for (let j = 1; j < line.length; j++) {
            const [x, y] = line[j - 1],
              [u, v] = line[j];
            if (Math.max(x, u) < 0 || Math.min(x, u) > w || Math.max(y, v) < 0 || Math.min(y, v) > h)
              continue;
            const steps = Math.min(200, Math.ceil(Math.hypot(x - u, y - v) / 10));
            for (let t = 0; t < steps; t++)
              reserved.push([x + ((u - x) * t) / steps, y + ((v - y) * t) / steps, 3, 3]);
          }
        }
      }
      roadLabels(reserved, mark?.max <= phase ? mark : null, ink, bg, muted);
      if (layer === "route" && !exporting) drawLandmarks(reserved, dark, omitted);
      AtlasMap.names(ctx, w, h, k, cx, cy, reserved, layer === "route", omitted);
    }
    if (!exporting) move(elapsed);
  }
  function move(time) {
    elapsed = time;
    anim.clearRect(0, 0, w, h);
    if (layer !== "route" || picking || time <= 0) return;
    paths.forEach((path, i) => {
      const j = path.findIndex((n) => n.time > time);
      if (j < 1 || !pixels[i]) return;
      const a = pixels[i][j - 1],
        b = pixels[i][j];
      const q = (time - path[j - 1].time) / (path[j].time - path[j - 1].time);
      dot(
        anim,
        a[0] + (b[0] - a[0]) * q,
        a[1] + (b[1] - a[1]) * q,
        colors[i],
        11,
        String.fromCharCode(65 + i),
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
  const stopPinch = pinch(canvas, () => { drag = null }, (from,to,factor) => {
    const old = k
    k = Math.min(42,Math.max(0.01,k * factor))
    cx += (from.x-w/2)/old - (to.x-w/2)/k
    cy += (from.y-h/2)/old - (to.y-h/2)/k
    schedule()
  })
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
    if (!tap || !r) return;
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
  for (const el of document.querySelectorAll("#mePlayer, #meMapNote, #meLegend, #meLayers")) observer.observe(el);
  window.addEventListener("campus-theme", schedule);
  function snapshot() {
    // 按导出尺寸重新计算视口，避免拉伸手机竖屏地图。
    const img = document.createElement("canvas");
    img.width = 1392;
    img.height = 840;
    const old = [ctx, w, h, k, cx, cy, pixels];
    try {
      ctx = img.getContext("2d");
      ctx.scale(2, 2);
      w = 696;
      h = 420;
      fit(true);
    } finally {
      [ctx, w, h, k, cx, cy, pixels] = old;
    }
    return img;
  }
  return {
    destroy() {
      cancelAnimationFrame(frame);
      stopPinch();
      observer.disconnect();
      window.removeEventListener("campus-theme", schedule);
    },
    colors,
    roads,
    fit,
    zoom,
    move,
    draw,
    snapshot,
    filterOrigins(kind) {
      pickList = kind === "base" ? baseOrigins : B.searchOrigins("", kind);
      fit();
    },
    show(result, row, mode, pick, time) {
      arrival = time || document.getElementById("meArrival")?.value || "";
      pickList = baseOrigins;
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





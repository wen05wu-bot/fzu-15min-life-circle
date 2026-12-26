import * as Circle from './circle'
import { qrcode } from "./meeting-qr"
export function meetingShare(B, toast) {
  const validTime = (t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const validLimit = (n) => Number.isFinite(n) && n >= 1 && n <= 120;
  function restore() {
    if (!location.hash.startsWith("#meeting?")) return;
    try {
      const d = JSON.parse(atob(new URLSearchParams(location.hash.split("?")[1]).get("plan")));
      const [type, scope, arrival, buffer, limit, custom, extra, strategy, selected, members] = d;
      if (
        typeof type !== "string" ||
        typeof strategy !== "string" ||
        !Object.hasOwn(B.purposes, type) ||
        !["all", "in", "out"].includes(scope) ||
        !validTime(arrival) ||
        ![0, 2, 5, 10].includes(buffer) ||
        !validLimit(limit) ||
        typeof custom !== "boolean" ||
        ![0, 10, 20, 30, 50].includes(extra) ||
        !Object.hasOwn(B.strategies, strategy) ||
        !Number.isInteger(selected) ||
        !Array.isArray(members) ||
        members.length < 2 ||
        members.length > 8
      )
        throw Error();
      return {
        type,
        scope,
        arrival,
        buffer,
        limit,
        custom,
        extra,
        strategy,
        selected,
        members: members.map(([id, mode, cap, early]) => {
          if (
            !Number.isInteger(id) ||
            !B.originById(id) ||
            !["walk", "bike"].includes(mode) ||
            !validLimit(cap) ||
            (early !== "" && !validTime(early))
          )
            throw Error();
          return { id, mode, limit: cap, early };
        }),
      };
    } catch {
      toast("会合链接无效，已显示示例方案");
    }
  }
  function link(c, row) {
    const data = [
      c.type,
      c.scope,
      c.arrival,
      c.buffer,
      c.limit,
      c.custom,
      c.extra,
      c.strategy,
      row.f.id,
      c.members.map((p) => [p.id, p.mode, c.custom ? p.limit : c.limit, c.custom ? p.early : ""]),
    ];
    return location.href.split("#")[0] + "#meeting?plan=" + encodeURIComponent(btoa(JSON.stringify(data)));
  }
  function open(c, r, row, map) {
    const dialog = document.createElement("dialog");
    const $ = (id) => dialog.querySelector("#" + id);
    dialog.id = "meetShare";
    dialog.className = "meet-ui";
    dialog.innerHTML = `<div class="m-line"><h2>分享会合计划</h2><button id="msClose">关闭</button></div>
 <label class="m-check"><input type="checkbox" id="msFull">包含起点、路线与完整设置</label>
 <p id="msNote"></p><canvas id="msCard" width="780" aria-label="邀请卡片预览"></canvas>
 <textarea readonly id="msText" aria-label="邀请内容"></textarea>
 <div class="m-line"><button id="msCopy">复制安排</button><button id="msPNG" class="m-primary">下载 PNG</button></div>
 <div id="msURL" hidden><p>完整链接含出发点及时间限制，仅分享给同行者。</p><input id="msLink" readonly aria-label="完整方案链接"><button id="msCopyLink">复制方案链接</button></div>`;
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    $("msClose").onclick = () => dialog.close();
    const cv = $("msCard"),
      ctx = cv.getContext("2d");
    const previewOnly = Circle.isLocal() && (c.type === "library" || row.f.library || r.team.some(p => p.origin.library));
    function render() {
      const full = $("msFull").checked;
      $("msCopy").textContent = "复制安排";
      $("msCopyLink").textContent = "复制方案链接";
      const withQR = full && !previewOnly;
      $("msURL").hidden = !withQR;
      $("msLink").value = "";
      $("msNote").textContent = !full ? "默认仅分享地点、时间与匿名出发安排。" :
        previewOnly ? "线上版尚未收录图书馆。请保存完整路线图片或复制安排，本次不生成二维码。" :
        "卡片和二维码含起点、时间限制，仅分享给同行者。" + Circle.localNotice(false);
      const lines = r.team.map(
        (p, i) =>
          String.fromCharCode(65 + i) +
          "  " +
          (full ? p.origin.name + " · " : "") +
          (p.mode === "bike" ? "骑行" : "步行") +
          "   " +
          row.departures[i] +
          " 出发",
      );
      $("msText").value = [
        "福大约见 · " + c.arrival + " 在 " + row.f.name + " 集合",
        "按时集合的建议出发时间",
        ...lines,
        ...(c.strategy === "sync" ? ["同时出发时的预计到达时差约 " + row.gap.toFixed(1) + " 分钟"] : []),
        ...(row.f.library ? ["图书馆按东侧环路参考点估算，请确认入口。"] : []),
        "已预留 " + c.buffer + " 分钟 · 时间为路网估算",
      ].join("\n");
      cv.height = 430 + lines.length * 58 + (full ? 455 : 0) + (withQR ? 275 : 0);
      ctx.fillStyle = "#edf6f8";
      ctx.fillRect(0, 0, 780, cv.height);
      function text(t, x, y, size, color = "#173f49", max = 696) {
        ctx.fillStyle = color;
        ctx.font = "bold " + size + "px Microsoft YaHei, sans-serif";
        ctx.fillText(t, x, y, max);
      }
      text("FZU   /   一起去哪儿？", 42, 65, 30, "#087f8b");
      text(c.arrival + "  集合", 42, 155, 64);
      text(row.f.name, 42, 218, 36);
      let y = 262;
      if (full) {
        ctx.drawImage(map.snapshot(), 42, y, 696, 420);
        y += 455;
      }
      text("按时集合的建议出发时间" + (c.strategy === "sync" ? "　同时出发时差约 " + row.gap.toFixed(1) + " 分钟" : ""), 42, y + 21, 24);
      y += 48;
      lines.forEach((l, i) => text(l, 42, y + 32 + i * 58, 31, map.colors[i]));
      y += lines.length * 58;
      text("预留 " + c.buffer + " 分钟 · 路网估算，请确认营业与通行情况", 42, y + 70, 23);
      if (full && !withQR) text("图书馆按东侧环路参考点估算　·　地图 © OpenStreetMap 贡献者", 42, y + 100, 20);
      if (withQR) {
        const url = Circle.shareBase() + new URL(link(c, row)).hash;
        $("msLink").value = url;
        const qr = qrcode(0, "M");
        qr.addData(url);
        qr.make();
        const n = qr.getModuleCount(),
          s = Math.floor(265 / (n + 8));
        ctx.fillStyle = "white";
        ctx.fillRect(42, y + 88, s * (n + 8), s * (n + 8));
        ctx.fillStyle = "#102e34";
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++)
            if (qr.isDark(i, j)) ctx.fillRect(42 + (j + 4) * s, y + 88 + (i + 4) * s, s, s);
        text("扫码查看完整会合方案", 331, y + 184, 28);
        text("地图 © OpenStreetMap contributors", 331, y + 232, 20);
      }
    }
    async function copy(el, button) {
      try {
        await navigator.clipboard.writeText(el.value);
        button.textContent = "已复制";
      } catch {
        el.focus();
        el.select();
        button.textContent = "已选中，请复制";
      }
    }
    $("msFull").onchange = render;
    $("msCopy").onclick = (e) => copy($("msText"), e.target);
    $("msCopyLink").onclick = (e) => copy($("msLink"), e.target);
    $("msPNG").onclick = () => {
      const a = document.createElement("a");
      a.download = "福大会合计划.png";
      a.href = cv.toDataURL();
      a.click();
    };
    render();
    dialog.showModal();
  }
  return { open, restore, link };
}


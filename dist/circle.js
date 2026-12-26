"use strict";
window.Circle = (() => {
// 个人查询支持图书馆，覆盖率和选址仍使用 69 个固定起点。
const periods = [5, 10, 15, 20]
const ranges = { all: '校内及周边', in: '仅校内设施' }
const careTypes = { all: '全部医疗', clinic: '医院与诊所', pharmacy: '药房' }
const campusLink = 'https://wen05wu-bot.github.io/fzu-15min-life-circle/'
const isLocal = () => ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname)
const shareBase = () => isLocal() ? campusLink : location.href.split('#')[0]
const normalizeName = s => String(s).normalize('NFKC').replace(/\s/g, '').toLowerCase()
function matches(d, input, exact = false) {
  const value = normalizeName(input)
  if (!value) return !exact
  const names = [d.name, ...(d.aliases || [])]
  if (d.number) names.push(String(d.number))
  return exact ? names.some(n => normalizeName(n) === value)
    : [...names, d.group].some(n => n && normalizeName(n).includes(value))
}
function params(options) {
  const { minutes, scope, medical } = options
  return { minutes, scope, medical }
}
function parseOptions(q) {
  const minutes = Number(q.get('minutes')), scope = q.get('scope'), medical = q.get('medical')
  return { minutes: periods.includes(minutes) ? minutes : 15, scope: Object.hasOwn(ranges, scope) ? scope : 'all',
    medical: Object.hasOwn(careTypes, medical) ? medical : 'all' }
}
function saveOptions(q, options) {
  if (options.minutes !== 15) q.set('minutes', options.minutes)
  if (options.scope !== 'all') q.set('scope', options.scope)
  if (options.medical !== 'all') q.set('medical', options.medical)
}
function scopeText(o) {
  return [o.mode === 'bike' ? '骑行' : '步行', o.minutes + ' 分钟', ranges[o.scope],
    o.medical !== 'all' ? careTypes[o.medical] : ''].filter(Boolean).join(' · ')
}
function include(f, o) {
  return (o.scope === 'all' || f.inside) &&
    (f.type !== 'medical' || o.medical === 'all' || f.services.includes(o.medical))
}
function changeList(sim, plan, dorms) {
  const improved = [], missing = []
  if (sim && plan) {
    for (const d of dorms) {
      const before = sim.base.times[d.id], now = plan.metrics.times[d.id]
      if (!Number.isFinite(now) || now > sim.minutes) missing.push(d.name)
      else if (!Number.isFinite(before) || before > sim.minutes) improved.push(d.name)
    }
  }
  return { improved, missing }
}
function dataHint(type, count) {
  if (type === 'culture') return '文化设施收录 ' + count + ' 处，含图书馆和大梦书屋'
  return '所选范围内收录 ' + count + ' 处设施'
}

// 只导出所选起点与可达结果，不嵌入脚本、地图请求或设备路径。
function savePersonal(origin, state, title, places) {
  const html = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const rows = places.map(f => '<tr><td>' + html(f.name) + '<small>' +
    (f.inside ? '校内' : '校外') + (f.library ? ' · 东侧环路参考点' : '') +
    '</small></td><td>' + Math.round(f.distance) + ' 米</td><td>' + f.time.toFixed(1) + ' 分钟</td></tr>').join('')
  const body = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>福大生活圈 · ' + html(origin.name) + '</title><style>body{margin:32px auto;padding:0 18px;max-width:720px;color:#1c3552;font:16px/1.55 system-ui,sans-serif}h1{font-size:26px}header{color:#315c90;font-weight:650}p,small{color:#506681}small{display:block}table{width:100%;border-collapse:collapse}td,th{padding:12px 6px;border-bottom:1px solid #dce5f1;text-align:right;white-space:nowrap}th{background:#edf3fa}td:first-child,th:first-child{text-align:left;white-space:normal;overflow-wrap:anywhere}tr{break-inside:avoid}</style>' +
    '<header>福大生活圈　/　旗山校区</header><h1>' + html(origin.name) + ' 出发</h1><p>' +
    html(scopeText(state)) + '</p><b>' + html(title) + ' · 可达 ' + places.length + ' 处</b>' +
    '<p>按校园路网估算，含近似接入和补全道路。图书馆取东侧环路参考点。出发前请核实入口、通行和营业情况。</p>' +
    '<table><thead><tr><th>设施</th><th>路程</th><th>用时</th></tr></thead><tbody>' + rows +
    '</tbody></table><p>路网数据 © OpenStreetMap 贡献者 · 福州大学旗山校区</p></html>'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], {type: 'text/html;charset=utf-8'}))
  a.download = '福大生活圈_' + origin.name + '_' + state.minutes + '分钟.html'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function localNotice(advanced) {
  if (!isLocal()) return ''
  return advanced ? '当前线上版还不支持这些设置。请保存离线结果，或复制参数在新版中还原。' :
    '链接将打开线上版，预览期间数据可能有差异。'
}
return { periods, ranges, careTypes, isLocal, shareBase, matches, params, parseOptions, saveOptions, scopeText, include, changeList, dataHint, localNotice, savePersonal }
})()

export const fixed = (value) => (Number.isFinite(value) ? value.toFixed(1) : '—')
export const fmt = (value) => Math.round(value).toLocaleString('zh-CN')
export const objectiveNames = { coverage: '覆盖优先', time: '时间优先', fair: '公平优先' }
export const normalize = (weights) => {
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0)
  return total > 0
    ? Object.fromEntries(Object.entries(weights).map(([type, value]) => [type, value / total]))
    : null
}

// 手动操作 SVG 的地图渲染器在拼接文字时使用此函数。
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = (value) => String(value).replace(/[&<>"']/g, (char) => entities[char])

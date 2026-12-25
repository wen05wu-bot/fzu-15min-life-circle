// 取消过时的请求，避免响应顺序改变时覆盖当前页面的分析结果。
export async function request(path, { body, signal } = {}) {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const detail = data?.detail
    if (typeof detail === 'string') throw new Error(detail)
    if (Array.isArray(detail)) throw new Error(detail.map((item) => item.msg).join('；'))
    throw new Error('服务暂不可用（HTTP ' + response.status + '）')
  }
  return response.json()
}

export function unpackDistances(values) {
  // JSON 的 null 对应不可达，数组下标对应路网节点编号。
  return Float64Array.from(values, (distance) => distance ?? Infinity)
}

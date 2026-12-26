"use strict";
window.RouteTools = (() => {
// 两指按下时接管拖动，以两指中点为缩放锚点，抬手后避免误选标记。
function pinch(el, cancelDrag, transform) {
  const touches = new Map()
  const controller = new AbortController()
  const options = { capture: true, passive: false, signal: controller.signal }
  let active = false, last, suppressClick = false
  function pair() {
    const [a,b] = touches.values()
    const rect = el.getBoundingClientRect()
    return { x: (a[0]+b[0])/2-rect.left, y: (a[1]+b[1])/2-rect.top,
      distance: Math.max(1, Math.hypot(a[0]-b[0], a[1]-b[1])) }
  }
  function handle(e) {
    if (e.pointerType !== 'touch') return
    if (e.type === 'pointerdown') {
      if (!touches.size) suppressClick = false
      touches.set(e.pointerId, [e.clientX,e.clientY])
      if (touches.size === 2) {
        active = suppressClick = true
        cancelDrag()
        last = pair()
        for (const id of touches.keys()) if (el.isConnected) el.setPointerCapture(id)
      }
    } else if (!touches.has(e.pointerId)) return
    if (active) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    if (e.type === 'pointermove' && active && touches.size >= 2) {
      touches.set(e.pointerId, [e.clientX,e.clientY])
      const next = pair()
      transform(last, next, next.distance / last.distance)
      last = next
    }
    if (e.type === 'pointercancel' || e.type === 'pointerup') {
      touches.delete(e.pointerId)
      if (touches.size >= 2) last = pair()
      if (!touches.size) active = false
    }
  }
  for (const type of ['pointerdown','pointermove','pointerup','pointercancel']) el.addEventListener(type,handle,options)
  el.addEventListener('click', e => {
    if (suppressClick && e.detail && e.pointerType !== 'mouse') {
      e.preventDefault()
      e.stopImmediatePropagation()
      suppressClick = false
    }
  },options)
  return () => controller.abort()
}

// 路线完全来自当前分析的最短路树。虚线对应数据中标记的近似接入或补全道路。
function create({ map, info, state, applyViewport, selectOrigin }) {
  const canvas = map.parentElement
  let points, previousFocus, originalView
  const focusBox = () => {
    if (!points?.length || !map.clientHeight) return
    const xs = points.map(p => p.x), ys = points.map(p => p.y)
    const w = map.clientWidth, h = map.clientHeight
    const box = map.getBoundingClientRect()
    const toolbar = canvas.querySelector('.map-switch').getBoundingClientRect()
    const top = toolbar.height ? toolbar.bottom - box.top + 22 : 24
    const right = w < 560 ? 76 : 95, left = w < 560 ? 28 : 60
    const bottom = info.offsetHeight ? box.bottom - info.getBoundingClientRect().top + 22 : 25
    const k = Math.min(10, Math.max(60,w - right - left) / Math.max(15,Math.max(...xs)-Math.min(...xs)),
      Math.max(28,h - top - bottom) / Math.max(15,Math.max(...ys)-Math.min(...ys)))
    state.zoom = k * 740 / h
    state.panX = (Math.min(...xs)+Math.max(...xs))/2 - 500 + (right-left)/(2*k)
    state.panY = (Math.min(...ys)+Math.max(...ys))/2 - 370 + (bottom-top)/(2*k)
    applyViewport()
  }
  function clear(refocus = false) {
    if (!points) return
    points = null
    map.querySelector('#personalRoute')?.remove()
    canvas.classList.remove('has-route')
    info.replaceChildren()
    info.hidden = true
    if (refocus) {
      Object.assign(state, originalView)
      applyViewport()
      if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true})
    }
  }
  function part(tag, text, className) {
    const el = document.createElement(tag)
    el.textContent = text
    if (className) el.className = className
    info.appendChild(el)
    return el
  }
  function show(origin, facility, path, distance, speed) {
    if (!path.length) return
    if (!points) originalView = { zoom: state.zoom, panX: state.panX, panY: state.panY }
    clear()
    points = path
    previousFocus = document.activeElement
    canvas.classList.add('has-route')
    info.hidden = false
    const library = origin.library || facility.library
    const title = origin.name + ' → ' + facility.name
    const name = part('strong', title)
    name.title = title
    const close = part('button','×','close-trip')
    close.type = 'button'
    close.setAttribute('aria-label','关闭路线')
    close.onclick = () => clear(true)
    part('b', (state.mode === 'walk' ? '步行' : '骑行') + ' ' + Math.round(distance) +
      ' 米 · ' + (distance / speed).toFixed(1) + ' 分钟' + (distance / speed > state.minutes ? ' · 超出时限' : ''))
    const notes = []
    if (path.some(p => p.connector)) notes.push('虚线为近似接入')
    if (path.some(p => p.assumed)) notes.push('橙色虚线为补全道路')
    if (library) notes.push('图书馆按东侧环路估算')
    notes.push('入口和通行请以现场为准')
    part('small',notes.join(' · '))
    if (facility.library && !origin.library) {
      part('button','从图书馆出发','text-button start-here').onclick = () => {
        clear()
        selectOrigin()
      }
    }
    const ns = 'http://www.w3.org/2000/svg'
    const group = document.createElementNS(ns,'g')
    group.id = 'personalRoute'
    group.setAttribute('pointer-events','none')
    group.setAttribute('aria-label',title)
    const line = (d, cls) => {
      if (!d) return
      const el = document.createElementNS(ns,'path')
      el.setAttribute('vector-effect','non-scaling-stroke')
      el.setAttribute('d',d)
      el.setAttribute('class',cls)
      group.append(el)
    }
    const xy = p => p.x + ' ' + p.y
    const parts = {road:'',connector:'',assumed:''}
    let prev
    for (let i=1; i<path.length; i++) {
      const p = path[i], kind = p.assumed ? 'assumed' : p.connector ? 'connector' : 'road'
      parts[kind] += (prev === kind ? '' : 'M'+xy(path[i-1])) + 'L'+xy(p)
      prev = kind
    }
    if (path.length>1) line('M' + path.map(xy).join('L'),'trip-edge')
    for (const [cls,d] of Object.entries(parts)) line(d,cls)
    for (const [p,label] of [[path[0],'起'],[path.at(-1),'终']]) {
      if (label === '终' && path.length === 1) break
      const g = document.createElementNS(ns,'g')
      g.setAttribute('transform','translate('+xy(p)+')')
      const pin = document.createElementNS(ns,'g')
      pin.setAttribute('class','fixed-size')
      const circle = document.createElementNS(ns,'circle')
      circle.setAttribute('r',13)
      circle.setAttribute('fill',label === '起' ? '#13796e' : '#28599a')
      const t = document.createElementNS(ns,'text')
      t.textContent = label
      t.setAttribute('y',4.5)
      pin.append(circle,t)
      g.append(pin)
      group.append(g)
    }
    map.appendChild(group)
    focusBox()
    if (previousFocus?.matches(':focus-visible')) close.focus({preventScroll:true})
  }
  const observe = new ResizeObserver(() => { if (points) focusBox() })
  observe.observe(map)
  observe.observe(info)
  const escape = e => { if (e.key === 'Escape' && points) clear(true) }
  document.addEventListener('keydown',escape)
  return { show, clear, destroy() { observe.disconnect(); document.removeEventListener('keydown',escape) } }
}
return { pinch, create }
})()

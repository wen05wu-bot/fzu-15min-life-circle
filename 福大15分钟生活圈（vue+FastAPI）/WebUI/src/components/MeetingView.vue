<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { request, unpackDistances } from '../lib/api'
import { fixed } from '../lib/format'
import { meetingGeometry } from '../lib/meeting-geometry'
import { createMeetingMap } from '../lib/meeting-map'
import { meetingShare } from '../lib/meeting-share'
import UiIcon from './UiIcon.vue'

const props = defineProps({
  campus: { type: Object, required: true },
  hash: { type: String, required: true },
  draft: { type: Object, default: null },
})
const emit = defineEmits(['message', 'save-draft'])
const M = props.campus
const geometry = meetingGeometry(M)
const share = meetingShare(
  { ...geometry, purposes: M.purposes, strategies: M.strategies },
  (message) => emit('message', message),
)
const strategies = { fair: '公平优先', efficient: '效率优先', sync: '同步到达' }
const layers = { route: '会合路线', personal: '个人范围', count: '人数覆盖' }
const letter = (i) => String.fromCharCode(65 + i)
const defaults = () => ({
  members: [5, 42, 59].map((id) => ({ id, mode: 'walk', early: '', limit: 15 })),
  scope: 'all',
  type: 'meal',
  custom: false,
  limit: 15,
  arrival: '18:30',
  buffer: 0,
  extra: 20,
  strategy: 'fair',
})
// 只在当前应用内保存会合草稿。收到完整邀请时优先使用邀请中的参数。
const config = ref(share.restore() || (props.draft ? structuredClone(props.draft) : defaults()))
const cachedDistances = new Map()
const travelKey = (p) => p.id + '/' + p.mode
const result = shallowRef(null)
const selected = ref(config.value.selected ?? null)
const layer = ref('route')
const waiting = ref(false)
const error = ref('')
const picker = ref(-1)
const query = ref('')
const category = ref('all')
const mapPicker = ref(-1)
const mapCategory = ref('base')
const hits = ref([])
const expanded = ref(false)
const editing = ref(false)
const desktop = matchMedia('(min-width: 761px)')
const player = ref(desktop.matches)
function playerLayout() {
  player.value = desktop.matches
  if (!player.value) stop()
}
const elapsed = ref(0)
const rate = ref(20)
const playing = ref(false)
const showDetails = ref(false)
const canvas = ref(null)
const dots = ref(null)
const detailElement = ref(null)
const scrollbox = ref(null)
const who = ref(0)
const hasSupplement = ref(false)
let map, controller, animation

const top = computed(() => result.value?.choices[config.value.strategy]?.[0])
const current = computed(
  () => result.value?.rows.find((row) => row.f.id === selected.value) || top.value,
)
const comparison = computed(() => {
  if (!current.value || !top.value) return ''
  const alternate =
    current.value === top.value
      ? result.value.choices[config.value.strategy === 'fair' ? 'efficient' : 'fair'][0]
      : top.value
  if (current.value === alternate) return '当前策略与对照策略推荐同一地点。'
  const delta = (key) => {
    const value = current.value[key] - alternate[key]
    return (value > 0 ? '+' : '') + fixed(value)
  }
  return `与${alternate.f.name}相比，总耗时 ${delta('sum')}、最远用时 ${delta('max')}、到达时差 ${delta('gap')} 分钟。`
})
const pageSize = ref(50)
const resultsList = ref(null)
const searchInput = ref(null)
const needsChoice = ref(false)
const allHits = computed(() => geometry.searchOrigins(query.value, category.value))
const searchHits = computed(() => allHits.value.slice(0, pageSize.value))
watch([query, category, picker], () => {
  needsChoice.value = false
  pageSize.value = 50
  if (resultsList.value) resultsList.value.scrollTop = 0
})
function loadMore(e) {
  const el = e.currentTarget
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 50 && pageSize.value < allHits.value.length)
    pageSize.value += 50
}
watch(() => config.value.type, (type) => {
  if (type === 'library' && config.value.scope === 'out') config.value.scope = 'in'
})
const threshold = computed(() => Math.ceil((result.value?.threshold ?? Infinity) * 10) / 10)
const maxTime = computed(() =>
  layer.value === 'route'
    ? (current.value?.max ?? 0)
    : Math.max(0, ...(result.value?.team.map((p) => p.budget) || [])),
)
const warning = computed(() =>
  current.value
    ? (hasSupplement.value ? '含补全道路。' : '') + '路线含近似接入线，请核实门禁和营业情况。'
    : '',
)
const clock = (duration) =>
  [Math.floor(duration), Math.floor(duration * 60) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
const input = computed(() => {
  const c = config.value
  return {
    type: c.type,
    scope: c.scope,
    arrival: c.arrival,
    buffer: c.buffer,
    custom: c.custom,
    limit: Number(c.limit),
    extra: c.extra,
    members: c.members.map((p) => ({
      id: p.id,
      mode: p.mode,
      limit: Number(p.limit),
      early: p.early,
    })),
  }
})

async function compute() {
  // 限时滑块等连续操作短暂合并；每次请求只发布对应当前参数的结果。
  controller?.abort()
  const pending = new AbortController()
  controller = pending
  waiting.value = true
  error.value = ''
  stop()
  try {
    await new Promise((resolve) => setTimeout(resolve, 100))
    if (pending.signal.aborted) return
    const body = { ...input.value, members: input.value.members.map(p => ({
      ...p, includeDistances: !cachedDistances.has(travelKey(p)),
    })) }
    const answer = await request('meeting', { body, signal: pending.signal })
    if (pending.signal.aborted) return
    const rows = new Map(answer.rows.map((row) => [row.f.id, row]))
    const lookUp = (ids) => ids.map((id) => rows.get(id))
    // 距离只取决于出发点与出行方式，每次保留本组所需的距离。
    const team = answer.team.map(p => ({
      ...p,
      origin: geometry.originById(p.id),
      ds: p.ds ? unpackDistances(p.ds) : cachedDistances.get(travelKey(p)),
    }))
    cachedDistances.clear()
    team.forEach(p => cachedDistances.set(travelKey(p), p.ds))
    result.value = {
      ...answer,
      threshold: answer.threshold ?? Infinity,
      team,
      choices: Object.fromEntries(
        Object.entries(answer.choices).map(([key, ids]) => [key, lookUp(ids)]),
      ),
      groups: Object.fromEntries(
        Object.entries(answer.groups).map(([key, groups]) => [key, groups.map(lookUp)]),
      ),
      front: lookUp(answer.front),
    }
  } catch (err) {
    if (!pending.signal.aborted) {
      result.value = null
      error.value = err.message
    }
  } finally {
    if (!pending.signal.aborted) waiting.value = false
  }
}
watch(input, compute)
watch(
  () => props.hash,
  (value) => {
    if (!value.startsWith('#meeting?')) return
    config.value = share.restore() || defaults()
    selected.value = config.value.selected ?? null
  },
)
function setOrigin(i, id) {
  config.value.members[i].id = id
  selected.value = null
  picker.value = -1
  mapPicker.value = -1
}
function togglePicker(i) {
  picker.value = picker.value === i ? -1 : i
  query.value = ''
  category.value = 'all'
  nextTick(() => {
    searchInput.value?.focus({ preventScroll: true })
    searchInput.value?.parentElement?.scrollIntoView({ block: 'nearest' })
  })
}
function exactOrigin(i, event) {
  if (event.isComposing) return
  event.preventDefault()
  const match = geometry.resolveOrigin(query.value, allHits.value)
  if (match) setOrigin(i, match.id)
  else needsChoice.value = true
}
function add() {
  const point = M.dorms.find(
    (d) => d.kind === 'building' && !config.value.members.some((p) => p.id === d.id),
  )
  config.value.members.push({ id: point.id, mode: 'walk', early: '', limit: config.value.limit })
}
function remove(i) {
  config.value.members.splice(i, 1)
  picker.value = -1
  mapPicker.value = -1
  who.value = 0
}
function choose(id = null) {
  selected.value = id
}
function chooseStrategy(strategy) {
  config.value.strategy = strategy
  choose()
}
function reset() {
  config.value = defaults()
  selected.value = null
  layer.value = 'route'
  mapPicker.value = -1
  picker.value = -1
}
function relax() {
  if (config.value.custom)
    config.value.members.forEach((p) => {
      p.limit = Math.max(p.limit, threshold.value)
    })
  else config.value.limit = threshold.value
}

function pickOnMap(i) {
  hits.value = []
  mapCategory.value = 'base'
  mapPicker.value = mapPicker.value === i ? -1 : i
}
function handlePick(id, nearby) {
  if (waiting.value || !result.value) return
  if (mapPicker.value >= 0) {
    if (nearby.length === 1) setOrigin(mapPicker.value, id)
    else hits.value = nearby
  } else choose(id)
}
function changeLayer(value) {
  mapPicker.value = -1
  layer.value = value
}
function syncMap() {
  stop()
  if (!map || !result.value) return
  const paths = map.show(
    result.value,
    current.value,
    layer.value,
    mapPicker.value >= 0,
    config.value.arrival,
  )
  hasSupplement.value = paths.some((path) => path.some((node) => node.assumed))
  if (layer.value === 'personal') map.personal(who.value)
  tick(layer.value === 'route' ? 0 : maxTime.value)
}
watch([result, current, layer, mapPicker], syncMap, { flush: 'post' })
watch(mapCategory, (value) => {
  hits.value = []
  if (mapPicker.value >= 0) map?.filterOrigins(value)
})
function stop() {
  cancelAnimationFrame(animation)
  playing.value = false
}
function togglePlayer() {
  player.value = !player.value
  if (!player.value) stop()
}
function seek(event) {
  stop()
  tick(Number(event.target.value))
}
function tick(value) {
  elapsed.value = value
  if (layer.value === 'route') map?.move(value)
  else map?.expand(value)
}
function play() {
  if (playing.value) return stop()
  if (elapsed.value >= maxTime.value) tick(0)
  playing.value = true
  let last = performance.now()
  function frame(now) {
    if (layer.value !== 'route' && now - last < 60) {
      animation = requestAnimationFrame(frame)
      return
    }
    const value = Math.min(
      maxTime.value,
      elapsed.value + ((now - last) / 60000) * Number(rate.value),
    )
    last = now
    const first = result.value?.choices.fair[0]?.max
    if (layer.value !== 'route' && elapsed.value < first && value >= first) {
      tick(first)
      stop()
      emit('message', '首个共同地点已出现')
      return
    }
    tick(value)
    if (value >= maxTime.value) stop()
    else animation = requestAnimationFrame(frame)
  }
  animation = requestAnimationFrame(frame)
}
const firstRoad = computed(() =>
  layer.value === 'route' || !result.value || !map
    ? null
    : geometry.firstRoad(result.value.team, map.roads),
)
const summary = computed(() => {
  if (!result.value) return ''
  if (layer.value !== 'route') {
    const count = result.value.rows.filter((row) => row.max <= elapsed.value).length
    return (
      '共同地点 ' +
      count +
      ' 个 · 首段 ' +
      fixed(firstRoad.value) +
      ' 分 · 首个地点 ' +
      fixed(result.value.choices.fair[0]?.max) +
      ' 分'
    )
  }
  if (!current.value) return ''
  if (elapsed.value === 0) return '同时出发模拟 · 按时集合请看出发安排'
  if (elapsed.value >= current.value.max)
    return '全员到达 · 最早到达者等待 ' + fixed(current.value.gap) + ' 分钟'
  return current.value.times
    .map(
      (t, i) =>
        letter(i) + (t <= elapsed.value ? ' 等待' : ' 还需 ' + fixed(t - elapsed.value) + ' 分'),
    )
    .join('　')
})

const plot = computed(() => {
  const rows = result.value?.rows
  if (!rows?.length) return null
  const xs = rows.map((r) => r.sum),
    ys = rows.map((r) => r.max)
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs),
    ymin = Math.min(...ys),
    ymax = Math.max(...ys)
  const x = (r) => 45 + ((r.sum - xmin) / (xmax - xmin || 1)) * 212
  const y = (r) => 141 - ((r.max - ymin) / (ymax - ymin || 1)) * 125
  return {
    xmin,
    xmax,
    ymin,
    ymax,
    x,
    y,
    front: result.value.front.map((r) => x(r) + ',' + y(r)).join(' '),
  }
})
function plotSelect(row) {
  const { x, y } = plot.value
  const options = result.value.rows.filter((r) => Math.hypot(x(r) - x(row), y(r) - y(row)) < 5)
  choose(options[(options.indexOf(current.value) + 1) % options.length].f.id)
}
function toggleDetails() {
  showDetails.value = !showDetails.value
  if (showDetails.value) nextTick(() => detailElement.value?.scrollIntoView({ block: 'nearest' }))
}
function toggleEdit(value) {
  editing.value = value
  picker.value = -1
  mapPicker.value = -1
  scrollbox.value.scrollTop = 0
}
async function shareMeeting() {
  if (!current.value || !result.value) return
  layer.value = 'route'
  if (!desktop.matches) player.value = false
  await nextTick()
  share.open(config.value, result.value, current.value, map)
}
function onEscape(event) {
  if (event.key !== 'Escape') return
  expanded.value = false
  mapPicker.value = -1
  picker.value = -1
}
watch(expanded, () => nextTick(() => map?.fit()))
onMounted(() => {
  desktop.addEventListener('change', playerLayout)
  map = createMeetingMap(canvas.value, dots.value, handlePick, M, geometry)
  window.addEventListener('keydown', onEscape)
  compute()
})
onBeforeUnmount(() => {
  emit('save-draft', JSON.parse(JSON.stringify({ ...config.value, selected: selected.value })))
  controller?.abort()
  stop()
  desktop.removeEventListener('change', playerLayout)
  map?.destroy()
  window.removeEventListener('keydown', onEscape)
})
</script>

<template>
  <main
    id="meet"
    class="meet-ui"
    :class="{ 'm-expanded': expanded, 'm-editing': editing }"
    tabindex="-1"
    aria-label="多人会合"
  >
    <aside class="m-rail">
      <div ref="scrollbox" class="m-scroll" id="meScroll">
        <div class="m-line m-heading">
          <h1>多人会合</h1>
          <button id="meReset" class="m-link" @click="reset">
            <UiIcon name="reset" :size="17" />重置
          </button>
          <button
            id="meJumpSettings"
            class="m-link"
            aria-controls="meSettings"
            @click="toggleEdit(true)"
          >
            <UiIcon name="tune" />会合设置
          </button>
        </div>
        <section id="meSettings" aria-label="会合设置">
          <div class="m-line">
            <h2>
              出行成员 <small id="meCount">{{ config.members.length }} / 8</small>
            </h2>
            <button class="m-link" :disabled="config.members.length >= 8" @click="add">
              <UiIcon name="plus" :size="16" />添加成员
            </button>
          </div>
          <div id="meTeam">
            <div v-for="(p, i) in config.members" :key="i" class="m-person">
              <div class="m-line">
                <button
                  class="m-initial"
                  :style="{ '--dot': 'var(--member-' + i + ')' }"
                  :aria-label="'地图选点 ' + letter(i)"
                  :disabled="waiting || !result"
                  @click="pickOnMap(i)"
                >
                  {{ letter(i) }}
                </button>
                <button
                  class="m-link m-name m-origin-btn"
                  :title="geometry.originById(p.id).detail"
                  :aria-expanded="picker === i"
                  :aria-label="letter(i) + '的起点：' + geometry.originById(p.id).name"
                  @click="togglePicker(i)"
                >
                  <span><b>{{ geometry.originById(p.id).name }}</b><small v-if="p.id < 1000">{{ geometry.originById(p.id).detail.split(' · ').at(-1).replace('附近', '') }}</small></span><UiIcon name="chevron" :size="15" />
                </button>
                <span class="m-mode"
                  ><UiIcon :name="p.mode" :size="18" />
                  <select v-model="p.mode" :aria-label="letter(i) + '的方式'">
                    <option value="walk">步行</option>
                    <option value="bike">骑行</option>
                  </select>
                  <UiIcon name="chevron" :size="15"
                /></span>
                <button
                  data-remove
                  :aria-label="'移除' + letter(i)"
                  :disabled="config.members.length <= 2"
                  @click="remove(i)"
                >
                  ×
                </button>
              </div>
              <div v-if="picker === i" class="origin-picker">
                <input
                  :ref="el => searchInput = el" v-model="query"
                  type="search"
                  placeholder="楼号、图书馆或商户"
                  :aria-label="letter(i) + '的起点搜索'"
                  @keydown.enter="exactOrigin(i, $event)"
                  @keydown.down.prevent="resultsList?.querySelector('button')?.focus()"
                  @keydown.esc="picker = -1"
                />
                <select v-model="category" aria-label="起点类别">
                  <option v-for="(value, key) in geometry.categories" :key="key" :value="key">
                    {{ value }}
                  </option>
                </select>
                <p v-if="needsChoice && searchHits.length" role="status">请点选下方地点，或按 ↓ 选择后再确认。</p>
                <div :ref="el => resultsList = el" class="m-point-list" @scroll="loadMore">
                  <template v-for="(d, index) in searchHits" :key="d.id">
                    <span class="search-section" v-if="index === 0 || geometry.originGroup(d) !== geometry.originGroup(searchHits[index - 1])">{{ geometry.originGroup(d) }}</span>
                    <button
                    type="button"
                    @click="setOrigin(i, d.id)"
                  >
                    <b>{{ d.name }}</b><small>{{ d.detail }}</small>
                    </button>
                  </template>
                  <button v-if="pageSize < allHits.length" class="m-link" @click="pageSize += 50">加载更多（{{ pageSize }} / {{ allHits.length }}）</button>
                  <p v-if="!searchHits.length">没有匹配的点位，试试楼号或图书馆。</p>
                </div>
              </div>
              <small v-if="p.id >= 1000" class="m-origin-summary">{{
                geometry.originById(p.id).name + ' · ' + geometry.originById(p.id).detail
              }}</small>
              <div v-if="config.custom" class="m-pair">
                <label
                  >上限 / 分钟<input
                    v-model.number.lazy="p.limit"
                    type="number"
                    min="1"
                    max="120"
                    step=".1"
                    @blur="p.limit = Math.max(1, Math.min(120, Number(p.limit) || 1))"
                /></label>
                <label>最早出发<input v-model="p.early" type="time" /></label>
              </div>
            </div>
          </div>
          <div class="m-pair">
            <label
              >会合目的<span class="m-field"
                ><UiIcon
                  :name="
                    config.type === 'library' ? 'culture' : ['sports', 'commerce', 'culture'].includes(config.type)
                      ? config.type
                      : config.type === 'gate'
                        ? 'pin'
                        : 'food'
                  " />
                <select v-model="config.type" aria-label="会合目的">
                  <option v-for="(value, key) in M.purposes" :key="key" :value="key">
                    {{ value }}
                  </option></select
                ><UiIcon name="chevron" /></span
            ></label>
            <label
              >会合时间<span class="m-field"
                ><UiIcon name="clock" />
                <input
                  :value="config.arrival"
                  type="time"
                  required
                  @change="
                    $event.target.value
                      ? (config.arrival = $event.target.value)
                      : ($event.target.value = config.arrival)
                  " /></span
            ></label>
          </div>
          <details id="meOptions">
            <summary class="m-line">
              <h2>推荐偏好</h2>
              <span class="m-link"
                ><UiIcon name="tune" />{{
                  config.custom ? '个人时限' : '每人 ' + config.limit + ' 分钟'
                }}</span
              >
            </summary>
            <div class="m-tuning">
              <div class="m-pair">
                <label
                  >空间范围<select v-model="config.scope" :disabled="['gate', 'library'].includes(config.type)">
                    <option value="all">范围不限</option>
                    <option value="in">仅校内</option>
                    <option value="out">仅校外</option>
                  </select></label
                >
                <label
                  >提前到达<select v-model.number="config.buffer">
                    <option v-for="value in [0, 2, 5, 10]" :key="value" :value="value">
                      {{ value ? value + ' 分钟' : '不预留' }}
                    </option>
                  </select></label
                >
              </div>
              <label class="m-check"
                ><input v-model="config.custom" type="checkbox" />分别设置时限与最早出发时间</label
              >
              <div v-if="!config.custom">
                <div class="m-line">
                  <label for="meLimit">个人时间上限</label><strong>{{ config.limit }} 分钟</strong>
                </div>
                <input
                  id="meLimit"
                  v-model.number="config.limit"
                  type="range"
                  min="1"
                  :max="Math.max(30, config.limit)"
                  step=".1"
                />
              </div>
              <details>
                <summary>计算口径与数据说明</summary>
                <p>
                  路网按双向通行估算，步行 80 米/分，骑行 200
                  米/分。出发时间按分钟向前取整，最早出发时间按会合当天计算。校内按校界与设施坐标判断。楼栋位置与道路接入均为估算。图书馆按东侧路口计算，入口未实测。
                </p>
              </details>
            </div>
          </details>
          <div class="m-tabs" id="meStrategies">
            <button
              v-for="(label, key) in strategies"
              :key="key"
              :aria-pressed="config.strategy === key"
              @click="chooseStrategy(key)"
            >
              {{ label }}
            </button>
          </div>
          <div v-if="config.strategy === 'sync'" id="meStrategyHint">
            同时出发时的预计到达时差<span v-if="result && !waiting"> · {{ result.choices.sync.length }}/{{ result.rows.length }} 处参与</span><br />
            总耗时增幅不超过
            <select v-model.number="config.extra" aria-label="总耗时增幅">
              <option v-for="value in [0, 10, 20, 30, 50]" :key="value" :value="value">
                {{ value }}%
              </option>
            </select>
          </div>
        </section>
        <section id="meResults" aria-label="会合推荐" :aria-busy="waiting">
          <div class="m-line m-title">
            <span id="meResultLabel">{{
              current && current !== top ? '自选会合点' : '推荐会合点'
            }}</span>
            <button
              v-if="current && !waiting"
              id="meTotal"
              class="m-link"
              aria-controls="meDetails"
              :aria-expanded="showDetails"
              @click="toggleDetails"
            >
              全部 {{ result.rows.length }} 处<UiIcon name="right" :size="15" />
            </button>
          </div>
          <p v-if="waiting" role="status">正在计算会合地点…</p>
          <p v-else-if="error" role="alert">
            {{ error }} <button class="m-link" @click="compute">重试</button>
          </p>
          <div v-else-if="result && !current" class="m-empty">
            <h2>暂无共同地点</h2>
            <p>
              {{
                Number.isFinite(threshold)
                  ? '在当前出发安排下，全员会合至少需约 ' + threshold + ' 分钟。'
                  : result.connected
                    ? '最早出发时间与会合时间冲突，请延后会合或减少预留时间。'
                    : '没有符合范围且全员连通的记录。请尝试扩大范围、切换类别或出行方式。'
              }}
            </p>
            <button v-if="threshold <= 120" class="m-primary" @click="relax">
              放宽不足的时限至 {{ threshold }} 分钟
            </button>
          </div>
          <div v-else-if="current" id="meOutput" aria-live="polite">
            <article class="m-best">
              <h2>{{ current.f.name }}</h2>
              <small class="m-summary"
                >{{ result.team.length }} 人{{ M.purposes[config.type] }}　·　{{
                  config.arrival
                }}
                会合　·　{{ strategies[config.strategy] }}</small
              >
              <div class="m-stats">
                <div
                  v-for="[label, value] in [
                    ['最长用时', current.max],
                    ['人均用时', current.sum / result.team.length],
                    ['同时出发时差', current.gap],
                  ]"
                  :key="label"
                >
                  <b>{{ fixed(value) }}</b><small>{{ label }} / 分</small>
                </div>
              </div>
            </article>
            <p v-if="hasSupplement || current.f.library || result.team.some(p => p.origin.library)" class="m-route-note">
              {{ [hasSupplement ? '路线包含补全道路' : '', current.f.library || result.team.some(p => p.origin.library) ? '图书馆按东侧路口估算' : ''].filter(Boolean).join(' · ') }}
            </p>
            <h3 class="m-depart">按时集合的建议出发时间</h3>
            <div
              v-for="(p, i) in result.team"
              :key="i"
              class="m-trip"
              tabindex="0"
              :style="{ '--dot': 'var(--member-' + i + ')' }"
              @mouseenter="map.highlight(i)"
              @focus="map.highlight(i)"
              @mouseleave="map.highlight(-1)"
              @blur="map.highlight(-1)"
            >
              <b class="m-badge">{{ letter(i) }}</b><span class="m-name" :title="p.origin.name">{{
                p.origin.name
              }}</span>
              <span class="m-track"
                ><i :style="{ width: (100 * current.times[i]) / (current.max || 1) + '%' }"></i
              ></span>
              <small>{{ fixed(current.times[i]) }} 分</small
              ><time>{{ current.departures[i] }}</time>
            </div>
            <details
              id="meDetails"
              ref="detailElement"
              :open="showDetails"
              @toggle="showDetails = $event.target.open"
            >
              <summary>更多地点与对比</summary>
              <p>
                {{ config.arrival }} 集合，已预留 {{ config.buffer }} 分钟。到达时差按同时出发估算。
              </p>
              <p>{{ comparison }}</p>
              <h3>推荐地点</h3>
              <button
                v-for="(group, i) in result.groups[config.strategy]"
                :key="group[0].f.id"
                class="m-place"
                :aria-pressed="current === group[0]"
                @click="choose(group[0].f.id)"
              >
                <b>{{ i + 1 }}</b><span
                  >{{ group[0].f.name
                  }}{{ group.length > 1 ? ' · 附近 ' + group.length + ' 家' : '' }}</span
                >
                <small>最远 {{ fixed(group[0].max) }} 分</small>
              </button>
              <select
                id="meAll"
                :value="current.f.id"
                aria-label="自选地点对比"
                @change="choose(Number($event.target.value))"
              >
                <option v-for="row in result.choices.fair" :key="row.f.id" :value="row.f.id">
                  {{ row.f.name }} / {{ fixed(row.max) }} 分
                </option>
              </select>
              <details id="mePareto">
                <summary>效率与公平 · 帕累托前沿</summary>
                <div v-if="plot" id="mePlot">
                  <svg viewBox="0 0 280 175" role="group" aria-label="横轴总耗时，纵轴最远用时">
                    <path d="M36 8V150H268" stroke="currentColor" fill="none" />
                    <g font-size="11" fill="currentColor">
                      <text x="0" y="20">{{ fixed(plot.ymax) }}</text>
                      <text x="0" y="145">{{ fixed(plot.ymin) }}</text>
                      <text x="36" y="167">{{ fixed(plot.xmin) }}</text>
                      <text x="234" y="167">{{ fixed(plot.xmax) }}</text>
                    </g>
                    <polyline
                      :points="plot.front"
                      stroke="var(--green)"
                      stroke-width="2"
                      fill="none"
                    />
                    <circle
                      v-for="row in result.rows"
                      :key="row.f.id"
                      :cx="plot.x(row)"
                      :cy="plot.y(row)"
                      :r="row === current ? 6 : 4"
                      :fill="
                        row === current
                          ? '#d78012'
                          : result.front.includes(row)
                            ? 'var(--green)'
                            : '#97aab6'
                      "
                      role="button"
                      tabindex="0"
                      :aria-label="row.f.name"
                      @click="plotSelect(row)"
                      @keydown.enter="plotSelect(row)"
                    >
                      <title>{{ row.f.name }}</title>
                    </circle>
                  </svg>
                </div>
                <div id="meComparison">
                  <div class="m-line">
                    <b>各策略首选</b><small>总计 / 最远 / 时间差（分）</small>
                  </div>
                  <button
                    v-for="(rows, key) in result.choices"
                    :key="key"
                    class="m-compare"
                    @click="choose(rows[0].f.id)"
                  >
                    <b>{{ M.strategies[key] }} · {{ rows[0].f.name }}</b
                    ><span
                      >{{ fixed(rows[0].sum) }} / {{ fixed(rows[0].max) }} /
                      {{ fixed(rows[0].gap) }}</span
                    >
                  </button>
                </div>
              </details>
              <p id="meWarning">{{ warning }}</p>
            </details>
          </div>
        </section>
      </div>
      <div class="m-actions">
        <button
          id="meShare"
          class="m-primary"
          :disabled="!current || waiting"
          @click="shareMeeting"
        >
          <UiIcon name="share" />分享会合方案
        </button>
        <button id="meJumpResults" class="m-primary" @click="toggleEdit(false)">
          查看会合推荐<UiIcon name="arrow" />
        </button>
      </div>
    </aside>
    <section
      id="meCenter"
      class="m-center"
      :class="{ 'm-picking': mapPicker >= 0, 'm-playing': player }"
      :data-layer="layer"
      aria-label="地图与模拟出行"
    >
      <div class="m-stage">
        <canvas id="meetCanvas" ref="canvas" aria-label="多人会合地图，支持拖动、双指或滚轮缩放"></canvas>
        <canvas id="meetDots" ref="dots" aria-hidden="true"></canvas>
        <div id="meSafe" aria-hidden="true"></div>
        <div id="meMapNote" :hidden="mapPicker < 0 && layer === 'route' && Boolean(current)">
          <template v-if="mapPicker >= 0"
            >{{ letter(mapPicker) }} 起点
            <select v-model="mapCategory" aria-label="地图起点类别">
              <option value="base">楼栋、校门与图书馆</option>
              <option v-for="(label, key) in geometry.categories" :key="key" :value="key">
                {{ label }}
              </option></select
            ><button id="meCancel" @click="mapPicker = -1">取消</button>
            <div v-if="hits.length" id="meHits" class="m-point-list">
              <button v-for="point in hits" :key="point.id" @click="setOrigin(mapPicker, point.id)">
                <b>{{ point.name }}</b><small>{{ point.detail }}</small>
              </button>
            </div>
          </template>
          <template v-else-if="layer === 'personal' && result"
            >查看个人范围
            <select v-model.number="who" aria-label="选择成员" @change="map.personal(who)">
              <option v-for="(p, i) in result.team" :key="i" :value="i">
                {{ letter(i) }} · {{ p.origin.name }}
              </option>
            </select>
          </template>
          <template v-else>{{
            waiting ? '正在计算' : current ? '★ ' + current.f.name : '尝试调整筛选条件'
          }}</template>
        </div>
        <div class="m-zoom">
          <button
            id="meExpand"
            class="m-float"
            :aria-label="expanded ? '退出大图' : '展开地图'"
            :aria-pressed="expanded"
            @click="expanded = !expanded"
          >
            ⛶
          </button>
          <div class="m-float m-tools">
            <button aria-label="放大" @click="map.zoom(1.4)"><UiIcon name="plus" /></button>
            <button aria-label="缩小" @click="map.zoom(1 / 1.4)"><UiIcon name="minus" /></button>
            <button aria-label="还原地图" @click="map.fit()"><UiIcon name="target" /></button>
          </div>
          <button
            v-if="mapPicker < 0 && result && maxTime > 0"
            id="meShowPlayer"
            aria-controls="mePlayer"
            :title="player ? '收起播放栏' : '显示播放栏'"
            class="m-float"
            aria-label="显示或收起模拟出行"
            :aria-expanded="player"
            @click="togglePlayer"
          >
            <UiIcon name="go" />
          </button>
        </div>
        <div class="m-tabs m-float" id="meLayers">
          <button
            v-for="(label, key) in layers"
            :key="key"
            :aria-pressed="layer === key"
            @click="changeLayer(key)"
          >
            {{ label }}
          </button>
        </div>
        <div id="meScale"></div>
        <div class="m-credit">© OpenStreetMap 贡献者　·　2023 / 2024 校园规划图参考</div>
      </div>
      <div class="m-dock">
        <div id="meLegend" :hidden="mapPicker < 0 && layer === 'route'">
          {{
            mapPicker >= 0
              ? '点击地图标记选择起点'
              : layer === 'personal'
                ? '彩色路段 · 个人可达范围'
                : '颜色越深，可达人数越多'
          }}
        </div>
        <div
          id="mePlayer"
          class="m-player m-float"
          :hidden="mapPicker >= 0 || !result || (layer === 'route' && !current)"
        >
          <div class="m-line">
            <button id="mePlay" :disabled="waiting || !maxTime" @click="play">
              <UiIcon name="go" :size="14" />
              {{ playing ? '暂停' : layer === 'route' ? '模拟出行' : '模拟扩张' }}
            </button>
            <input
              id="meTime"
              type="range"
              min="0"
              :max="maxTime"
              step=".001"
              :value="elapsed"
              aria-label="时间进度"
              @input="seek"
            />
            <output id="meClock">{{ clock(elapsed) }} / {{ clock(maxTime) }}</output>
            <select id="meRate" v-model.number="rate" aria-label="播放速度">
              <option v-for="value in [1, 5, 20, 60]" :key="value" :value="value">
                {{ value }}×
              </option>
            </select>
          </div>
          <div id="meStatus" aria-live="off">{{ summary }}</div>
        </div>
      </div>
    </section>
  </main>
</template>

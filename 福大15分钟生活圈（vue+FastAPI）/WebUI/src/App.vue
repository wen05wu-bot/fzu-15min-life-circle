<script setup>
import {
  computed,
  markRaw,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue'
import AtlasWorkbench from './components/AtlasWorkbench.vue'
import ComparisonView from './components/ComparisonView.vue'
import MeetingView from './components/MeetingView.vue'
import MethodDialog from './components/MethodDialog.vue'
import UiIcon from './components/UiIcon.vue'
import { request, unpackDistances } from './lib/api'
import * as Circle from './lib/circle'
import { exportReport } from './lib/report'

const views = {
  overview: '生活圈总览',
  personal: '我的生活圈',
  meeting: '多人会合',
  simulation: '智能选址',
  comparison: '方案对比',
}
const state = reactive({
  view: 'overview',
  dorm: 20,
  type: 'culture',
  personalType: null,
  personalized: false,
  mode: 'walk',
  weights: {},
  layer: true,
  minutes: 15,
  scope: 'all',
  medical: 'all',
  count: 3,
  plan: 'coverage',
  simulation: null,
})
const meetingDraft = shallowRef(null)
let travelCache
const campus = shallowRef(null)
const analysis = shallowRef(null)
const loadError = ref('')
const analysisError = ref('')
const waiting = ref(false)
const running = ref(false)
const nav = ref(false)
const hash = ref(location.hash)
const theme = ref(localStorage.getItem('campus-theme') || 'system')
const method = ref(null)
const toastText = ref('')
let toastTimer, analysisRequest, simulationRequest
const systemTheme = matchMedia('(prefers-color-scheme: dark)')

const defaults = () => Object.fromEntries(campus.value.types.map((t) => [t.id, t.weight]))
const activeType = computed(() =>
  state.view === 'personal' ? (state.personalized ? null : state.personalType) : state.type,
)
const activeWeights = computed(() =>
  state.view === 'personal' && state.personalized
    ? state.weights
    : Object.fromEntries(
        (campus.value?.types || []).map((t) => [
          t.id,
          !activeType.value || t.id === activeType.value ? 100 : 0,
        ]),
      ),
)
const skipId = computed(() =>
  state.view === 'meeting'
    ? 'meet'
    : state.view === 'comparison'
      ? 'comparisonSection'
      : 'workbench',
)

function toast(message) {
  toastText.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastText.value = ''
  }, 3500)
}

function go(view, replace = true) {
  if (state.view === 'comparison' && view !== state.view) toastText.value = ''
  state.view = view
  state.layer = true
  nav.value = false
  if (replace) {
    history.replaceState(null, '', '#' + view)
    hash.value = location.hash
  }
}

// 分享链接继续使用原项目的 hash 和点位 ID，前后端同源部署时无需 URL 重写。
function readHash() {
  hash.value = location.hash
  const [view, query] = hash.value.slice(1).split('?')
  if (view === 'personal' && query) {
    const params = new URLSearchParams(query)
    const id = Number(params.get('dorm'))
    if (
      params.has('dorm') &&
      Number.isInteger(id) &&
      campus.value.origins[id] &&
      ['walk', 'bike'].includes(params.get('mode'))
    ) {
      changeParameters({ ...Circle.parseOptions(params), mode: params.get('mode') })
      state.dorm = id
      state.personalType = campus.value.types.find((t) => t.id === params.get('type'))?.id ?? null
      const weights = params.get('weights')?.split(',').map(Number)
      state.personalized =
        weights?.length === campus.value.types.length &&
        weights.every((n) => Number.isInteger(n) && n >= 0 && n <= 100) &&
        weights.some(Boolean)
      state.personalized = Boolean(state.personalized)
      if (state.personalized)
        state.weights = Object.fromEntries(campus.value.types.map((t, i) => [t.id, weights[i]]))
    } else toast('个人链接无效')
  }
  go(Object.hasOwn(views, view) ? view : 'overview', false)
}

async function load() {
  loadError.value = ''
  try {
    const [geometry, catalog] = await Promise.all([request('geometry'), request('catalog')])
    const library = geometry.facilities.find(f => f.library)
    const origins = [...geometry.dorms, { ...library, id: geometry.dorms.length, group: '教学区', kind: 'library' }]
    campus.value = { ...geometry, data: geometry, ...catalog, origins,
      facilityById: new Map(geometry.facilities.map(f => [f.id, f])) }
    state.weights = defaults()
    readHash()
  } catch (error) {
    loadError.value = error.message
  }
}

async function analyze() {
  analysisRequest?.abort()
  if (!campus.value || ['meeting', 'comparison'].includes(state.view)) {
    waiting.value = false
    return
  }
  const controller = new AbortController()
  analysisRequest = controller
  waiting.value = true
  analysisError.value = ''
  analysis.value = null
  try {
    const key = state.dorm + '/' + state.mode
    const data = await request('analysis', {
      signal: controller.signal,
      body: {
        origin: state.dorm,
        ...Circle.params(state),
        includeDistances: travelCache?.key !== key,
        mode: state.mode,
        type: activeType.value,
        weights: activeWeights.value,
      },
    })
    if (controller.signal.aborted) return
    if (data.distances) travelCache = { key, distances: unpackDistances(data.distances) }
    analysis.value = {
      ...data,
      distances: travelCache.distances,
      coveredFacilityIds: new Set(data.coveredFacilityIds),
    }
  } catch (error) {
    if (!controller.signal.aborted) analysisError.value = error.message
  } finally {
    if (!controller.signal.aborted) waiting.value = false
  }
}
watch(
  [campus, () => state.view, () => state.dorm, () => state.mode, () => state.minutes, () => state.scope, () => state.medical, activeType, activeWeights],
  analyze,
)

function changeParameters(changes) {
  if (Object.entries(changes).some(([key,value]) => key !== 'plan' && value !== state[key])) {
    state.simulation = null
  }
  Object.assign(state, changes)
}
function changeMode(mode) {
  if (mode === state.mode) return
  state.mode = mode
  state.simulation = null
}
function changeType(type) {
  if (state.view === 'personal') {
    state.personalType = !state.personalized && state.personalType === type ? null : type
    state.personalized = false
  } else if (state.type !== type) {
    state.type = type
    state.simulation = null
  }
}
function chooseOrigin(id) {
  state.dorm = id
  if (state.view !== 'personal') go('personal')
}
function applyWeights(weights) {
  state.weights = { ...weights }
  state.personalized = true
  toast('已应用个性化需求偏好')
}
function reset() {
  Object.assign(state, {
    dorm: 20,
    type: 'culture',
    personalType: null,
    personalized: false,
    mode: 'walk',
    weights: defaults(),
    minutes: 15,
    scope: 'all',
    medical: 'all',
    count: 3,
    plan: 'coverage',
    layer: true,
    simulation: null,
  })
  toast('已恢复默认分析设置')
}

async function simulate(count, plan) {
  if (running.value || !Number.isInteger(count) || count < 1 || count > 3) return
  const controller = new AbortController()
  simulationRequest = controller
  running.value = true
  try {
    const result = await request('simulation', {
      signal: controller.signal,
      body: { ...Circle.params(state), type: state.type, mode: state.mode, weights: activeWeights.value, count },
    })
    if (controller.signal.aborted) return
    state.simulation = markRaw(result)
    state.plan = plan
    go('comparison')
    toast('已比较 ' + result.combinations + ' 种候选组合')
  } catch (error) {
    if (!controller.signal.aborted) toast(error.message)
  } finally {
    if (simulationRequest === controller) running.value = false
  }
}
// 参数切换时取消进行中的模拟，旧结果不会写回新的页面。
watch([() => state.view, () => state.type, () => state.mode, () => state.minutes, () => state.scope, () => state.medical, () => state.count], () => {
  simulationRequest?.abort()
  running.value = false
})

function showPlan(key) {
  state.count = state.simulation.count
  state.plan = key
  go('simulation')
}

function download() {
  const simulation = state.view === 'personal' ? null : state.simulation
  const base = state.view === 'comparison' ? simulation?.base : analysis.value?.metrics
  if (!base) return
  const kind = campus.value.types.find(
    (t) => t.id === (state.view === 'comparison' ? simulation?.type : activeType.value),
  )
  exportReport(campus.value, {
    ...Circle.params(state),
    personalScore: state.view === 'personal' ? analysis.value.personalScore : null,
    mode: state.mode,
    origin: state.dorm,
    type: kind || { name: state.personalized ? '个性化服务' : '全部类别' },
    base,
    weights: state.view === 'comparison' ? simulation.weights : activeWeights.value,
    simulation,
  })
  toast('分析报告已导出')
}
function syncTheme() {
  document.documentElement.dataset.theme =
    theme.value === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme.value
  localStorage.setItem('campus-theme', theme.value)
  window.dispatchEvent(new Event('campus-theme'))
}
function onHash() {
  if (campus.value) readHash()
}
function closeNavOnClick(event) {
  if (nav.value && !event.target.closest('.site-nav, #navToggle')) nav.value = false
}
function closeNavOnEscape(event) {
  if (event.key === 'Escape') nav.value = false
}
function navigateSkip(event) {
  event.preventDefault()
  nextTick(() => document.getElementById(skipId.value)?.focus())
}
watch(theme, syncTheme)
watch(
  () => state.view,
  (view) => {
    document.body.dataset.view = view
  },
  { immediate: true },
)
onMounted(() => {
  syncTheme()
  systemTheme.addEventListener('change', syncTheme)
  window.addEventListener('hashchange', onHash)
  document.addEventListener('click', closeNavOnClick)
  document.addEventListener('keydown', closeNavOnEscape)
  load()
})
onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  analysisRequest?.abort()
  simulationRequest?.abort()
  systemTheme.removeEventListener('change', syncTheme)
  window.removeEventListener('hashchange', onHash)
  document.removeEventListener('click', closeNavOnClick)
  document.removeEventListener('keydown', closeNavOnEscape)
})
</script>

<template>
  <a class="skip-link" :href="'#' + skipId" @click="navigateSkip">跳到分析工作台</a>
  <header class="site-header">
    <a
      class="brand"
      href="#overview"
      aria-label="福州大学生活圈首页"
      @click.prevent="go('overview')"
    >
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M35.5 18a16 16 0 1 1-6.2-10.7" stroke="#284e81" stroke-width="3.8" stroke-linecap="round" />
        <path d="M20 8v4M8 20h4M20 28v4" stroke="#284e81" stroke-width="2.2" />
        <path d="m14 25 4-9 18-12-13 18Z" fill="#284e81" />
        <circle cx="34" cy="27" r="2.65" fill="#d7874e" />
      </svg>
      福大生活圈
    </a>
    <span class="brand-sub">旗山校区</span>
    <nav id="navigation" class="site-nav" :class="{ open: nav }" aria-label="主导航">
      <button
        v-for="(label, key) in views"
        :key="key"
        class="nav"
        :data-view="key"
        :class="{ active: state.view === key }"
        :aria-current="state.view === key ? 'page' : undefined"
        @click="go(key)"
      >
        {{ label }}
      </button>
    </nav>
    <div class="header-actions">
      <button id="methodNav" class="nav" aria-label="数据与方法" @click="method.open()">
        <UiIcon name="book" /><span>数据与方法</span>
      </button>
      <label class="theme-label" title="外观"
        ><UiIcon name="moon" :size="21" />
        <select id="theme" v-model="theme" aria-label="外观">
          <option value="system">跟随系统</option>
          <option value="light">浅色</option>
          <option value="dark">深色</option>
        </select>
      </label>
      <button
        id="navToggle"
        aria-label="切换导航"
        :aria-expanded="nav"
        aria-controls="navigation"
        @click="nav = !nav"
        @keydown.esc="nav = false"
      >
        <UiIcon name="menu" />
      </button>
    </div>
  </header>
  <main v-if="!campus" class="app-status" role="status">
    <h1>福州大学旗山校区 · 15分钟生活圈</h1>
    <p v-if="loadError">校园数据加载失败。{{ loadError }}</p>
    <p v-else>正在加载校园地图和路网数据…</p>
    <button v-if="loadError" class="button primary" @click="load">重试</button>
  </main>
  <template v-else>
    <MeetingView v-if="state.view === 'meeting'" :campus="campus" :hash="hash" :draft="meetingDraft" @save-draft="meetingDraft = $event" @message="toast" />
    <main v-else id="mainContent">
      <ComparisonView
        v-if="state.view === 'comparison'"
        :simulation="state.simulation"
        :plan="state.plan"
        :types="campus.types"
        @start="go('simulation')"
        @show-plan="showPlan"
        @download="download"
      />
      <AtlasWorkbench
        v-else
        :campus="campus"
        :state="state"
        :analysis="analysis"
        :weights="activeWeights"
        :active-type="activeType"
        :waiting="waiting"
        :error="analysisError"
        :running="running"
        @navigate="go"
        @parameters="changeParameters"
        @mode="changeMode"
        @category="changeType"
        @origin="chooseOrigin"
        @preferences="applyWeights"
        @simulate="simulate"
        @reset="reset"
        @download="download"
        @retry="analyze"
        @layer="state.layer = $event"
      />
    </main>
  </template>
  <MethodDialog ref="method" />
  <div class="toast" :class="{ show: toastText }" role="status">{{ toastText }}</div>
</template>

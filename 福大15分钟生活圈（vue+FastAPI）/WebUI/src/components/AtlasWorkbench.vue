<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import AtlasMapPanel from './AtlasMapPanel.vue'
import UiIcon from './UiIcon.vue'
import { fixed, normalize } from '../lib/format'
import { buildingCatalog } from '../lib/building-catalog'

const props = defineProps({
  campus: { type: Object, required: true },
  state: { type: Object, required: true },
  analysis: { type: Object, default: null },
  weights: { type: Object, required: true },
  activeType: { type: String, default: null },
  waiting: Boolean,
  error: { type: String, default: '' },
  running: Boolean,
})
const emit = defineEmits([
  'navigate',
  'mode',
  'category',
  'origin',
  'preferences',
  'simulate',
  'reset',
  'download',
  'retry',
  'layer',
])
const titles = { overview: '生活圈总览', personal: '我的生活圈', simulation: '智能选址' }
const personal = computed(() => props.state.view === 'personal')
const custom = computed(() => personal.value && props.state.personalized)
const origin = computed(() => props.campus.dorms[props.state.dorm])
const metrics = computed(() => props.analysis?.metrics)
const title = computed(
  () =>
    props.campus.types.find((t) => t.id === props.activeType)?.name ||
    (custom.value ? '个性化服务' : '全部类别'),
)
const requested = computed(() => props.campus.types.filter((t) => props.weights[t.id] > 0))
const missing = computed(() =>
  requested.value
    .filter((t) => {
      const time = props.analysis?.nearest[t.id]
      return time === null || time > 15
    })
    .map((t) => t.name),
)
const draft = ref({ ...props.state.weights })
const draftFractions = computed(() => normalize(draft.value))
const allPlaces = ref(false)
const searchOpen = ref(false)
const search = ref('')
const searchInput = ref(null)
const count = ref(3)
const objective = ref('coverage')
const sheet = ref(false)
const map = ref(null)
const preferences = ref(null)
const details = ref(null)
const share = ref(null)
const shareInput = ref(null)
const shareUrl = ref('')
const shareNotice = ref('')
let pointerStart

const entries = [
  ...buildingCatalog.buildings
    .filter((b) => b.originId !== null)
    .map((b) => ({ id: b.originId, name: b.name, group: b.schematicGroup })),
  ...props.campus.dorms.filter((d) => d.kind === 'gate').map((d) => ({ ...d, group: '校门' })),
]
const matching = computed(() =>
  entries.filter((d) => (d.name + d.group).includes(search.value.trim())),
)
const originGroups = computed(() =>
  Object.groupBy(
    entries.filter((d) => d.id === props.state.dorm || matching.value.includes(d)),
    (d) => d.group,
  ),
)
const areas = computed(() =>
  Object.entries(Object.groupBy(props.campus.dorms, (d) => d.group)).map(([group, origins]) => ({
    name: group.split(' · ').at(-1),
    count: origins.length,
    covered: origins.filter(
      (d) => metrics.value?.times[d.id] !== null && metrics.value?.times[d.id] <= 15,
    ).length,
  })),
)

const nearby = computed(() => {
  const ds = props.analysis?.distances
  if (!personal.value || !ds) return []
  const speed = props.campus.speeds[props.state.mode]
  return props.campus.facilities
    .filter((f) => ds[f.node] <= 15 * speed)
    .map((f) => ({ ...f, distance: ds[f.node], time: ds[f.node] / speed }))
    .sort((a, b) => a.distance - b.distance || a.id - b.id)
})
const categoryCounts = computed(() => Object.groupBy(nearby.value, (f) => f.type))
const condensed = computed(() => !props.activeType && !custom.value && !allPlaces.value)
const places = computed(() => {
  const filtered = nearby.value.filter((f) => props.weights[f.type] > 0)
  if (custom.value) filtered.sort((a, b) => props.weights[b.type] - props.weights[a.type])
  return filtered
})
const visible = computed(() =>
  condensed.value
    ? places.value.filter((f) => categoryCounts.value[f.type][0] === f)
    : places.value,
)

watch(
  () => props.state.weights,
  (weights) => {
    draft.value = { ...weights }
  },
)
watch(
  () => props.state.view,
  () => {
    sheet.value = false
    searchOpen.value = false
    search.value = ''
  },
)
function selectOrigin(id) {
  sheet.value = false
  searchOpen.value = false
  search.value = ''
  emit('origin', id)
}
function searchExact() {
  const value = search.value.trim()
  const match = props.campus.dorms.find((d) => d.name === value || String(d.number) === value)
  if (match) selectOrigin(match.id)
}
async function toggleSearch() {
  searchOpen.value = !searchOpen.value
  search.value = ''
  if (searchOpen.value) {
    await nextTick()
    searchInput.value?.focus()
  }
}
function chooseCategory(id) {
  allPlaces.value = false
  if (preferences.value) preferences.value.open = false
  emit('category', id)
}
function toggleAll() {
  if (props.activeType || custom.value) chooseCategory(custom.value ? null : props.activeType)
  else allPlaces.value = !allPlaces.value
}
function defaultDraft() {
  draft.value = Object.fromEntries(props.campus.types.map((t) => [t.id, t.weight]))
}
async function reset() {
  defaultDraft()
  allPlaces.value = false
  searchOpen.value = false
  search.value = ''
  count.value = 3
  objective.value = 'coverage'
  if (preferences.value) preferences.value.open = false
  emit('reset')
  await nextTick()
  map.value?.reset()
}
function normalizeCount() {
  count.value = Math.max(1, Math.min(3, Math.round(Number(count.value)) || 1))
}
function runSimulation() {
  normalizeCount()
  emit('simulate', count.value, objective.value)
}
function showPlace(facility) {
  sheet.value = false
  map.value.showPlace(facility)
}
function shareLife() {
  if (!personal.value) return emit('navigate', 'personal')
  const params = new URLSearchParams({ dorm: props.state.dorm, mode: props.state.mode })
  if (custom.value)
    params.set('weights', props.campus.types.map((t) => props.state.weights[t.id]).join(','))
  else if (props.activeType) params.set('type', props.activeType)
  shareUrl.value = location.href.split('#')[0] + '#personal?' + params
  shareNotice.value = '链接包含你的出发点和偏好，请仅分享给可信的人。'
  share.value.showModal()
}
async function copyShare() {
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    shareNotice.value = '链接已复制。'
  } catch {
    shareInput.value.select()
    shareNotice.value = '已选中链接，请复制。'
  }
}
</script>

<template>
  <section
    id="workbench"
    class="workspace"
    :class="{ 'sheet-open': sheet }"
    tabindex="-1"
    aria-label="地图分析工作台"
  >
    <aside class="sidebar">
      <button
        id="sheetToggle"
        :aria-label="sheet ? '收起面板' : '展开面板'"
        :aria-expanded="sheet"
        aria-controls="railBody"
        @pointerdown="pointerStart = $event.clientY"
        @click="
          sheet =
            Math.abs((pointerStart ?? $event.clientY) - $event.clientY) > 20
              ? $event.clientY < pointerStart
              : !sheet
        "
      ></button>
      <div id="railBody" class="rail-content">
        <div class="panel-head view-title">
          <h1>{{ titles[state.view] }}</h1>
          <button id="reset" class="text-button" @click="reset"><UiIcon name="reset" />重置</button>
        </div>
        <div class="controls">
          <div v-if="personal" class="origin-group">
            <div class="panel-head">
              <label for="dorm">出发点</label>
              <button class="text-button" :aria-expanded="searchOpen" @click="toggleSearch">
                {{ searchOpen ? '收起查找' : '查找楼号' }}
              </button>
            </div>
            <div v-if="searchOpen" id="searchGroup">
              <input
                ref="searchInput"
                v-model="search"
                type="search"
                placeholder="楼号或生活区，例如 53、博学苑"
                aria-label="查找楼号或生活区"
                @keydown.enter="searchExact"
              />
              <p id="originSearchHint">
                {{
                  matching.length
                    ? '匹配 ' + matching.length + ' 项'
                    : '未找到该楼号，已保留当前出发点'
                }}
              </p>
            </div>
            <div class="origin-display">
              <UiIcon name="pin" /><b>{{ origin.name }}</b
              ><small>{{ origin.group }}</small>
              <UiIcon name="chevron" />
              <select
                id="dorm"
                :value="state.dorm"
                aria-label="选择出发点"
                @change="selectOrigin(Number($event.target.value))"
              >
                <optgroup v-for="(points, group) in originGroups" :key="group" :label="group">
                  <option v-for="point in points" :key="point.id" :value="point.id">
                    {{ point.name }}
                  </option>
                </optgroup>
              </select>
            </div>
          </div>
          <div class="panel-head travel-title">
            <h2>出行方式</h2>
            <small>15 分钟内</small>
          </div>
          <div class="segmented">
            <button
              v-for="(label, mode) in { walk: '步行', bike: '骑行' }"
              :id="mode"
              :key="mode"
              :class="{ selected: state.mode === mode }"
              :aria-pressed="state.mode === mode"
              @click="emit('mode', mode)"
            >
              <UiIcon :name="mode" />{{ label }}
            </button>
          </div>
          <div class="service-group">
            <div class="panel-head">
              <h2>{{ personal ? '15 分钟内可达' : '设施覆盖率' }}</h2>
              <span v-if="personal && analysis" id="serviceNote"
                >共 {{ nearby.length }} 处设施</span
              >
            </div>
            <div class="categories">
              <button
                v-for="type in campus.types"
                :key="type.id"
                class="category"
                :data-type="type.id"
                :class="{ selected: activeType === type.id }"
                :aria-pressed="activeType === type.id"
                @click="chooseCategory(type.id)"
              >
                <span v-if="personal" class="kind" :class="type.id"
                  ><UiIcon :name="type.id" :size="21"
                /></span>
                <UiIcon v-else :name="type.id" :size="19" />{{ type.name }}
                <span v-if="!personal" class="ratio"
                  ><i :style="{ width: (analysis?.coverageByType[type.id] ?? 0) + '%' }"></i
                ></span>
                <b v-if="personal">{{ categoryCounts[type.id]?.length ?? (analysis ? 0 : '—') }}</b>
                <b v-else>{{
                  analysis ? Number(fixed(analysis.coverageByType[type.id])) + '%' : '—'
                }}</b>
              </button>
            </div>
          </div>
        </div>
        <p v-if="waiting" class="analysis-status" role="status">正在计算路网可达性…</p>
        <p v-if="error" class="analysis-status" role="alert">
          {{ error }} <button class="text-button" @click="emit('retry')">重试</button>
        </p>
        <div v-if="state.view === 'overview'" class="overview-only coverage-detail">
          <div class="panel-head">
            <h2>{{ title }}设施</h2>
            <button class="text-button" :disabled="!metrics" @click="details.showModal()">
              查看详情 ›
            </button>
          </div>
          <div class="coverage-figure">
            <strong>{{ metrics ? Number(fixed(metrics.coverage)) : '—' }}<small>%</small></strong>
            <span v-if="metrics"
              ><b>{{ metrics.covered }} / {{ campus.population }}</b> 个起点可达</span
            >
          </div>
          <div v-if="metrics" id="areaBreakdown">
            <div v-for="area in areas" :key="area.name">
              {{ area.name
              }}<span
                ><b>{{ area.covered }}</b> / {{ area.count }}</span
              >
            </div>
          </div>
        </div>
        <div v-if="personal" class="personal-only">
          <div class="panel-head">
            <h2>{{ condensed ? '各类最近设施' : title + ' · ' + places.length + ' 处' }}</h2>
            <button class="text-button" @click="toggleAll">
              {{ activeType || custom ? '显示全部类别' : allPlaces ? '只看最近' : '全部设施 ›' }}
            </button>
          </div>
          <div v-if="analysis" class="facility-list" :class="{ 'long-list': visible.length > 6 }">
            <button
              v-for="f in visible"
              :key="f.id"
              class="facility-item"
              :title="f.name"
              @click="showPlace(f)"
            >
              <span class="kind" :class="f.type"><UiIcon :name="f.type" :size="18" /></span>
              <span
                ><b>{{ f.name }}</b
                ><small
                  >{{ Math.round(f.distance) }} 米<span v-if="custom">
                    · 偏好 {{ Math.round(normalize(weights)[f.type] * 100) }}%</span
                  ></small
                ></span
              >
              <span>{{ fixed(f.time) }} 分钟</span><UiIcon name="right" :size="14" />
            </button>
            <p v-if="!visible.length">当前出发点 15 分钟内暂无此类设施。</p>
          </div>
          <p v-if="analysis && !condensed" id="facilityHint">
            {{ custom ? '按类别权重、路网用时排序。' : '按路网用时排序。' }}
          </p>
          <details ref="preferences" class="preferences">
            <summary>个性化需求偏好 <UiIcon name="chevron" /></summary>
            <div class="preferences-content">
              <div class="field-label weight-title">
                服务需求偏好<button class="text-button" @click="defaultDraft">恢复默认</button>
              </div>
              <p class="field-help">应用后按权重排列圈内服务。点击设施类别可退出个性化。</p>
              <label v-for="type in campus.types" :key="type.id" class="weight-row">
                <span>{{ type.name }}</span><input
                  v-model.number="draft[type.id]"
                  type="range"
                  min="0"
                  max="100"
                  :aria-label="type.name + '需求权重'"
                /><output>{{ Math.round((draftFractions?.[type.id] ?? 0) * 100) }}%</output>
              </label>
              <p class="field-help" role="status">
                {{ draftFractions ? '权重自动归一化，合计为100%' : '请至少设置一项非零权重' }}
              </p>
              <button
                class="button primary"
                :disabled="!draftFractions"
                @click="emit('preferences', draft)"
              >
                重新计算生活圈
              </button>
            </div>
          </details>
          <div v-if="metrics" class="personal-score">
            <span>起点服务指数</span>
            <b id="personalScore"
              >{{ Math.round(metrics.scores[state.dorm] * 100) }}<small>/100</small></b
            >
            <div id="personalComment">
              {{ missing.length ? '有待改善：' + missing.join('、') : '所选服务均在15分钟范围内' }}
            </div>
          </div>
        </div>
        <div v-if="state.view === 'simulation'" class="simulation-box">
          <div class="simulation-intro">
            <h3>新增设施选址</h3>
            <p>按 64 栋楼和 5 个校门等权评估，比较三种方案。</p>
          </div>
          <div class="simulation-fields">
            <label class="field-label" for="count">新增设施数量</label>
            <div class="count-control">
              <button
                aria-label="减少设施数量"
                :disabled="running"
                @click="count = Math.max(1, count - 1)"
              >
                −
              </button>
              <input
                id="count"
                v-model.number="count"
                type="number"
                min="1"
                max="3"
                :disabled="running"
                @change="normalizeCount"
              />
              <button
                aria-label="增加设施数量"
                :disabled="running"
                @click="count = Math.min(3, Number(count) + 1)"
              >
                ＋</button
              ><span>个</span>
            </div>
            <label class="field-label" for="objective">优先考虑</label>
            <select id="objective" v-model="objective" :disabled="running">
              <option value="coverage">覆盖更多出发点</option>
              <option value="time">缩短平均出行时间</option>
              <option value="fair">兼顾服务公平性</option>
            </select>
          </div>
          <button
            id="simulate"
            appearance="accent"
            :disabled="running"
            @click="runSimulation"
          >
            {{ running ? '正在比较候选方案…' : '运行选址模拟' }} <UiIcon name="arrow" />
          </button>
        </div>
      </div>
      <div class="rail-footer">
        <button class="primary" @click="shareLife">
          <UiIcon :name="personal ? 'share' : 'target'" :size="19" />{{
            personal ? '分享生活圈' : '查看我的生活圈'
          }}
        </button>
      </div>
    </aside>
    <AtlasMapPanel
      ref="map"
      :campus="campus"
      :state="state"
      :analysis="analysis"
      :weights="weights"
      @origin="selectOrigin"
      @layer="emit('layer', $event)"
      @download="emit('download')"
    />
  </section>

  <dialog ref="details" id="metricsDialog">
    <div class="dialog-head">
      <h2>出发点分析</h2>
      <button @click="details.close()">关闭</button>
    </div>
    <div v-if="metrics" class="metrics" aria-live="polite">
      <div class="metric">
        <span>出发点覆盖率 <UiIcon name="target" /></span>
        <div>
          <b>{{ fixed(metrics.coverage) }}</b
          ><small>%</small><em>{{ title }}设施</em>
        </div>
        <div class="metric-track"><i :style="{ width: metrics.coverage + '%' }"></i></div>
        <p>15 分钟内到达至少一处该类设施即算覆盖。</p>
      </div>
      <div class="metric">
        <span>已覆盖出发点 <UiIcon name="people" /></span>
        <div>
          <b>{{ metrics.covered }}</b
          ><small>个</small>
        </div>
        <p>
          共 {{ campus.population }} 个出发点 · {{ campus.population - metrics.covered }} 个未覆盖
        </p>
      </div>
      <div class="metric">
        <span>平均到达时间 <UiIcon name="clock" /></span>
        <div>
          <b>{{ fixed(metrics.avg) }}</b
          ><small>分钟</small>
        </div>
        <p>
          {{
            metrics.avg === null
              ? '存在路网不连通，无法计算完整平均值。'
              : '全部出发点到最近同类设施的平均路网用时，包含超过 15 分钟的点。'
          }}
        </p>
      </div>
      <div class="metric">
        <span>出发点均衡度 <UiIcon name="balance" /></span>
        <div>
          <b>{{ fixed(metrics.fairness) }}</b
          ><small>/ 100</small>
        </div>
        <p>越高表示各出发点的服务便利程度越接近。</p>
      </div>
    </div>
    <button class="primary" :disabled="!analysis" @click="emit('download')">导出分析报告</button>
  </dialog>
  <dialog ref="share" id="shareDialog">
    <div class="dialog-head">
      <h2>分享生活圈</h2>
      <button @click="share.close()">关闭</button>
    </div>
    <p>{{ origin.name }} · {{ state.mode === 'bike' ? '骑行' : '步行' }} 15 分钟 · {{ title }}</p>
    <input id="personalURL" ref="shareInput" :value="shareUrl" readonly aria-label="生活圈链接" />
    <p role="status">{{ shareNotice }}</p>
    <button class="primary" @click="copyShare">复制链接</button>
  </dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { fixed, fmt, objectiveNames } from '../lib/format'
import ProcessTable from './ProcessTable.vue'

const props = defineProps({
  simulation: { type: Object, required: true },
  initialGoal: { type: String, required: true },
  category: { type: String, required: true },
})
const rules = {
  coverage: ['覆盖出发点最多', '不连通出发点最少', '原未覆盖点总时间最短', '全部可达点总时间最短'],
  time: ['不连通出发点最少', '全部可达点总时间最短', '覆盖出发点最多'],
  fair: [
    '不连通出发点最少',
    '最远可达点时间最短',
    '均衡度最高',
    '覆盖出发点最多',
    '全部可达点总时间最短',
  ],
}
const dialog = ref(null)
const stage = ref(0)
const goal = ref('coverage')
const round = ref(1)
const playing = ref(false)
let timer
const names = (points) => points.map((p) => p.name).join('、')
const rounds = computed(() => props.simulation.trace.rounds)
const candidates = computed(() => props.simulation.trace.candidates)
const eligible = computed(() => candidates.value.filter((c) => c.eligible).length)
const current = computed(() => rounds.value[round.value - 1])
const totalOrigins = computed(() => props.simulation.base.times.length)
const winner = computed(() => props.simulation.plans[goal.value])

// 服务端提供原始目标值和每轮是否刷新最优记录，回放使用同一精度。
function compare(a, b) {
  return a.objectives[goal.value].reduce((comparison, value, i) => {
    if (comparison) return comparison
    const diff = (value ?? -Infinity) - (b.objectives[goal.value][i] ?? -Infinity)
    return Math.abs(diff) > 1e-9 ? Math.sign(diff) : 0
  }, 0)
}
const ranked = computed(() => [...rounds.value].sort(compare))
const best = computed(
  () =>
    rounds.value.slice(0, round.value).findLast((r) => r.improved.includes(goal.value)) ||
    rounds.value[0],
)
const tied = computed(() => ranked.value.filter((r) => compare(r, ranked.value[0]) === 0).length)
const reason = computed(() => {
  const [first, second] = ranked.value
  if (!second) return '仅有一个可行组合。'
  const index = first.objectives[goal.value].findIndex(
    (v, i) => Math.abs(v - second.objectives[goal.value][i]) > 1e-9,
  )
  if (index < 0) return '排名前两组在全部比较指标上并列，保留先枚举的组合。'
  return '与下一名比较，第 ' + (index + 1) + ' 项“' + rules[goal.value][index] + '”决定胜出。'
})
const plot = computed(() => {
  const rows = rounds.value.filter((r) => Number.isFinite(r.metrics.avg))
  if (!rows.length) return null
  const xs = rows.map((r) => r.metrics.avg)
  const ys = rows.map((r) => r.metrics.covered)
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs)
  const ymin = Math.max(0, Math.min(...ys) - 1),
    ymax = Math.min(totalOrigins.value, Math.max(...ys) + 1)
  return {
    xmin,
    xmax,
    ymin,
    ymax,
    rows: rows.map((r) => ({
      ...r,
      x: 55 + ((r.metrics.avg - xmin) / (xmax - xmin || 1)) * 640,
      y: 175 - ((r.metrics.covered - ymin) / (ymax - ymin || 1)) * 145,
    })),
  }
})
function stop() {
  clearInterval(timer)
  playing.value = false
}
function step() {
  round.value = Math.min(props.simulation.combinations, round.value + 1)
  if (round.value === props.simulation.combinations) stop()
}
function singleStep() {
  stop()
  step()
}
function play() {
  if (playing.value) return stop()
  if (round.value === props.simulation.combinations) round.value = 1
  playing.value = true
  timer = setInterval(step, 450)
}
watch([goal, stage], stop)
onBeforeUnmount(stop)
defineExpose({
  open() {
    stage.value = 0
    goal.value = props.initialGoal
    round.value = 1
    dialog.value.showModal()
  },
})
</script>

<template>
  <dialog id="processDialog" ref="dialog" aria-labelledby="processTitle" @close="stop">
    <header class="process-head">
      <div>
        <h2 id="processTitle">选址算法过程</h2>
        <p>
          {{ category }} · {{ simulation.mode === 'bike' ? '骑行' : '步行' }} · 新增
          {{ simulation.count }} 个 · {{ totalOrigins }} 个出发点等权
        </p>
      </div>
      <button class="map-button" @click="dialog.close()">关闭 ×</button>
    </header>
    <nav class="process-steps" aria-label="算法阶段">
      <button
        v-for="(label, i) in ['候选点评估', '组合比较', '胜出依据']"
        :key="label"
        :aria-current="stage === i ? 'step' : 'false'"
        @click="stage = i"
      >
        {{ i + 1 }} {{ label }}
      </button>
    </nav>
    <div v-if="stage > 0" class="process-goal">
      <label for="processGoal">比较目标</label>
      <select id="processGoal" v-model="goal">
        <option v-for="(label, key) in objectiveNames" :key="key" :value="key">{{ label }}</option>
      </select>
    </div>
    <div id="processBody">
      <template v-if="stage === 0">
        <div class="process-flow">
          <div>
            <b>{{ candidates.length }}</b
            ><span>原始候选点</span>
          </div>
          <span>→</span>
          <div>
            <b>{{ eligible }}</b
            ><span>通过可行性筛选</span>
          </div>
          <span>→</span>
          <div>
            <b>{{ fmt(simulation.combinations) }}</b
            ><span>枚举 {{ simulation.count }} 点组合</span>
          </div>
        </div>
        <p>逐点查看单独新增的结果。组合覆盖按最近同类设施用时重新计算。</p>
        <div class="candidate-grid">
          <article v-for="candidate in candidates" :key="candidate.point.id" class="candidate-row">
            <div>
              <strong>{{ candidate.point.name }}</strong
              ><span>{{ candidate.reason }}</span>
            </div>
            <template v-if="candidate.metrics">
              <div class="candidate-bar" aria-hidden="true">
                <i :style="{ width: simulation.base.coverage + '%' }"></i>
                <em
                  :style="{ width: candidate.metrics.coverage - simulation.base.coverage + '%' }"
                ></em>
              </div>
              <p>
                覆盖 {{ candidate.metrics.covered }}/{{ totalOrigins }} · 新增
                {{ candidate.metrics.covered - simulation.base.covered }} 个<br />
                平均 {{ fixed(candidate.metrics.avg) }} 分钟
              </p>
            </template>
          </article>
        </div>
      </template>
      <template v-else>
        <ol class="process-rules">
          <li v-for="rule in rules[goal]" :key="rule">{{ rule }}</li>
        </ol>
        <p class="process-note">按顺序逐项比较。全部相同时保留先枚举的组合。</p>
        <template v-if="stage === 1">
          <div class="process-replay">
            <button class="map-button" @click="play">{{ playing ? '暂停' : '播放回放' }}</button>
            <button
              class="map-button"
              :disabled="round === simulation.combinations"
              @click="singleStep"
            >
              下一组
            </button>
            <label for="processRound"
              >枚举进度 <output>{{ round }} / {{ simulation.combinations }}</output></label
            >
            <input
              id="processRound"
              v-model.number="round"
              type="range"
              min="1"
              :max="simulation.combinations"
              @input="stop"
            />
          </div>
          <p class="process-verdict">
            第 {{ round }} 组 ·
            {{ current.improved.includes(goal) ? '成为当前最优' : '未替换当前最优' }}
          </p>
          <ProcessTable
            :rows="[
              { label: '当前组合：' + names(current.points), metrics: current.metrics },
              {
                label: '当前最优（第 ' + best.number + ' 组）：' + names(best.points),
                metrics: best.metrics,
              },
            ]"
          />
          <h3>全部组合分布</h3>
          <p v-if="!plot">组合存在不连通点，无法绘制平均时间分布。</p>
          <div v-else id="processScatter">
            <p class="process-note">横轴为平均到达时间，纵轴为覆盖出发点数。</p>
            <svg viewBox="0 0 740 215" role="img" aria-label="各组合平均时间与覆盖点数分布">
              <path d="M55 20V175H695" fill="none" stroke="currentColor" />
              <text x="3" y="25">{{ plot.ymax }} 点</text>
              <text x="3" y="175">{{ plot.ymin }} 点</text>
              <text x="55" y="200">{{ fixed(plot.xmin) }} 分</text>
              <text x="650" y="200">{{ fixed(plot.xmax) }} 分</text>
              <circle
                v-for="r in plot.rows"
                :key="r.number"
                :cx="r.x"
                :cy="r.y"
                :r="r.number === round ? 6 : 3"
                :fill="r.number === round ? '#bd8b65' : r.number <= round ? '#719887' : '#dce3df'"
                :stroke="r.number === best.number ? '#236549' : undefined"
              >
                <title>{{ names(r.points) }}</title>
              </circle>
            </svg>
          </div>
          <details>
            <summary>查看该目标排名前 20 的组合</summary>
            <ProcessTable
              :rows="
                ranked
                  .slice(0, 20)
                  .map((r, i) => ({
                    label: i + 1 + '. ' + names(r.points) + '（第 ' + r.number + ' 组）',
                    metrics: r.metrics,
                  }))
              "
            />
          </details>
        </template>
        <template v-else>
          <div class="process-winner">
            <span>{{ objectiveNames[goal] }} · 最终结论</span>
            <h3>{{ winner.noNeed ? '无需新增设施' : names(winner.points) }}</h3>
            <p>{{ winner.noNeed ? '现状已覆盖全部 ' + totalOrigins + ' 个出发点。' : reason }}</p>
            <p>共比较 {{ fmt(simulation.combinations) }} 组，{{ tied }} 组与最优组并列。</p>
          </div>
          <ProcessTable
            :rows="[
              { label: '现状基线', metrics: simulation.base },
              { label: '最终方案', metrics: winner.metrics },
            ]"
          />
          <h3>组合胜出过程</h3>
          <p>{{ reason }}</p>
          <ProcessTable
            :rows="
              ranked
                .slice(0, 2)
                .map((r, i) => ({
                  label: (i ? '下一名：' : '最优组合：') + names(r.points),
                  metrics: r.metrics,
                }))
            "
          />
        </template>
      </template>
    </div>
  </dialog>
</template>

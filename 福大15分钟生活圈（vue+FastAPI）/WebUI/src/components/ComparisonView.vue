<script setup>
import { computed, ref } from 'vue'
import ProcessDialog from './ProcessDialog.vue'
import UiIcon from './UiIcon.vue'
import { scopeText } from '../lib/circle'
import { fixed, fmt, objectiveNames } from '../lib/format'
const props = defineProps({
  simulation: { type: Object, default: null },
  plan: { type: String, required: true },
  types: { type: Array, required: true },
})
const emit = defineEmits(['start', 'show-plan', 'download'])
const processDialog = ref(null)
const columns = [
  '方案',
  '覆盖率',
  '覆盖出发点',
  '平均时间',
  '最远时间',
  '公平性',
  '推荐位置',
  '地图',
]
const rows = computed(() =>
  props.simulation
    ? [
        ['baseline', { metrics: props.simulation.base, points: [] }],
        ...Object.entries(props.simulation.plans),
      ]
    : [],
)
const name = computed(() => props.types.find((t) => t.id === props.simulation?.type)?.name)
</script>

<template>
  <section id="comparisonSection" class="comparison" tabindex="-1">
    <div class="section-title">
      <div>
        <h1>方案对比</h1>
        <p>{{ simulation ? scopeText(simulation) + ' · ' + simulation.base.times.length + ' 个等权起点' : '在相同参数下，比较现状与三种选址方案。' }}</p>
      </div>
      <span id="comparisonState">{{
        simulation
          ? name + ' · 新增' + simulation.count + '个 · ' + fmt(simulation.combinations) + '种组合'
          : '运行模拟后查看完整对比'
      }}</span>
      <button
        v-if="simulation"
        id="processEntry"
        class="button secondary"
        @click="processDialog.open()"
      >
        查看选址过程
      </button>
    </div>
    <div v-if="!simulation" class="empty-state">
      <span class="empty-symbol"><UiIcon name="pin" /></span>
      <div>
        <h3>还没有模拟方案</h3>
        <p>选择设施类别和新增数量，即可同时比较覆盖、时间与公平性。</p>
      </div>
      <button class="button secondary" @click="emit('start')">开始模拟 →</button>
    </div>
    <template v-else>
      <div class="table-scroll">
        <table class="comparison-table">
          <thead>
            <tr>
              <th v-for="column in columns" :key="column" scope="col">{{ column }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="[key, row] in rows" :key="key" :class="{ selected: key === plan }">
              <th scope="row">{{ objectiveNames[key] || '现状基线' }}</th>
              <td data-label="覆盖率">{{ fixed(row.metrics.coverage) }}%</td>
              <td data-label="覆盖出发点">{{ row.metrics.covered }} 个
                <small class="gain" v-if="key !== 'baseline'">新增覆盖 {{ row.newCovered }} 个</small></td>
              <td data-label="平均时间">{{ fixed(row.metrics.avg) }} 分钟</td>
              <td data-label="最远时间">{{ fixed(row.metrics.maxTime) }} 分钟</td>
              <td data-label="公平性">{{ fixed(row.metrics.fairness) }}</td>
              <td data-label="推荐位置">
                {{ row.message || row.points.map((p) => p.name).join('、') || '—' }}
              </td>
              <td data-label="地图">
                <span v-if="key === 'baseline'">对照</span>
                <span v-else-if="row.noNeed">无需新增</span>
                <button v-else class="text-button" @click="emit('show-plan', key)">
                  {{ key === plan ? '已选中 · 查看' : '查看位置' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <button id="saveReport" class="text-button" @click="emit('download')">
        <UiIcon name="download" />导出报告
      </button>
      <ProcessDialog
        ref="processDialog"
        :simulation="simulation"
        :initial-goal="plan"
        :category="name"
      />
    </template>
  </section>
</template>

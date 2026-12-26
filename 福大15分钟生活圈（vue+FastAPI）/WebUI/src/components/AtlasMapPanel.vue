<script setup>
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { createAtlasLayer } from '../lib/atlas-layer'
import UiIcon from './UiIcon.vue'

const props = defineProps({
  campus: { type: Object, required: true },
  state: { type: Object, required: true },
  analysis: { type: Object, default: null },
  weights: { type: Object, required: true },
})
const emit = defineEmits(['origin', 'layer', 'download'])
const container = ref(null)
const tools = ref(false)
const expanded = ref(false)
// 缩放与平移属于地图局部状态。页面分析参数通过只读属性传入。
const viewport = reactive({ zoom: 2.8, panX: 0, panY: 0 })
const mapState = new Proxy(viewport, {
  get(target, key) {
    return Object.hasOwn(target, key) ? target[key] : props.state[key]
  },
})
let map
onMounted(() => {
  map = createAtlasLayer(container.value, props.campus, {
    state: mapState,
    getAnalysis: () => props.analysis,
    getWeights: () => props.weights,
    selectDorm: (id) => emit('origin', id),
  })
  map.focusDefault()
  map.drawMap()
  window.addEventListener('keydown', closeTools)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', closeTools)
  map?.destroy()
})
watch(
  () => [props.state.view, props.state.dorm, props.state.mode, props.state.minutes],
  () => {
    tools.value = false
    map?.hidePopup()
    map?.focusDefault(false)
  },
  { flush: 'post' },
)
watch(
  () => [
    props.analysis,
    props.state.view,
    props.state.layer,
    props.state.plan,
    props.state.simulation,
    props.weights,
  ],
  () => map?.drawMap(),
  { flush: 'post' },
)
function closeTools(event) {
  if (event.key === 'Escape') {
    tools.value = false
    toggleExpand(false)
  }
}
async function toggleExpand(open) {
  expanded.value = open
  await nextTick()
  map?.applyViewport()
}
defineExpose({
  showPlace: (facility) => map?.showPlace(facility),
  reset: () => map?.focusDefault(),
})
</script>

<template>
  <div ref="container" class="map-column" :class="{ 'expanded-map': expanded }">
    <div class="map-canvas" id="mapCanvas">
      <canvas id="planMap" aria-hidden="true"></canvas>
      <svg
        id="map"
        viewBox="0 0 1000 740"
        role="group"
        aria-label="旗山校区路网、楼栋与设施地图"
      ></svg>
      <button id="leaveMap" :hidden="!expanded" @click="toggleExpand(false)">退出大图</button>
      <div class="map-switch" id="mapSwitch">
        <button id="layers" :aria-pressed="state.layer" @click="emit('layer', true)">
          {{ state.view === 'personal' ? '可达范围' : '覆盖情况' }}
        </button>
        <button id="facilitiesMode" :aria-pressed="!state.layer" @click="emit('layer', false)">
          设施分布
        </button>
      </div>
      <div class="map-tools">
        <button
          class="north"
          id="campusView"
          title="查看全校"
          aria-label="全校"
          @click="map.focusCampus()"
        >
          <UiIcon name="compass" />N
        </button>
        <div class="zoom-pair">
          <button id="zoomIn" aria-label="放大地图" @click="map.zoomIn()">
            <UiIcon name="plus" />
          </button>
          <button id="zoomOut" aria-label="缩小地图" @click="map.zoomOut()">
            <UiIcon name="minus" />
          </button>
          <button id="locate" title="还原地图" aria-label="还原地图" @click="map.focusDefault()">
            <UiIcon name="target" />
          </button>
        </div>
        <button
          id="toolToggle"
          title="地图范围与工具"
          aria-label="地图范围与工具"
          :aria-expanded="tools"
          @click="tools = !tools"
        >
          <UiIcon name="layers" />
        </button>
      </div>
      <div class="map-actions" :hidden="!tools" @click="tools = false">
        <button @click="map.focusResidential()">生活区</button
        ><button @click="map.focusTeaching()">教学区</button>
        <button @click="map.focusSurroundings()">校外周边</button>
        <button :aria-pressed="expanded" @click="toggleExpand(!expanded)">
          {{ expanded ? '退出大图' : '展开地图' }}
        </button>
        <button :disabled="!analysis" @click="emit('download')">导出报告</button>
      </div>
      <div id="routeInfo" role="region" aria-live="polite" aria-label="个人路线" hidden></div>
      <div id="mapPlanBanner" hidden></div>
      <div id="mapPopup" class="map-popup" role="status" hidden @click="map.hidePopup()"></div>
      <div class="map-scale"></div>
      <div class="map-legend"></div>
      <div class="attribution">© OpenStreetMap 贡献者　·　2023 / 2024 校园规划图参考</div>
    </div>
  </div>
</template>

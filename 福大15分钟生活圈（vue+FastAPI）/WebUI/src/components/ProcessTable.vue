<script setup>
defineProps({ rows: { type: Array, required: true } })
const display = (n) => (Number.isFinite(n) ? n.toFixed(2) : '—')
</script>
<template>
  <div class="process-table-wrap">
    <table class="process-table">
      <thead>
        <tr>
          <th>组合 / 候选点</th>
          <th>覆盖点</th>
          <th>平均时间</th>
          <th>最远时间</th>
          <th>均衡度</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.label">
          <th scope="row">{{ row.label }}</th>
          <td>{{ row.metrics.covered }}</td>
          <td>{{ display(row.metrics.avg) }} 分</td>
          <td>{{ display(row.metrics.maxTime) }} 分</td>
          <td>{{ display(row.metrics.fairness) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

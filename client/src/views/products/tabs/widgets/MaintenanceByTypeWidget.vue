<script setup>
import { computed } from "vue";
import { Bar } from "vue-chartjs";
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip } from "chart.js";
import { CHART_COLORS } from "./customChart.js";

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip);

const props = defineProps({ productDetails: Object });

const records = computed(() =>
  props.productDetails?.dpp?.["instructions-maintenance"]?.maintenance_records ?? []
);

const counts = computed(() => {
  const map = {};
  records.value.forEach((r) => {
    const t = r.action_type || "Unknown";
    map[t] = (map[t] || 0) + 1;
  });
  return map;
});

const chartData = computed(() => {
  const labels = Object.keys(counts.value);
  return {
    labels,
    datasets: [{
      data: labels.map((l) => counts.value[l]),
      backgroundColor: CHART_COLORS[0],
      borderRadius: 4,
      borderWidth: 0
    }]
  };
});

const options = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    y: { beginAtZero: true, ticks: { precision: 0, font: { size: 11 } }, grid: { color: "#ECEFF4" } },
    x: { grid: { display: false }, ticks: { font: { size: 11 } } }
  },
  plugins: { legend: { display: false } }
};
</script>

<template>
  <div class="w-full h-full flex flex-col">
    <h3 class="text-xs font-semibold text-body mb-2">Maintenance by Type</h3>
    <div v-if="records.length === 0" class="flex-1 flex items-center justify-center text-xs text-gray-400">No maintenance records</div>
    <div v-else class="flex-1 min-h-0">
      <Bar :data="chartData" :options="options" />
    </div>
  </div>
</template>

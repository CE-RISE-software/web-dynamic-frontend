<script setup>
import { computed } from "vue";
import { Bar } from "vue-chartjs";
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from "chart.js";
import { CHART_COLORS } from "./customChart.js";

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const props = defineProps({ productDetails: Object });

const dfc = computed(() => props.productDetails?.dpp?.circularity?.design_for_circularity ?? {});

const metrics = computed(() => [
  { label: "Recyclability %",     value: parseFloat(dfc.value.recyclability_score)         || 0, max: 100 },
  { label: "Repairability (×10)", value: (parseFloat(dfc.value.repairability_index) || 0) * 10, max: 100 },
  { label: "Reused Comp. %",      value: parseFloat(dfc.value.reused_components_percentage) || 0, max: 100 }
]);

const hasData = computed(() => metrics.value.some((m) => m.value > 0));

const chartData = computed(() => ({
  labels: metrics.value.map((m) => m.label),
  datasets: [{
    data: metrics.value.map((m) => m.value),
    backgroundColor: CHART_COLORS[0],
    borderRadius: 4,
    borderWidth: 0
  }]
}));

const options = {
  responsive: true,
  maintainAspectRatio: false,
  indexAxis: "y",
  scales: {
    x: { min: 0, max: 100, grid: { color: "#ECEFF4" }, ticks: { font: { size: 11 } } },
    y: { grid: { display: false }, ticks: { font: { size: 11 } } }
  },
  plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => ` ${ctx.parsed.x.toFixed(1)}` } } }
};
</script>

<template>
  <div class="w-full h-full flex flex-col">
    <h3 class="text-xs font-semibold text-body mb-2">Circularity Health</h3>
    <div v-if="!hasData" class="flex-1 flex items-center justify-center text-xs text-gray-400">No circularity data</div>
    <div v-else class="flex-1 min-h-0">
      <Bar :data="chartData" :options="options" />
    </div>
  </div>
</template>

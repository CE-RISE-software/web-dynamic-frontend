<script setup>
import { computed } from "vue";
import { Bar } from "vue-chartjs";
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip } from "chart.js";
import { STATUS_COLORS as S } from "./customChart.js";

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip);

/**
 * RE-indicator scores for this product.
 *
 * Which indicators appear is decided by the product group, so the chart is sized to whatever
 * applies — a Laptop shows five bars, a Battery one. Scores are stored 0–1 and shown 0–10, the
 * same as the R-Strategy Indicators tab and the grid.
 */
const props = defineProps({ productDetails: Object });

// Same colours as the status chips elsewhere, so a bar reads the same as its badge.
const STATUS_COLOR = {
  Ready: S.success,
  "In Progress": S.pending,
  "No Data": S.none
};

const calculators = computed(() => props.productDetails?.re_calculators ?? []);
const assessed = computed(() => calculators.value.filter((c) => c.score !== null));

const chartData = computed(() => ({
  labels: calculators.value.map((c) => c.label),
  datasets: [
    {
      // An unscored indicator still gets a bar of zero, so the reader sees it exists and is
      // simply not assessed yet rather than missing from the chart entirely.
      data: calculators.value.map((c) => (c.score === null ? 0 : Math.round(c.score * 10))),
      backgroundColor: calculators.value.map((c) => STATUS_COLOR[c.data_inputs_status] ?? S.none),
      borderRadius: 3,
      barThickness: 16
    }
  ]
}));

const chartOptions = {
  indexAxis: "y",
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => `${ctx.raw} / 10`
      }
    }
  },
  scales: {
    x: { min: 0, max: 10, ticks: { stepSize: 2, font: { size: 10 } }, grid: { color: "#ECEFF4" } },
    y: { ticks: { font: { size: 11 } }, grid: { display: false } }
  }
};

const average = computed(() =>
  assessed.value.length
    ? Math.round((assessed.value.reduce((s, c) => s + c.score, 0) / assessed.value.length) * 10)
    : null
);
</script>

<template>
  <div class="h-full flex flex-col">
    <div class="flex items-baseline justify-between mb-1">
      <h3 class="text-sm font-medium text-ink">R-Strategy Indicators</h3>
      <span v-if="average !== null" class="text-xs text-gray-500">
        average <b class="text-ink">{{ average }}</b> / 10
      </span>
    </div>

    <div v-if="!calculators.length" class="flex-1 flex items-center justify-center text-xs text-gray-400">
      No R-strategy indicators apply to this product group.
    </div>

    <template v-else>
      <div class="flex-1 min-h-[140px]">
        <Bar :data="chartData" :options="chartOptions" />
      </div>
      <div class="text-[10px] text-gray-400 mt-1">
        {{ assessed.length }} of {{ calculators.length }} assessed
        <template v-if="assessed.length < calculators.length">— unassessed indicators show as zero</template>
      </div>
    </template>
  </div>
</template>

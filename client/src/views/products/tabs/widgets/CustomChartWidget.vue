<script setup>
import { computed } from "vue";
import { Bar, Pie, Doughnut } from "vue-chartjs";
import { Chart as ChartJS, ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from "chart.js";
import { buildChartData, describeChart, foldToSlots, CHART_COLORS } from "./customChart.js";

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

/** Renders a chart the user configured. The config travels with the dashboard card. */
const props = defineProps({
  config: { type: Object, required: true },
  productDetails: Object,
  schemaMap: { type: Object, default: () => ({}) }
});

const data = computed(() => buildChartData(props.config, props.productDetails?.dpp ?? {}, props.schemaMap));
const subtitle = computed(() => describeChart(props.config, props.schemaMap));

const chartComponent = computed(() => ({ bar: Bar, pie: Pie, doughnut: Doughnut }[props.config.chartType] ?? Bar));
const isCircular = computed(() => props.config.chartType !== "bar");

// Slices take a colour each, folding past the last; bars are one series and share slot 1.
const shown = computed(() =>
  isCircular.value ? foldToSlots(data.value.labels, data.value.values) : { ...data.value, colors: CHART_COLORS[0] }
);

const chartData = computed(() => ({
  labels: shown.value.labels,
  datasets: [
    {
      data: shown.value.values,
      backgroundColor: shown.value.colors,
      borderRadius: isCircular.value ? 0 : 3,
      borderWidth: isCircular.value ? 1 : 0,
      borderColor: "#fff"
    }
  ]
}));

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: isCircular.value
      ? { position: "right", labels: { boxWidth: 10, font: { size: 10 } } }
      : { display: false },
    tooltip: {}
  },
  ...(isCircular.value
    ? {}
    : {
        scales: {
          x: { ticks: { font: { size: 10 } }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { font: { size: 10 } }, grid: { color: "#ECEFF4" } }
        }
      })
}));

const isScalar = computed(() => props.config?.mode === "scalars");

// Rows (or chosen fields) left out because there was no number to use — worth saying, or the
// chart silently shows less than it claims.
const skipped = computed(() =>
  isScalar.value || props.config.valueField
    ? Math.max(0, (data.value.rowCount ?? 0) - (data.value.usedRows ?? 0))
    : 0
);
</script>

<template>
  <div class="h-full flex flex-col">
    <div class="pr-5">
      <h3 class="text-sm font-medium text-ink">{{ config.title || "Custom chart" }}</h3>
      <div v-if="subtitle" class="text-[10px] text-gray-400">{{ subtitle }}</div>
    </div>

    <div v-if="!data.labels.length" class="flex-1 flex items-center justify-center text-xs text-gray-400 text-center px-2">
      No data for this chart on this product.
    </div>

    <template v-else>
      <div class="flex-1 min-h-[150px] mt-1">
        <component :is="chartComponent" :data="chartData" :options="chartOptions" />
      </div>
      <div v-if="skipped" class="text-[10px] text-warning mt-1">
        {{ skipped }} of {{ data.rowCount }} {{ isScalar ? "fields" : "rows" }} skipped — no value on this product
      </div>
    </template>
  </div>
</template>

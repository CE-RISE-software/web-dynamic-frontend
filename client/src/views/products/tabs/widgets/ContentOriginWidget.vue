<script setup>
import { computed } from "vue";
import { Doughnut } from "vue-chartjs";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import { CHART_COLORS, OTHER_COLOR } from "./customChart.js";

ChartJS.register(ArcElement, Tooltip, Legend);

const props = defineProps({ productDetails: Object });

const origin = computed(() => props.productDetails?.dpp?.["material-composition"]?.material_origin ?? {});

const recycled   = computed(() => parseFloat(origin.value.recycled_content_percentage)   || 0);
const renewable  = computed(() => parseFloat(origin.value.renewable_content_percentage)  || 0);
const virgin     = computed(() => Math.max(0, 100 - recycled.value - renewable.value));

const hasData = computed(() => recycled.value > 0 || renewable.value > 0);

const chartData = computed(() => ({
  labels: ["Recycled", "Renewable", "Virgin"],
  datasets: [{
    data: [recycled.value, renewable.value, virgin.value],
    backgroundColor: [CHART_COLORS[0], CHART_COLORS[1], OTHER_COLOR],
    borderWidth: 1,
    borderColor: "#fff"
  }]
}));

const options = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
    tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.parsed}%` } }
  }
};
</script>

<template>
  <div class="w-full h-full flex flex-col">
    <h3 class="text-xs font-semibold text-body mb-2">Content Origin</h3>
    <div v-if="!hasData" class="flex-1 flex items-center justify-center text-xs text-gray-400">No content data</div>
    <div v-else class="flex-1 min-h-0">
      <Doughnut :data="chartData" :options="options" />
    </div>
  </div>
</template>

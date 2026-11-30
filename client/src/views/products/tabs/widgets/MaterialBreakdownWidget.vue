<script setup>
import { computed } from "vue";
import { Pie } from "vue-chartjs";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import { foldToSlots } from "./customChart.js";

ChartJS.register(ArcElement, Tooltip, Legend);

const props = defineProps({ productDetails: Object });

const items = computed(() =>
  (props.productDetails?.dpp?.["material-composition"]?.material_identification ?? [])
    .filter((m) => m.material && m.percentage)
);

// Largest first, so a fold past the last colour sends the smallest materials to "Other".
const slices = computed(() => {
  const share = (m) => parseFloat(m.percentage) || 0;
  const sorted = [...items.value].sort((a, b) => share(b) - share(a));
  return foldToSlots(sorted.map((m) => m.material), sorted.map(share));
});

const chartData = computed(() => ({
  labels: slices.value.labels,
  datasets: [{
    data: slices.value.values,
    backgroundColor: slices.value.colors,
    borderWidth: 1,
    borderColor: "#fff"
  }]
}));

const options = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: "right", labels: { boxWidth: 12, font: { size: 11 } } },
    tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.parsed}%` } }
  }
};
</script>

<template>
  <div class="w-full h-full flex flex-col">
    <h3 class="text-xs font-semibold text-body mb-2">Material Breakdown</h3>
    <div v-if="items.length === 0" class="flex-1 flex items-center justify-center text-xs text-gray-400">No material data</div>
    <div v-else class="flex-1 min-h-0">
      <Pie :data="chartData" :options="options" />
    </div>
  </div>
</template>

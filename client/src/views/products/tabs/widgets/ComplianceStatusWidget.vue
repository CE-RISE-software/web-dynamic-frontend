<script setup>
import { computed } from "vue";
import { Doughnut } from "vue-chartjs";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import { STATUS_COLORS as S } from "./customChart.js";

ChartJS.register(ArcElement, Tooltip, Legend);

const props = defineProps({ productDetails: Object });

const standards = computed(() =>
  props.productDetails?.dpp?.compliance?.applicable_standards ?? []
);

const counts = computed(() => {
  const map = {};
  standards.value.forEach((s) => {
    const st = s.status || "Unknown";
    map[st] = (map[st] || 0) + 1;
  });
  return map;
});

// In Progress wears the same colour as In Progress everywhere else in the app.
const STATUS_COLORS = {
  "Compliant":     S.success,
  "Non-Compliant": S.danger,
  "Pending":       S.highlight,
  "In Progress":   S.pending,
  "Unknown":       S.none
};

const chartData = computed(() => {
  const labels = Object.keys(counts.value);
  return {
    labels,
    datasets: [{
      data: labels.map((l) => counts.value[l]),
      backgroundColor: labels.map((l) => STATUS_COLORS[l] ?? S.none),
      borderWidth: 1,
      borderColor: "#fff"
    }]
  };
});

const options = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
    tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.parsed}` } }
  }
};
</script>

<template>
  <div class="w-full h-full flex flex-col">
    <h3 class="text-xs font-semibold text-body mb-2">Compliance Status</h3>
    <div v-if="standards.length === 0" class="flex-1 flex items-center justify-center text-xs text-gray-400">No standards data</div>
    <div v-else class="flex-1 min-h-0">
      <Doughnut :data="chartData" :options="options" />
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import ScoreCircle from "../../../components/ScoreCircle.vue";

const props = defineProps({
  params: Object
});

const circles = computed(() => {
  const calcs = props.params.data?.re_calculators || [];
  const getCalc = (label) => calcs.find((c) => c.label === label) ?? null;
  
  // Always show all 5 RE indicators in order
  return ["Recyclability", "Repairability", "Reusability", "Refurbishability", "Remanufacturability"].map((label) => {
    const calc = getCalc(label);
    
    if (!calc) return { color: "fill-gray-200", score: null }; // Not applicable
    
    const status = calc.data_inputs_status;
    const score = calc.score !== null && calc.score !== undefined ? Math.round(calc.score * 10) : null;
    
    if (status === "No Data") return { color: "fill-danger/60", score: null };
    if (status === "In Progress") return { color: "fill-pending", score };
    if (status === "Ready") return { color: "fill-success", score };
    return { color: "fill-gray-300", score: null };
  });
});
</script>

<template>
  <div class="w-full h-full flex gap-1.5 items-center">
    <ScoreCircle 
      v-for="(circle, index) in circles" 
      :key="index" 
      :color="circle.color"
      :text="circle.score ?? ''"
    />
  </div>
</template>

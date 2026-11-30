<script setup>
import { computed } from "vue";
import CalculatorQuestionnaire from "./CalculatorQuestionnaire.vue";

const props = defineProps({
  calculators: {
    type: Array,
    default: () => []
  },
  productId: { type: String, required: true }
});

const emit = defineEmits(["refresh"]);

// The indicator whose questionnaire is open; in the URL as ?calc=, so it can be linked to.
const open = defineModel("open", { default: null });
const activeConfig = computed(() => props.calculators.find((c) => c.indicator === open.value) ?? null);

const getStatusClass = (status) => {
  const classes = {
    Ready: "bg-success text-white",
    "No Data": "bg-danger text-white",
    "In Progress": "bg-pending text-white"
  };
  return classes[status] || "bg-gray-400 text-white";
};

const getScoreColorClass = (dataInputsStatus) => {
  if (dataInputsStatus === "Ready") return "border-success border-2 text-success font-bold";
  if (dataInputsStatus === "In Progress") return "border-pending border-2 text-pending font-bold";
  return "border-danger text-danger";
};
</script>

<template>
  <div class="relative h-full w-full overflow-hidden">
    <!-- Calculator cards -->
    <div class="h-full w-full flex items-center justify-center p-[3%] overflow-auto">
      <div v-if="calculators.length === 0" class="text-gray-400 text-sm">No R-strategy indicators apply to this product category.</div>
      <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full max-w-7xl">
        <div v-for="calc in calculators" :key="calc.indicator" class="border border-gray-300 rounded-xl p-6 bg-white shadow-md flex flex-col">
          <!-- Header with title and score -->
          <div class="flex items-center justify-between mb-[8%]">
            <h3 class="text-2xl font-medium text-gray-700 flex-1 mr-4">{{ calc.label }}</h3>
            <div class="flex items-center justify-center aspect-square rounded-full border-2 font-semibold shrink-0 w-16 h-16" :class="[calc.score !== null ? 'text-xl' : 'text-base', getScoreColorClass(calc.data_inputs_status)]">
              {{ calc.score !== null ? Math.round(calc.score * 10) : "-" }}
            </div>
          </div>

          <!-- Status rows -->
          <div class="flex items-center justify-between mb-[5%]">
            <span class="text-gray-600 text-base">Data inputs</span>
            <span :class="getStatusClass(calc.data_inputs_status)" class="px-4 py-1.5 rounded text-sm font-medium whitespace-nowrap w-32 text-center">
              {{ calc.data_inputs_status }}
            </span>
          </div>
          <div class="flex items-center justify-between mb-[8%] pb-[8%] border-b border-gray-300">
            <span class="text-gray-600 text-base">Computation</span>
            <span :class="getStatusClass(calc.computation_status)" class="px-4 py-1.5 rounded text-sm font-medium whitespace-nowrap w-32 text-center">
              {{ calc.computation_status }}
            </span>
          </div>

          <!-- Action buttons -->
          <div class="flex gap-[4%] mt-auto">
            <button @click="open = calc.indicator" class="flex-1 px-4 py-2.5 bg-primary text-white rounded-lg text-base font-medium hover:bg-primary-dark transition cursor-pointer">Calculator</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Questionnaire overlay -->
    <CalculatorQuestionnaire
      v-if="activeConfig"
      :indicator="activeConfig.indicator"
      :label="activeConfig.label"
      :product-id="productId"
      :calculators="calculators"
      @close="
        open = null;
        emit('refresh');
      "
      @completed="emit('refresh')"
      @switch="open = $event"
    />
  </div>
</template>

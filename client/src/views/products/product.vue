<script setup>
import { ref, watch } from "vue";
import Popup from "../../components/Popup.vue";
import { useFetcher } from "../../composables/useFetcher.js";
import DppView from "./tabs/DppView.vue";
import ReCalculators from "./tabs/ReCalculators.vue";
import SeeCalculator from "./tabs/SeeCalculator.vue";

const props = defineProps({
  show: Boolean,
  data: {}
});

const emit = defineEmits(["on-close", "on-edit"]);

const SCHEMA_LOADED_KEY = ref(false);

const { status, get } = useFetcher();
const productDetails = ref(null);
const schemaMap = ref({});

// Both kept by products.vue in the URL, so the open tab and calculator can be linked to.
const activeTab = defineModel("tab", { default: "dpp-view" });
const activeCalc = defineModel("calc", { default: null });

const tabs = [
  { id: "dpp-view",       label: "Details" },
  { id: "re-calculators", label: "R-Strategy Indicators" },
  { id: "see-calculator", label: "Environmental Impacts" }
];

// Watches the row as well as the open flag: editing replaces the row object, and the popup has
// to reload rather than keep showing the pre-edit values.
watch(
  () => [props.show, props.data],
  async ([newVal]) => {
    if (newVal && props.data?.product_id) {
      productDetails.value = await get(`/api/products/${props.data.product_id}`);
      if (!SCHEMA_LOADED_KEY.value) {
        const models = await get("/api/dpp-schema");
        if (models) schemaMap.value = Object.fromEntries(models.map((m) => [m.id, m]));
        SCHEMA_LOADED_KEY.value = true;
      }
    }
  }
);

const close = () => emit("on-close");

const refreshCalculators = async () => {
  if (props.data?.product_id)
    productDetails.value = await get(`/api/products/${props.data.product_id}`);
};
</script>

<template>
  <Popup :title="data?.name || 'Product'" :show="show" :status="status" @on-close="close" class="w-[90%]! h-[90%]!">
    <!-- Tab Menu -->
    <div class="flex items-center border-b border-line">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        @click="activeTab = tab.id"
        :class="['px-4 py-2 text-sm font-medium transition-all cursor-pointer border-b-2', activeTab === tab.id ? 'border-primary text-primary' : 'border-transparent text-gray-600 hover:text-body hover:border-gray-300']"
      >
        {{ tab.label }}
      </button>

      <div class="flex-1" />

      <button
        v-if="data?.owned"
        class="button text-xs mr-1"
        title="Edit this product's details"
        @click="emit('on-edit', productDetails ?? data)"
      >
        Edit product
      </button>
      <!-- Not "read-only": only the record is fixed; its assessments can still be filled in and saved. -->
      <span v-else class="text-[11px] text-gray-400 mr-2">Seeded product</span>
    </div>

    <!-- Tab Content -->
    <div class="flex-1 min-h-0 overflow-hidden">
      <DppView
        v-if="activeTab === 'dpp-view'"
        :schema-map="schemaMap"
        :dpp-data="productDetails?.dpp ?? {}"
        :schema-loaded="SCHEMA_LOADED_KEY"
        :product-details="productDetails"
      />
      <ReCalculators v-else-if="activeTab === 're-calculators'" :calculators="productDetails?.re_calculators ?? []" :product-id="props.data?.product_id" v-model:open="activeCalc" @refresh="refreshCalculators" />
      <SeeCalculator v-else-if="activeTab === 'see-calculator'" :product-details="productDetails" />
    </div>
  </Popup>
</template>

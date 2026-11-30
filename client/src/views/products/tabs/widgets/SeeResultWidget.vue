<script setup>
import { ref, computed, watch } from "vue";
import { useSeeDataset } from "../see/useSeeDataset.js";
import { climateReport, formatImpact } from "../see/seeCalc.js";
import SeeClimateFigures from "../see/SeeClimateFigures.vue";

/**
 * The SEE climate-change result for this product.
 *
 * The number is not stored — it is derived from the saved dataset the same way the SEE tab
 * derives it, so the widget can never disagree with the tab. That needs the unit list, which
 * useSeeDataset already caches once per session.
 */
const props = defineProps({ productDetails: Object });

const { options, loadOptions } = useSeeDataset();
const ready = ref(false);

watch(
  () => props.productDetails?.product_id,
  async () => {
    await loadOptions().catch(() => {});
    ready.value = true;
  },
  { immediate: true }
);

/** The saved dataset, stored as a JSON string on the product. */
const model = computed(() => {
  const raw = props.productDetails?.see_data;
  if (!raw) return null;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
});

const report = computed(() =>
  model.value && options.value ? climateReport(model.value, options.value.units ?? [], options.value.climateFactors) : null
);

const status = computed(() => props.productDetails?.see_status ?? "No Data");
const STATUS_CLASS = {
  Ready: "bg-success text-white",
  "In Progress": "bg-pending text-white",
  "No Data": "bg-danger text-white"
};

const maxKg = computed(() => Math.max(...(report.value?.byActivity ?? []).map((r) => Math.abs(r.kg)), 0));
</script>

<template>
  <div class="h-full flex flex-col">
    <div class="flex items-baseline justify-between mb-2">
      <h3 class="text-sm font-medium text-ink">Environmental Impacts — climate change</h3>
      <span class="text-[10px] px-2 py-0.5 rounded font-medium" :class="STATUS_CLASS[status] ?? 'bg-gray-400 text-white'">
        {{ status }}
      </span>
    </div>

    <div v-if="!model" class="flex-1 flex items-center justify-center text-center text-xs text-gray-400 px-2">
      No dataset yet. Build one in the Environmental Impacts tab to get a footprint.
    </div>

    <div v-else-if="!ready" class="flex-1 flex items-center justify-center text-xs text-gray-400">Loading…</div>

    <template v-else>
      <div class="border-l-4 border-secondary bg-surface px-3 py-2">
        <SeeClimateFigures :report="report" :bonsai-version="options?.meta?.bonsai?.version" />
      </div>

      <!-- Where the number comes from, so the figure is not just asserted. -->
      <div v-if="report?.byActivity.length" class="flex flex-col gap-1 mt-2 flex-1 min-h-0 overflow-auto">
        <div v-for="row in report.byActivity" :key="row.activity.id" class="flex items-center gap-2">
          <div class="w-24 text-[10px] truncate text-gray-600">{{ row.activity.name }}</div>
          <div class="flex-1 h-2 bg-subtle rounded overflow-hidden">
            <div class="h-full" :class="row.kg < 0 ? 'bg-success' : 'bg-primary'" :style="{ width: `${maxKg ? (Math.abs(row.kg) / maxKg) * 100 : 0}%` }" />
          </div>
          <div class="w-20 text-right text-[10px] text-gray-600">{{ formatImpact(row.kg) }}</div>
        </div>
      </div>

      <div v-if="report && !report.calculated" class="text-[10px] text-warning mt-2">
        {{ report.reasons[0] }}
        <span v-if="report.reasons.length > 1" class="text-gray-400">
          (+{{ report.reasons.length - 1 }} more in the Environmental Impacts tab)
        </span>
      </div>
    </template>
  </div>
</template>

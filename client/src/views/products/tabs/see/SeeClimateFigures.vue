<script setup>
import { computed } from "vue";
import { formatImpact } from "./seeCalc.js";

/**
 * The two climate figures — BONSAI background and direct EF 3.1 — shown side by side and never
 * added together (see the note at the top of seeCalc.js). Shared by the review step and the
 * dashboard widget so the two cannot drift into saying it differently.
 *
 * A figure with unresolved flows still shows what it has, marked partial — upstream does the
 * same, and a PV inventory resolving 11 of 202 exchanges would otherwise read "Not calculated".
 */
const props = defineProps({
  report: { type: Object, default: null },
  compact: { type: Boolean, default: false },
  bonsaiVersion: { type: String, default: "" }
});

const figures = computed(() => {
  const r = props.report;
  if (!r) return [];
  const list = [];

  // The background figure also carries the "nothing sourced yet" state, so it only steps aside
  // for a dataset that is purely elementary.
  if (r.hasBackground || !r.elementaryRows.length) {
    list.push({
      key: "bonsai",
      label: "BONSAI background",
      value: r.direct.length ? formatImpact(r.directTotal) : "Not calculated",
      note: !r.direct.length ? "" : r.backgroundCalculated ? "per functional unit" : "partial — available contributions only",
      source: `GWP100 · BONSAI ${props.bonsaiVersion}`.trim()
    });
  }

  if (r.elementaryRows.length) {
    const resolved = r.elementaryRows.filter((row) => row.ok).length;
    list.push({
      key: "direct",
      label: "Direct emissions",
      value: resolved ? formatImpact(r.elementaryTotal) : "Not calculated",
      note: `${resolved} of ${r.elementaryRows.length} exchanges resolved${r.elementaryCalculated ? " · per functional unit" : ""}`,
      source: "EF 3.1 Climate change · IPCC 2021 GWP100"
    });
  }
  return list;
});
</script>

<template>
  <div v-if="compact" class="flex flex-col">
    <div v-for="f in figures" :key="f.key" class="flex items-baseline gap-1.5">
      <span class="text-lg text-ink">{{ f.value }}</span>
      <span class="text-[10px] text-gray-500">{{ f.label }}</span>
    </div>
    <div v-if="!figures.length" class="text-lg text-ink">Not calculated</div>
  </div>

  <div v-else>
    <div class="grid gap-3" :class="figures.length > 1 ? 'grid-cols-2' : 'grid-cols-1'">
      <div v-for="f in figures" :key="f.key">
        <div class="text-[10px] uppercase tracking-wide text-gray-400">{{ f.label }}</div>
        <div class="text-2xl text-ink leading-tight">{{ f.value }}</div>
        <div v-if="f.note" class="text-[11px] text-gray-500">{{ f.note }}</div>
        <div class="text-[10px] text-gray-400">{{ f.source }}</div>
      </div>
    </div>
    <p v-if="figures.length > 1" class="text-[10px] text-gray-500 mt-2">
      Reported separately and never added: BONSAI's equivalence with EF 3.1, and its overlap with
      emissions modelled here, are both unverified.
    </p>
  </div>
</template>

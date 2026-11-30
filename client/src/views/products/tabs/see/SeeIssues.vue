<script setup>
import { ref, computed } from "vue";

/**
 * Outstanding validation issues, shown on the step the user is working on.
 *
 * Upstream scopes each panel's centre to that panel's own issues; ours is one list across the
 * whole dataset, so a study problem is visible from the activities step too. Slightly noisier,
 * but it never hides a reason the dataset cannot be marked ready.
 */
const props = defineProps({
  issues: { type: Array, default: () => [] },
  limit: { type: Number, default: 4 }
});

const open = ref(false);
const shown = computed(() => (open.value ? props.issues : props.issues.slice(0, props.limit)));
const hidden = computed(() => Math.max(0, props.issues.length - shown.value.length));
</script>

<template>
  <div v-if="issues.length" class="border border-pending bg-warning/10 rounded px-3 py-2">
    <div class="text-xs font-semibold text-body">
      {{ issues.length }} {{ issues.length === 1 ? "issue" : "issues" }} to resolve
    </div>
    <ul class="text-[11px] text-body list-disc pl-4 mt-1 space-y-0.5">
      <li v-for="issue in shown" :key="issue">{{ issue }}</li>
    </ul>
    <button v-if="hidden || open" class="text-[11px] underline text-body mt-1 cursor-pointer" @click="open = !open">
      {{ open ? "Show fewer" : `Show ${hidden} more` }}
    </button>
  </div>
</template>

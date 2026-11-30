<script setup>
import { ref, watch, onBeforeUnmount } from "vue";
import { useFetcher } from "../../../../composables/useFetcher.js";

/**
 * Server-backed typeahead. The elementary-flow and BONSAI indexes are ~30 MB combined and live
 * in SQLite, so results are queried per keystroke rather than filtered in the browser.
 */
const props = defineProps({
  endpoint: { type: String, required: true },   // "/api/see/elementary-flows" | "/api/see/bonsai"
  placeholder: { type: String, default: "Search…" },
  selectedLabel: { type: String, default: "" },
  labelKey: { type: String, default: "label" },
  hintKey: { type: String, default: "" }
});

const emit = defineEmits(["select"]);

const { get } = useFetcher();
const query = ref("");
const results = ref([]);
const open = ref(false);
const loading = ref(false);

let timer = null;
let seq = 0;

watch(query, (value) => {
  clearTimeout(timer);
  if (!value.trim()) {
    results.value = [];
    loading.value = false;
    return;
  }
  loading.value = true;
  timer = setTimeout(async () => {
    const mine = ++seq;
    const join = props.endpoint.includes("?") ? "&" : "?";
    const data = await get(`${props.endpoint}${join}q=${encodeURIComponent(value)}&limit=40`, {}, true);
    if (mine !== seq) return; // a newer keystroke already won
    results.value = data ?? [];
    loading.value = false;
  }, 250);
});

onBeforeUnmount(() => clearTimeout(timer));

function choose(item) {
  emit("select", item);
  query.value = "";
  results.value = [];
  open.value = false;
}
</script>

<template>
  <div class="relative">
    <div v-if="selectedLabel" class="flex items-start gap-2 mb-1">
      <div class="flex-1 text-xs bg-surface border border-line rounded px-2 py-1">{{ selectedLabel }}</div>
      <button class="button text-xs" @click="open = !open">Change</button>
    </div>

    <input
      v-if="!selectedLabel || open"
      v-model="query"
      type="text"
      :placeholder="placeholder"
      class="input text-xs w-full"
      @focus="open = true"
    />

    <div
      v-if="(open || !selectedLabel) && (loading || results.length || query.trim())"
      class="absolute z-30 mt-1 w-full max-h-64 overflow-auto bg-white border border-line rounded shadow-lg"
    >
      <div v-if="loading" class="px-2 py-1.5 text-xs text-gray-400">Searching…</div>
      <div v-else-if="!results.length" class="px-2 py-1.5 text-xs text-gray-400">No matches</div>
      <button
        v-for="item in results"
        :key="item.uri ?? item.code"
        class="w-full text-left px-2 py-1.5 text-xs hover:bg-surface border-b border-subtle last:border-0 cursor-pointer"
        @click="choose(item)"
      >
        <div class="text-ink">{{ item[labelKey] }}</div>
        <div v-if="hintKey && item[hintKey]" class="text-[10px] text-gray-400">{{ item[hintKey] }}</div>
      </button>
    </div>
  </div>
</template>

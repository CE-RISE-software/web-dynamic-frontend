<script setup>
const props = defineProps({
  model: { type: Object, required: true },
  stored: Boolean
});
const emit = defineEmits(["touch", "retitle", "lock-uris"]);

const DATASET_TYPES = ["DPP", "Secondary"];
const COMPLIANCE_LEVELS = ["EFCompliant", "ILCDEntryLevelCompliant", "NotEFCompliant"];
</script>

<template>
  <div class="w-full max-w-3xl xl:max-w-5xl 2xl:max-w-7xl mx-auto flex flex-col gap-4">
    <div>
      <h2 class="text-lg font-semibold text-ink">Dataset information</h2>
      <p class="text-sm text-gray-500">Create a dataset containing one product system.</p>
    </div>

    <div
      v-if="!stored && model.prefilledFrom"
      class="text-xs bg-primary/10 border border-primary/40 rounded px-3 py-2 text-body"
    >
      Pre-filled from this product's DPP — materials became input flows and the weight became the
      functional unit. Everything below is editable, and nothing is saved until you press Save.
    </div>

    <!-- Single column on narrow screens, two on wide — otherwise a 4K viewport shows one
         short field per row with the rest of the width empty. -->
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <label class="flex flex-col gap-1">
        <span class="text-sm font-medium">Dataset title</span>
        <input
          :value="model.dataset.title"
          type="text"
          class="input text-sm"
          @input="emit('retitle', $event.target.value)"
        />
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-sm font-medium">Product system name</span>
        <input v-model="model.productSystem.name" type="text" class="input text-sm" @input="emit('touch')" />
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-sm font-medium">Dataset type</span>
        <select v-model="model.dataset.type" class="select text-sm" @change="emit('touch')">
          <option v-for="t in DATASET_TYPES" :key="t" :value="t" class="option">{{ t }}</option>
        </select>
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-sm font-medium">Compliance level</span>
        <select v-model="model.dataset.complianceLevel" class="select text-sm" @change="emit('touch')">
          <option v-for="c in COMPLIANCE_LEVELS" :key="c" :value="c" class="option">{{ c }}</option>
        </select>
      </label>
    </div>

    <details class="border border-line rounded bg-gray-50">
      <summary class="px-3 py-2 text-sm cursor-pointer select-none">Advanced identifiers</summary>
      <div class="px-3 pb-3 flex flex-col gap-3">
        <p class="text-xs text-gray-500">
          <template v-if="model.uriLocked">
            These identifiers are fixed. Renaming the dataset no longer changes them, so its
            identity stays stable.
          </template>
          <template v-else>
            These follow the dataset title while it is new. Edit any of them and they freeze,
            so a later rename cannot silently re-identify the dataset.
          </template>
        </p>

        <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Namespace</span>
            <input v-model="model.dataset.namespace" type="text" class="input text-xs font-mono" @input="emit('lock-uris')" />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Dataset URI</span>
            <input v-model="model.dataset.uri" type="text" class="input text-xs font-mono" @input="emit('lock-uris')" />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Product system URI</span>
            <input v-model="model.productSystem.uri" type="text" class="input text-xs font-mono" @input="emit('lock-uris')" />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Study URI</span>
            <input v-model="model.study.uri" type="text" class="input text-xs font-mono" @input="emit('lock-uris')" />
          </label>
        </div>
      </div>
    </details>

    <div class="flex items-center gap-3 text-xs text-gray-400 pt-2">
      <span>LCI dataset</span><span>↓</span><span>Product system</span><span>↓</span><span>Activities and flows</span>
    </div>
  </div>
</template>

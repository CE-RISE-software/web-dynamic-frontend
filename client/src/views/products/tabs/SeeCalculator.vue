<script setup>
import { ref, computed, watch, onBeforeUnmount } from "vue";
import { useSeeDataset } from "./see/useSeeDataset.js";
import StepDataset from "./see/StepDataset.vue";
import StepActivities from "./see/StepActivities.vue";
import StepScope from "./see/StepScope.vue";
import StepReview from "./see/StepReview.vue";

const props = defineProps({
  productDetails: Object
});

const {
  saveStatus, datasetStatus, dirty, stored, model, options,
  report, issues, issuesByStep, referenceChoices, namespace,
  loadError, load, save, resetToPrefill, touch, retitle, lockUris
} = useSeeDataset();

// `key` maps a step onto the issue group that gates leaving it. Review has none of its own —
// by then every earlier step is clean.
const STEPS = [
  { id: "dataset", label: "Dataset", key: "dataset" },
  { id: "activities", label: "Activities", key: "activities" },
  { id: "scope", label: "Goal & scope", key: "scope" },
  { id: "review", label: "Review & export", key: null }
];

const step = ref("dataset");
const loading = ref(false);
const confirmingReset = ref(false);

const productId = computed(() => props.productDetails?.product_id);

watch(
  productId,
  async (id) => {
    if (!id) return;
    loading.value = true;
    await load(id);
    step.value = "dataset";
    loading.value = false;
  },
  { immediate: true }
);

const stepIndex = computed(() => STEPS.findIndex((s) => s.id === step.value));
const canFinish = computed(() => issues.value.length === 0);

const isLastStep = computed(() => stepIndex.value === STEPS.length - 1);

const stepIssues = (id) => {
  const key = STEPS.find((s) => s.id === id)?.key;
  return key ? issuesByStep.value[key] ?? [] : [];
};

/** Issues owned by the step being shown — what blocks Continue. */
const currentStepIssues = computed(() => stepIssues(step.value));

/**
 * The furthest step reachable right now: the first one with unresolved issues. Anything before
 * it is already clean, so going back to fix something is always possible.
 */
const furthestStep = computed(() => {
  const blocked = STEPS.findIndex((s) => s.key && (issuesByStep.value[s.key] ?? []).length);
  return blocked === -1 ? STEPS.length - 1 : blocked;
});

const canGoTo = (index) => index <= Math.max(furthestStep.value, stepIndex.value);

// Same status vocabulary and colours as the RE calculators, so the two tabs read alike.
const STATUS_CLASS = {
  Ready: "bg-success text-white",
  "In Progress": "bg-pending text-white",
  "No Data": "bg-danger text-white"
};
const statusClass = computed(() => STATUS_CLASS[datasetStatus.value] ?? "bg-gray-400 text-white");

// Nothing modelled yet — pre-filling costs the user nothing, so skip the confirmation.
const isEmpty = computed(() => !model.value?.dataset.activities.length);

async function doSave(markReady = false) {
  await save(productId.value, { markReady });
}

/**
 * Move between steps, persisting on the way.
 *
 * Saving is tied to navigation rather than a separate button: a draft is worth keeping the
 * moment the user moves on, and a manual "Save draft" was easy to forget. Failures surface in
 * the header status, and navigation still proceeds — the model stays in memory either way.
 */
async function goTo(index) {
  if (index < 0 || index >= STEPS.length || !canGoTo(index)) return;
  if (dirty.value) await doSave(false);
  step.value = STEPS[index].id;
}

// Saving is tied to navigation, so closing the tab mid-edit would otherwise drop the work.
// Fire-and-forget: the request outlives the component, and a failure is no worse than the
// unsaved state we would have had anyway.
onBeforeUnmount(() => {
  if (dirty.value && productId.value) doSave(false);
});

async function requestPrefill() {
  if (isEmpty.value) return doPrefill();
  confirmingReset.value = true;
}

async function doPrefill() {
  confirmingReset.value = false;
  await resetToPrefill(productId.value);
  step.value = "activities";
}
</script>

<template>
  <div v-if="loadError" class="h-full flex flex-col items-center justify-center gap-2 text-sm">
    <span class="text-danger">{{ loadError }}</span>
    <button class="button text-xs" @click="load(productId)">Try again</button>
  </div>

  <div v-else-if="loading || !model || !options" class="h-full flex items-center justify-center text-sm text-gray-400">
    Loading environmental impacts…
  </div>

  <div v-else class="h-full flex flex-col min-h-0">
    <!-- Step nav -->
    <div class="flex items-center gap-1 px-3 py-2 border-b border-line shrink-0">
      <button
        v-for="(s, i) in STEPS"
        :key="s.id"
        class="button text-xs flex items-center gap-1.5"
        :aria-selected="step === s.id"
        :disabled="!canGoTo(i)"
        :title="canGoTo(i) ? '' : 'Resolve the issues on the earlier step first'"
        @click="goTo(i)"
      >
        <span
          class="w-4 h-4 rounded-full text-[10px] flex items-center justify-center"
          :class="i < stepIndex ? 'bg-success text-white' : step === s.id ? 'bg-primary text-white' : 'bg-subtle text-body'"
        >{{ i + 1 }}</span>
        {{ s.label }}
      </button>

      <div class="flex-1" />

      <!-- Persistent: what is actually stored against this product. -->
      <span class="text-[11px] px-2 py-0.5 rounded font-medium" :class="statusClass">{{ datasetStatus }}</span>

      <!-- Transient: what just happened, or what is still unsaved. -->
      <span v-if="saveStatus === 'saving'" class="text-xs text-gray-400">Saving…</span>
      <span v-else-if="saveStatus === 'error'" class="text-xs text-danger">Save failed</span>
      <span v-else-if="dirty" class="text-xs text-warning">Unsaved changes</span>
      <span v-else-if="saveStatus === 'saved'" class="text-xs text-success">Saved</span>

      <button class="button text-xs" @click="requestPrefill">
        {{ isEmpty ? "Pre-fill from DPP" : "Reset from DPP" }}
      </button>
    </div>

    <!-- Reset confirmation -->
    <div v-if="confirmingReset" class="px-3 py-2 bg-warning/10 border-b border-pending flex items-center gap-3 shrink-0">
      <span class="text-xs text-body">
        Rebuild this dataset from the product's DPP? Everything modelled here is discarded.
      </span>
      <button class="button text-xs text-danger" @click="doPrefill">Discard and rebuild</button>
      <button class="button text-xs" @click="confirmingReset = false">Cancel</button>
    </div>

    <!-- Step body -->
    <div class="flex-1 min-h-0 overflow-auto p-4">
      <StepDataset
        v-if="step === 'dataset'"
        :model="model"
        :stored="stored"
        @touch="touch"
        @retitle="retitle"
        @lock-uris="lockUris"
      />
      <StepActivities
        v-else-if="step === 'activities'"
        :model="model"
        :options="options"
        :namespace="namespace"
        :issues="issuesByStep.activities"
        :product="productDetails"
        @touch="touch"
        @prefill="requestPrefill"
      />
      <StepScope
        v-else-if="step === 'scope'"
        :model="model"
        :options="options"
        :reference-choices="referenceChoices"
        :issues="issuesByStep.scope"
        @touch="touch"
      />
      <StepReview
        v-else
        :model="model"
        :options="options"
        :report="report"
        :issues="issues"
      />
    </div>

    <!-- Step footer -->
    <div class="flex items-center justify-between px-3 py-2 border-t border-line shrink-0">
      <button class="button text-xs" :disabled="stepIndex === 0" @click="goTo(stepIndex - 1)">Back</button>

      <span class="text-[11px]" :class="currentStepIssues.length ? 'text-warning' : 'text-gray-400'">
        <template v-if="currentStepIssues.length">
          Resolve {{ currentStepIssues.length }}
          {{ currentStepIssues.length === 1 ? "issue" : "issues" }} on this step to continue
        </template>
        <template v-else-if="isLastStep && datasetStatus === 'Ready'">
          Saved as ready — edits will return it to In Progress
        </template>
        <template v-else-if="isLastStep">Everything checks out — mark it ready when you are done</template>
        <template v-else>Step {{ stepIndex + 1 }} of {{ STEPS.length }}</template>
      </span>

      <!-- On the final step there is nowhere to continue to, so the terminal action takes the
           same position rather than sitting in a corner while Continue is greyed out. -->
      <button
        v-if="isLastStep"
        class="button text-xs border-success! bg-success/10!"
        :disabled="!canFinish"
        :title="canFinish ? 'Mark this assessment complete' : 'Resolve the outstanding issues first'"
        @click="doSave(true)"
      >
        Save as ready
      </button>
      <button
        v-else
        class="button text-xs"
        :disabled="currentStepIssues.length > 0"
        @click="goTo(stepIndex + 1)"
      >
        Continue
      </button>
    </div>
  </div>
</template>

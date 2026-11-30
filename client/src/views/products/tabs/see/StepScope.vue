<script setup>
import { computed } from "vue";
import { unitLabel } from "./seeCalc.js";
import SeeIssues from "./SeeIssues.vue";

const props = defineProps({
  model: { type: Object, required: true },
  options: { type: Object, required: true },
  referenceChoices: { type: Array, default: () => [] },
  issues: { type: Array, default: () => [] }
});
const emit = defineEmits(["touch"]);

const touch = () => emit("touch");
const fu = computed(() => props.model.study.functionalUnit);

const preview = computed(() => {
  const unit = unitLabel(props.options.units, fu.value.howMuchUnitUri) || "";
  const duration = unitLabel(props.options.durationUnits ?? [], fu.value.howLongUnitUri) || "year";
  const what = fu.value.whatProvided || "…";
  const how = fu.value.howWellProvided ? ` at ${fu.value.howWellProvided}` : "";
  return `Provision of ${fu.value.howMuchValue || "…"} ${unit} of ${what}${how} for ${fu.value.howLongValue || "…"} ${duration}.`;
});

function toggleImpact(uri) {
  const list = props.model.study.scope.impactCategoryUris ??= [];
  const i = list.indexOf(uri);
  if (i === -1) list.push(uri);
  else list.splice(i, 1);
  touch();
}

const CLIMATE = "https://w3id.org/mintjesba/pefdpp/skos/ef31-impactcategories#ClimateChange";

// Section completion, mirroring upstream's three status chips. Kept independent of the issue
// list so a chip reflects only the fields in that section.
const sections = computed(() => {
  const g = props.model.study.goal;
  const f = fu.value;
  const b = props.model.study.systemBoundary;
  return [
    {
      label: "Study purpose",
      done: Boolean(props.model.study.title?.trim() && g.intendedApplication?.trim() && g.commissionerName?.trim() && g.verifierName?.trim())
    },
    {
      label: "Functional unit",
      done: Boolean(
        f.whatProvided?.trim() && f.howWellProvided?.trim() && f.referenceFlowUri &&
        Number(f.howMuchValue) > 0 && Number(f.howLongValue) > 0 && Number(f.conversionFactor) > 0
      )
    },
    {
      label: "System boundary",
      done: Boolean(b.boundaryTypeUri && b.cutOffCriteria?.trim() && b.justification?.trim())
    }
  ];
});
</script>

<template>
  <div class="w-full max-w-3xl xl:max-w-5xl 2xl:max-w-7xl mx-auto flex flex-col gap-5">
    <div>
      <h2 class="text-lg font-semibold text-ink">Goal and scope</h2>
      <p class="text-sm text-gray-500">Describe why the study is performed, what function is assessed, and which boundary applies.</p>
    </div>

    <SeeIssues :issues="issues" />

    <div class="flex flex-wrap gap-2">
      <span
        v-for="section in sections"
        :key="section.label"
        class="text-[11px] px-2 py-0.5 rounded border flex items-center gap-1.5"
        :class="section.done ? 'border-success bg-success/15 text-body' : 'border-line bg-gray-50 text-gray-500'"
      >
        {{ section.label }}
        <b :class="section.done ? 'text-success' : 'text-gray-400'">{{ section.done ? "Complete" : "Incomplete" }}</b>
      </span>
    </div>

    <!-- Study purpose -->
    <fieldset class="border border-line rounded bg-white p-3 flex flex-col gap-3">
      <legend class="text-sm font-semibold px-1">Study purpose</legend>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Study title</span>
        <input v-model="model.study.title" type="text" class="input text-sm" @input="touch" />
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Intended application</span>
        <textarea v-model="model.study.goal.intendedApplication" rows="2" class="input text-sm" @input="touch" />
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Decision context</span>
        <input v-model="model.study.goal.decisionContext" type="text" class="input text-sm" @input="touch" />
      </label>

      <div class="grid grid-cols-2 gap-3">
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Commissioner</span>
          <input v-model="model.study.goal.commissionerName" type="text" class="input text-sm" @input="touch" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Verifier</span>
          <input v-model="model.study.goal.verifierName" type="text" class="input text-sm" @input="touch" />
        </label>
      </div>

      <details class="border border-line rounded bg-gray-50">
        <summary class="px-3 py-1.5 text-xs cursor-pointer select-none">Optional scope note</summary>
        <div class="px-3 pb-3 pt-1 grid grid-cols-1 xl:grid-cols-3 gap-3">
          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Assumption</span>
            <textarea v-model="model.study.scope.assumption" rows="2" class="input text-sm" @input="touch" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Limitation</span>
            <textarea v-model="model.study.scope.limitation" rows="2" class="input text-sm" @input="touch" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Biodiversity relevance</span>
            <textarea v-model="model.study.scope.biodiversityRelevance" rows="2" class="input text-sm" @input="touch" />
          </label>
        </div>
      </details>
    </fieldset>

    <!-- Functional unit -->
    <fieldset class="border border-line rounded bg-white p-3 flex flex-col gap-3">
      <legend class="text-sm font-semibold px-1">Functional unit</legend>

      <div class="grid grid-cols-2 gap-3">
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">What is provided?</span>
          <input v-model="fu.whatProvided" type="text" class="input text-sm" @input="touch" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">How well?</span>
          <input v-model="fu.howWellProvided" type="text" class="input text-sm" @input="touch" />
        </label>
      </div>

      <div class="grid grid-cols-4 gap-3">
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">How much?</span>
          <input v-model="fu.howMuchValue" type="number" step="any" min="0" class="input text-sm" @input="touch" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Unit</span>
          <select v-model="fu.howMuchUnitUri" class="select text-sm" @change="touch">
            <option v-for="u in options.quantityUnits" :key="u.uri" :value="u.uri" class="option">{{ u.label }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">For how long?</span>
          <input v-model="fu.howLongValue" type="number" step="any" min="0" class="input text-sm" @input="touch" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Unit</span>
          <select v-model="fu.howLongUnitUri" class="select text-sm" @change="touch">
            <option v-for="u in options.durationUnits" :key="u.uri" :value="u.uri" class="option">{{ u.label }}</option>
          </select>
        </label>
      </div>

      <div class="border-l-2 border-secondary bg-surface px-3 py-2">
        <div class="text-[11px] font-medium text-body">Functional-unit preview</div>
        <div class="text-sm text-ink">{{ preview }}</div>
      </div>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Fulfilled by</span>
        <select v-model="fu.referenceFlowUri" class="select text-sm" @change="touch">
          <option value="" class="option">Select a determining output…</option>
          <option v-for="c in referenceChoices" :key="c.uri" :value="c.uri" class="option">
            {{ c.activity.name }} → {{ c.flow.label }} ({{ c.flow.amount }} {{ unitLabel(options.units, c.flow.unitUri) }})
          </option>
        </select>
        <span v-if="!referenceChoices.length" class="text-[11px] text-warning">
          No determining product output yet — mark one on an activity output in step 2.
        </span>
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Quantity required to fulfil the functional unit</span>
        <input v-model="fu.conversionFactor" type="number" step="any" min="0" class="input text-sm w-40" @input="touch" />
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Aspect not covered <span class="text-gray-400 font-normal">(optional)</span></span>
        <input v-model="fu.notCoveredAspect" type="text" class="input text-sm" @input="touch" />
      </label>
    </fieldset>

    <!-- System boundary -->
    <fieldset class="border border-line rounded bg-white p-3 flex flex-col gap-3">
      <legend class="text-sm font-semibold px-1">System boundary</legend>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Boundary type</span>
        <select v-model="model.study.systemBoundary.boundaryTypeUri" class="select text-sm" @change="touch">
          <option v-for="b in options.boundaryTypes" :key="b.uri" :value="b.uri" class="option">{{ b.label }}</option>
        </select>
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Cut-off criteria</span>
        <textarea v-model="model.study.systemBoundary.cutOffCriteria" rows="2" class="input text-sm" @input="touch" />
      </label>

      <label class="flex flex-col gap-1">
        <span class="text-xs font-medium">Boundary justification</span>
        <textarea v-model="model.study.systemBoundary.justification" rows="2" class="input text-sm" @input="touch" />
      </label>

      <details class="border border-line rounded bg-gray-50">
        <summary class="px-3 py-1.5 text-xs cursor-pointer select-none">Optional exclusions and scope notes</summary>
        <div class="px-3 pb-3 pt-1 grid grid-cols-1 xl:grid-cols-2 gap-3">
          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Excluded activity</span>
            <input v-model="model.study.systemBoundary.excludesActivity" type="text" class="input text-sm" @input="touch" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium">Exclusion justification</span>
            <input v-model="model.study.systemBoundary.exclusionJustification" type="text" class="input text-sm" @input="touch" />
          </label>
        </div>
      </details>

      <div>
        <div class="text-xs font-medium mb-1">Lifecycle stages represented</div>
        <div class="flex flex-wrap gap-1.5">
          <span
            v-for="stage in options.lifeCycleStages"
            :key="stage.uri"
            class="text-[11px] px-2 py-0.5 rounded border"
            :class="model.dataset.activities.some((a) => a.lifeCycleStageUri === stage.uri)
              ? 'border-success bg-success/15 text-body'
              : 'border-line bg-gray-50 text-gray-400'"
          >
            {{ stage.label }}
            {{ model.dataset.activities.some((a) => a.lifeCycleStageUri === stage.uri) ? "✓" : "—" }}
          </span>
        </div>
        <p class="text-[10px] text-gray-400 mt-1">Derived from the activities you modelled, not set here.</p>
      </div>
    </fieldset>

    <!-- Impact categories -->
    <fieldset class="border border-line rounded bg-white p-3 flex flex-col gap-2">
      <legend class="text-sm font-semibold px-1">Impact categories in scope</legend>
      <p class="text-xs text-gray-500">
        Declare which categories the study covers. Only <b>climate change</b> is calculated here —
        BONSAI carries GWP100 factors and the EF 3.1 index only Climate change. The rest are recorded
        as scope in the exported dataset.
      </p>
      <div class="grid grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-1">
        <label v-for="c in options.impactCategories" :key="c.uri" class="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            :checked="(model.study.scope.impactCategoryUris ?? []).includes(c.uri)"
            @change="toggleImpact(c.uri)"
          />
          {{ c.label }}
          <span v-if="c.uri === CLIMATE" class="text-[10px] px-1 rounded bg-success text-white">calculated</span>
        </label>
      </div>
    </fieldset>
  </div>
</template>

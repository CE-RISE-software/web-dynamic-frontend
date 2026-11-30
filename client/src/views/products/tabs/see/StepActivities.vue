<script setup>
import { ref, computed, watch } from "vue";
import SeeSearchSelect from "./SeeSearchSelect.vue";
import SeeIssues from "./SeeIssues.vue";
import SeeConnectSupplier from "./SeeConnectSupplier.vue";
import { disconnectSupplier } from "./seeConnect.js";
import { useFetcher } from "../../../../composables/useFetcher.js";
import { NS } from "./seeExport.js";
import {
  getFlowType,
  flowClass,
  productOutputs,
  unitLabel,
  needsBackground,
  syncLinkedInputs,
  unlinkInputsFromOutput
} from "./seeCalc.js";

const props = defineProps({
  model: { type: Object, required: true },
  options: { type: Object, required: true },
  namespace: { type: String, default: "" },
  issues: { type: Array, default: () => [] },
  product: { type: Object, default: null }
});
const emit = defineEmits(["touch", "prefill"]);

const activeId = ref(props.model.dataset.activities[0]?.id ?? null);
const openFlowId = ref(null);

const active = computed(() => props.model.dataset.activities.find((a) => a.id === activeId.value) ?? null);

// The model can be swapped under us — pre-fill replaces the whole dataset — which leaves
// activeId pointing at an activity that no longer exists (or at null, from an empty start).
watch(
  () => props.model.dataset.activities,
  (list) => {
    if (!list.some((a) => a.id === activeId.value)) {
      activeId.value = list[0]?.id ?? null;
      openFlowId.value = null;
    }
  },
  { immediate: true, deep: false }
);
// A connected supplier's activities are copied in read-only — the supplier owns them.
const readOnly = computed(() => Boolean(active.value?.sourceDppUri));
const sourceTitle = (uri) => props.model.connectedDpps?.find((s) => s.uri === uri)?.title ?? "a connected passport";
const inputs = computed(() => active.value?.flows.filter((f) => f.direction === "input") ?? []);
const outputs = computed(() => active.value?.flows.filter((f) => f.direction === "output") ?? []);

const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
const touch = () => emit("touch");

// Offerings for a provider code, fetched when a picker needs them. Never persisted — see the
// note on selectedOffering() in seeCalc.js.
const { get } = useFetcher();
const offeringsByCode = ref({});

async function ensureOfferings(code) {
  if (!code || offeringsByCode.value[code]) return offeringsByCode.value[code];
  const provider = await get(`/api/see/bonsai?code=${encodeURIComponent(code)}`, {}, true);
  if (provider) offeringsByCode.value[code] = provider.offerings;
  return offeringsByCode.value[code];
}

// A stored dataset arrives with provider codes but no offerings — load them so the region and
// reference-unit dropdowns are populated when the user reopens a saved flow.
watch(
  () => openFlowId.value,
  (id) => {
    const flow = active.value?.flows.find((f) => f.id === id);
    if (flow?.backgroundProvider?.code) ensureOfferings(flow.backgroundProvider.code);
  }
);

function addActivity() {
  const id = uid("act");
  props.model.dataset.activities.push({
    id,
    uri: `${props.namespace}${id}`,
    name: "New activity",
    activityLinkUri: `${props.namespace}activity-link-${id}`,
    lifeCycleStageUri: props.options.lifeCycleStages?.[1]?.uri ?? "",
    geographyUri: `${NS.geography}GLO`,
    companySpecific: true,
    flows: []
  });
  activeId.value = id;
  touch();
}

function removeActivity(id) {
  const list = props.model.dataset.activities;
  const idx = list.findIndex((a) => a.id === id);
  if (idx === -1) return;

  // Any input sourced from this activity is now dangling — clear it rather than leave a
  // link pointing at a removed activity.
  const removedFlowUris = new Set(list[idx].flows.map((f) => f.uri));
  list.splice(idx, 1);
  list.forEach((a) =>
    a.flows.forEach((f) => {
      if (f.sourceActivityId === id || removedFlowUris.has(f.linkedOutputFlowUri)) {
        f.sourceMode = "";
        f.sourceActivityId = "";
        f.linkedOutputFlowUri = "";
      }
    })
  );

  activeId.value = list[0]?.id ?? null;
  touch();
}

function addFlow(direction) {
  const id = uid("flow");
  const ftId = uid("ft");
  const ftUri = `${props.namespace}${ftId}`;
  props.model.flowTypes.push({ id: ftId, uri: ftUri, label: "New flow", className: "ProductFlow", ontologyManaged: false, preferredUnitUri: "" });
  active.value.flows.push({
    id,
    uri: `${props.namespace}${id}`,
    label: "New flow",
    direction,
    flowTypeUri: ftUri,
    amount: "1",
    unitUri: props.options.quantityUnits?.[1]?.uri ?? props.options.units?.[0]?.uri ?? "",
    determining: direction === "output" && !outputs.value.length,
    sourceMode: direction === "input" ? "" : undefined
  });
  openFlowId.value = id;
  touch();
}

function removeFlow(flowId) {
  const flows = active.value.flows;
  const idx = flows.findIndex((f) => f.id === flowId);
  if (idx === -1) return;
  if (flows[idx].direction === "output") unlinkInputsFromOutput(props.model, flows[idx]);
  flows.splice(idx, 1);
  touch();
}

function setFlowUnit(flow, unitUri) {
  const previous = flow.unitUri;
  flow.unitUri = unitUri;
  if (flow.direction === "output") syncLinkedInputs(props.model, flow, previous);
  touch();
}

/** Exactly one determining output per activity. */
function setDetermining(flow) {
  outputs.value.forEach((f) => (f.determining = f.id === flow.id));
  touch();
}

function renameFlow(flow, label) {
  flow.label = label;
  const ft = getFlowType(props.model, flow.flowTypeUri);
  // A linked input shares its supplier's FlowType — renaming it here would rename the supplier.
  if (ft && !ft.ontologyManaged && flow.sourceMode !== "activity") ft.label = label;
  touch();
}

// ── Flow type selection ────────────────────────────────────────────────────

/**
 * The flow's FlowType, made its own first if it is an ontology term or shared with another flow.
 * Linked inputs share their supplier's type, so editing a shared one in place would retype the
 * flow at the other end of the link too.
 */
function ownFlowType(flow) {
  const ft = getFlowType(props.model, flow.flowTypeUri);
  const shared = props.model.dataset.activities.some((a) => a.flows.some((f) => f !== flow && f.flowTypeUri === flow.flowTypeUri));
  if (ft && !ft.ontologyManaged && !shared) return ft;

  const id = uid("ft");
  const own = { id, uri: `${props.namespace}${id}`, label: flow.label, className: ft?.className ?? "ProductFlow", ontologyManaged: false, preferredUnitUri: "" };
  props.model.flowTypes.push(own);
  flow.flowTypeUri = own.uri;
  return own;
}

function setFlowClass(flow, className) {
  flow = detach(flow);
  ownFlowType(flow).className = className;
  // A source chosen for the old class is wrong for the new one — a waste-treatment dataset kept
  // on a product input would be counted as its supply. Every class starts its sourcing afresh.
  flow.backgroundProvider = undefined;
  flow.sourceActivityId = "";
  flow.linkedOutputFlowUri = "";
  // Waste needs a treatment (outgoing) or an identifying dataset (incoming), so it opens on BONSAI.
  if (className === "WasteFlow") flow.sourceMode = "bonsai";
  else if (className === "ProductFlow") flow.sourceMode = flow.direction === "input" ? "" : undefined;
  else flow.sourceMode = flow.direction === "input" ? "external" : undefined;
  if (flow.direction === "output") syncLinkedInputs(props.model, flow);
  touch();
}

function selectElementary(flow, item) {
  let ft = props.model.flowTypes.find((t) => t.uri === item.uri);
  if (!ft) {
    ft = { id: uid("ft"), uri: item.uri, label: item.label, className: "ElementaryFlow", ontologyManaged: true, preferredUnitUri: item.preferredUnitUri };
    props.model.flowTypes.push(ft);
  }
  flow.flowTypeUri = ft.uri;
  flow.label = item.label;
  if (item.preferredUnitUri) flow.unitUri = item.preferredUnitUri;
  flow.sourceMode = flow.direction === "input" ? "external" : undefined;
  touch();
}

// ── Input sourcing ─────────────────────────────────────────────────────────

// The input whose supplier-passport picker is open.
const connectFor = ref(null);

/** Connecting and disconnecting return a new model — swap its parts into the one we edit. */
function applyModel(next) {
  props.model.dataset = next.dataset;
  props.model.flowTypes = next.flowTypes;
  props.model.connectedDpps = next.connectedDpps;
  connectFor.value = null;
  touch();
}

/** Undo a passport connection first, so any other source starts from the input as it was. */
function detach(flow) {
  if (!flow.connectedDppUri) return flow;
  applyModel(disconnectSupplier(props.model, flow.id));
  return props.model.dataset.activities.flatMap((a) => a.flows).find((f) => f.id === flow.id);
}

function setSourceMode(flow, mode) {
  flow = detach(flow);
  connectFor.value = null;
  if (flow.sourceMode === "activity" && mode !== "activity") ownFlowType(flow);
  flow.sourceMode = mode;
  if (mode !== "bonsai") flow.backgroundProvider = undefined;
  if (mode !== "activity") {
    flow.sourceActivityId = "";
    flow.linkedOutputFlowUri = "";
  }
  touch();
}

/**
 * Region preference, most specific first:
 *   1. the material's own origin from the DPP (country_code) — the best signal we have
 *   2. the activity's geography
 *   3. Global
 *   4. anything the provider offers
 * Then prefer a physical reference unit; a money-based one (Meuro) is rarely what the user
 * means for a material input.
 */
function preferredOffering(flow, offerings) {
  const codes = [flow.originGeographyUri, active.value?.geographyUri]
    .filter(Boolean)
    .map((u) => u.split("#").pop());

  const pool =
    codes.map((code) => offerings.filter((o) => o.region === code)).find((list) => list.length) ??
    (offerings.filter((o) => o.region === "Global").length ? offerings.filter((o) => o.region === "Global") : offerings);

  return pool.find((o) => !["Meuro", "TJ"].includes(o.referenceUnit)) ?? pool[0];
}

function selectBonsai(flow, provider) {
  const physical = preferredOffering(flow, provider.offerings);

  offeringsByCode.value[provider.code] = provider.offerings;
  flow.backgroundProvider = { code: provider.code, label: provider.label, ...physical };
  reconcileBonsaiFlowUnit(flow);

  // bonsai_fts.ttl splits composite codes into several FlowTypes, so a composite provider
  // keeps the user's local FlowType instead of claiming one upstream URI.
  //
  // Waste keeps its own type too: the treatment search offers recycling services that BONSAI
  // classes as ProductFlow, and adopting that type would turn the waste into a product output,
  // which is not counted — the treatment burden would silently vanish.
  if (!provider.code.includes("|") && flowClass(props.model, flow) !== "WasteFlow") {
    const uri = `${NS.bonsai}FT_${provider.code}`;
    let ft = props.model.flowTypes.find((t) => t.uri === uri);
    if (!ft) {
      ft = { id: uid("ft"), uri, label: provider.label, className: provider.className, ontologyManaged: true, preferredUnitUri: "" };
      props.model.flowTypes.push(ft);
    }
    flow.flowTypeUri = ft.uri;
  }
  touch();
}

/**
 * Units a flow may use, given its source.
 *
 * Once a BONSAI provider is chosen the amount must be convertible to that provider's reference
 * unit, and convertToProviderDemand() only supports an explicit set of pairs. Offering the full
 * unit list would let the user build a flow that cannot be converted and only fails at review —
 * upstream constrains the dropdown instead, so we do too.
 */
function compatibleUnits(flow) {
  const all = props.options.units ?? [];
  const ref = String(flow.backgroundProvider?.referenceUnit || "").toLowerCase();
  if (flow.sourceMode !== "bonsai" || !ref) return all;

  const allowed =
    ref === "tonnes" || ref === "tonnes (service)" ? ["kg"]
      : ref === "tj" ? ["mj"]
        : ref === "meuro" ? ["eur"]
          : ref === "items" ? ["item(s)"]
            : [ref];

  const matches = all.filter((u) => allowed.includes(String(u.label).toLowerCase()));
  // An exotic reference unit we cannot convert should not leave the user with an empty dropdown.
  return matches.length ? matches : all;
}

/** Show the conversion rather than implying it. */
function unitOptionLabel(flow, unit) {
  const ref = flow.backgroundProvider?.referenceUnit;
  if (flow.sourceMode !== "bonsai" || !ref) return unit.label;
  return String(unit.label).toLowerCase() === String(ref).toLowerCase()
    ? unit.label
    : unit.label + " (converted to " + ref + ")";
}

/** After a provider change, drop an incompatible unit instead of leaving an unconvertible flow. */
function reconcileBonsaiFlowUnit(flow) {
  const allowed = compatibleUnits(flow);
  if (!allowed.length || allowed.some((u) => u.uri === flow.unitUri)) return;
  flow.unitUri = allowed[0].uri;
  flow.amount = "";
}

const offeringsFor = (flow) => offeringsByCode.value[flow.backgroundProvider?.code] ?? [];
const regionsFor = (flow) => [...new Set(offeringsFor(flow).map((o) => o.region))].sort();
const unitsFor = (flow) =>
  offeringsFor(flow).filter((o) => o.region === flow.backgroundProvider?.region).map((o) => o.referenceUnit);

/**
 * Re-resolve the offering whenever region or reference unit changes — the gwp100 stored on the
 * flow belongs to one specific (region, unit) pair, so changing either without re-resolving
 * would silently keep the previous intensity.
 */
function pickOffering(flow, { region, referenceUnit }) {
  const p = flow.backgroundProvider;
  const wantRegion = region ?? p.region;
  const inRegion = offeringsFor(flow).filter((o) => o.region === wantRegion);
  const match =
    inRegion.find((o) => o.referenceUnit === (referenceUnit ?? p.referenceUnit)) ??
    inRegion.find((o) => !["Meuro", "TJ"].includes(o.referenceUnit)) ??
    inRegion[0];
  if (match) {
    flow.backgroundProvider = { code: p.code, label: p.label, ...match };
    reconcileBonsaiFlowUnit(flow);
  }
  touch();
}

function linkToOutput(flow, value) {
  const [activityId, flowUri] = value.split("::");
  flow.sourceActivityId = activityId;
  flow.linkedOutputFlowUri = flowUri;
  const provider = productOutputs(props.model, active.value.id).find((c) => c.flow.uri === flowUri);
  if (provider) {
    flow.unitUri = provider.flow.unitUri; // linked units must match to scale
    flow.flowTypeUri = provider.flow.flowTypeUri; // the shared FlowType is the link — see inventorySourceUri()
  }
  touch();
}

/** True when the picked BONSAI region matches neither the material's origin, the activity, nor Global. */
const regionMismatch = (flow) => {
  const region = flow.backgroundProvider?.region;
  if (!region || region === "Global") return false;
  const wanted = [flow.originGeographyUri, active.value?.geographyUri]
    .filter(Boolean)
    .map((u) => u.split("#").pop());
  return !wanted.includes(region);
};

/** The DPP-declared origin country for a prefilled material input, if any. */
const originCode = (flow) => flow.originGeographyUri?.split("#").pop() ?? "";

const isWaste = (flow) => flowClass(props.model, flow) === "WasteFlow";
/** Inputs choose a source; waste outputs choose a treatment. */
const hasSource = (flow) => flow.direction === "input" || isWaste(flow);

const flowIssue = (flow) => {
  if (!Number.isFinite(Number(flow.amount)) || Number(flow.amount) <= 0) return "Amount must be greater than zero";
  if (flow.direction === "input" && !flow.sourceMode) return "Choose where this input comes from";
  if (isWaste(flow) && !flow.sourceMode) return "Choose how this waste is treated";
  if (flow.sourceMode === "bonsai" && !flow.backgroundProvider?.code) return "Select a BONSAI provider";
  if (flow.sourceMode === "activity" && !flow.linkedOutputFlowUri) return "Select the supplying output";
  return "";
};

const activityStatus = (activity) => {
  if (!activity.flows.length) return "Empty";
  if (activity.flows.some((f) => flowIssue(f))) return "Incomplete";
  if (activity.flows.filter((f) => f.direction === "output" && f.determining).length !== 1) return "Incomplete";
  return "Complete";
};
</script>

<template>
  <div class="flex flex-col gap-3 h-full min-h-0">
    <SeeIssues :issues="issues" />
    <div class="flex gap-4 flex-1 min-h-0">
    <!-- Activity list -->
    <aside class="w-56 2xl:w-72 shrink-0 flex flex-col gap-2 overflow-auto">
      <div class="flex items-center justify-between">
        <span class="text-sm font-semibold">Activities ({{ model.dataset.activities.length }})</span>
        <button class="button text-xs" @click="addActivity">+ Add</button>
      </div>

      <button
        v-for="(activity, i) in model.dataset.activities"
        :key="activity.id"
        class="text-left border rounded px-2 py-1.5 cursor-pointer"
        :class="activity.id === activeId ? 'border-primary border-2 bg-surface' : 'border-line bg-white hover:border-primary/40'"
        @click="activeId = activity.id"
      >
        <div class="text-xs text-gray-400">{{ i + 1 }}</div>
        <div class="text-sm text-ink truncate">{{ activity.name || "Untitled" }}</div>
        <div v-if="activity.sourceDppUri" class="text-[10px] text-secondary truncate">from {{ sourceTitle(activity.sourceDppUri) }}</div>
        <div class="text-[10px] text-gray-500">
          {{ activity.flows.filter((f) => f.direction === "input").length }} in ·
          {{ activity.flows.filter((f) => f.direction === "output").length }} out
        </div>
        <div
          class="text-[10px] mt-0.5 inline-block px-1.5 rounded"
          :class="{
            'bg-success text-white': activityStatus(activity) === 'Complete',
            'bg-pending text-white': activityStatus(activity) === 'Incomplete',
            'bg-gray-200 text-gray-600': activityStatus(activity) === 'Empty'
          }"
        >
          {{ activityStatus(activity) }}
        </div>
      </button>
    </aside>

    <!-- Selected activity -->
    <section v-if="active" class="flex-1 min-w-0 overflow-auto flex flex-col gap-4 pr-1">
      <p v-if="readOnly" class="text-xs bg-surface border border-line rounded px-3 py-2">
        Copied from <b>{{ sourceTitle(active.sourceDppUri) }}</b>, which supplies an input here. It is
        read-only: change it in the supplier, then replace the connection — or disconnect it from the input it supplies.
      </p>
      <fieldset :disabled="readOnly" class="contents">
      <div class="flex items-start justify-between gap-4">
        <div class="flex-1">
          <div class="text-[10px] uppercase tracking-wide text-gray-400">Selected activity</div>
          <input v-model="active.name" type="text" class="input text-sm w-full mt-1" @input="touch" />
        </div>
        <button v-if="!readOnly" class="button text-xs mt-4 text-danger" @click="removeActivity(active.id)">Remove</button>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Geography</span>
          <select v-model="active.geographyUri" class="select text-xs" @change="touch">
            <option v-for="g in options.geographies" :key="g.uri" :value="g.uri" class="option">
              {{ g.identifier }} — {{ g.label }}
            </option>
          </select>
        </label>

        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Life-cycle stage</span>
          <select v-model="active.lifeCycleStageUri" class="select text-xs" @change="touch">
            <option v-for="s in options.lifeCycleStages" :key="s.uri" :value="s.uri" class="option">{{ s.label }}</option>
          </select>
        </label>
      </div>

      <label class="flex items-center gap-2 text-xs">
        <input v-model="active.companySpecific" type="checkbox" @change="touch" />
        Uses company-specific data
      </label>

      <details class="border border-line rounded bg-gray-50">
        <summary class="px-3 py-1.5 text-xs cursor-pointer select-none">Ontology details</summary>
        <div class="px-3 pb-3 pt-1 grid grid-cols-1 xl:grid-cols-2 gap-3">
          <label class="flex flex-col gap-1">
            <span class="text-[11px] font-medium">Activity URI</span>
            <input v-model="active.uri" type="text" class="input text-[11px] font-mono" @input="touch" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-[11px] font-medium">ActivityLink URI</span>
            <input v-model="active.activityLinkUri" type="text" class="input text-[11px] font-mono" @input="touch" />
          </label>
        </div>
      </details>
      </fieldset>

      <!-- Flows -->
      <div class="flex items-center justify-between border-t border-line pt-3">
        <span class="text-sm font-semibold">Inputs and outputs</span>
        <div v-if="!readOnly" class="flex gap-2">
          <button class="button text-xs" @click="addFlow('input')">+ Input</button>
          <button class="button text-xs" @click="addFlow('output')">+ Output</button>
        </div>
      </div>

      <div v-for="group in [{ dir: 'input', list: inputs }, { dir: 'output', list: outputs }]" :key="group.dir">
        <div class="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
          {{ group.dir }}s <span class="font-normal normal-case">({{ group.list.length }})</span>
        </div>
        <div v-if="!group.list.length" class="text-xs text-gray-400 mb-2">None yet.</div>

        <div
          v-for="flow in group.list"
          :key="flow.id"
          class="border rounded mb-2 bg-white"
          :class="flowIssue(flow) ? 'border-pending' : 'border-line'"
        >
          <button
            class="w-full flex items-center gap-2 px-2 py-1.5 text-left cursor-pointer"
            @click="openFlowId = openFlowId === flow.id ? null : flow.id"
          >
            <span class="text-[10px] uppercase px-1 rounded bg-subtle text-body">{{ flow.direction }}</span>
            <span class="text-sm text-ink flex-1 truncate">{{ flow.label || "Unnamed" }}</span>
            <span class="text-xs text-gray-500">{{ flow.amount }} {{ unitLabel(options.units, flow.unitUri) }}</span>
            <span class="text-[10px] text-gray-400">{{ flowClass(model, flow) }}</span>
            <span v-if="flow.determining" class="text-[10px] px-1 rounded bg-highlight text-ink">determining</span>
            <span v-if="flowIssue(flow)" class="text-[10px] text-warning">!</span>
          </button>

          <fieldset v-if="openFlowId === flow.id" :disabled="readOnly" class="px-3 pb-3 pt-1 border-t border-subtle flex flex-col gap-3">
            <div v-if="flowIssue(flow)" class="text-[11px] text-warning">{{ flowIssue(flow) }}</div>

            <div class="grid grid-cols-4 gap-2">
              <label class="flex flex-col gap-1 col-span-2">
                <span class="text-[11px] font-medium">Label</span>
                <input :value="flow.label" type="text" class="input text-xs" @input="renameFlow(flow, $event.target.value)" />
              </label>
              <label class="flex flex-col gap-1">
                <span class="text-[11px] font-medium">Amount</span>
                <input v-model="flow.amount" type="number" step="any" min="0" class="input text-xs" @input="touch" />
              </label>
              <label class="flex flex-col gap-1">
                <span class="text-[11px] font-medium">Unit</span>
                <select :value="flow.unitUri" class="select text-xs" :disabled="Boolean(flow.connectedDppUri)" @change="setFlowUnit(flow, $event.target.value)">
                  <option v-for="u in compatibleUnits(flow)" :key="u.uri" :value="u.uri" class="option">
                    {{ unitOptionLabel(flow, u) }}
                  </option>
                </select>
              </label>
            </div>

            <div class="flex items-center gap-4">
              <label class="flex flex-col gap-1 flex-1">
                <span class="text-[11px] font-medium">Flow type</span>
                <select :value="flowClass(model, flow)" class="select text-xs" @change="setFlowClass(flow, $event.target.value)">
                  <option value="ProductFlow" class="option">Product flow</option>
                  <option value="WasteFlow" class="option">Waste flow</option>
                  <option value="ElementaryFlow" class="option">Elementary flow</option>
                </select>
              </label>

              <label v-if="flow.direction === 'output'" class="flex items-center gap-2 text-xs mt-4">
                <input type="radio" :checked="flow.determining" @change="setDetermining(flow)" />
                Determining output
              </label>
            </div>

            <!-- Elementary flows come from the EF 3.1 index -->
            <div v-if="flowClass(model, flow) === 'ElementaryFlow'" class="flex flex-col gap-1">
              <span class="text-[11px] font-medium">EF 3.1 elementary flow</span>
              <SeeSearchSelect
                endpoint="/api/see/elementary-flows"
                placeholder="Search elementary flows…"
                hint-key="classificationLabel"
                :selected-label="getFlowType(model, flow.flowTypeUri)?.ontologyManaged ? getFlowType(model, flow.flowTypeUri).label : ''"
                @select="selectElementary(flow, $event)"
              />
              <p class="text-[10px] text-gray-400">
                Characterised with EF 3.1 Climate change where a published factor exists, and reported
                separately from the BONSAI background. Flows without a factor stay unresolved.
              </p>
            </div>

            <!-- Where an input comes from, or how a waste output is treated -->
            <div v-if="hasSource(flow)" class="flex flex-col gap-2 border-t border-subtle pt-2">
              <span class="text-[11px] font-medium">{{ flow.direction === "input" ? "Source" : "Treatment" }}</span>
              <div class="flex gap-2">
                <button
                  v-for="mode in [
                    ...(isWaste(flow) ? [] : [{ id: 'activity', label: 'Another activity' }]),
                    ...(isWaste(flow) || flow.direction !== 'input' ? [] : [{ id: 'passport', label: 'Supplier passport' }]),
                    { id: 'bonsai', label: isWaste(flow) ? (flow.direction === 'output' ? 'BONSAI waste treatment' : 'BONSAI waste dataset') : 'BONSAI background' },
                    { id: 'external', label: 'External / not modelled' }
                  ]"
                  :key="mode.id"
                  class="button text-[11px]"
                  :aria-selected="mode.id === 'passport' ? Boolean(flow.connectedDppUri) || connectFor === flow.id : flow.sourceMode === mode.id && !flow.connectedDppUri"
                  @click="mode.id === 'passport' ? (connectFor = flow.id) : setSourceMode(flow, mode.id)"
                >
                  {{ mode.label }}
                </button>
              </div>

              <!-- A connected supplier passport: what it is, and the way back out. -->
              <div v-if="flow.connectedDppUri && connectFor !== flow.id" class="flex items-center gap-2 border border-line rounded p-2 bg-surface">
                <div class="flex-1 text-xs">
                  <div class="font-medium text-ink">Supplied by {{ sourceTitle(flow.connectedDppUri) }}</div>
                  <div class="text-[10px] text-gray-500">
                    {{ model.connectedDpps?.find((s) => s.uri === flow.connectedDppUri)?.fileName || "A product in this catalogue" }} ·
                    {{ flow.amount }} {{ unitLabel(options.units, flow.unitUri) }} per receiving output. Its activities are listed on the left.
                  </div>
                </div>
                <button class="button text-[11px]" @click="connectFor = flow.id">Replace</button>
                <button class="button text-[11px]" @click="applyModel(disconnectSupplier(model, flow.id))">Disconnect</button>
              </div>
              <SeeConnectSupplier
                v-if="connectFor === flow.id"
                :model="flow.connectedDppUri ? disconnectSupplier(model, flow.id) : model"
                :options="options"
                :flow="flow"
                :product="product"
                @connected="applyModel"
                @cancel="connectFor = null"
              />

              <!-- Only other activities can supply this one, so a single-activity system has
                   nothing to offer here. Say why rather than showing an empty dropdown. -->
              <p v-if="flow.sourceMode === 'activity' && !flow.connectedDppUri && !productOutputs(model, active.id).length" class="text-[11px] text-warning">
                No other activity produces a product output yet. Add a second activity with a
                product output, or source this input from BONSAI instead.
              </p>

              <select
                v-if="flow.sourceMode === 'activity' && !flow.connectedDppUri && productOutputs(model, active.id).length"
                class="select text-xs"
                :value="`${flow.sourceActivityId}::${flow.linkedOutputFlowUri}`"
                @change="linkToOutput(flow, $event.target.value)"
              >
                <option value="::" class="option">Select supplying output…</option>
                <option
                  v-for="candidate in productOutputs(model, active.id)"
                  :key="candidate.flow.uri"
                  :value="`${candidate.activity.id}::${candidate.flow.uri}`"
                  class="option"
                >
                  {{ candidate.activity.name }} → {{ candidate.flow.label }}
                  ({{ candidate.flow.amount }} {{ unitLabel(options.units, candidate.flow.unitUri) }})
                </option>
              </select>

              <!-- Same wording as upstream: the two directions are counted differently, and a
                   user modelling treatment twice is the error this guards against. -->
              <p v-if="isWaste(flow) && flow.direction === 'input'" class="text-[10px] text-gray-500">
                This identifies the incoming waste. Its treatment impact is not added here — model
                treatment on the outgoing waste, or as an activity.
              </p>
              <p v-if="isWaste(flow) && flow.direction === 'output'" class="text-[10px] text-gray-500">
                The selected dataset adds the impact of treating this waste, including any recycling
                credit it carries. Don't also model the same treatment as an activity.
              </p>

              <div v-if="flow.sourceMode === 'bonsai'" class="flex flex-col gap-2">
                <!-- Only providers of this flow's class: a product input cannot be supplied by a
                     waste-treatment dataset, and offering them drowns the real answers. Waste also
                     gets the recycling services BONSAI classes as products (see seeDb.js). -->
                <SeeSearchSelect
                  :endpoint="`/api/see/bonsai?class=${flowClass(model, flow) ?? 'ProductFlow'}`"
                  :placeholder="isWaste(flow) ? 'Search BONSAI waste treatment or recycling…' : 'Search BONSAI providers…'"
                  hint-key="code"
                  :selected-label="flow.backgroundProvider?.label ?? ''"
                  @select="selectBonsai(flow, $event)"
                />
                <div v-if="flow.backgroundProvider?.code" class="grid grid-cols-2 gap-2">
                  <label class="flex flex-col gap-1">
                    <span class="text-[11px] font-medium">Region</span>
                    <select
                      :value="flow.backgroundProvider.region"
                      class="select text-xs"
                      @change="pickOffering(flow, { region: $event.target.value })"
                    >
                      <option v-for="r in regionsFor(flow)" :key="r" :value="r" class="option">{{ r }}</option>
                    </select>
                  </label>
                  <label class="flex flex-col gap-1">
                    <span class="text-[11px] font-medium">Reference unit</span>
                    <select
                      :value="flow.backgroundProvider.referenceUnit"
                      class="select text-xs"
                      @change="pickOffering(flow, { referenceUnit: $event.target.value })"
                    >
                      <option v-for="u in unitsFor(flow)" :key="u" :value="u" class="option">{{ u }}</option>
                    </select>
                  </label>
                  <p class="text-[10px] text-gray-400 col-span-2">
                    {{ flow.backgroundProvider.gwp100?.toLocaleString(undefined, { maximumSignificantDigits: 6 }) }}
                    {{ flow.backgroundProvider.emissionUnit }} per {{ flow.backgroundProvider.referenceUnit }}
                  </p>
                  <!-- Some providers offer neither the material's origin, the activity geography,
                       nor a Global row, so we fall back. Say so — it changes the result. -->
                  <p v-if="regionMismatch(flow)" class="text-[10px] text-warning col-span-2">
                    This provider has no
                    {{ [originCode(flow), active.geographyUri?.split("#").pop()].filter(Boolean).join(" / ") }}
                    or Global dataset — {{ flow.backgroundProvider.region }} was chosen. Check it fits your supply chain.
                  </p>
                  <p v-else-if="originCode(flow) && flow.backgroundProvider.region === originCode(flow)" class="text-[10px] text-success col-span-2">
                    Matched to {{ originCode(flow) }}, the origin declared in the DPP.
                  </p>
                </div>
              </div>

              <p v-if="flow.sourceMode === 'external' && needsBackground(model, flow)" class="text-[10px] text-warning">
                Allowed, and the dataset can still be saved — but this flow carries no background
                data, so the background result stays incomplete until it is sourced.
              </p>
            </div>

            <div v-if="!readOnly" class="flex justify-end">
              <button class="button text-[11px] text-danger" @click="removeFlow(flow.id)">Remove flow</button>
            </div>
          </fieldset>
        </div>
      </div>
    </section>

    <section v-else class="flex-1 flex items-center justify-center">
      <div class="max-w-md text-center flex flex-col gap-3">
        <div class="text-sm text-gray-500">No activities yet.</div>
        <p class="text-xs text-gray-400">
          Activities describe how the product is made — that is yours to model. The DPP knows what
          it is made <i>of</i>, so it can give you a starting point: one manufacturing activity with
          an input per declared material and the product as reference output.
        </p>
        <div class="flex gap-2 justify-center">
          <button class="button text-xs" @click="emit('prefill')">Pre-fill from DPP</button>
          <button class="button text-xs" @click="addActivity">Start empty</button>
        </div>
      </div>
    </section>
    </div>
  </div>
</template>

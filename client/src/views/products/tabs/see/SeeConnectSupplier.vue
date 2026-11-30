<script setup>
/**
 * Pick a supplier passport for a product input — one of our products' saved datasets, or a
 * Turtle/JSON-LD file — choose which of its outputs supplies the input, and how much of it.
 * The connection itself is seeConnect.js; this only gathers the choice and previews it.
 */
import { ref, computed } from "vue";
import { useFetcher } from "../../../../composables/useFetcher.js";
import { parseDataset } from "./seeImport.js";
import { connectSupplier, supplierOutputs, supplyClosure, applyBonsaiOfferings } from "./seeConnect.js";
import { adoptSupplierFlowTypes, validationIssues, unitLabel } from "./seeCalc.js";

const props = defineProps({
  model: { type: Object, required: true },
  options: { type: Object, required: true },
  flow: { type: Object, required: true },
  product: { type: Object, default: null }
});
const emit = defineEmits(["connected", "cancel"]);

const { get, post } = useFetcher();
const tab = ref("product");
const error = ref("");
const busy = ref(false);
const products = ref(null);
const source = ref(null); // parsed / fetched supplier model
const provenance = ref({});
const outputUri = ref("");
const amount = ref("");

// A seeded product's dataset is visible to everyone, so it may only draw on other seeded
// products — connecting a private product would publish that private inventory.
async function loadProducts() {
  if (products.value) return;
  const all = (await get("/api/products", {}, true)) ?? [];
  products.value = all.filter(
    (p) => p.product_id !== props.product?.product_id && p.see_status === "Ready" && (props.product?.owned || !p.owned)
  );
}
loadProducts();

function useSource(model, meta) {
  const outputs = supplierOutputs(model);
  if (!outputs.length) throw new Error("This passport has no determining product output to connect.");
  source.value = model;
  provenance.value = meta;
  const preferred = outputs.find(({ flow }) => flow.uri === model.study?.functionalUnit?.referenceFlowUri) ?? outputs[0];
  pickOutput(preferred.flow.uri);
}

function pickOutput(uri) {
  outputUri.value = uri;
  const output = supplierOutputs(source.value).find(({ flow }) => flow.uri === uri)?.flow;
  // Keep the input's quantity when it is already in the output's unit; otherwise ask.
  amount.value = output && output.unitUri === props.flow.unitUri ? String(props.flow.amount) : "";
}

async function chooseProduct(productId) {
  error.value = "";
  source.value = null;
  if (!productId) return;
  busy.value = true;
  try {
    const result = await get(`/api/products/${productId}/see`, {}, true);
    if (!result?.stored) throw new Error("That product has no saved environmental impact dataset.");
    const model = adoptSupplierFlowTypes(result.dataset);
    const open = validationIssues(model, props.options);
    if (open.length) throw new Error(`That product's dataset has ${open.length} open issue(s) — finish it before connecting it. First: ${open[0]}`);
    const p = products.value.find((x) => x.product_id === productId);
    useSource(model, { title: p?.name || model.dataset.title, productId });
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}

async function chooseFile(event) {
  error.value = "";
  source.value = null;
  const file = event.target.files?.[0];
  if (!file) return;
  busy.value = true;
  try {
    const model = parseDataset(await file.text());
    const uris = model.dataset.activities.flatMap((a) => a.flows).map((f) => f.sourceMode === "bonsai" && f.providerActivityUri).filter(Boolean);
    if (uris.length) {
      const byActivity = await post("/api/see/bonsai/by-activity", { uris }, {}, true);
      if (!byActivity) throw new Error("Could not look up the file's BONSAI sources.");
      applyBonsaiOfferings(model, byActivity, props.options.units);
    }
    useSource(model, { title: model.dataset.title, fileName: file.name });
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
    event.target.value = "";
  }
}

const outputs = computed(() => (source.value ? supplierOutputs(source.value) : []));
const selectedOutput = computed(() => outputs.value.find(({ flow }) => flow.uri === outputUri.value)?.flow ?? null);

const preview = computed(() => {
  if (!source.value || !outputUri.value) return "";
  try {
    const closure = supplyClosure(source.value, outputUri.value);
    const flows = closure.activities.flatMap((a) => a.flows);
    const unresolved = flows.filter((f) => f.sourceMode === "bonsai" && !f.backgroundProvider).length;
    return (
      `${closure.activities.length} of ${source.value.dataset.activities.length} activities supply this output and will be copied in, read-only. ` +
      `Reference output: ${closure.output.amount} ${unitLabel(props.options.units, closure.output.unitUri)}.` +
      (unresolved ? ` ${unresolved} BONSAI source(s) could not be matched to the catalogue and will show as unresolved.` : "")
    );
  } catch (e) {
    return e.message;
  }
});

function connect() {
  error.value = "";
  try {
    emit("connected", connectSupplier(props.model, props.flow.id, source.value, outputUri.value, amount.value, provenance.value));
  } catch (e) {
    error.value = e.message;
  }
}
</script>

<template>
  <div class="flex flex-col gap-2 border border-line rounded p-2 bg-surface">
    <div class="flex gap-2">
      <button class="button text-[11px]" :aria-selected="tab === 'product'" @click="tab = 'product'">From a product here</button>
      <button class="button text-[11px]" :aria-selected="tab === 'file'" @click="tab = 'file'">Upload a passport file</button>
      <button class="button text-[11px] ml-auto" @click="emit('cancel')">Cancel</button>
    </div>

    <template v-if="tab === 'product'">
      <select class="select text-xs" :disabled="busy" @change="chooseProduct($event.target.value)">
        <option value="" class="option">Select a product with a ready dataset…</option>
        <option v-for="p in products ?? []" :key="p.product_id" :value="p.product_id" class="option">
          {{ p.name }} — {{ p.product_group }}
        </option>
      </select>
      <p v-if="products && !products.length" class="text-[10px] text-gray-500">
        No other product has a dataset marked Ready{{ product?.owned ? "" : " among the shared products" }}.
      </p>
    </template>
    <template v-else>
      <input type="file" accept=".ttl,.jsonld,.json" class="text-xs" :disabled="busy" @change="chooseFile" />
      <p class="text-[10px] text-gray-500">A Turtle or JSON-LD export from this calculator or the PEFDPP Dataset Builder.</p>
    </template>

    <div v-if="busy" class="text-[11px] text-gray-500">Reading…</div>

    <template v-if="source">
      <div class="text-xs font-medium text-ink">{{ provenance.title }}</div>
      <label class="flex flex-col gap-1">
        <span class="text-[11px] font-medium">Supplying output</span>
        <select class="select text-xs" :value="outputUri" @change="pickOutput($event.target.value)">
          <option v-for="o in outputs" :key="o.flow.uri" :value="o.flow.uri" class="option">{{ o.activity.name }} → {{ o.flow.label }}</option>
        </select>
      </label>
      <label class="flex flex-col gap-1">
        <span class="text-[11px] font-medium">Quantity needed per {{ flow.label || "receiving output" }}</span>
        <div class="flex items-center gap-2">
          <input v-model="amount" type="number" step="any" min="0" class="input text-xs w-32" />
          <span class="text-xs text-gray-500">{{ unitLabel(options.units, selectedOutput?.unitUri) }}</span>
        </div>
      </label>
      <p class="text-[10px] text-gray-500">{{ preview }}</p>
      <details v-if="source.study?.functionalUnit?.whatProvided || source.study?.scope?.limitation" class="text-[10px] text-gray-500">
        <summary class="cursor-pointer">Supplier's study context</summary>
        <p v-for="t in [source.study.functionalUnit?.whatProvided, source.study.scope?.assumption, source.study.scope?.limitation].filter(Boolean)" :key="t" class="mt-1">{{ t }}</p>
      </details>
      <p class="text-[10px] text-gray-500">
        The supplier's inventory is copied into this dataset as it is now. If it changes later, replace the connection to pick that up.
      </p>
      <div class="flex justify-end">
        <button class="button text-xs" :disabled="!(Number(amount) > 0)" @click="connect">Connect</button>
      </div>
    </template>

    <p v-if="error" class="text-[11px] text-danger">{{ error }}</p>
  </div>
</template>

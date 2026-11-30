<script setup>
import { ref, computed, watch } from "vue";
import Popup from "../../components/Popup.vue";
import { useFetcher } from "../../composables/useFetcher.js";

/**
 * Edit the core fields of a product the user owns.
 *
 * These are the columns the grid, the RE calculators and the SEE pre-fill read — product_group
 * decides which calculators apply, and weight plus materials drive the pre-fill. The DPP
 * sections in the Details tab are a separate, schema-driven surface and are not edited here.
 */
const props = defineProps({
  show: Boolean,
  product: { type: Object, default: null }
});

const emit = defineEmits(["on-close", "saved"]);

const { status, get, patch, del } = useFetcher();

const form = ref(null);
const groups = ref([]);
const materialSuggestions = ref([]);
const confirmingDelete = ref(false);

// Free-text with the unit inline, matching how the seeder writes them ("7.15 kg").
const TEXT_FIELDS = [
  { key: "name", label: "Product name", placeholder: "Untitled product" },
  { key: "manufacturer_name", label: "Manufacturer", placeholder: "" },
  { key: "weight", label: "Weight", placeholder: "1.85 kg" },
  { key: "dimensions", label: "Dimensions", placeholder: "36x25x2 cm" },
  { key: "volume", label: "Volume", placeholder: "0.018 m³" },
  { key: "gtin14", label: "GTIN-14", placeholder: "14 digits" }
];

watch(
  () => [props.show, props.product?.product_id],
  async ([show]) => {
    if (!show || !props.product) return;
    if (!groups.value.length) groups.value = (await get("/api/products/groups", {}, true)) ?? [];
    // Suggestions only — the field stays free text, so a material nobody has used yet is fine.
    if (!materialSuggestions.value.length) materialSuggestions.value = (await get("/api/products/materials", {}, true)) ?? [];

    // Work on a copy so Cancel really cancels.
    form.value = {
      name: props.product.name ?? "",
      product_group: props.product.product_group ?? groups.value[0] ?? "",
      manufacturer_name: props.product.manufacturer_name ?? "",
      manufacturing_date: props.product.manufacturing_date ?? "",
      dpp_issue_date: props.product.dpp_issue_date ?? "",
      weight: props.product.weight ?? "",
      dimensions: props.product.dimensions ?? "",
      volume: props.product.volume ?? "",
      gtin14: props.product.gtin14 ?? "",
      material_identification: (props.product.material_identification ?? []).map((m) => ({ ...m }))
    };
    confirmingDelete.value = false;
  },
  { immediate: true }
);

const groupChanged = computed(() => form.value && props.product && form.value.product_group !== props.product.product_group);

const percentTotal = computed(() =>
  (form.value?.material_identification ?? []).reduce((sum, m) => sum + (parseFloat(m.percentage) || 0), 0)
);

/**
 * Fields a product needs to be useful, as opposed to valid. Missing ones do not block saving —
 * the PM's ask was a record you create empty and refine — but the form says what is still
 * missing and why, so nobody discovers an empty SEE pre-fill the hard way.
 */
const missing = computed(() => {
  const f = form.value;
  if (!f) return [];
  const out = [];
  if (!f.weight.trim()) out.push("Weight — sets the functional unit for Environmental Impacts");
  if (!f.material_identification.some((m) => m.material?.trim())) out.push("Materials — become the input flows for Environmental Impacts");
  if (!f.manufacturer_name.trim()) out.push("Manufacturer — shown in the grid and the passport");
  if (!f.manufacturing_date) out.push("Manufacturing date — shown in the passport");
  return out;
});

// Blocking problems. Mirrors REQUIRED_FIELDS in productsDb.js, which is the authority.
const issues = computed(() => {
  const f = form.value;
  if (!f) return [];
  const out = [];
  if (!f.name.trim()) out.push("Product name is required.");
  if (!f.product_group) out.push("Choose a product group.");
  if (f.gtin14 && !/^\d{14}$/.test(f.gtin14.trim())) out.push("GTIN-14 must be exactly 14 digits.");
  f.material_identification.forEach((m, i) => {
    if (!m.material?.trim()) out.push(`Material ${i + 1} needs a name.`);
    if (m.country_code && !/^[A-Za-z]{2}$/.test(m.country_code.trim())) {
      out.push(`Material ${i + 1}: country code must be two letters, e.g. DE.`);
    }
  });
  return out;
});

function addMaterial() {
  form.value.material_identification.push({ material: "", percentage: "", country_code: "" });
}
const removeMaterial = (i) => form.value.material_identification.splice(i, 1);

async function save() {
  if (issues.value.length) return;
  const f = form.value;
  const body = {
    ...f,
    gtin14: f.gtin14.trim() || null,
    country_code: undefined,
    material_identification: f.material_identification
      .filter((m) => m.material?.trim())
      .map((m) => ({
        material: m.material.trim(),
        percentage: m.percentage?.trim() || "",
        country_code: (m.country_code || "").trim().toUpperCase()
      }))
  };
  // Empty strings mean "not set" for these, not an empty value.
  for (const key of ["manufacturer_name", "manufacturing_date", "dpp_issue_date", "weight", "dimensions", "volume"]) {
    if (body[key] === "") body[key] = null;
  }

  const updated = await patch(`/api/products/${props.product.product_id}`, body);
  if (updated) {
    emit("saved", updated);
    emit("on-close");
  }
}

async function remove() {
  const ok = await del(`/api/products/${props.product.product_id}`);
  if (ok) {
    emit("saved", null);
    emit("on-close");
  }
}
</script>

<template>
  <Popup :title="product?.name || 'Product'" :show="show" :status="status" :layer="1" @on-close="emit('on-close')" class="w-[46rem]! max-w-[95%]!">
    <div v-if="form" class="flex flex-col gap-4 overflow-auto p-1">
      <p class="text-xs text-gray-500">
        Editing the product record. The Details tab shows the digital product passport, which is
        maintained separately.
      </p>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label v-for="f in TEXT_FIELDS.slice(0, 2)" :key="f.key" class="flex flex-col gap-1">
          <span class="text-xs font-medium">{{ f.label }}</span>
          <input v-model="form[f.key]" type="text" :placeholder="f.placeholder" class="input text-sm" />
        </label>

        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Product group</span>
          <select v-model="form.product_group" class="select text-sm">
            <option v-for="g in groups" :key="g" :value="g" class="option">{{ g }}</option>
          </select>
          <span v-if="groupChanged" class="text-[11px] text-warning">
            Changing the group rebuilds which R-strategy indicators apply — answers for indicators that
            no longer apply are discarded.
          </span>
        </label>

        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Serial number</span>
          <input :value="product.sn" type="text" class="input text-sm bg-surface" disabled />
          <span class="text-[11px] text-gray-400">Assigned when the product was created.</span>
        </label>

        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">Manufacturing date</span>
          <input v-model="form.manufacturing_date" type="date" class="input text-sm" />
        </label>

        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium">DPP issue date</span>
          <input v-model="form.dpp_issue_date" type="date" class="input text-sm" />
        </label>

        <label v-for="f in TEXT_FIELDS.slice(2)" :key="f.key" class="flex flex-col gap-1">
          <span class="text-xs font-medium">{{ f.label }}</span>
          <input v-model="form[f.key]" type="text" :placeholder="f.placeholder" class="input text-sm" />
        </label>
      </div>

      <!-- Materials: what the SEE pre-fill turns into input flows. -->
      <fieldset class="border border-line rounded bg-white p-3 flex flex-col gap-2">
        <legend class="text-sm font-semibold px-1">Material composition</legend>
        <p class="text-[11px] text-gray-500">
          Each material becomes an input flow in the Environmental Impacts tab; the country biases which BONSAI
          regional dataset is picked. Names are free text — the list only suggests what is already
          in use, so the same material does not end up spelled two ways.
        </p>

        <datalist id="known-materials">
          <option v-for="name in materialSuggestions" :key="name" :value="name" />
        </datalist>

        <div v-if="!form.material_identification.length" class="text-xs text-gray-400">None yet.</div>

        <div v-for="(m, i) in form.material_identification" :key="i" class="grid grid-cols-12 gap-2 items-center">
          <input v-model="m.material" type="text" placeholder="Steel" list="known-materials" class="input text-xs col-span-6" />
          <input v-model="m.percentage" type="text" placeholder="60%" class="input text-xs col-span-3" />
          <input v-model="m.country_code" type="text" placeholder="DE" maxlength="2" class="input text-xs col-span-2 uppercase" />
          <button class="button text-xs col-span-1 text-danger" @click="removeMaterial(i)">✕</button>
        </div>

        <div class="flex items-center justify-between">
          <button class="button text-xs" @click="addMaterial">+ Material</button>
          <span v-if="form.material_identification.length" class="text-[11px]"
                :class="Math.abs(percentTotal - 100) < 0.01 ? 'text-gray-400' : 'text-warning'">
            {{ percentTotal }}% total{{ Math.abs(percentTotal - 100) < 0.01 ? "" : " — usually adds up to 100%" }}
          </span>
        </div>
      </fieldset>

      <div v-if="issues.length" class="border border-pending bg-warning/10 rounded px-3 py-2">
        <div class="text-xs font-semibold text-body mb-1">Fix before saving</div>
        <ul class="text-[11px] text-body list-disc pl-4 space-y-0.5">
          <li v-for="issue in issues" :key="issue">{{ issue }}</li>
        </ul>
      </div>

      <div v-else-if="missing.length" class="border border-line bg-surface rounded px-3 py-2">
        <div class="text-xs font-semibold text-body mb-1">
          Can be saved, but {{ missing.length }} thing{{ missing.length === 1 ? "" : "s" }} left to fill in
        </div>
        <ul class="text-[11px] text-gray-500 list-disc pl-4 space-y-0.5">
          <li v-for="m in missing" :key="m">{{ m }}</li>
        </ul>
      </div>

      <div v-if="confirmingDelete" class="border border-danger bg-danger/10 rounded px-3 py-2 flex items-center gap-3">
        <span class="text-xs text-body">Delete this product and everything assessed against it?</span>
        <button class="button text-xs text-danger" @click="remove">Delete permanently</button>
        <button class="button text-xs" @click="confirmingDelete = false">Cancel</button>
      </div>

      <div class="flex items-center justify-between border-t border-line pt-3">
        <button class="button text-xs text-danger" @click="confirmingDelete = true">Delete product</button>
        <div class="flex gap-2">
          <button class="button text-sm" @click="emit('on-close')">Cancel</button>
          <button class="button text-sm" :disabled="issues.length > 0" @click="save">Save</button>
        </div>
      </div>
    </div>
  </Popup>
</template>

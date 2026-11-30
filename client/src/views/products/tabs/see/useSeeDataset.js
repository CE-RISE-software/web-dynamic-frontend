import { ref, computed } from "vue";
import { useFetcher } from "../../../../composables/useFetcher.js";
import { slug, graphUris } from "./seeExport.js";
import { climateReport, validationIssues, validationIssuesByStep, determiningProductOutputs, adoptSupplierFlowTypes } from "./seeCalc.js";

/**
 * SEE dataset state for one product: reference options, the authored model, and save/load.
 *
 * Options are fetched once per session and shared — they are ~250 KB of static reference data
 * and identical for every product.
 */

const options = ref(null);
let optionsPromise = null;

export function useSeeDataset() {
  const { status, get, post } = useFetcher();
  const model = ref(null);
  const stored = ref(false);
  const saveStatus = ref(""); // "" | "saving" | "saved" | "error" — transient feedback
  // The persisted assessment status: "No Data" | "In Progress" | "Ready". Same vocabulary as
  // the RE calculators and the SEE column in the products grid.
  const datasetStatus = ref("No Data");
  const dirty = ref(false);

  async function loadOptions() {
    if (options.value) return options.value;
    // Only keep the promise once it actually succeeded — caching a failed fetch left the tab
    // stuck on "Loading…" until a full page reload.
    optionsPromise ??= get("/api/see/options", {}, true)
      .then((data) => {
        if (!data) throw new Error("options unavailable");
        options.value = data;
        return data;
      })
      .catch((error) => {
        optionsPromise = null;
        throw error;
      });
    return optionsPromise;
  }

  const loadError = ref("");

  async function load(productId) {
    loadError.value = "";
    try {
      await loadOptions();
    } catch {
      loadError.value = "Could not load the environmental impact reference data.";
      return;
    }
    const result = await get(`/api/products/${productId}/see`, {}, true);
    if (!result) {
      loadError.value = "Could not load this product's environmental impact dataset.";
      return;
    }
    stored.value = result.stored;
    datasetStatus.value = result.status ?? "No Data";
    model.value = adoptSupplierFlowTypes(result.dataset);
    dirty.value = false;
  }

  async function resetToPrefill(productId) {
    const result = await post(`/api/products/${productId}/see/prefill`, {}, {}, true);
    if (!result) return;
    stored.value = false;
    datasetStatus.value = result.status ?? "No Data";
    model.value = result.dataset;
    dirty.value = true;
  }

  async function save(productId, { markReady = false } = {}) {
    if (!model.value) return;
    saveStatus.value = "saving";
    const result = await post(
      `/api/products/${productId}/see`,
      { dataset: model.value, status: markReady ? "Ready" : "In Progress" },
      {},
      true
    );

    if (result) {
      stored.value = true;
      datasetStatus.value = result.status ?? datasetStatus.value;
      dirty.value = false;
      saveStatus.value = "saved";
      setTimeout(() => (saveStatus.value = ""), 2000);
    } else {
      saveStatus.value = "error";
    }
    return result;
  }

  const touch = () => {
    dirty.value = true;
  };

  // ── Identifier handling ────────────────────────────────────────────────────
  // Per Francesco (Empa): a new dataset's URI follows its title until the user edits an
  // identifier by hand; after that it is frozen, so renaming never re-identifies a saved
  // dataset. `uriLocked` records which side of that line we are on.

  function retitle(title) {
    const m = model.value;
    m.dataset.title = title;
    if (m.uriLocked) return touch();

    const base = `https://w3id.org/cerise-see/datasets/${slug(title)}#`;
    const rebase = (uri, fallbackLocal) => `${base}${uri ? uri.split("#").pop() : fallbackLocal}`;

    m.dataset.namespace = base;
    m.dataset.uri = `${base}${slug(title)}-dataset`;
    m.productSystem.uri = rebase(m.productSystem.uri, "product-system");
    m.study.uri = rebase(m.study.uri, "pef-study");
    for (const key of ["goal", "scope", "functionalUnit", "systemBoundary"]) {
      m.study[key].uri = rebase(m.study[key].uri, key);
    }
    m.study.goal.commissionerUri = rebase(m.study.goal.commissionerUri, "commissioner");
    m.study.goal.verifierUri = rebase(m.study.goal.verifierUri, "verifier");
    touch();
  }

  /** Called when the user edits any identifier by hand — freezes URIs from then on. */
  function lockUris() {
    model.value.uriLocked = true;
    touch();
  }

  // ── Derived ────────────────────────────────────────────────────────────────

  const units = computed(() => options.value?.units ?? []);
  const report = computed(() =>
    model.value && options.value ? climateReport(model.value, units.value, options.value.climateFactors) : null
  );
  const issuesByStep = computed(() =>
    model.value ? validationIssuesByStep(model.value, options.value) : { dataset: [], activities: [], scope: [] }
  );
  const issues = computed(() => (model.value ? validationIssues(model.value, options.value) : []));
  const referenceChoices = computed(() => (model.value ? determiningProductOutputs(model.value) : []));
  const namespace = computed(() => (model.value ? graphUris(model.value).namespace : ""));

  return {
    status, saveStatus, datasetStatus, dirty, stored, model, options, loadError,
    units, report, issues, issuesByStep, referenceChoices, namespace,
    load, save, resetToPrefill, loadOptions, touch, retitle, lockUris
  };
}

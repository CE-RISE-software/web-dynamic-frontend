<script setup>
import { ref, computed, watch } from "vue";
import { CHART_WIDGETS } from "./widgets/chartWidgets.js";
import CustomChartWidget from "./widgets/CustomChartWidget.vue";
import { arrayGroupsFrom, scalarFieldsFrom, describeChart, looksLikeQuantity, chartStillValid, CHART_TYPES } from "./widgets/customChart.js";

const props = defineProps({
  schemaMap:      Object,
  dppData:        Object,
  schemaLoaded:   Boolean,
  productDetails: Object
});

// ── Constants ──────────────────────────────────────────────────────────────────
const STORAGE_KEY = "dpp-view-config";
const OLD_KEY     = "dpp-unified-config";

const BUILTIN_SECTIONS = [
  { id: "general-information",      label: "General Information" },
  { id: "material-composition",     label: "Material & Composition" },
  { id: "instructions-maintenance", label: "Instructions, Maintenance & Lifecycle" },
  { id: "compliance",               label: "Compliance" },
  { id: "see",                      label: "Environmental Impacts" },
  { id: "r-strategies",             label: "R-Strategy Indicators" }
];

// ── State ──────────────────────────────────────────────────────────────────────
// sections: ordered array of
//   { kind: "builtin", id, visible: true }
//   { kind: "custom",  id, label, visible: true, items: [...] }
const sections      = ref([]);
const activeSectionId = ref(null);
const configuring   = ref(false);

// Configure-mode state
const configActiveSectionId = ref(null); // which section is selected in configure sidebar
const editingListCard        = ref(null); // list-card being created/edited in custom section editor
const editingSectionId       = ref(null); // schema section nav inside list-card editor / field picker
const newSectionLabel        = ref("");   // input for creating a new custom section
const renamingId             = ref(null); // id of custom section being renamed
const renamingLabel          = ref("");

// Card picker sub-tab within custom section editor
const cardPickerTab = ref("fields"); // "fields" | "list-cards" | "widgets" | "charts"

// ── Custom chart builder ──────────────────────────────────────────────────────
// The options come from the schema, so every array group upstream adds is chartable without
// touching this file.
const editingChart = ref(null);

const chartSources = computed(() => arrayGroupsFrom(props.schemaMap));

const chartSourceOf = (draft) =>
  chartSources.value.find((g) => g.sectionId === draft?.sectionId && g.groupId === draft?.groupId) ?? null;

/** Any column can group rows. */
const groupByOptions = (draft) => chartSourceOf(draft)?.columns ?? [];

/**
 * A column can only be summed if it actually holds numbers in this product. Declared types do
 * not help — percentage is a string in the schema — so this is decided from the data, which
 * also keeps "Total Country of Origin" out of the dropdown.
 */
const valueOptions = (draft) => {
  const rows = props.dppData?.[draft?.sectionId]?.[draft?.groupId] ?? [];
  return (chartSourceOf(draft)?.columns ?? [])
    .filter((c) => c.id !== draft?.groupBy)
    .filter((c) => c.type !== "date")
    .filter((c) => rows.some((row) => looksLikeQuantity(row?.[c.id])));
};

const scalarSources = computed(() => scalarFieldsFrom(props.schemaMap, props.dppData));

/** Scalar options grouped by their section, so the picker reads like the passport. */
const scalarsBySection = computed(() => {
  const out = new Map();
  for (const field of scalarSources.value) {
    if (!out.has(field.sectionLabel)) out.set(field.sectionLabel, []);
    out.get(field.sectionLabel).push(field);
  }
  return [...out.entries()].map(([label, fields]) => ({ label, fields }));
});

const isScalarChart = (draft) => draft?.mode === "scalars";

const scalarChosen = (draft, field) =>
  (draft?.fields ?? []).some((f) => f.sectionId === field.sectionId && f.groupId === field.groupId && f.fieldId === field.fieldId);

function toggleScalar(draft, field) {
  draft.fields ??= [];
  const idx = draft.fields.findIndex(
    (f) => f.sectionId === field.sectionId && f.groupId === field.groupId && f.fieldId === field.fieldId
  );
  if (idx === -1) draft.fields.push({ sectionId: field.sectionId, groupId: field.groupId, fieldId: field.fieldId });
  else draft.fields.splice(idx, 1);
}

/** Switching mode keeps the title and chart type; the source settings do not carry over. */
function setChartMode(draft, mode) {
  draft.mode = mode;
  if (mode === "scalars") draft.fields ??= [];
}

function newChart() {
  const first = chartSources.value[0];
  editingChart.value = {
    kind: "chart",
    id: `chart-${Date.now()}`,
    title: "",
    chartType: "bar",
    mode: "list",
    fields: [],
    sectionId: first?.sectionId ?? "",
    groupId: first?.groupId ?? "",
    groupBy: first?.columns?.[0]?.id ?? "",
    valueField: ""
  };
}

function editChart(item) {
  editingChart.value = { ...item };
}

/** Changing the source invalidates the column choices, so reset them to that group's first. */
function onChartSourceChange(draft, value) {
  const [sectionId, groupId] = value.split("::");
  draft.sectionId = sectionId;
  draft.groupId = groupId;
  draft.groupBy = chartSourceOf(draft)?.columns?.[0]?.id ?? "";
  draft.valueField = "";
}

/** A list chart needs a group-by; a comparison needs at least one field. */
const chartIsComplete = (draft) =>
  isScalarChart(draft) ? (draft?.fields ?? []).length > 0 : Boolean(draft?.groupBy);

function removeChart(customSecId, chartId) {
  const section = sections.value.find((s) => s.id === customSecId);
  if (!section) return;
  const idx = section.items.findIndex((i) => i.kind === "chart" && i.id === chartId);
  if (idx !== -1) section.items.splice(idx, 1);
  persist();
}

// Switching the group-by column may remove the current measure from the list; drop it rather
// than save a chart that sums a column no longer on offer.
watch(
  () => editingChart.value && [editingChart.value.groupBy, editingChart.value.groupId],
  () => {
    const draft = editingChart.value;
    if (!draft?.valueField) return;
    if (!valueOptions(draft).some((c) => c.id === draft.valueField)) draft.valueField = "";
  }
);

function saveChart(customSecId) {
  const draft = editingChart.value;
  if (!chartIsComplete(draft)) return;

  const section = sections.value.find((s) => s.id === customSecId);
  if (!section) return;

  const existing = section.items.findIndex((i) => i.kind === "chart" && i.id === draft.id);
  if (existing === -1) section.items.push({ ...draft });
  else section.items[existing] = { ...draft };

  editingChart.value = null;
  persist();
}

// ── Persist ────────────────────────────────────────────────────────────────────
function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ sections: sections.value }));
}

// ── Default sections list (used when nothing is stored) ───────────────────────
function defaultSections() {
  return BUILTIN_SECTIONS.map((s) => ({ kind: "builtin", id: s.id, visible: true }));
}

// ── Load + migrate ─────────────────────────────────────────────────────────────
function validateItem(item, schemaMap) {
  if (item.kind === "widget")    return CHART_WIDGETS.some((w) => w.id === item.id);
  if (item.kind === "chart")     return chartStillValid(item, schemaMap);
  if (item.kind === "list-card") return !!item.id && item.title != null && Array.isArray(item.fields);
  if (item.kind === "field") {
    const schema = schemaMap[item.sectionId];
    if (!schema) return false;
    const group = schema.groups?.find((g) => g.id === item.groupId);
    if (!group || group.type === "array") return false;
    return group.fields?.some((f) => f.id === item.fieldId);
  }
  return false;
}

function ensureBuiltins(secs) {
  const existing = new Set(secs.filter((s) => s.kind === "builtin").map((s) => s.id));
  BUILTIN_SECTIONS.forEach((b) => {
    if (!existing.has(b.id)) secs.push({ kind: "builtin", id: b.id, visible: true });
  });
  return secs;
}

// ── Load sections eagerly (synchronous, no schema needed for structure) ────────
function loadSections() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      sections.value = ensureBuiltins(parsed.sections ?? []);
      setDefaultActiveSection();
      return;
    } catch { /* fall through */ }
  }

  // Migrate from dpp-unified-config (structure only — items validated later)
  const oldRaw = localStorage.getItem(OLD_KEY);
  if (oldRaw) {
    try {
      const old = JSON.parse(oldRaw);
      const secs = defaultSections();
      (old.hiddenSections ?? []).forEach((id) => {
        const s = secs.find((s) => s.id === id);
        if (s) s.visible = false;
      });
      const oldItems = (old.items ?? []);
      if (oldItems.length > 0) {
        secs.unshift({ kind: "custom", id: "migrated-dashboard", label: "My Dashboard", visible: true, items: oldItems });
      }
      sections.value = secs;
      persist();
      setDefaultActiveSection();
      return;
    } catch { /* fall through */ }
  }

  sections.value = defaultSections();
  setDefaultActiveSection();
}

// Load immediately during setup — no watcher timing issues on re-mount
loadSections();

// Once schema is loaded, validate custom section items (strip invalid fields)
watch(
  () => props.schemaLoaded,
  (loaded) => {
    if (!loaded) return;
    sections.value = sections.value.map((s) => {
      if (s.kind !== "custom") return s;
      return { ...s, items: s.items.filter((i) => validateItem(i, props.schemaMap)) };
    });
    persist();
  }
);

// ── Active section helpers ─────────────────────────────────────────────────────
const visibleSections = computed(() => sections.value.filter((s) => s.visible));

function setDefaultActiveSection() {
  const first = sections.value.find((s) => s.visible);
  activeSectionId.value = first?.id ?? null;
}

const activeSection = computed(() =>
  sections.value.find((s) => s.id === activeSectionId.value) ?? null
);

function builtinLabel(id) {
  return BUILTIN_SECTIONS.find((s) => s.id === id)?.label ?? id;
}

function sectionLabel(s) {
  return s.kind === "custom" ? s.label : builtinLabel(s.id);
}

// ── Built-in section data helpers ─────────────────────────────────────────────
function getSectionSchema(id)            { return props.schemaMap[id] ?? null; }
function getScalarGroups(id)             { return getSectionSchema(id)?.groups?.filter((g) => g.type !== "array") ?? []; }
function getArrayGroups(id)              { return getSectionSchema(id)?.groups?.filter((g) => g.type === "array") ?? []; }
function fieldValue(secId, grpId, fldId) {
  const v = props.dppData?.[secId]?.[grpId]?.[fldId];
  return v !== undefined && v !== null && v !== "" ? v : "—";
}
function arrayValue(secId, grpId) { return props.dppData?.[secId]?.[grpId] ?? []; }

// ── Custom section card resolution ────────────────────────────────────────────
function resolveField(sectionId, groupId, fieldId) {
  const schema = props.schemaMap[sectionId];
  const group  = schema?.groups?.find((g) => g.id === groupId);
  const field  = group?.fields?.find((f) => f.id === fieldId);
  const rawVal = props.dppData?.[sectionId]?.[groupId]?.[fieldId];
  return {
    sectionLabel: schema?.label ?? sectionId,
    groupLabel:   group?.label  ?? groupId,
    fieldLabel:   field?.label  ?? fieldId,
    fieldType:    field?.type   ?? "string",
    value:        rawVal !== undefined && rawVal !== null && rawVal !== "" ? rawVal : "—"
  };
}

function resolveItem(item) {
  if (item.kind === "widget")    return { kind: "widget",    id: item.id, def: CHART_WIDGETS.find((w) => w.id === item.id) };
  if (item.kind === "chart")     return { kind: "chart", config: item };
  if (item.kind === "list-card") return { kind: "list-card", id: item.id, title: item.title,
    fields: item.fields.map((f) => resolveField(f.sectionId, f.groupId, f.fieldId)) };
  return { kind: "field", ...resolveField(item.sectionId, item.groupId, item.fieldId) };
}

const resolvedActiveItems = computed(() => {
  const sec = activeSection.value;
  if (!sec || sec.kind !== "custom") return [];
  return (sec.items ?? []).map(resolveItem);
});

// ── Configure mode: section management ────────────────────────────────────────
const configActiveSection = computed(() =>
  sections.value.find((s) => s.id === configActiveSectionId.value) ?? null
);

function openConfigure() {
  configActiveSectionId.value = sections.value[0]?.id ?? null;
  editingListCard.value = null;
  cardPickerTab.value   = "fields";
  configuring.value     = true;
}

function closeConfigure() {
  editingListCard.value = null;
  configuring.value     = false;
  // Ensure active section is still visible after config changes
  if (!activeSectionId.value || !visibleSections.value.find((s) => s.id === activeSectionId.value)) {
    setDefaultActiveSection();
  }
}

function toggleSectionVisible(id) {
  const s = sections.value.find((s) => s.id === id);
  if (s) { s.visible = !s.visible; persist(); }
}

function addCustomSection() {
  const label = newSectionLabel.value.trim();
  if (!label) return;
  const id = `custom-${Date.now()}`;
  sections.value.push({ kind: "custom", id, label, visible: true, items: [] });
  newSectionLabel.value = "";
  configActiveSectionId.value = id;
  persist();
}

function deleteCustomSection(id) {
  const idx = sections.value.findIndex((s) => s.id === id);
  if (idx !== -1) {
    sections.value.splice(idx, 1);
    if (configActiveSectionId.value === id) {
      configActiveSectionId.value = sections.value[0]?.id ?? null;
    }
    persist();
  }
}

function startRenaming(s) {
  renamingId.value    = s.id;
  renamingLabel.value = s.label;
}

function commitRename(id) {
  const label = renamingLabel.value.trim();
  if (label) {
    const s = sections.value.find((s) => s.id === id);
    if (s) { s.label = label; persist(); }
  }
  renamingId.value = null;
}

// ── Configure mode: section drag-to-reorder ───────────────────────────────────
const secDragIdx  = ref(null);
const secDropIdx  = ref(null);
const secDragActive = ref(false);

function onSecDragStart(idx) { secDragIdx.value = idx; setTimeout(() => { secDragActive.value = true; }, 0); }
function onSecDragOver(idx)  { if (secDragIdx.value !== null && secDragIdx.value !== idx) secDropIdx.value = idx; }
function onSecDrop(idx) {
  if (secDragIdx.value === null || secDragIdx.value === idx) return;
  const arr = [...sections.value];
  const [moved] = arr.splice(secDragIdx.value, 1);
  arr.splice(idx, 0, moved);
  sections.value = arr;
  persist();
}
function onSecDragEnd() { secDragIdx.value = null; secDropIdx.value = null; secDragActive.value = false; }

// ── Configure mode: import / export setup ─────────────────────────────────────
const importInput = ref(null);  // hidden <input type="file"> ref
const importError = ref("");

function exportSetup() {
  const payload = {
    type:     "dpp-view-config",
    version:  1,
    exportedAt: new Date().toISOString(),
    sections: sections.value
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = `dashboard-setup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Normalize an imported sections array into valid section objects.
function sanitizeImportedSections(raw) {
  if (!Array.isArray(raw)) throw new Error("Missing sections array");
  const clean = [];
  for (const s of raw) {
    if (!s || typeof s !== "object" || !s.id) continue;
    if (s.kind === "custom") {
      const items = Array.isArray(s.items)
        ? s.items.filter((i) => i && typeof i === "object" && i.kind)
        : [];
      clean.push({
        kind: "custom",
        id: String(s.id),
        label: typeof s.label === "string" && s.label.trim() ? s.label : "Custom section",
        visible: s.visible !== false,
        items
      });
    } else {
      clean.push({ kind: "builtin", id: String(s.id), visible: s.visible !== false });
    }
  }
  return clean;
}

function triggerImport() {
  importError.value = "";
  importInput.value?.click();
}

function resetSetup() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(OLD_KEY);
  sections.value = defaultSections();
  importError.value = "";
  editingListCard.value = null;
  configActiveSectionId.value = sections.value[0]?.id ?? null;
  setDefaultActiveSection();
}

function onImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = ""; // allow re-importing the same file
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const rawSections = Array.isArray(parsed) ? parsed : parsed.sections;
      let next = ensureBuiltins(sanitizeImportedSections(rawSections));
      // Drop items that no longer match the current schema
      if (props.schemaLoaded) {
        next = next.map((s) =>
          s.kind === "custom"
            ? { ...s, items: s.items.filter((i) => validateItem(i, props.schemaMap)) }
            : s
        );
      }
      sections.value = next;
      persist();
      configActiveSectionId.value = sections.value[0]?.id ?? null;
      editingListCard.value = null;
      importError.value = "";
    } catch (e) {
      importError.value = "Could not import: invalid setup file.";
    }
  };
  reader.onerror = () => { importError.value = "Could not read the file."; };
  reader.readAsText(file);
}

// ── Configure mode: schema section nav (for field/list-card pickers) ──────────
const configurableSchemaSections = computed(() =>
  Object.values(props.schemaMap)
    .map((s) => ({ ...s, scalarGroups: (s.groups ?? []).filter((g) => g.type !== "array") }))
    .filter((s) => s.scalarGroups.length > 0)
);

const activeSchemaSection = computed(() =>
  configurableSchemaSections.value.find((s) => s.id === editingSectionId.value)
  ?? configurableSchemaSections.value[0]
  ?? null
);

// ── Custom section: field-card helpers ────────────────────────────────────────
function getCustomSection(id) { return sections.value.find((s) => s.kind === "custom" && s.id === id) ?? null; }

function isFieldSelected(customSecId, sectionId, groupId, fieldId) {
  const cs = getCustomSection(customSecId);
  return (cs?.items ?? []).some(
    (i) => i.kind === "field" && i.sectionId === sectionId && i.groupId === groupId && i.fieldId === fieldId
  );
}

function toggleField(customSecId, sectionId, groupId, fieldId) {
  const cs = getCustomSection(customSecId);
  if (!cs) return;
  const idx = cs.items.findIndex(
    (i) => i.kind === "field" && i.sectionId === sectionId && i.groupId === groupId && i.fieldId === fieldId
  );
  if (idx === -1) cs.items.push({ kind: "field", sectionId, groupId, fieldId });
  else            cs.items.splice(idx, 1);
  persist();
}

function selectedFieldCountForSchema(customSecId, schemaSecId) {
  const cs = getCustomSection(customSecId);
  return (cs?.items ?? []).filter((i) => i.kind === "field" && i.sectionId === schemaSecId).length;
}

function isGroupAllSelected(customSecId, schemaSecId, group) {
  return group.fields.every((f) => isFieldSelected(customSecId, schemaSecId, group.id, f.id));
}
function isGroupPartialSelected(customSecId, schemaSecId, group) {
  const n = group.fields.filter((f) => isFieldSelected(customSecId, schemaSecId, group.id, f.id)).length;
  return n > 0 && n < group.fields.length;
}
function toggleGroup(customSecId, schemaSecId, group) {
  const all = isGroupAllSelected(customSecId, schemaSecId, group);
  if (all) {
    group.fields.forEach((f) => {
      const cs = getCustomSection(customSecId);
      const idx = cs.items.findIndex(
        (i) => i.kind === "field" && i.sectionId === schemaSecId && i.groupId === group.id && i.fieldId === f.id
      );
      if (idx !== -1) cs.items.splice(idx, 1);
    });
  } else {
    group.fields.forEach((f) => {
      if (!isFieldSelected(customSecId, schemaSecId, group.id, f.id))
        getCustomSection(customSecId)?.items.push({ kind: "field", sectionId: schemaSecId, groupId: group.id, fieldId: f.id });
    });
  }
  persist();
}

// ── Custom section: widget helpers ────────────────────────────────────────────
function isWidgetSelected(customSecId, widgetId) {
  const cs = getCustomSection(customSecId);
  return (cs?.items ?? []).some((i) => i.kind === "widget" && i.id === widgetId);
}
function toggleWidget(customSecId, widgetId) {
  const cs = getCustomSection(customSecId);
  if (!cs) return;
  const idx = cs.items.findIndex((i) => i.kind === "widget" && i.id === widgetId);
  if (idx === -1) cs.items.push({ kind: "widget", id: widgetId });
  else            cs.items.splice(idx, 1);
  persist();
}

// ── Custom section: list-card helpers ─────────────────────────────────────────
function listCardsForSection(customSecId) {
  return getCustomSection(customSecId)?.items.filter((i) => i.kind === "list-card") ?? [];
}

function startNewListCard() {
  editingListCard.value  = { id: Date.now().toString(), title: "", fields: [] };
  editingSectionId.value = configurableSchemaSections.value[0]?.id ?? null;
}
function openEditListCard(card) {
  editingListCard.value  = { ...card, fields: card.fields.map((f) => ({ ...f })) };
  editingSectionId.value = configurableSchemaSections.value[0]?.id ?? null;
}
function cancelEditListCard() { editingListCard.value = null; }

function saveListCard(customSecId) {
  if (!editingListCard.value?.title?.trim()) return;
  const cs = getCustomSection(customSecId);
  if (!cs) return;
  const card = { ...editingListCard.value, kind: "list-card", title: editingListCard.value.title.trim() };
  const idx  = cs.items.findIndex((i) => i.kind === "list-card" && i.id === card.id);
  if (idx === -1) cs.items.push(card);
  else            cs.items[idx] = card;
  persist();
  editingListCard.value = null;
}

function deleteListCard(customSecId, cardId) {
  const cs = getCustomSection(customSecId);
  if (!cs) return;
  const idx = cs.items.findIndex((i) => i.kind === "list-card" && i.id === cardId);
  if (idx !== -1) { cs.items.splice(idx, 1); persist(); }
}

function isFieldInListCard(sectionId, groupId, fieldId) {
  return (editingListCard.value?.fields ?? []).some(
    (f) => f.sectionId === sectionId && f.groupId === groupId && f.fieldId === fieldId
  );
}
function toggleFieldInListCard(sectionId, groupId, fieldId) {
  if (!editingListCard.value) return;
  const idx = editingListCard.value.fields.findIndex(
    (f) => f.sectionId === sectionId && f.groupId === groupId && f.fieldId === fieldId
  );
  if (idx === -1) editingListCard.value.fields.push({ sectionId, groupId, fieldId });
  else            editingListCard.value.fields.splice(idx, 1);
}

function editingListCardFieldLabel(f) {
  return props.schemaMap[f.sectionId]?.groups?.find((g) => g.id === f.groupId)?.fields?.find((fd) => fd.id === f.fieldId)?.label ?? f.fieldId;
}

// ── Custom section: card drag-to-reorder ──────────────────────────────────────
const cardDragIdx   = ref(null);
const cardDropIdx   = ref(null);
const cardDragActive = ref(false);

function onCardDragStart(idx) { cardDragIdx.value = idx; setTimeout(() => { cardDragActive.value = true; }, 0); }
function onCardDragOver(idx)  { if (cardDragIdx.value !== null && cardDragIdx.value !== idx) cardDropIdx.value = idx; }
function onCardDrop(customSecId, idx) {
  if (cardDragIdx.value === null || cardDragIdx.value === idx) return;
  const cs = getCustomSection(customSecId);
  if (!cs) return;
  const arr = [...cs.items];
  const [moved] = arr.splice(cardDragIdx.value, 1);
  arr.splice(idx, 0, moved);
  cs.items = arr;
  persist();
}
function onCardDragEnd() { cardDragIdx.value = null; cardDropIdx.value = null; cardDragActive.value = false; }
</script>

<template>
  <div class="flex flex-col h-full min-h-0">

    <!-- ── Header bar ──────────────────────────────────────────────────────── -->
    <div class="flex items-center justify-end px-4 py-2 border-b border-line shrink-0">
      <button
        @click="configuring ? closeConfigure() : openConfigure()"
        class="text-xs px-3 py-1 rounded border border-line text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
      >{{ configuring ? "Done" : "Configure" }}</button>
    </div>

    <!-- ── Loading ────────────────────────────────────────────────────────── -->
    <div v-if="!schemaLoaded" class="flex-1 flex items-center justify-center text-sm text-gray-400">
      Loading schema…
    </div>

    <!-- ── Main layout ────────────────────────────────────────────────────── -->
    <div v-else class="flex flex-1 min-h-0">

      <!-- ================================================================= -->
      <!-- CONFIGURE MODE                                                     -->
      <!-- ================================================================= -->
      <template v-if="configuring">

        <!-- Config sidebar: section list -->
        <div class="w-56 border-r border-line flex flex-col shrink-0 overflow-hidden">
          <div class="flex-1 overflow-y-auto py-2 px-2 flex flex-col gap-0.5">
            <p class="text-[10px] text-gray-400 uppercase tracking-wide font-semibold px-2 mb-1 mt-1">Sections</p>

            <div
              v-for="(section, idx) in sections" :key="section.id"
              draggable="true"
              @dragstart="onSecDragStart(idx)"
              @dragover.prevent="onSecDragOver(idx)"
              @drop.prevent="onSecDrop(idx)"
              @dragend="onSecDragEnd"
              class="group flex items-center gap-1 rounded transition-all"
              :class="[
                secDropIdx === idx ? 'ring-1 ring-primary' : '',
                secDragActive && secDragIdx === idx ? 'opacity-40' : ''
              ]"
            >
              <!-- Drag grip -->
              <div class="shrink-0 text-gray-300 group-hover:text-gray-400 cursor-grab px-1 py-2">
                <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
                  <circle cx="2.5" cy="3" r="1.1"/><circle cx="2.5" cy="7" r="1.1"/><circle cx="2.5" cy="11" r="1.1"/>
                  <circle cx="7.5" cy="3" r="1.1"/><circle cx="7.5" cy="7" r="1.1"/><circle cx="7.5" cy="11" r="1.1"/>
                </svg>
              </div>

              <!-- Section button -->
              <button
                @click="configActiveSectionId = section.id; editingListCard = null; cardPickerTab = 'fields'"
                class="flex-1 flex items-center gap-1.5 text-left px-2 py-1.5 rounded text-sm transition-colors cursor-pointer min-w-0"
                :class="configActiveSection?.id === section.id ? 'bg-primary text-white font-medium' : 'text-gray-600 hover:bg-gray-100'"
              >
                <span class="truncate flex-1">{{ sectionLabel(section) }}</span>
                <!-- Custom badge -->
                <span
                  v-if="section.kind === 'custom'"
                  class="shrink-0 text-[9px] px-1 rounded font-semibold"
                  :class="configActiveSection?.id === section.id ? 'bg-white/20 text-white' : 'bg-primary/10 text-primary'"
                >custom</span>
              </button>

              <!-- Visibility toggle -->
              <button
                @click.stop="toggleSectionVisible(section.id)"
                class="shrink-0 px-1 py-1.5 transition-colors cursor-pointer"
                :class="section.visible ? 'text-gray-400 hover:text-gray-600' : 'text-gray-200 hover:text-gray-400'"
                :title="section.visible ? 'Hide section' : 'Show section'"
              >
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <template v-if="section.visible">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                    <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.477 0 8.268 2.943 9.542 7-1.274 4.057-5.065 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                  </template>
                  <template v-else>
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.477 0-8.268-2.943-9.542-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"/>
                  </template>
                </svg>
              </button>
            </div>

            <!-- Add custom section -->
            <div class="mt-3 px-1">
              <p class="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5">New custom section</p>
              <div class="flex gap-1">
                <input
                  v-model="newSectionLabel"
                  @keydown.enter="addCustomSection"
                  type="text"
                  placeholder="Section name…"
                  class="flex-1 min-w-0 border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:border-primary transition-colors bg-white"
                />
                <button
                  @click="addCustomSection"
                  :disabled="!newSectionLabel.trim()"
                  class="px-2 py-1 rounded border text-xs transition-colors cursor-pointer"
                  :class="newSectionLabel.trim() ? 'border-primary text-primary hover:bg-primary/5' : 'border-gray-200 text-gray-300 cursor-not-allowed'"
                >Add</button>
              </div>
            </div>

            <!-- Reset to default -->
            <div class="mt-3 px-1">
              <button
                @click="resetSetup"
                class="w-full flex items-center justify-center gap-1 px-2 py-1.5 rounded border border-gray-200 text-xs text-gray-500 hover:border-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
                title="Remove all customizations and restore the default view"
              >
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h5M4 9a9 9 0 1 1-1 4"/>
                </svg>
                Reset to default
              </button>
            </div>
          </div>

          <!-- Import / Export setup -->
          <div class="border-t border-line px-3 py-3 shrink-0">
            <p class="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5">Share setup</p>
            <div class="flex gap-1.5">
              <button
                @click="exportSetup"
                class="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded border border-gray-200 text-xs text-gray-600 hover:border-primary hover:text-primary transition-colors cursor-pointer"
                title="Download your dashboard setup as a file"
              >
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3"/>
                </svg>
                Export
              </button>
              <button
                @click="triggerImport"
                class="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded border border-gray-200 text-xs text-gray-600 hover:border-primary hover:text-primary transition-colors cursor-pointer"
                title="Load a dashboard setup from a file (replaces the current one)"
              >
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 9l5-5 5 5M12 4v12"/>
                </svg>
                Import
              </button>
            </div>
            <p v-if="importError" class="text-[10px] text-red-500 mt-1.5">{{ importError }}</p>
            <input
              ref="importInput"
              type="file"
              accept="application/json,.json"
              class="hidden"
              @change="onImportFile"
            />
          </div>
        </div>

        <!-- Config right panel -->
        <div class="flex-1 overflow-y-auto p-5">

          <div v-if="!configActiveSection" class="text-sm text-gray-400 text-center mt-8">
            Select a section from the left to configure it.
          </div>

          <!-- ── Built-in section config ──────────────────────────────── -->
          <template v-else-if="configActiveSection.kind === 'builtin'">
            <div class="flex items-center justify-between mb-4">
              <div>
                <h3 class="font-semibold text-body text-sm">{{ builtinLabel(configActiveSection.id) }}</h3>
                <p class="text-xs text-gray-400 mt-0.5">Built-in section — content is read from the DPP data.</p>
              </div>
              <button
                @click="toggleSectionVisible(configActiveSection.id)"
                class="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded border transition-colors cursor-pointer"
                :class="configActiveSection.visible
                  ? 'border-primary bg-primary/5 text-primary hover:bg-primary/10'
                  : 'border-gray-200 text-gray-400 hover:border-gray-400'"
              >
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <template v-if="configActiveSection.visible">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                    <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.477 0 8.268 2.943 9.542 7-1.274 4.057-5.065 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                  </template>
                  <template v-else>
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.477 0-8.268-2.943-9.542-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"/>
                  </template>
                </svg>
                {{ configActiveSection.visible ? "Visible" : "Hidden" }}
              </button>
            </div>
            <div class="text-xs text-gray-400 border border-dashed border-gray-200 rounded-lg p-4 text-center">
              Built-in sections display all their DPP fields automatically. To add custom cards to your view, create a custom section instead.
            </div>
          </template>

          <!-- ── Custom section config ────────────────────────────────── -->
          <template v-else-if="configActiveSection.kind === 'custom'">

            <!-- Section header with rename / delete -->
            <div v-if="!editingListCard" class="flex items-center gap-2 mb-5">
              <template v-if="renamingId === configActiveSection.id">
                <input
                  v-model="renamingLabel"
                  @keydown.enter="commitRename(configActiveSection.id)"
                  @keydown.escape="renamingId = null"
                  type="text"
                  class="flex-1 border border-primary rounded px-2 py-1 text-sm focus:outline-none"
                  autofocus
                />
                <button @click="commitRename(configActiveSection.id)"
                  class="text-xs px-2.5 py-1 rounded bg-primary text-white cursor-pointer hover:bg-primary-dark transition-colors">Save</button>
                <button @click="renamingId = null"
                  class="text-xs px-2.5 py-1 rounded border border-gray-200 text-gray-500 cursor-pointer hover:bg-gray-50 transition-colors">Cancel</button>
              </template>
              <template v-else>
                <h3 class="font-semibold text-body text-sm flex-1">{{ configActiveSection.label }}</h3>
                <button @click="startRenaming(configActiveSection)"
                  class="text-xs px-2.5 py-1 rounded border border-gray-200 text-gray-500 hover:border-gray-400 transition-colors cursor-pointer">Rename</button>
                <button @click="toggleSectionVisible(configActiveSection.id)"
                  class="text-xs px-2.5 py-1 rounded border transition-colors cursor-pointer"
                  :class="configActiveSection.visible ? 'border-primary text-primary hover:bg-primary/5' : 'border-gray-200 text-gray-400 hover:border-gray-400'">
                  {{ configActiveSection.visible ? "Visible" : "Hidden" }}
                </button>
                <button @click="deleteCustomSection(configActiveSection.id)"
                  class="text-xs px-2.5 py-1 rounded border border-gray-200 text-gray-400 hover:border-red-300 hover:text-red-500 transition-colors cursor-pointer">Delete</button>
              </template>
            </div>

            <!-- Card picker sub-tabs -->
            <div v-if="!editingListCard" class="flex gap-1 mb-5">
              <button
                v-for="tab in [{ id:'fields', label:'Field cards' }, { id:'list-cards', label:'List cards' }, { id:'widgets', label:'Widgets' }, { id:'charts', label:'Charts' }]"
                :key="tab.id"
                @click="cardPickerTab = tab.id"
                class="text-xs px-3 py-1 rounded transition-colors cursor-pointer"
                :class="cardPickerTab === tab.id ? 'bg-primary text-white' : 'text-gray-500 hover:bg-gray-100'"
              >{{ tab.label }}</button>
            </div>

            <!-- ── Field cards picker ────────────────────────────────── -->
            <template v-if="cardPickerTab === 'fields' && !editingListCard">
              <!-- Schema section tab bar -->
              <div class="mb-4">
                <p class="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5">Browse section</p>
                <div class="flex border-b border-gray-200 gap-0 overflow-x-auto">
                  <button
                    v-for="sec in configurableSchemaSections" :key="sec.id"
                    @click="editingSectionId = sec.id"
                    class="shrink-0 px-3 py-1.5 text-xs border-b-2 -mb-px transition-colors cursor-pointer whitespace-nowrap"
                    :class="activeSchemaSection?.id === sec.id
                      ? 'border-primary text-primary font-semibold'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'"
                  >
                    {{ sec.label }}
                    <span v-if="selectedFieldCountForSchema(configActiveSection.id, sec.id) > 0"
                      class="ml-1 text-[10px] font-bold text-body">{{ selectedFieldCountForSchema(configActiveSection.id, sec.id) }}</span>
                  </button>
                </div>
              </div>

              <template v-if="activeSchemaSection">
                <div v-for="group in activeSchemaSection.scalarGroups" :key="group.id" class="mb-5">
                  <div class="flex items-center gap-2 mb-2">
                    <button
                      @click="toggleGroup(configActiveSection.id, activeSchemaSection.id, group)"
                      class="flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-body transition-colors cursor-pointer"
                    >
                      <span class="w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0"
                        :class="isGroupAllSelected(configActiveSection.id, activeSchemaSection.id, group) ? 'bg-primary border-primary'
                          : isGroupPartialSelected(configActiveSection.id, activeSchemaSection.id, group) ? 'bg-primary/40 border-primary' : 'border-gray-300'">
                        <svg v-if="isGroupAllSelected(configActiveSection.id, activeSchemaSection.id, group) || isGroupPartialSelected(configActiveSection.id, activeSchemaSection.id, group)"
                          class="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 10 10">
                          <path d="M2 5l2.5 2.5L8 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      </span>
                      {{ group.label }}
                    </button>
                    <span class="text-[10px] text-gray-400">{{ group.fields.length }} fields</span>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <button
                      v-for="field in group.fields" :key="field.id"
                      @click="toggleField(configActiveSection.id, activeSchemaSection.id, group.id, field.id)"
                      class="text-xs px-3 py-1.5 rounded-full border transition-all cursor-pointer select-none"
                      :class="isFieldSelected(configActiveSection.id, activeSchemaSection.id, group.id, field.id)
                        ? 'border-primary bg-primary text-white shadow-sm'
                        : 'border-gray-200 bg-white text-gray-600 hover:border-primary/50 hover:text-primary'"
                    >{{ field.label }}</button>
                  </div>
                </div>
              </template>
            </template>

            <!-- ── List cards management ─────────────────────────────── -->
            <template v-else-if="cardPickerTab === 'list-cards' && !editingListCard">
              <div class="flex items-center justify-between mb-4">
                <p class="text-xs text-gray-400">Cards that display multiple fields in a compact list.</p>
                <button
                  @click="startNewListCard()"
                  class="text-xs px-3 py-1.5 rounded border border-primary text-primary hover:bg-primary/5 transition-colors cursor-pointer flex items-center gap-1"
                ><span class="text-base leading-none">+</span> New</button>
              </div>
              <div v-if="listCardsForSection(configActiveSection.id).length === 0"
                class="text-sm text-gray-400 py-6 text-center border border-dashed border-gray-200 rounded-lg">
                No list cards yet.
              </div>
              <div v-else class="flex flex-col gap-2">
                <div v-for="card in listCardsForSection(configActiveSection.id)" :key="card.id"
                  class="flex items-center gap-2 px-3 py-2.5 border border-line rounded-lg bg-white">
                  <div class="flex-1 min-w-0">
                    <div class="text-sm font-semibold text-ink truncate">{{ card.title }}</div>
                    <div class="text-xs text-gray-400">{{ card.fields.length }} field{{ card.fields.length !== 1 ? "s" : "" }}</div>
                  </div>
                  <button @click="openEditListCard(card)"
                    class="text-xs px-2 py-1 rounded border border-gray-200 text-gray-600 hover:border-primary hover:text-primary transition-colors cursor-pointer">Edit</button>
                  <button @click="deleteListCard(configActiveSection.id, card.id)"
                    class="text-xs px-2 py-1 rounded border border-gray-200 text-gray-400 hover:border-red-300 hover:text-red-500 transition-colors cursor-pointer">Delete</button>
                </div>
              </div>
            </template>

            <!-- ── Widgets picker ────────────────────────────────────── -->
            <!-- Charts: build one from any list in the passport -->
            <template v-if="cardPickerTab === 'charts' && !editingListCard">
              <div v-if="!chartSources.length" class="text-sm text-gray-400 p-4">
                No list-style groups in the loaded models, so there is nothing to chart yet.
              </div>

              <template v-else-if="!editingChart">
                <div class="flex items-center justify-between mb-3">
                  <div class="text-xs text-gray-500">
                    Charts already in this section, and a button to add another.
                  </div>
                  <button class="button text-xs" @click="newChart">+ New chart</button>
                </div>

                <div
                  v-for="item in (configActiveSection?.items ?? []).filter((i) => i.kind === 'chart')"
                  :key="item.id"
                  class="flex items-center gap-2 border border-gray-200 rounded px-3 py-2 mb-2 bg-white"
                >
                  <div class="flex-1 min-w-0">
                    <div class="text-sm text-ink truncate">{{ item.title || "Untitled chart" }}</div>
                    <div class="text-[11px] text-gray-400 truncate">{{ describeChart(item, schemaMap) }}</div>
                  </div>
                  <button class="button text-xs" @click="editChart(item)">Edit</button>
                  <button class="button text-xs text-danger" @click="removeChart(configActiveSection.id, item.id)">Remove</button>
                </div>

                <div v-if="!(configActiveSection?.items ?? []).some((i) => i.kind === 'chart')" class="text-sm text-gray-400">
                  None yet.
                </div>
              </template>

              <!-- Editor -->
              <div v-else class="flex flex-col gap-3">
                <label class="flex flex-col gap-1">
                  <span class="text-xs font-medium">Title</span>
                  <input v-model="editingChart.title" type="text" placeholder="e.g. Materials by country" class="input text-sm" />
                </label>

                <div class="flex flex-col gap-1">
                  <span class="text-xs font-medium">What to chart</span>
                  <div class="flex gap-2">
                    <button class="button text-xs" :aria-selected="!isScalarChart(editingChart)" @click="setChartMode(editingChart, 'list')">
                      Group a list
                    </button>
                    <button class="button text-xs" :aria-selected="isScalarChart(editingChart)" @click="setChartMode(editingChart, 'scalars')">
                      Compare values
                    </button>
                  </div>
                </div>

                <!-- Comparison mode: tick the values to plot side by side. -->
                <div v-if="isScalarChart(editingChart)" class="flex flex-col gap-2">
                  <span class="text-xs font-medium">Values</span>
                  <div v-if="!scalarSources.length" class="text-sm text-gray-400">
                    This product has no numeric fields outside its lists.
                  </div>
                  <div v-else class="max-h-52 overflow-auto border border-line rounded p-2 flex flex-col gap-2">
                    <div v-for="grp in scalarsBySection" :key="grp.label">
                      <div class="text-[10px] uppercase tracking-wide text-gray-400 mb-1">{{ grp.label }}</div>
                      <label v-for="f in grp.fields" :key="f.key" class="flex items-center gap-2 text-xs py-0.5">
                        <input type="checkbox" :checked="scalarChosen(editingChart, f)" @change="toggleScalar(editingChart, f)" />
                        <span class="text-ink">{{ f.fieldLabel }}</span>
                        <span class="text-gray-400">· {{ f.groupLabel }}</span>
                      </label>
                    </div>
                  </div>
                </div>

                <label v-if="!isScalarChart(editingChart)" class="flex flex-col gap-1">
                  <span class="text-xs font-medium">Show data from</span>
                  <select
                    class="select text-sm"
                    :value="`${editingChart.sectionId}::${editingChart.groupId}`"
                    @change="onChartSourceChange(editingChart, $event.target.value)"
                  >
                    <option v-for="g in chartSources" :key="`${g.sectionId}::${g.groupId}`" :value="`${g.sectionId}::${g.groupId}`" class="option">
                      {{ g.sectionLabel }} · {{ g.groupLabel }}
                    </option>
                  </select>
                </label>

                <div v-if="!isScalarChart(editingChart)" class="grid grid-cols-2 gap-3">
                  <label class="flex flex-col gap-1">
                    <span class="text-xs font-medium">Group by</span>
                    <select v-model="editingChart.groupBy" class="select text-sm">
                      <option v-for="c in groupByOptions(editingChart)" :key="c.id" :value="c.id" class="option">{{ c.label }}</option>
                    </select>
                  </label>

                  <label class="flex flex-col gap-1">
                    <span class="text-xs font-medium">Measure</span>
                    <select v-model="editingChart.valueField" class="select text-sm">
                      <option value="" class="option">Number of entries</option>
                      <option v-for="c in valueOptions(editingChart)" :key="c.id" :value="c.id" class="option">
                        Total {{ c.label }}
                      </option>
                    </select>
                  </label>
                </div>

                <div class="flex flex-col gap-1">
                  <span class="text-xs font-medium">Chart type</span>
                  <div class="flex gap-2">
                    <button
                      v-for="t in CHART_TYPES"
                      :key="t.id"
                      class="button text-xs"
                      :aria-selected="editingChart.chartType === t.id"
                      @click="editingChart.chartType = t.id"
                    >{{ t.label }}</button>
                  </div>
                </div>

                <!-- Live preview against this product, so the choice is not made blind. -->
                <div class="border border-line rounded bg-white p-3 h-56">
                  <CustomChartWidget :config="editingChart" :product-details="productDetails" :schema-map="schemaMap" />
                </div>

                <div class="flex justify-end gap-2">
                  <button class="button text-sm" @click="editingChart = null">Cancel</button>
                  <button class="button text-sm" :disabled="!chartIsComplete(editingChart)" @click="saveChart(configActiveSection.id)">
                    Save chart
                  </button>
                </div>
              </div>
            </template>

            <template v-else-if="cardPickerTab === 'widgets' && !editingListCard">
              <div class="grid grid-cols-1 gap-3">
                <button
                  v-for="widget in CHART_WIDGETS" :key="widget.id"
                  @click="toggleWidget(configActiveSection.id, widget.id)"
                  class="flex items-start gap-3 text-left p-3 rounded-lg border transition-all cursor-pointer"
                  :class="isWidgetSelected(configActiveSection.id, widget.id) ? 'border-primary bg-primary/5 text-primary' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'"
                >
                  <span class="mt-0.5 w-4 h-4 rounded border shrink-0 flex items-center justify-center"
                    :class="isWidgetSelected(configActiveSection.id, widget.id) ? 'bg-primary border-primary' : 'border-gray-300'">
                    <svg v-if="isWidgetSelected(configActiveSection.id, widget.id)" class="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 10 10">
                      <path d="M2 5l2.5 2.5L8 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </span>
                  <div>
                    <div class="text-sm font-medium">{{ widget.label }}</div>
                    <div class="text-xs text-gray-400 mt-0.5">{{ widget.description }}</div>
                  </div>
                </button>
              </div>
            </template>

            <!-- ── List card editor ──────────────────────────────────── -->
            <template v-else-if="editingListCard">
              <!-- Editor header with schema section nav in left sidebar (handled above), back button here -->
              <div class="flex items-center gap-2 mb-5">
                <button @click="cancelEditListCard()"
                  class="text-gray-400 hover:text-gray-600 transition-colors cursor-pointer">
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/>
                  </svg>
                </button>
                <h3 class="font-semibold text-body text-sm">
                  {{ getCustomSection(configActiveSection.id)?.items.some((i) => i.kind === "list-card" && i.id === editingListCard.id) ? "Edit list card" : "New list card" }}
                </h3>
              </div>

              <div class="mb-5">
                <label class="block text-xs font-semibold text-gray-600 mb-1">Card title</label>
                <input
                  v-model="editingListCard.title"
                  type="text"
                  placeholder="e.g. Sustainability Overview"
                  class="w-full border border-gray-200 rounded px-3 py-2 text-sm focus:outline-none focus:border-primary transition-colors bg-white"
                />
              </div>

              <!-- Selected fields chips -->
              <div class="mb-4">
                <p class="text-xs font-semibold text-gray-600 mb-2">
                  {{ editingListCard.fields.length > 0 ? `${editingListCard.fields.length} field${editingListCard.fields.length !== 1 ? "s" : ""} selected` : "No fields selected yet" }}
                </p>
                <div v-if="editingListCard.fields.length > 0" class="flex flex-wrap gap-1.5">
                  <span
                    v-for="(f, fi) in editingListCard.fields" :key="fi"
                    class="flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-primary/10 text-primary"
                  >
                    {{ editingListCardFieldLabel(f) }}
                    <button @click="toggleFieldInListCard(f.sectionId, f.groupId, f.fieldId)"
                      class="hover:text-red-500 cursor-pointer transition-colors">
                      <svg class="w-2.5 h-2.5" fill="none" viewBox="0 0 10 10" stroke="currentColor" stroke-width="2">
                        <path d="M2 2l6 6M8 2l-6 6" stroke-linecap="round"/>
                      </svg>
                    </button>
                  </span>
                </div>
              </div>

              <!-- Schema section tab bar -->
              <div class="mb-4">
                <p class="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5">Browse section</p>
                <div class="flex border-b border-gray-200 gap-0 overflow-x-auto">
                  <button
                    v-for="sec in configurableSchemaSections" :key="sec.id"
                    @click="editingSectionId = sec.id"
                    class="shrink-0 px-3 py-1.5 text-xs border-b-2 -mb-px transition-colors cursor-pointer whitespace-nowrap"
                    :class="activeSchemaSection?.id === sec.id
                      ? 'border-primary text-primary font-semibold'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'"
                  >{{ sec.label }}</button>
                </div>
              </div>

              <!-- Field pills for list card -->
              <template v-if="activeSchemaSection">
                <div v-for="group in activeSchemaSection.scalarGroups" :key="group.id" class="mb-5">
                  <p class="text-xs font-semibold text-gray-500 mb-2">{{ group.label }}</p>
                  <div class="flex flex-wrap gap-2">
                    <button
                      v-for="field in group.fields" :key="field.id"
                      @click="toggleFieldInListCard(activeSchemaSection.id, group.id, field.id)"
                      class="text-xs px-3 py-1.5 rounded-full border transition-all cursor-pointer select-none"
                      :class="isFieldInListCard(activeSchemaSection.id, group.id, field.id)
                        ? 'border-primary bg-primary text-white shadow-sm'
                        : 'border-gray-200 bg-white text-gray-600 hover:border-primary/50 hover:text-primary'"
                    >{{ field.label }}</button>
                  </div>
                </div>
              </template>

              <div class="flex gap-2 pt-4 border-t border-gray-100 mt-2">
                <button
                  @click="saveListCard(configActiveSection.id)"
                  :disabled="!editingListCard.title?.trim() || editingListCard.fields.length === 0"
                  class="px-4 py-2 rounded text-sm font-medium transition-colors cursor-pointer"
                  :class="(!editingListCard.title?.trim() || editingListCard.fields.length === 0)
                    ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                    : 'bg-primary text-white hover:bg-primary-dark'"
                >Save card</button>
                <button @click="cancelEditListCard()"
                  class="px-4 py-2 rounded text-sm text-gray-600 border border-gray-200 hover:bg-gray-50 transition-colors cursor-pointer">Cancel</button>
              </div>
            </template>

          </template>
        </div><!-- /config right panel -->

      </template>
      <!-- ================================================================= -->
      <!-- VIEW MODE                                                          -->
      <!-- ================================================================= -->
      <template v-else>

        <!-- View sidebar -->
        <div class="w-56 border-r border-line flex flex-col shrink-0">
          <div class="flex-1 overflow-y-auto py-3 px-2 flex flex-col gap-0.5">
            <button
              v-for="section in visibleSections" :key="section.id"
              @click="activeSectionId = section.id"
              class="flex items-center justify-between text-left px-3 py-2 rounded text-sm transition-colors cursor-pointer"
              :class="activeSectionId === section.id ? 'bg-primary text-white font-medium' : 'text-gray-600 hover:bg-gray-100'"
            >
              <span class="truncate">{{ sectionLabel(section) }}</span>
              <span
                v-if="section.kind === 'custom'"
                class="shrink-0 text-[9px] px-1 rounded font-semibold ml-1"
                :class="activeSectionId === section.id ? 'bg-white/20 text-white' : 'bg-primary/10 text-primary'"
              >★</span>
            </button>
          </div>
        </div>

        <!-- View content area -->
        <div class="flex-1 overflow-auto">
          <div v-if="!activeSection" class="flex items-center justify-center h-full text-sm text-gray-400">
            No sections visible. <button @click="openConfigure()" class="ml-1 underline cursor-pointer">Configure</button>
          </div>

          <!-- ── Built-in section ──────────────────────────────────── -->
          <template v-else-if="activeSection.kind === 'builtin'">
            <div class="p-4">
              <template v-if="getSectionSchema(activeSection.id)">
                <!-- Scalar groups -->
                <div v-if="getScalarGroups(activeSection.id).length" class="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-4">
                  <div v-for="group in getScalarGroups(activeSection.id)" :key="group.id"
                    class="border border-line bg-white rounded p-4">
                    <h3 class="font-semibold text-sm mb-3 text-body">{{ group.label }}</h3>
                    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                      <template v-for="field in group.fields" :key="field.id">
                        <dt class="text-gray-500 text-xs font-medium whitespace-nowrap self-start pt-0.5">{{ field.label }}</dt>
                        <dd>
                          <a v-if="field.type === 'url' && fieldValue(activeSection.id, group.id, field.id) !== '—'"
                            :href="fieldValue(activeSection.id, group.id, field.id)" target="_blank"
                            class="text-blue-600 underline break-all text-xs">{{ fieldValue(activeSection.id, group.id, field.id) }}</a>
                          <span v-else class="text-gray-800 break-words">{{ fieldValue(activeSection.id, group.id, field.id) }}</span>
                        </dd>
                      </template>
                    </dl>
                  </div>
                </div>
                <!-- Array groups -->
                <div v-for="group in getArrayGroups(activeSection.id)" :key="group.id"
                  class="border border-line bg-white rounded p-4 mb-4">
                  <h3 class="font-semibold text-sm mb-3 text-body">{{ group.label }}</h3>
                  <div v-if="arrayValue(activeSection.id, group.id).length === 0" class="text-sm text-gray-400">No data</div>
                  <div v-else class="overflow-x-auto">
                    <table class="w-full text-sm border-collapse">
                      <thead>
                        <tr class="border-b border-line">
                          <th v-for="col in group.item_fields" :key="col.id"
                            class="text-left font-semibold text-gray-600 text-xs pb-2 pr-6 whitespace-nowrap">{{ col.label }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(row, ri) in arrayValue(activeSection.id, group.id)" :key="ri"
                          class="border-b border-gray-100 last:border-0">
                          <td v-for="col in group.item_fields" :key="col.id"
                            class="py-2 pr-6 text-gray-700 align-top"
                            :class="col.type === 'text' ? 'max-w-xs' : 'whitespace-nowrap'">
                            <a v-if="col.type === 'url' && row[col.id]"
                              :href="row[col.id]" target="_blank"
                              class="text-blue-600 underline break-all">{{ row[col.id] }}</a>
                            <span v-else>{{ row[col.id] ?? "—" }}</span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <!-- Schema reference -->
                <div class="text-xs text-gray-400 mt-2">
                  Model: <a :href="getSectionSchema(activeSection.id).codeberg" target="_blank"
                    class="underline hover:text-gray-600">{{ getSectionSchema(activeSection.id).codeberg }}</a>
                  &nbsp;·&nbsp; v{{ getSectionSchema(activeSection.id).version }}
                </div>
              </template>
              <div v-else class="text-sm text-gray-400">{{ builtinLabel(activeSection.id) }} — Coming soon</div>
            </div>
          </template>

          <!-- ── Custom section ──────────────────────────────────────── -->
          <template v-else-if="activeSection.kind === 'custom'">
            <div class="p-4">
              <div v-if="resolvedActiveItems.length === 0"
                class="flex flex-col items-center justify-center py-12 gap-3 text-gray-400">
                <span class="text-sm">No cards in this section yet.</span>
                <button @click="openConfigure()" class="text-xs px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50 cursor-pointer transition-colors">Configure</button>
              </div>
              <div v-else class="grid grid-cols-2 xl:grid-cols-3 gap-3">
                <div
                  v-for="(item, idx) in resolvedActiveItems" :key="idx"
                  draggable="true"
                  @dragstart="onCardDragStart(idx)"
                  @dragover.prevent="onCardDragOver(idx)"
                  @drop.prevent="onCardDrop(activeSection.id, idx)"
                  @dragend="onCardDragEnd"
                  class="relative border bg-white rounded-lg p-4 transition-colors"
                  :class="[
                    cardDropIdx === idx ? 'border-primary ring-1 ring-primary shadow-md' : 'border-line',
                    (item.kind === 'widget' && item.def?.colSpan === 2) || item.kind === 'chart' ? 'col-span-2' : 'col-span-1'
                  ]"
                  :style="[
                    item.kind === 'widget' || item.kind === 'chart' ? 'min-height:220px;' : '',
                    cardDragActive && cardDragIdx === idx ? 'opacity:0.55; background:#f1f3f5;' : ''
                  ]"
                >
                  <!-- Drag handle -->
                  <div class="absolute top-2 right-2 text-gray-300 hover:text-gray-500 cursor-grab active:cursor-grabbing transition-colors z-10">
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                      <circle cx="4" cy="3" r="1.2"/><circle cx="4" cy="7" r="1.2"/><circle cx="4" cy="11" r="1.2"/>
                      <circle cx="9" cy="3" r="1.2"/><circle cx="9" cy="7" r="1.2"/><circle cx="9" cy="11" r="1.2"/>
                    </svg>
                  </div>

                  <!-- Widget -->
                  <component v-if="item.kind === 'widget'" :is="item.def?.component" :product-details="productDetails" />

                  <!-- User-built chart -->
                  <CustomChartWidget
                    v-else-if="item.kind === 'chart'"
                    :config="item.config"
                    :product-details="productDetails"
                    :schema-map="schemaMap"
                  />

                  <!-- List card -->
                  <template v-else-if="item.kind === 'list-card'">
                    <div class="text-xs font-semibold text-ink pr-5 mb-2">{{ item.title }}</div>
                    <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                      <template v-for="(field, fi) in item.fields" :key="fi">
                        <dt class="text-[10px] text-gray-400 font-medium whitespace-nowrap self-start pt-0.5">{{ field.fieldLabel }}</dt>
                        <dd class="text-xs text-gray-800 break-words">
                          <a v-if="field.fieldType === 'url' && field.value !== '—'" :href="field.value" target="_blank"
                            class="text-blue-600 underline break-all">{{ field.value }}</a>
                          <span v-else>{{ field.value }}</span>
                        </dd>
                      </template>
                    </dl>
                  </template>

                  <!-- Single-field card -->
                  <template v-else>
                    <div class="text-[10px] text-gray-400 font-medium uppercase tracking-wide leading-tight pr-5">
                      {{ item.sectionLabel }} · {{ item.groupLabel }}
                    </div>
                    <div class="text-xs text-gray-500 mt-0.5">{{ item.fieldLabel }}</div>
                    <div class="mt-1 text-sm font-semibold text-ink break-words">
                      <a v-if="item.fieldType === 'url' && item.value !== '—'" :href="item.value" target="_blank"
                        class="text-blue-600 underline font-normal text-xs break-all">{{ item.value }}</a>
                      <span v-else>{{ item.value }}</span>
                    </div>
                  </template>
                </div>
              </div>
            </div>
          </template>

        </div><!-- /view content -->
      </template>

    </div><!-- /main layout -->
  </div>
</template>

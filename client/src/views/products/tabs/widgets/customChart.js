/**
 * Data shaping for user-built charts.
 *
 * The DPP schemas already describe every array group and its columns with types, so the chart
 * builder is generated from them rather than hand-written — the same reason the read-only
 * Details view is. A new column upstream becomes a new charting option with no code change.
 *
 * Kept pure and separate from the component so the aggregation can be checked without a DOM.
 */

/**
 * Categorical slots for every dashboard chart, brand first: European Blue, Sunrise Orange, Middle
 * Purple, then five supporting hues. Sunrise is stepped down to #de7b03 because the brand #ff8e00
 * is 2.3:1 on white, too faint for a mark.
 *
 * The order is what keeps it colour-blind safe, so it is fixed. Validated on white with the dataviz
 * palette checks: neighbours stay apart under protan/deutan simulation (worst ΔE 15.9, target 8),
 * including a pie's last slice against its first at any slice count (12.2); every pair stays apart
 * for normal vision (18.3, floor 15); every slot clears 3:1. Assign in order, never cycle.
 *
 * Only slices need a colour each. Bars of one series all take slot 1 — the axis already names
 * each bar, so a colour per bar would only repeat the label and imply a second variable.
 */
export const CHART_COLORS = ["#0000ff", "#de7b03", "#b34a79", "#6ca401", "#0aa3b6", "#716400", "#997fff", "#5656b0"];

/** A remainder ("Other", "virgin") is neutral, so it never reads as one more category. */
export const OTHER_COLOR = "#d8dee9";

/** Status colours, reserved for status. Mirror the tokens in assets/style.css. */
export const STATUS_COLORS = { success: "#a3be8c", pending: "#da9a7d", highlight: "#ebcb8b", danger: "#bf616a", none: "#d8dee9" };

/**
 * Colour slices one per slot. Past the last slot a colour would have to repeat, claiming two slices
 * are the same thing, so the tail folds into "Other". Keeps the first entries — pass them largest
 * first, as buildChartData's grouped output already is.
 */
export function foldToSlots(labels, values) {
  if (labels.length <= CHART_COLORS.length) return { labels, values, colors: CHART_COLORS.slice(0, labels.length) };
  const keep = CHART_COLORS.length - 1;
  return {
    labels: [...labels.slice(0, keep), "Other"],
    values: [...values.slice(0, keep), values.slice(keep).reduce((sum, v) => sum + v, 0)],
    colors: [...CHART_COLORS.slice(0, keep), OTHER_COLOR]
  };
}

export const CHART_TYPES = [
  { id: "bar", label: "Bar" },
  { id: "pie", label: "Pie" },
  { id: "doughnut", label: "Doughnut" }
];

/**
 * Values in the DPP are often text with the unit inline — "55%", "1.85 kg" — and `percentage`
 * is declared as a string in the schema. So a column is usable as a value if it *parses*
 * numerically, not if its declared type says number.
 */
export function parseNumeric(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const match = value.match(/-?\d+(?:[.,]\d+)?/);
  return match ? parseFloat(match[0].replace(",", ".")) : null;
}

/**
 * Is this value a quantity, or an identifier that merely contains digits?
 *
 * parseNumeric alone is far too generous: a GTIN, an EORI number, a serial and a standard
 * version all parse, and offering them as things to sum or compare fills the picker with
 * nonsense. A quantity here is one number that is either fractional, a percentage, or carries
 * a unit — "1.85 kg", "0.325 m³", "55%" — while "96670233197626" and "2021" are not.
 *
 * A heuristic, and deliberately a conservative one: a false negative costs a chart option, a
 * false positive puts a meaningless chart in front of someone.
 */
export function looksLikeQuantity(value) {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "string") return false;

  const text = value.trim();
  if (!text) return false;

  // More than one number means a composite like "26x52x18 cm", not a single measurement.
  const numbers = text.match(/-?\d+(?:[.,]\d+)?/g) ?? [];
  if (numbers.length !== 1) return false;

  const [number] = numbers;

  // A unit follows its quantity. Anything with letters in front — "GB757766884750",
  // "CE-2025-ABCD-EFGH" — is a code, not a measurement.
  if (!text.startsWith(number)) return false;

  const remainder = text.slice(number.length).trim();

  const isFractional = /[.,]/.test(number);
  const isPercent = remainder.startsWith("%");
  // Units are short — kg, m³, kWh, items, years. A long tail means prose, which is how a
  // street address ("123 Main Street, Oslo") otherwise passes for a measurement.
  const hasUnit = remainder.length > 0 && remainder.length <= 8 && /^[^\d]+$/.test(remainder);

  return isFractional || isPercent || hasUnit;
}

/** Every array group across the loaded schemas, with the columns a chart can use. */
export function arrayGroupsFrom(schemaMap) {
  return Object.values(schemaMap ?? {}).flatMap((section) =>
    (section.groups ?? [])
      .filter((group) => group.type === "array" && (group.item_fields ?? []).length)
      .map((group) => ({
        sectionId: section.id,
        sectionLabel: section.label ?? section.id,
        groupId: group.id,
        groupLabel: group.label ?? group.id,
        columns: (group.item_fields ?? []).map((f) => ({ id: f.id, label: f.label ?? f.id, type: f.type }))
      }))
  );
}

/**
 * Individual numeric fields outside the list groups, for comparing values side by side —
 * recycled against renewable content, say.
 *
 * Offered when the schema calls them numbers, or when this product's value parses anyway.
 * Several are declared as strings and still hold quantities, the same problem the list
 * measures have.
 */
export function scalarFieldsFrom(schemaMap, dppData = {}) {
  return Object.values(schemaMap ?? {}).flatMap((section) =>
    (section.groups ?? [])
      .filter((group) => group.type !== "array")
      .flatMap((group) =>
        (group.fields ?? [])
          .filter((field) => {
            if (field.type === "date" || field.type === "url") return false;
            if (field.type === "number") return true;
            return looksLikeQuantity(dppData?.[section.id]?.[group.id]?.[field.id]);
          })
          .map((field) => ({
            sectionId: section.id,
            sectionLabel: section.label ?? section.id,
            groupId: group.id,
            groupLabel: group.label ?? group.id,
            fieldId: field.id,
            fieldLabel: field.label ?? field.id,
            key: `${section.id}::${group.id}::${field.id}`
          }))
      )
  );
}

/** Charts saved before scalar mode existed carry no discriminator. */
export const chartMode = (config) => (config?.mode === "scalars" ? "scalars" : "list");

/**
 * Does a saved chart still fit the models? A model change upstream that removes what a chart reads
 * should remove the chart, not leave an empty card forever. A list chart needs its group and its
 * group-by column. A comparison is judged by its own fields — not the list settings a draft
 * carries over — and survives while any remain; the card already reports the ones it skips.
 */
export function chartStillValid(config, schemaMap) {
  const groupOf = (sectionId, groupId) => schemaMap?.[sectionId]?.groups?.find((g) => g.id === groupId);

  if (chartMode(config) === "scalars") {
    return (config.fields ?? []).some(({ sectionId, groupId, fieldId }) => {
      const group = groupOf(sectionId, groupId);
      return Boolean(group && group.type !== "array" && group.fields?.some((f) => f.id === fieldId));
    });
  }
  const group = groupOf(config.sectionId, config.groupId);
  return Boolean(group?.type === "array" && (group.item_fields ?? []).some((f) => f.id === config.groupBy));
}

/** Rows behind a chart's source group. */
function rowsFor(config, dppData) {
  return dppData?.[config.sectionId]?.[config.groupId] ?? [];
}

/**
 * Turn a chart config plus the product's DPP data into labels and values.
 *
 * Two shapes, both grouping by one column:
 *   - no valueField → how many rows fall in each group
 *   - a valueField  → the sum of that column per group, ignoring rows where it does not parse
 */
export function buildChartData(config, dppData, schemaMap = {}) {
  if (chartMode(config) === "scalars") return buildScalarData(config, dppData, schemaMap);

  const rows = rowsFor(config, dppData);
  if (!config?.groupBy || !rows.length) return { labels: [], values: [], rowCount: rows.length };

  const totals = new Map();
  let usedRows = 0;

  for (const row of rows) {
    const key = String(row?.[config.groupBy] ?? "").trim() || "Unspecified";

    if (!config.valueField) {
      totals.set(key, (totals.get(key) ?? 0) + 1);
      usedRows++;
      continue;
    }

    const value = parseNumeric(row?.[config.valueField]);
    if (value === null) continue; // a row we cannot measure is left out rather than counted as 0
    totals.set(key, (totals.get(key) ?? 0) + value);
    usedRows++;
  }

  // Largest first: a chart read left to right should lead with what matters.
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);

  return {
    labels: sorted.map(([label]) => label),
    // Sums of parsed decimals drift (0.1+0.2); round to something a chart can show honestly.
    values: sorted.map(([, value]) => Math.round(value * 1000) / 1000),
    rowCount: rows.length,
    usedRows
  };
}

/** One bar per chosen field, in the order the user picked them. */
function buildScalarData(config, dppData, schemaMap) {
  const chosen = config?.fields ?? [];
  const known = scalarFieldsFrom(schemaMap, dppData);

  const points = chosen
    .map((ref) => {
      const meta = known.find(
        (f) => f.sectionId === ref.sectionId && f.groupId === ref.groupId && f.fieldId === ref.fieldId
      );
      const value = parseNumeric(dppData?.[ref.sectionId]?.[ref.groupId]?.[ref.fieldId]);
      return { label: meta?.fieldLabel ?? ref.fieldId, value };
    })
    // A field with no value on this product is dropped rather than drawn as a zero it does
    // not have.
    .filter((point) => point.value !== null);

  return {
    labels: points.map((p) => p.label),
    values: points.map((p) => Math.round(p.value * 1000) / 1000),
    rowCount: chosen.length,
    usedRows: points.length
  };
}

/** A one-line description of what a chart is showing, for the card subtitle. */
export function describeChart(config, schemaMap) {
  if (chartMode(config) === "scalars") {
    const count = (config?.fields ?? []).length;
    return `Comparing ${count} value${count === 1 ? "" : "s"}`;
  }

  const group = arrayGroupsFrom(schemaMap).find(
    (g) => g.sectionId === config?.sectionId && g.groupId === config?.groupId
  );
  if (!group) return "";

  const column = (id) => group.columns.find((c) => c.id === id)?.label ?? id;
  const measure = config.valueField ? `total ${column(config.valueField)}` : "count";
  return `${group.groupLabel} · ${measure} by ${column(config.groupBy)}`;
}

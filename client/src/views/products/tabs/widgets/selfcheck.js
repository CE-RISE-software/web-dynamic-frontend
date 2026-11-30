/**
 * Self-check for user-built chart aggregation.
 *
 *   node client/src/views/products/tabs/widgets/selfcheck.js
 *
 * The parsing is the fragile part: DPP values carry their unit inline ("55%", "1.85 kg") and
 * `percentage` is declared as a string in the schema, so a chart cannot rely on declared types.
 */
import assert from "node:assert/strict";
import { buildChartData, parseNumeric, arrayGroupsFrom, scalarFieldsFrom, describeChart, chartMode, looksLikeQuantity, foldToSlots, chartStillValid, CHART_COLORS } from "./customChart.js";

let failures = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (error) {
    failures++;
    console.log(`  FAIL ${name}\n       ${error.message}`);
  }
};

console.log("Custom chart self-check\n");

const dpp = {
  "material-composition": {
    material_origin: {
      recycled_content_percentage: 35,
      renewable_content_percentage: 12,
      critical_raw_materials: "Cobalt, Lithium",
      assessed_on: "2026-01-15"
    },
    material_identification: [
      { material: "Steel", percentage: "60%", country_code: "DE" },
      { material: "Copper", percentage: "25%", country_code: "JP" },
      { material: "Rubber", percentage: "15%", country_code: "DE" },
      { material: "Filler", percentage: "", country_code: "" }
    ]
  }
};

const schemaMap = {
  "material-composition": {
    id: "material-composition",
    label: "Material & Composition",
    groups: [
      {
        id: "material_identification",
        label: "Material Identification",
        type: "array",
        item_fields: [
          { id: "material", label: "Material", type: "string" },
          { id: "percentage", label: "Percentage", type: "string" },
          { id: "country_code", label: "Country of Origin", type: "string" }
        ]
      },
      {
        id: "material_origin",
        label: "Material Origin",
        fields: [
          { id: "recycled_content_percentage", label: "Recycled content", type: "number" },
          { id: "renewable_content_percentage", label: "Renewable content", type: "number" },
          { id: "critical_raw_materials", label: "Critical raw materials", type: "string" },
          { id: "assessed_on", label: "Assessed on", type: "date" }
        ]
      }
    ]
  }
};

const base = { sectionId: "material-composition", groupId: "material_identification" };

check("units and percent signs parse; nonsense does not", () => {
  assert.equal(parseNumeric("55%"), 55);
  assert.equal(parseNumeric("1.85 kg"), 1.85);
  assert.equal(parseNumeric("0,325 m³"), 0.325, "comma decimals appear in this data too");
  assert.equal(parseNumeric(42), 42);
  assert.equal(parseNumeric(""), null);
  assert.equal(parseNumeric("n/a"), null);
  assert.equal(parseNumeric(undefined), null);
});

check("counting groups rows, including ones with no value", () => {
  const d = buildChartData({ ...base, groupBy: "country_code", valueField: "" }, dpp);
  // DE twice, JP once, and the blank row must not vanish — it becomes "Unspecified".
  assert.deepEqual(d.labels, ["DE", "JP", "Unspecified"]);
  assert.deepEqual(d.values, [2, 1, 1]);
});

check("summing a value column ignores rows it cannot measure", () => {
  const d = buildChartData({ ...base, groupBy: "country_code", valueField: "percentage" }, dpp);
  assert.deepEqual(d.labels, ["DE", "JP"], "the row with no percentage contributes nothing");
  assert.deepEqual(d.values, [75, 25], "60 + 15 for DE");
  assert.equal(d.rowCount, 4);
  assert.equal(d.usedRows, 3, "so the card can say one row was skipped");
});

check("largest first", () => {
  const d = buildChartData({ ...base, groupBy: "material", valueField: "percentage" }, dpp);
  assert.deepEqual(d.labels, ["Steel", "Copper", "Rubber"]);
  assert.deepEqual(d.values, [60, 25, 15]);
});

check("floating point sums do not leak into the chart", () => {
  const noisy = {
    s: { g: [{ k: "a", v: "0.1" }, { k: "a", v: "0.2" }] }
  };
  const d = buildChartData({ sectionId: "s", groupId: "g", groupBy: "k", valueField: "v" }, noisy);
  assert.deepEqual(d.values, [0.3], "0.1 + 0.2 must not render as 0.30000000000000004");
});

check("a missing or empty source is empty, not an error", () => {
  assert.deepEqual(buildChartData({ ...base, groupBy: "material" }, {}).labels, []);
  assert.deepEqual(buildChartData({ sectionId: "nope", groupId: "nope", groupBy: "x" }, dpp).labels, []);
  assert.deepEqual(buildChartData({ ...base, groupBy: "" }, dpp).labels, [], "no group-by column yet");
});

check("only array groups with declared columns are offered", () => {
  const groups = arrayGroupsFrom(schemaMap);
  assert.equal(groups.length, 1, "the scalar group must not appear as a chart source");
  assert.equal(groups[0].groupId, "material_identification");
  assert.deepEqual(groups[0].columns.map((c) => c.id), ["material", "percentage", "country_code"]);
  assert.deepEqual(arrayGroupsFrom({}), [], "no schema loaded yet");
});

check("the card subtitle says what is being shown", () => {
  assert.equal(
    describeChart({ ...base, groupBy: "country_code", valueField: "percentage" }, schemaMap),
    "Material Identification · total Percentage by Country of Origin"
  );
  assert.equal(
    describeChart({ ...base, groupBy: "material", valueField: "" }, schemaMap),
    "Material Identification · count by Material"
  );
});

check("a chart saved before comparison mode existed still reads as a list", () => {
  // Existing dashboards carry no mode field; defaulting the other way would break them.
  assert.equal(chartMode({ groupBy: "material" }), "list");
  assert.equal(chartMode({ mode: "scalars" }), "scalars");
  assert.equal(chartMode(undefined), "list");
});

check("only comparable scalar fields are offered", () => {
  const fields = scalarFieldsFrom(schemaMap, dpp).map((f) => f.fieldId);
  assert.ok(fields.includes("recycled_content_percentage"));
  assert.ok(fields.includes("renewable_content_percentage"));
  assert.ok(!fields.includes("assessed_on"), "a date is never a quantity");
  assert.ok(!fields.includes("critical_raw_materials"), "free text with no number is not comparable");
  assert.ok(!fields.some((f) => f === "material"), "list columns belong to the other mode");
});

check("comparison plots the chosen fields in the order picked", () => {
  const config = {
    mode: "scalars",
    fields: [
      { sectionId: "material-composition", groupId: "material_origin", fieldId: "renewable_content_percentage" },
      { sectionId: "material-composition", groupId: "material_origin", fieldId: "recycled_content_percentage" }
    ]
  };
  const d = buildChartData(config, dpp, schemaMap);
  assert.deepEqual(d.labels, ["Renewable content", "Recycled content"], "user order, not sorted by size");
  assert.deepEqual(d.values, [12, 35]);
});

check("a compared field with no value is dropped, not drawn as zero", () => {
  const config = {
    mode: "scalars",
    fields: [
      { sectionId: "material-composition", groupId: "material_origin", fieldId: "recycled_content_percentage" },
      { sectionId: "material-composition", groupId: "material_origin", fieldId: "not_present" }
    ]
  };
  const d = buildChartData(config, dpp, schemaMap);
  assert.deepEqual(d.values, [35], "a missing value is not 0% recycled");
  assert.equal(d.rowCount, 2);
  assert.equal(d.usedRows, 1, "so the card can report one skipped");
});

check("quantities are told apart from identifiers that contain digits", () => {
  // parseNumeric alone accepted GTINs, serials and standard versions, which filled the chart
  // builder with fields nobody would ever want to sum.
  for (const good of ["1.85 kg", "0.325 m³", "55%", "12 items", "  7.15 kg  ", 35]) {
    assert.equal(looksLikeQuantity(good), true, JSON.stringify(good) + " is a quantity");
  }
  for (const good of ["36 years", "1200 kWh"]) assert.equal(looksLikeQuantity(good), true);
  const bads = ["96670233197626", "2021", "CE-2025-ABCD-EFGH", "GB757766884750", "2423.69.85", "26x52x18 cm", "n/a", "",
    // a street number followed by prose reads like "12 items" unless units are kept short
    "123 Main Street, Oslo", "88012 6th Avenue, New Kennethport"];
  for (const bad of bads) {
    assert.equal(looksLikeQuantity(bad), false, JSON.stringify(bad) + " is not a quantity");
  }
});

check("a saved chart is kept or dropped by what it actually reads", () => {
  const list = { ...base, groupBy: "country_code" };
  assert.equal(chartStillValid(list, schemaMap), true);
  assert.equal(chartStillValid({ ...list, groupBy: "gone" }, schemaMap), false, "group-by column removed upstream");
  assert.equal(chartStillValid({ ...list, groupId: "gone" }, schemaMap), false, "group removed upstream");

  const field = (fieldId) => ({ sectionId: "material-composition", groupId: "material_origin", fieldId });
  // A comparison keeps the list settings of the draft it started from; those must not decide.
  const leftovers = { sectionId: "gone", groupId: "gone", groupBy: "gone" };
  const scalars = { mode: "scalars", ...leftovers, fields: [field("recycled_content_percentage")] };
  assert.equal(chartStillValid(scalars, schemaMap), true, "judged by its fields, not leftover list settings");
  assert.equal(chartStillValid({ ...scalars, fields: [field("gone"), field("renewable_content_percentage")] }, schemaMap), true,
    "survives while any field remains");
  assert.equal(chartStillValid({ ...scalars, fields: [field("gone")] }, schemaMap), false, "every field removed upstream");
  assert.equal(chartStillValid({ ...scalars, fields: [] }, schemaMap), false);
  const inList = { sectionId: "material-composition", groupId: "material_identification", fieldId: "material" };
  assert.equal(chartStillValid({ ...scalars, fields: [inList] }, schemaMap), false, "a list column is not a scalar field");
});

check("slices past the last colour fold into Other instead of reusing a colour", () => {
  const n = CHART_COLORS.length;
  const few = foldToSlots(["a", "b"], [2, 1]);
  assert.deepEqual(few.colors, CHART_COLORS.slice(0, 2));
  const labels = Array.from({ length: n + 2 }, (_, i) => `m${i}`);
  const folded = foldToSlots(labels, labels.map(() => 1));
  assert.equal(folded.labels.length, n);
  assert.equal(folded.labels.at(-1), "Other");
  assert.equal(folded.values.at(-1), 3, "the three left over are summed, not dropped");
  assert.equal(new Set(folded.colors).size, n, "no colour repeats");
});

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);

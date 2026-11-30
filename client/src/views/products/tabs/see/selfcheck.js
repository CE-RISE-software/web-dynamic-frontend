/**
 * Self-check for the SEE scaling, climate and export logic.
 *
 *   node client/src/views/products/tabs/see/selfcheck.js
 *
 * The golden case is the worked example from the upstream PEFDPP README: a 2 kg steel input
 * supplied by the global BONSAI steel market (M_STEL, 3.28753589 tonnes CO2e per tonne),
 * feeding a second activity, = 6.58 kg CO2e per functional unit. If our port ever drifts from
 * upstream's arithmetic, this fails.
 */
import assert from "node:assert/strict";
import {
  climateReport,
  productSystemScaling,
  validationIssues,
  formatImpact,
  convertToProviderDemand,
  syncLinkedInputs,
  unlinkInputsFromOutput,
  adoptSupplierFlowTypes
} from "./seeCalc.js";
import { toJson, toTtl, activityConnections, decimalLexical } from "./seeExport.js";
import { connectSupplier, disconnectSupplier } from "./seeConnect.js";
import { parseDataset } from "./seeImport.js";

const NSU = "https://w3id.org/mintjesba/pefdpp/ef31-units#";
const NSG = "https://w3id.org/mintjesba/pefdpp/skos/pef-geographies#";
const NSP = "https://w3id.org/mintjesba/pefdpp/product-system#";
const BASE = "https://w3id.org/cerise-see/datasets/steel#";
const KG = `${NSU}Kilogram`;

// The selected offering is stored flattened on the flow — no offerings array is persisted.
const STEL_SELECTED = {
  code: "M_STEL",
  label: "basic iron and steel and of ferro-alloys and first products thereof(market for)",
  region: "Global",
  referenceUnit: "tonnes",
  gwp100: 3.28753589,
  emissionUnit: "tonnes CO2eq",
  activityUri: "https://w3id.org/mintjesba/pefdpp/bonsai#ACT_M_STEL__Global"
};

function makeModel() {
  return {
    flowTypes: [
      { id: "ft-stel", uri: "https://w3id.org/mintjesba/pefdpp/bonsai#FT_M_STEL", label: "steel market", className: "ProductFlow", ontologyManaged: true },
      { id: "ft-component", uri: `${BASE}steel-component`, label: "steel component", className: "ProductFlow", ontologyManaged: false },
      { id: "ft-finished", uri: `${BASE}finished-product`, label: "finished product", className: "ProductFlow", ontologyManaged: false }
    ],
    productSystem: { uri: `${BASE}product-system`, name: "Steel product system" },
    dataset: {
      uri: `${BASE}steel-dataset`,
      namespace: BASE,
      title: "Steel product dataset",
      type: "DPP",
      complianceLevel: "EFCompliant",
      activities: [
        {
          id: "act-component",
          uri: `${BASE}act-component`,
          name: "Steel component manufacturing",
          activityLinkUri: `${BASE}activity-link-act-component`,
          lifeCycleStageUri: `${NSP}Manufacturing`,
          geographyUri: `${NSG}GLO`,
          companySpecific: true,
          flows: [
            {
              id: "flow-steel-input",
              uri: `${BASE}flow-steel-input`,
              label: "steel input",
              direction: "input",
              flowTypeUri: "https://w3id.org/mintjesba/pefdpp/bonsai#FT_M_STEL",
              amount: "2",
              unitUri: KG,
              determining: false,
              sourceMode: "bonsai",
              backgroundProvider: { ...STEL_SELECTED }
            },
            { id: "flow-component-output", uri: `${BASE}flow-component-output`, label: "steel component", direction: "output", flowTypeUri: `${BASE}steel-component`, amount: "1", unitUri: KG, determining: true }
          ]
        },
        {
          id: "act-assembly",
          uri: `${BASE}act-assembly`,
          name: "Product assembly",
          activityLinkUri: `${BASE}activity-link-act-assembly`,
          lifeCycleStageUri: `${NSP}Manufacturing`,
          geographyUri: `${NSG}GLO`,
          companySpecific: true,
          flows: [
            {
              id: "flow-component-input",
              uri: `${BASE}flow-component-input`,
              label: "steel component",
              direction: "input",
              flowTypeUri: `${BASE}steel-component`,
              amount: "1",
              unitUri: KG,
              determining: false,
              sourceMode: "activity",
              sourceActivityId: "act-component",
              linkedOutputFlowUri: `${BASE}flow-component-output`
            },
            { id: "flow-finished-product", uri: `${BASE}flow-finished-product`, label: "finished product", direction: "output", flowTypeUri: `${BASE}finished-product`, amount: "1", unitUri: KG, determining: true }
          ]
        }
      ]
    },
    study: {
      uri: `${BASE}pef-study`,
      title: "Steel product footprint study",
      goal: { uri: `${BASE}goal`, intendedApplication: "Assess.", decisionContext: "Internal", commissionerUri: `${BASE}commissioner`, commissionerName: "C", verifierUri: `${BASE}verifier`, verifierName: "V" },
      scope: { uri: `${BASE}scope`, assumption: "", limitation: "", biodiversityRelevance: "", impactCategoryUris: [] },
      functionalUnit: {
        uri: `${BASE}functional-unit`,
        whatProvided: "One finished steel product",
        howWellProvided: "As specified",
        howMuchValue: "1",
        howMuchUnitUri: KG,
        howLongValue: "1",
        howLongUnitUri: "http://www.ontology-of-units-of-measure.org/resource/om-2/year",
        referenceFlowUri: `${BASE}flow-finished-product`,
        conversionFactor: "1",
        notCoveredAspect: ""
      },
      systemBoundary: { uri: `${BASE}system-boundary`, boundaryTypeUri: "https://w3id.org/mintjesba/pefdpp/pefstudy#CradleToGate", cutOffCriteria: "None.", justification: "Follows activities.", excludesActivity: "", exclusionJustification: "" }
    }
  };
}

const units = [
  { uri: KG, label: "kg" },
  { uri: `${NSU}Item`, label: "item(s)" },
  { uri: `${NSU}Megajoule`, label: "MJ" }
];

// formatImpact is locale-aware (as upstream), so compare with the separator normalised —
// otherwise this check passes in en-US and fails in nb-NO.
const impact = (value) => formatImpact(value).replace(",", ".");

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

console.log("SEE calculator self-check\n");

check("golden case: 2 kg steel via M_STEL = 6.58 kg CO2e", () => {
  const report = climateReport(makeModel(), units);
  assert.equal(report.calculated, true, `expected a calculated result, blocked by: ${report.reasons.join("; ")}`);
  assert.ok(Math.abs(report.directTotal - 6.57507178) < 1e-6, `total was ${report.directTotal}`);
  assert.equal(impact(report.directTotal), "6.58 kg CO2e");
});

check("scaling: upstream activity producing 2 per run is halved", () => {
  const model = makeModel();
  // Component activity now yields 2 units while assembly still needs 1 → scale 0.5.
  model.dataset.activities[0].flows[1].amount = "2";
  const { scales, issues } = productSystemScaling(model);
  assert.deepEqual(issues, []);
  assert.equal(scales.get("act-assembly"), 1);
  assert.equal(scales.get("act-component"), 0.5);

  const report = climateReport(model, units);
  assert.equal(impact(report.directTotal), "3.29 kg CO2e");
});

check("unit conversion: only explicit pairs succeed", () => {
  assert.equal(convertToProviderDemand(units, "2", KG, "tonnes").demand, 0.002);
  assert.equal(convertToProviderDemand(units, "2", KG, "kg").demand, 2);
  assert.equal(convertToProviderDemand(units, "2", KG, "Meuro").ok, false, "kg→Meuro must not silently convert");
  assert.equal(convertToProviderDemand(units, "abc", KG, "tonnes").ok, false, "non-numeric amount must fail");
});

check("mismatched linked units block the result", () => {
  const model = makeModel();
  model.dataset.activities[1].flows[0].unitUri = `${NSU}Item`;
  const report = climateReport(model, units);
  assert.equal(report.calculated, false);
  assert.ok(report.reasons.some((r) => r.includes("units must match")), `reasons were: ${report.reasons.join("; ")}`);
});

check("a cycle is reported, not hung on", () => {
  const model = makeModel();
  // Point the component activity's steel input back at the assembly output.
  model.dataset.activities[0].flows[0] = {
    ...model.dataset.activities[0].flows[0],
    sourceMode: "activity",
    sourceActivityId: "act-assembly",
    linkedOutputFlowUri: `${BASE}flow-finished-product`,
    backgroundProvider: undefined
  };
  const { issues } = productSystemScaling(model);
  assert.ok(issues.some((i) => i.includes("cycle")), `expected a cycle issue, got: ${issues.join("; ")}`);
});

check("an unsourced input keeps the total from claiming completeness", () => {
  const model = makeModel();
  model.dataset.activities[0].flows[0].sourceMode = "";
  const report = climateReport(model, units);
  assert.equal(report.calculated, false);
  assert.ok(report.reasons.some((r) => r.startsWith("steel input:")), `reasons: ${report.reasons.join("; ")}`);
});

check("validation catches two determining outputs", () => {
  const model = makeModel();
  model.dataset.activities[0].flows[0].determining = true;
  model.dataset.activities[0].flows[0].direction = "output";
  assert.ok(validationIssues(model).some((i) => i.includes("exactly one output must be marked determining")));
});

check("a provider with no resolved intensity does not silently score zero", () => {
  const model = makeModel();
  // Simulates a stored dataset whose provider was recorded without an offering resolved.
  model.dataset.activities[0].flows[0].backgroundProvider = { code: "M_STEL", region: "Global", referenceUnit: "tonnes" };
  const report = climateReport(model, units);
  assert.equal(report.calculated, false);
  assert.equal(report.directTotal, 0);
  assert.ok(report.reasons.some((r) => r.includes("Select a BONSAI provider")), `reasons: ${report.reasons.join("; ")}`);
});

check("the persisted flow carries its own gwp100, not an offerings list", () => {
  const flow = makeModel().dataset.activities[0].flows[0];
  assert.equal(flow.backgroundProvider.offerings, undefined, "offerings must not be persisted on the flow");
  assert.equal(typeof flow.backgroundProvider.gwp100, "number", "the chosen intensity must be stored");
  assert.ok(flow.backgroundProvider.activityUri, "the provider activity URI must be stored for dcterms:source");
});

check("editing a supplying output pushes unit and flow type to its linked inputs", () => {
  const model = makeModel();
  const output = model.dataset.activities[0].flows[1];   // steel component, 1 kg
  const input = model.dataset.activities[1].flows[0];    // consumes it

  const previous = output.unitUri;
  output.unitUri = `${NSU}Item`;
  output.flowTypeUri = `${BASE}finished-product`; // an existing ProductFlow type
  syncLinkedInputs(model, output, previous);

  assert.equal(input.unitUri, `${NSU}Item`, "linked input must follow the output unit");
  assert.equal(input.flowTypeUri, `${BASE}finished-product`, "linked input must follow the flow type");
  assert.equal(input.amount, "", "the amount was in the old unit and must be cleared, not reinterpreted");
});

check("an output that stops being a product flow unlinks its consumers", () => {
  const model = makeModel();
  const output = model.dataset.activities[0].flows[1];
  const input = model.dataset.activities[1].flows[0];

  // Retype the output's FlowType to a waste flow — it can no longer supply anything.
  model.flowTypes.find((t) => t.uri === output.flowTypeUri).className = "WasteFlow";
  syncLinkedInputs(model, output);

  assert.equal(input.sourceMode, "");
  assert.equal(input.linkedOutputFlowUri, "");
  assert.equal(input.amount, "");
});

check("removing an output leaves no dangling link behind", () => {
  const model = makeModel();
  const output = model.dataset.activities[0].flows[1];
  const input = model.dataset.activities[1].flows[0];

  unlinkInputsFromOutput(model, output);

  assert.equal(input.sourceMode, "");
  assert.equal(input.sourceActivityId, "");
  assert.equal(input.linkedOutputFlowUri, "");
});

check("an uncalculable result always says why", () => {
  // Every path to calculated:false must carry at least one reason. The no-background-data
  // case used to return an empty list, leaving "Not calculated" unexplained.
  const noBackground = makeModel();
  noBackground.dataset.activities.forEach((a) => {
    a.flows = a.flows.filter((f) => f.direction === "output");
  });
  const r1 = climateReport(noBackground, units);
  assert.equal(r1.calculated, false);
  assert.ok(r1.reasons.length > 0, "a result with no background data must still explain itself");

  const external = makeModel();
  external.dataset.activities[0].flows[0].sourceMode = "external";
  external.dataset.activities[0].flows[0].backgroundProvider = undefined;
  const r2 = climateReport(external, units);
  assert.equal(r2.calculated, false);
  assert.ok(r2.reasons.length > 0, "an unmodelled input must be named as the blocker");
});

check("export: a linked input names its supplier by dcterms:source, never FlowLink", () => {
  const model = makeModel();
  const links = activityConnections(model);
  assert.equal(links.length, 1);
  assert.equal(links[0].outputFlowUri, `${BASE}flow-component-output`);
  assert.equal(links[0].inputFlowUri, `${BASE}flow-component-input`);

  const input = JSON.parse(toJson(model))["@graph"].find((n) => n["@id"] === `${BASE}flow-component-input`);
  assert.equal(input["http://purl.org/dc/terms/source"]["@id"], `${BASE}flow-component-output`);
  // Upstream rejects a whole file on any of these terms, in either format.
  for (const text of [toJson(model), toTtl(model)]) assert.doesNotMatch(text, /FlowLink|hasFlowLink|flowFrom|toFlow/);
});

check("legacy datasets: a linked input adopts its supplier's FlowType on load", () => {
  const model = makeModel();
  const input = model.dataset.activities[1].flows[0];
  input.flowTypeUri = `${BASE}some-old-local-type`;
  adoptSupplierFlowTypes(model);
  assert.equal(input.flowTypeUri, `${BASE}steel-component`);
});

check("export: xsd:decimal never carries an exponent", () => {
  assert.equal(decimalLexical("2.5e-6"), "0.0000025");
  assert.equal(decimalLexical("1E3"), "1000");
  assert.equal(decimalLexical("-1.5e-2"), "-0.015");
  assert.equal(decimalLexical("0.935415"), "0.935415");
  const model = makeModel();
  model.dataset.activities[0].flows[0].amount = "2e-3";
  assert.ok(toTtl(model).includes('om:hasNumericalValue "0.002"^^xsd:decimal'));
});

// ── Waste flows ──

/** Adds a waste flow to the assembly activity. */
function withWaste(direction, source) {
  const model = makeModel();
  model.flowTypes.push({ id: "ft-scrap", uri: `${BASE}scrap`, label: "scrap", className: "WasteFlow", ontologyManaged: false });
  model.dataset.activities[1].flows.push({
    id: "flow-scrap", uri: `${BASE}flow-scrap`, label: "scrap", direction, flowTypeUri: `${BASE}scrap`, amount: "1", unitUri: KG, ...source
  });
  return model;
}
const TREATMENT = { code: "W_TEST", label: "test treatment", region: "Global", referenceUnit: "tonnes (service)", gwp100: 0.5, emissionUnit: "tonnes CO2eq", activityUri: "https://w3id.org/mintjesba/pefdpp/bonsai#ACT_W_TEST__Global" };

check("waste: outgoing treatment is counted", () => {
  const report = climateReport(withWaste("output", { sourceMode: "bonsai", backgroundProvider: TREATMENT }), units);
  assert.equal(report.backgroundCalculated, true, report.reasons.join("; "));
  assert.ok(Math.abs(report.directTotal - (6.57507178 + 0.5)) < 1e-6, `total was ${report.directTotal}`);
});

check("waste: incoming waste is identified but not charged a second time", () => {
  const report = climateReport(withWaste("input", { sourceMode: "bonsai", backgroundProvider: TREATMENT }), units);
  assert.equal(report.backgroundCalculated, true, report.reasons.join("; "));
  assert.ok(Math.abs(report.directTotal - 6.57507178) < 1e-6, `incoming waste was counted: ${report.directTotal}`);
});

check("waste: incoming waste without a dataset keeps the background incomplete", () => {
  const unsourced = climateReport(withWaste("input", { sourceMode: "external" }), units);
  assert.equal(unsourced.backgroundCalculated, false);
  assert.ok(unsourced.reasons.some((r) => r.startsWith("scrap:")), unsourced.reasons.join("; "));

  const broken = climateReport(withWaste("input", { sourceMode: "bonsai", backgroundProvider: { code: "W_TEST" } }), units);
  assert.equal(broken.backgroundCalculated, false, "an unresolved incoming-waste mapping must still block");
});

// ── Direct elementary flows (EF 3.1 Climate change) ──

// Values from upstream tests/climate-characterisation.test.cjs, shaped like /api/see/options.
const EF = "https://w3id.org/mintjesba/pefdpp/skos/ef31-elementaryflows#";
const IDS = { co2: "08a91e70-3ddc-11dd-923d-0050c2490048", ch4: "08a91e70-3ddc-11dd-9610-0050c2490048", n2o: "08a91e70-3ddc-11dd-94c3-0050c2490048", zero: "08a91e70-3ddc-11dd-9c15-0050c2490048", uptake: "b3d7c693-6465-4aec-86cb-68b4e457fc98", water: "fe0acd60-3ddc-11dd-ac04-0050c2490048" };
const factor = (direction, kg) => ({ referenceUnitUri: KG, knownDirection: direction, factors: [["GLO", direction, kg]] });
const CLIMATE = { [IDS.co2]: factor("output", 1), [IDS.ch4]: factor("output", 29.8), [IDS.n2o]: factor("output", 273), [IDS.zero]: factor("output", 0), [IDS.uptake]: factor("input", -1) };
const CLIMATE_META = {
  method: { uuid: "6209b35f-9447-40b5-b68c-a1099e3674a0", uri: "https://w3id.org/mintjesba/pefdpp/6209b35f-9447-40b5-b68c-a1099e3674a0", version: "01.00.000", profile: "EF 3.1 Climate change, IPCC 2021, GWP100", categoryUri: "https://w3id.org/mintjesba/pefdpp/skos/ef31-impactcategories#ClimateChange", resultUnitUri: `${NSU}kgCO2Eq` },
  source: { filename: "EF-LCIAMethod_CF(EF-v3.1).xlsx", sha256: "2193d95b" }
};

/** Adds elementary exchanges to the assembly activity: [[id, amount, direction?], ...]. */
function withEmissions(rows) {
  const model = makeModel();
  rows.forEach(([id, amount, direction = "output"], i) => {
    model.flowTypes.push({ id: `ft-ef-${i}`, uri: `${EF}${id}`, label: id, className: "ElementaryFlow", ontologyManaged: true, preferredUnitUri: KG });
    model.dataset.activities[1].flows.push({ id: `flow-ef-${i}`, uri: `${BASE}flow-ef-${i}`, label: `ef ${i}`, direction, flowTypeUri: `${EF}${id}`, amount, unitUri: KG });
  });
  return model;
}

check("elementary: CO2 = 1, fossil CH4 = 29.8, N2O = 273 kg CO2e/kg", () => {
  const report = climateReport(withEmissions([[IDS.co2, "1"], [IDS.ch4, "1"], [IDS.n2o, "1"]]), units, CLIMATE);
  assert.deepEqual(report.elementaryRows.map((r) => r.scaledContributionKg), [1, 29.8, 273]);
  assert.equal(report.elementaryCalculated, true);
});

check("elementary: functional-unit scaling applies once, and the figures are never summed", () => {
  const model = withEmissions([[IDS.co2, "5"]]);
  model.study.functionalUnit.conversionFactor = "2";
  const report = climateReport(model, units, CLIMATE);
  assert.equal(report.elementaryTotal, 10);
  assert.ok(Math.abs(report.directTotal - 2 * 6.57507178) < 1e-6, "BONSAI background must not absorb the direct figure");
  assert.equal(report.calculated, true);
});

check("elementary: a missing factor is unresolved, never zero; a published zero resolves", () => {
  const report = climateReport(withEmissions([[IDS.co2, "1"], [IDS.water, "1"], [IDS.zero, "1"]]), units, CLIMATE);
  assert.equal(report.elementaryTotal, 1);
  assert.equal(report.uncharacterisedElementary.length, 1);
  assert.equal(report.uncharacterisedElementary[0].flow.flowTypeUri, `${EF}${IDS.water}`);
  assert.equal(report.elementaryRows[2].verifiedZero, true);
  assert.equal(report.elementaryCalculated, false);
  assert.equal(report.backgroundCalculated, true, "an unresolved emission must not block the BONSAI figure");
  assert.equal(report.calculated, false);
});

check("elementary: wrong direction or unit cannot calculate; uptake is negative", () => {
  const wrong = climateReport(withEmissions([[IDS.co2, "1", "input"]]), units, CLIMATE);
  assert.equal(wrong.elementaryRows[0].ok, false);
  const model = withEmissions([[IDS.co2, "1"]]);
  model.dataset.activities[1].flows.at(-1).unitUri = `${NSU}Megajoule`;
  assert.equal(climateReport(model, units, CLIMATE).elementaryRows[0].ok, false);
  assert.equal(climateReport(withEmissions([[IDS.uptake, "10", "input"]]), units, CLIMATE).elementaryTotal, -10);
  assert.equal(climateReport(withEmissions([[IDS.co2, "1"]]), units, null).elementaryRows[0].ok, false, "no factors loaded must not resolve");
});

check("export: resolved direct contributions become ContributionResult nodes", () => {
  const model = withEmissions([[IDS.co2, "1"], [IDS.water, "1"]]);
  const results = { report: climateReport(model, units, CLIMATE), climateMeta: CLIMATE_META };
  const LCIA = "https://w3id.org/mintjesba/pefdpp/lcia#";
  const graph = JSON.parse(toJson(model, results))["@graph"];
  const rows = graph.filter((n) => n["@type"] === `${LCIA}ContributionResult`);
  assert.equal(rows.length, 1, "only the resolved exchange is exported");
  assert.equal(rows[0][`${LCIA}forElementaryFlow`]["@id"], `${EF}${IDS.co2}`);
  assert.equal(rows[0][`${LCIA}hasMeasure`]["http://www.ontology-of-units-of-measure.org/resource/om-2/hasNumericalValue"]["@value"], "1");
  const ttl = toTtl(model, results);
  assert.ok(ttl.includes(`<${LCIA}ContributionResult>`));
  const co2 = graph.find((n) => n["@id"] === `${EF}${IDS.co2}`);
  assert.equal(co2?.["@type"], "https://w3id.org/mintjesba/pefdpp/flow#ElementaryFlow", "a used EF flow is declared, so its label survives import");
  assert.equal(co2["https://w3id.org/mintjesba/pefdpp/flow#sourcedFrom"], undefined, "but never as sourced from our dataset");
  for (const text of [JSON.stringify(graph), ttl]) assert.doesNotMatch(text, /hasLCIAResult\b/, "a partial result must not claim the study LCIA result");
});

check("export: JSON-LD carries the BONSAI provider as dcterms:source", () => {
  const graph = JSON.parse(toJson(makeModel()))["@graph"];
  const steel = graph.find((n) => n["@id"] === `${BASE}flow-steel-input`);
  assert.equal(steel["http://purl.org/dc/terms/source"]["@id"], "https://w3id.org/mintjesba/pefdpp/bonsai#ACT_M_STEL__Global");
});

check("export: ontology-managed flow types are not redefined", () => {
  const graph = JSON.parse(toJson(makeModel()))["@graph"];
  assert.equal(graph.some((n) => n["@id"] === "https://w3id.org/mintjesba/pefdpp/bonsai#FT_M_STEL"), false, "must not emit a definition for an upstream FlowType");
  assert.ok(graph.some((n) => n["@id"] === `${BASE}steel-component`), "local FlowTypes must be emitted");
});

check("export: Turtle is prefixed and statement-terminated", () => {
  const ttl = toTtl(makeModel());
  assert.ok(ttl.startsWith(`@prefix : <${BASE}> .`));
  assert.ok(ttl.includes("a ps:PEFStudy ;"));
  assert.ok(ttl.includes('om:hasNumericalValue "2"^^xsd:decimal'));
  // Every non-empty, non-prefix line must end in ; or . — catches a dangling separator.
  const bad = ttl.split("\n").filter((l) => l.trim() && !l.startsWith("@prefix") && !/[;.]$/.test(l.trim()));
  assert.deepEqual(bad, [], `unterminated Turtle lines: ${bad.join(" | ")}`);
});

check("export: quotes in a title cannot break out of the Turtle literal", () => {
  const model = makeModel();
  model.dataset.title = 'A "quoted" \\ title';
  const ttl = toTtl(model);
  assert.ok(ttl.includes('dcterms:title "A \\"quoted\\" \\\\ title"@en'), "title literal is not escaped");
});

// ─── Connected passports ─────────────────────────────────────────────────────

/** A one-activity product that needs `need` kg of a "steel product" — the steel model supplies it. */
function makeReceiver(need = "3") {
  const R = "https://w3id.org/cerise-see/datasets/frame#";
  const model = makeModel();
  model.flowTypes = [
    { id: "ft-part", uri: `${R}ft-part`, label: "steel product", className: "ProductFlow", ontologyManaged: false },
    { id: "ft-frame", uri: `${R}ft-frame`, label: "frame", className: "ProductFlow", ontologyManaged: false }
  ];
  model.productSystem = { uri: `${R}product-system`, name: "Frame" };
  model.dataset = {
    ...model.dataset, uri: `${R}frame-dataset`, namespace: R, title: "Frame",
    activities: [{
      id: "act-frame", uri: `${R}act-frame`, name: "Frame assembly", activityLinkUri: `${R}activity-link-act-frame`,
      lifeCycleStageUri: `${NSP}Manufacturing`, geographyUri: `${NSG}GLO`, companySpecific: true,
      flows: [
        { id: "in-part", uri: `${R}in-part`, label: "steel product", direction: "input", flowTypeUri: `${R}ft-part`, amount: need, unitUri: KG, determining: false, sourceMode: "external" },
        { id: "out-frame", uri: `${R}out-frame`, label: "frame", direction: "output", flowTypeUri: `${R}ft-frame`, amount: "1", unitUri: KG, determining: true }
      ]
    }]
  };
  model.study.functionalUnit.referenceFlowUri = `${R}out-frame`;
  return model;
}

check("connect: 3 kg of a connected 6.58 kg CO2e/kg product counts 3 × its own figure", () => {
  const supplier = makeModel();
  const connected = connectSupplier(makeReceiver("3"), "in-part", supplier, `${BASE}flow-finished-product`, "3", { title: "Steel product" });
  assert.equal(connected.dataset.activities.length, 3, "both supplier activities are copied in");
  const report = climateReport(connected, units);
  assert.equal(report.calculated, true, report.reasons.join("; "));
  assert.ok(Math.abs(report.directTotal - 3 * climateReport(supplier, units).directTotal) < 1e-9, `total was ${report.directTotal}`);
  assert.deepEqual(validationIssues(connected).filter((m) => /Steel component|Product assembly/.test(m)), [], "supplier activities are not the user's to fix");
});

check("connect: a failed connection leaves the dataset as it was; a passport cannot contain itself", () => {
  const receiver = makeReceiver();
  const before = JSON.stringify(receiver);
  assert.throws(() => connectSupplier(receiver, "in-part", makeModel(), `${BASE}flow-steel-input`, "1"), /determining product output/);
  assert.throws(() => connectSupplier(receiver, "in-part", makeReceiver(), `https://w3id.org/cerise-see/datasets/frame#out-frame`, "1"), /cannot contain itself/);
  assert.equal(JSON.stringify(receiver), before);
});

check("connect: disconnect restores the input and removes the supplier's activities", () => {
  const connected = connectSupplier(makeReceiver(), "in-part", makeModel(), `${BASE}flow-finished-product`, "3");
  const restored = disconnectSupplier(connected, "in-part");
  assert.equal(restored.dataset.activities.length, 1);
  assert.equal(restored.connectedDpps.length, 0);
  const input = restored.dataset.activities[0].flows[0];
  assert.equal(input.sourceMode, "external");
  assert.equal(input.flowTypeUri, "https://w3id.org/cerise-see/datasets/frame#ft-part");
  assert.ok(!restored.flowTypes.some((t) => t.sourcedFromUri), "the supplier's flow types go with it");
});

check("connect: Turtle round trip — export, parse, connect again, same result and provenance", () => {
  const connected = connectSupplier(makeReceiver(), "in-part", makeModel(), `${BASE}flow-finished-product`, "3", { title: "Steel product" });
  const ttl = toTtl(connected);
  assert.ok(ttl.includes("dpp-connections#sourceDPP") && ttl.includes("dpp-connections#ConnectedDPP"), "provenance is exported");
  assert.ok(ttl.includes(`flow:sourcedFrom <${BASE}steel-dataset>`), "a supplier's flow type is sourced from the supplier");

  const parsed = parseDataset(ttl);
  // The catalogue lookup restores BONSAI offerings in the app; here the selected one is known.
  parsed.dataset.activities.flatMap((a) => a.flows).filter((f) => f.sourceMode === "bonsai").forEach((f) => (f.backgroundProvider = { ...STEL_SELECTED }));
  assert.equal(parsed.connectedDpps.length, 1);
  assert.equal(parsed.dataset.activities.filter((a) => a.sourceDppUri).length, 2);

  // The parsed frame dataset now supplies a third product; nested provenance comes along.
  const third = makeReceiver("2");
  third.dataset.uri = "https://w3id.org/cerise-see/datasets/bike#bike-dataset";
  third.dataset.activities[0].uri = "https://w3id.org/cerise-see/datasets/bike#act-bike";
  third.dataset.activities[0].flows.forEach((f) => (f.uri = f.uri.replace("frame#", "bike#")));
  third.study.functionalUnit.referenceFlowUri = "https://w3id.org/cerise-see/datasets/bike#out-frame";
  const nested = connectSupplier(third, "in-part", parsed, "https://w3id.org/cerise-see/datasets/frame#out-frame", "2", { fileName: "frame.ttl" });
  assert.equal(nested.connectedDpps.length, 2, "the frame and the steel product it contains");
  const total = climateReport(nested, units).directTotal;
  assert.ok(Math.abs(total - 2 * 3 * climateReport(makeModel(), units).directTotal) < 1e-9, `total was ${total}`);
});

check("import: JSON-LD export parses to the same inventory as Turtle", () => {
  const connected = connectSupplier(makeReceiver(), "in-part", makeModel(), `${BASE}flow-finished-product`, "3");
  const fromTtl = parseDataset(toTtl(connected));
  const fromJson = parseDataset(toJson(connected));
  const shape = (m) => m.dataset.activities.map((a) => [a.uri, a.sourceDppUri, a.flows.map((f) => [f.uri, f.amount, f.unitUri, f.sourceMode, f.linkedOutputFlowUri]).sort()]).sort();
  assert.deepEqual(shape(fromJson), shape(fromTtl));
});

check("import: FlowLink files are refused", () => {
  const ttl = toTtl(makeModel()) + `\n<${BASE}x> a <${NSP}FlowLink> .`;
  assert.throws(() => parseDataset(ttl), /FlowLink/);
});

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);

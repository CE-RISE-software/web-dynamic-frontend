import { db } from "./db.js";
import { NS, KG_URI, GLO_URI } from "./seeDb.js";

/**
 * Build a starting SEE dataset from what the DPP already knows.
 *
 * This is the piece the upstream PEFDPP MVP does not have — it cannot source an input from a
 * DPP. We can, so a user starts with the product system already sketched rather than blank.
 * Everything here is a starting point the user edits; nothing is authoritative.
 */

const DATASET_BASE = "https://w3id.org/cerise-see/datasets/";

function slug(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "product";
}

/** "7.15 kg" → 7.15, "0.325 m³" → 0.325, null → null. Our DPP stores these with the unit inline. */
function parseAmount(value) {
  if (value === null || value === undefined) return null;
  const match = String(value).match(/-?\d+(?:[.,]\d+)?/);
  return match ? parseFloat(match[0].replace(",", ".")) : null;
}

/** "55%" → 55, 30 → 30. */
function parsePercent(value) {
  const n = parseAmount(value);
  return n === null ? null : n;
}

const knownGeography = db.prepare("SELECT uri FROM see_geographies WHERE uri = ?");

const stmtImpactCategories = db.prepare("SELECT uri FROM see_study_options WHERE kind = 'impactCategories' ORDER BY sort_order");

/**
 * All EF impact categories, as upstream's defaultStudy does. Not a UI default we invented:
 * an EFCompliant dataset is required to declare the complete set, and an empty
 * includesImpactCategory would make the exported study fail that rule.
 */
function allImpactCategoryUris() {
  return stmtImpactCategories.all().map((r) => r.uri);
}

/** Map a DPP country_code to an ontology geography URI, falling back to Global. */
function geographyUri(countryCode) {
  if (!countryCode) return GLO_URI;
  const candidate = `${NS.geography}${String(countryCode).toUpperCase()}`;
  return knownGeography.get(candidate) ? candidate : GLO_URI;
}

/**
 * The shared skeleton: identifiers, product system and study, with activities passed in.
 *
 * Split out from buildPrefillDataset so a blank-start variant is a one-liner if we ever want
 * one — the activity scaffold is the only part that asserts anything the DPP does not know.
 */
function buildBaseDataset(product, { activities = [], flowTypes = [], referenceFlowUri = "", functionalUnitAmount = null } = {}) {
  const name = product.name || "Product";
  const base = `${DATASET_BASE}${slug(name)}#`;
  const uri = (local) => `${base}${local}`;
  const totalWeight = functionalUnitAmount ?? parseAmount(product.weight);

  return {
    // false until the user edits an identifier by hand; while false the URIs track the title.
    // Francesco's stated intent — a title edit must not silently re-identify a saved dataset.
    uriLocked: false,

    dataset: {
      uri: uri(`${slug(name)}-dataset`),
      namespace: base,
      title: `${name} dataset`,
      type: "DPP",
      complianceLevel: "EFCompliant",
      activities
    },

    productSystem: { uri: uri("product-system"), name: `${name} product system` },

    flowTypes,

    study: {
      uri: uri("pef-study"),
      title: `${name} footprint study`,
      goal: {
        uri: uri("goal"),
        intendedApplication: `Assess the environmental footprint of ${name}.`,
        decisionContext: "",
        commissionerUri: uri("commissioner"),
        commissionerName: product.manufacturer_name || "",
        verifierUri: uri("verifier"),
        verifierName: ""
      },
      scope: { uri: uri("scope"), assumption: "", limitation: "", biodiversityRelevance: "", impactCategoryUris: allImpactCategoryUris() },
      functionalUnit: {
        uri: uri("functional-unit"),
        whatProvided: `One ${name}`,
        howWellProvided: "",
        howMuchValue: totalWeight !== null ? String(totalWeight) : "1",
        howMuchUnitUri: KG_URI,
        howLongValue: "1",
        howLongUnitUri: `${NS.om}year`,
        referenceFlowUri,
        conversionFactor: "1",
        notCoveredAspect: ""
      },
      systemBoundary: {
        uri: uri("system-boundary"),
        boundaryTypeUri: `${NS.pefStudy}CradleToGate`,
        cutOffCriteria: "",
        justification: "",
        excludesActivity: "",
        exclusionJustification: ""
      }
    }
  };
}

export function buildPrefillDataset(product) {
  const name = product.name || "Product";
  const base = `${DATASET_BASE}${slug(name)}#`;
  const uri = (local) => `${base}${local}`;

  const totalWeight = parseAmount(product.weight);
  const materials = Array.isArray(product.material_identification) ? product.material_identification : [];

  // Each declared material becomes a ProductFlow input. Percentage × total weight gives the
  // quantity when we know the weight; otherwise the user fills the amount in.
  const inputs = materials.map((m, i) => {
    const pct = parsePercent(m.percentage);
    const amount = totalWeight !== null && pct !== null ? +(totalWeight * pct / 100).toFixed(4) : "";
    return {
      id: `flow-input-${i}`,
      uri: uri(`flow-input-${slug(m.material)}`),
      label: m.material || `Material ${i + 1}`,
      direction: "input",
      flowTypeUri: uri(`ft-${slug(m.material)}`),
      amount: String(amount),
      unitUri: KG_URI,
      determining: false,
      sourceMode: "",
      // Where the DPP says this material came from. NOT part of the PEFDPP model — hasGeography
      // belongs to the Activity — so this is never exported. It exists to bias BONSAI region
      // selection towards the real origin. Named `origin…` so nobody mistakes it for the
      // ontology's activity geography.
      originGeographyUri: geographyUri(m.country_code),
      prefilled: true
    };
  });

  const output = {
    id: "flow-output",
    uri: uri("flow-output"),
    label: name,
    direction: "output",
    flowTypeUri: uri(`ft-${slug(name)}`),
    amount: totalWeight !== null ? String(totalWeight) : "1",
    unitUri: KG_URI,
    determining: true,
    prefilled: true
  };

  const flowTypes = [
    ...materials.map((m) => ({
      id: `ft-${slug(m.material)}`,
      uri: uri(`ft-${slug(m.material)}`),
      label: m.material || "Material",
      className: "ProductFlow",
      ontologyManaged: false,
      preferredUnitUri: ""
    })),
    { id: `ft-${slug(name)}`, uri: uri(`ft-${slug(name)}`), label: name, className: "ProductFlow", ontologyManaged: false, preferredUnitUri: "" }
  ];

  return {
    ...buildBaseDataset(product, {
      activities: [
        {
          id: "act-manufacturing",
          uri: uri("act-manufacturing"),
          name: `${name} manufacturing`,
          activityLinkUri: uri("activity-link-act-manufacturing"),
          lifeCycleStageUri: `${NS.productSystem}Manufacturing`,
          geographyUri: GLO_URI,
          companySpecific: true,
          flows: [...inputs, output]
        }
      ],
      flowTypes,
      referenceFlowUri: output.uri
    }),
    prefilledFrom: { productId: product.product_id, at: new Date().toISOString() }
  };
}

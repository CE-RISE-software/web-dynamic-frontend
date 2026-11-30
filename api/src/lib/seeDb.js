import { db } from "./db.js";

// Ontology namespaces — must match the PEFDPP model exactly, the exported JSON-LD/Turtle
// is only valid if these URIs are byte-identical to upstream.
export const NS = {
  dataset: "https://w3id.org/mintjesba/pefdpp/dataset#",
  activity: "https://w3id.org/mintjesba/pefdpp/activity#",
  flow: "https://w3id.org/mintjesba/pefdpp/flow#",
  productSystem: "https://w3id.org/mintjesba/pefdpp/product-system#",
  pefStudy: "https://w3id.org/mintjesba/pefdpp/pefstudy#",
  impactCategory: "https://w3id.org/mintjesba/pefdpp/skos/ef31-impactcategories#",
  geography: "https://w3id.org/mintjesba/pefdpp/skos/pef-geographies#",
  elementary: "https://w3id.org/mintjesba/pefdpp/skos/ef31-elementaryflows#",
  bonsai: "https://w3id.org/mintjesba/pefdpp/bonsai#",
  unit: "https://w3id.org/mintjesba/pefdpp/ef31-units#",
  om: "http://www.ontology-of-units-of-measure.org/resource/om-2/"
};

export const KG_URI = `${NS.unit}Kilogram`;
export const GLO_URI = `${NS.geography}GLO`;

/** Mirrors db-seed/lib/fetchSeeReference.js — search only matches if both sides normalize alike. */
function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ─── Reference lookups ───────────────────────────────────────────────────────

export function getSeeOptions() {
  const optionRows = db.prepare("SELECT kind, uri, label FROM see_study_options ORDER BY kind, sort_order").all();
  const study = {};
  for (const r of optionRows) (study[r.kind] ??= []).push({ uri: r.uri, label: r.label });

  // { [EF flow id]: { referenceUnitUri, knownDirection, factors: [[region, direction, kgCo2e]] } }
  // ~1,100 flows. Sent whole rather than stored on the chosen flow, because the dashboard widget
  // derives its result from raw see_data and would never see a server-side backfill.
  const climateFactors = {};
  for (const r of db.prepare("SELECT * FROM see_climate_factors ORDER BY flow_id, region").all()) {
    (climateFactors[r.flow_id] ??= { referenceUnitUri: r.reference_unit_uri, knownDirection: r.known_direction, factors: [] })
      .factors.push([r.region, r.direction, r.kg_co2e]);
  }

  return {
    geographies: db.prepare("SELECT uri, label, identifier FROM see_geographies ORDER BY label").all(),
    units: db.prepare("SELECT uri, label, identifier FROM see_units ORDER BY label").all(),
    climateFactors,
    ...study,
    meta: Object.fromEntries(
      db.prepare("SELECT key, meta_json FROM see_reference_meta").all().map((r) => [r.key, JSON.parse(r.meta_json)])
    )
  };
}

/**
 * Token-AND substring search, matching upstream: every token must appear somewhere in the
 * normalized text, in any order.
 */
/**
 * Spelling variants that must not split the catalogue in two. Upstream folds aluminium onto
 * aluminum before matching; the catalogue itself uses both, so searching either spelling has to
 * find both — "Aluminium" and "Aluminum" otherwise return completely different providers.
 */
const SYNONYMS = [["aluminium", "aluminum"]];

function variantsOf(token) {
  const group = SYNONYMS.find((g) => g.includes(token));
  return group ?? [token];
}

function tokenWhere(query, column = "search_text") {
  const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return { clause: "", params: [] };

  const params = [];
  const clauses = tokens.map((token) => {
    const variants = variantsOf(token);
    variants.forEach((v) => params.push(`%${v}%`));
    return "(" + variants.map(() => `${column} LIKE ?`).join(" OR ") + ")";
  });

  return { clause: " WHERE " + clauses.join(" AND "), params };
}

export function searchElementaryFlows(query, limit = 50) {
  const { clause, params } = tokenWhere(query);
  return db.prepare(`
    SELECT uri, label, identifier, classification_uri AS classificationUri, classification_label AS classificationLabel,
           preferred_unit_uri AS preferredUnitUri, cas_number AS casNumber, ec_number AS ecNumber, version_info AS versionInfo
    FROM see_elementary_flows${clause} ORDER BY length(label), label LIMIT ?
  `).all(...params, limit);
}

export function getElementaryFlow(uri) {
  return db.prepare(`
    SELECT uri, label, identifier, classification_uri AS classificationUri, classification_label AS classificationLabel,
           preferred_unit_uri AS preferredUnitUri, cas_number AS casNumber, ec_number AS ecNumber, version_info AS versionInfo
    FROM see_elementary_flows WHERE uri = ?
  `).get(uri) ?? null;
}

const stmtOfferings = db.prepare(`
  SELECT region, reference_unit AS referenceUnit, gwp100, emission_unit AS emissionUnit, activity_uri AS activityUri
  FROM see_bonsai_offerings WHERE code = ? ORDER BY region, reference_unit
`);

/**
 * Ten of the 838 upstream providers carry the literal label "#N/A" (land-use and
 * characterisation records the catalogue never named). Two consequences handled here:
 *
 *  - they must not sort first. Ordering by label length put a 4-character "#N/A" above every
 *    real name, so those ten dominated any search matching their code.
 *  - they need something displayable, so `label` falls back to the provider code.
 *
 * `rawLabel` keeps the upstream value for anyone who needs to see it unmodified.
 */
const displayLabel = (row) => ({
  ...row,
  rawLabel: row.label,
  label: row.label && row.label !== "#N/A" ? row.label : row.code
});

/**
 * @param className restrict to providers of one flow class. A ProductFlow input must not be
 *   offered the 136 WasteFlow entries — searching "glass" otherwise surfaces "landfill of glass"
 *   above any glass production dataset. Upstream filters this way; we did not, and it made the
 *   catalogue look far worse than it is.
 *
 * Results keep catalogue order rather than being sorted by label length. Sorting by length read
 * as helpful but buried the answers: for "steel" it put "food can, steel" above "basic iron and
 * steel and of ferro-alloys and first products thereof", which is the dataset actually wanted.
 *
 * WasteFlow also returns the treatment services BONSAI classes as products (`treats_waste`) —
 * upstream widened its waste search the same way in Oct 2026.
 */
export function searchBonsaiProviders(query, limit = 50, className = null) {
  const { clause, params } = tokenWhere(query);
  const classMatch = className === "WasteFlow" ? "(class_name = ? OR treats_waste = 1)" : "class_name = ?";
  const classFilter = className ? `${clause ? " AND" : " WHERE"} ${classMatch}` : "";
  const classParams = className ? [className] : [];

  const providers = db.prepare(`
    SELECT code, label, class_name AS className FROM see_bonsai_providers${clause}${classFilter}
    ORDER BY (label = '#N/A'), rowid LIMIT ?
  `).all(...params, ...classParams, limit);

  return providers.map((p) => ({ ...displayLabel(p), offerings: stmtOfferings.all(p.code) }));
}

export function getBonsaiProvider(code) {
  const p = db.prepare("SELECT code, label, class_name AS className FROM see_bonsai_providers WHERE code = ?").get(code);
  return p ? { ...displayLabel(p), offerings: stmtOfferings.all(code) } : null;
}

/**
 * Offerings by BONSAI activity URI — what an imported file's dcterms:source names. Returns
 * { [activityUri]: [offering + provider code/label/className] }; one URI can carry several
 * reference units, and the client picks the one its unit converts to.
 *
 * ponytail: unindexed IN over 61k rows, ~10 ms per import. Index activity_uri if it gets hot.
 */
export function bonsaiOfferingsByActivity(uris) {
  const list = [...new Set(uris)].filter((u) => typeof u === "string").slice(0, 2000);
  if (!list.length) return {};
  const rows = db.prepare(`
    SELECT o.code, p.label, p.class_name AS className, o.region, o.reference_unit AS referenceUnit, o.gwp100,
           o.emission_unit AS emissionUnit, o.activity_uri AS activityUri
    FROM see_bonsai_offerings o JOIN see_bonsai_providers p ON p.code = o.code
    WHERE o.activity_uri IN (${list.map(() => "?").join(",")})
  `).all(...list);
  const out = {};
  for (const row of rows.map(displayLabel)) (out[row.activityUri] ??= []).push(row);
  return out;
}

// ─── Stored dataset ──────────────────────────────────────────────────────────

export function getSeeDataset(productId) {
  const row = db.prepare("SELECT see_data FROM products WHERE product_id = ?").get(productId);
  if (!row) return undefined; // product missing — caller returns 404
  return row.see_data ? JSON.parse(row.see_data) : null;
}

export function saveSeeDataset(productId, dataset, status) {
  db.prepare("UPDATE products SET see_data = ?, see_status = ? WHERE product_id = ?")
    .run(JSON.stringify(dataset), status, productId);
}

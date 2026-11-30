/**
 * Single script that rebuilds the full dataset for the API:
 *   1. Fetches RE indicator specs from the upstream source
 *   2. Drops and recreates all tables directly in api/data/products.db
 *
 * Usage:  npm run seed
 * Note:   Restart the API dev server after running to pick up the new data.
 */
import Database from "better-sqlite3";
import { faker } from "@faker-js/faker";
import { mkdirSync, readdirSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { fetchReIndicators } from "./lib/fetchReIndicators.js";
import { fetchSeeReference, normalizeSearchText } from "./lib/fetchSeeReference.js";
import { generateProduct } from "./lib/generateProducts.js";
import { generateDppData } from "./lib/generateDppData.js";
import { getParamDescription, getQuestionDescription } from "./lib/descriptions.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "../api/data/products.db");

const LABEL_MAP = {
  REcycle: "Recyclability",
  REpair: "Repairability",
  REuse: "Reusability",
  REfurbish: "Refurbishability",
  REmanufacture: "Remanufacturability"
};

// ─── Step 1: Fetch RE indicators ─────────────────────────────────────────────

const reConfigs = await fetchReIndicators();

// ─── Step 1b: Fetch SEE (PEF/LCI) reference data ─────────────────────────────

const seeRef = await fetchSeeReference();

// ─── Step 2: Write directly into api/data/products.db ────────────────────────

console.log("\nGenerating products database...");

mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma("foreign_keys = OFF");

db.exec(`
  DROP TABLE IF EXISTS product_answers;
  DROP TABLE IF EXISTS product_calculators;
  DROP TABLE IF EXISTS re_calculators;
  DROP TABLE IF EXISTS answer_options;
  DROP TABLE IF EXISTS questions;
  DROP TABLE IF EXISTS parameters;
  DROP TABLE IF EXISTS indicators;
  DROP TABLE IF EXISTS re_indicator_configs;
  DROP TABLE IF EXISTS products;
  DROP TABLE IF EXISTS dpp_schemas;
  DROP TABLE IF EXISTS see_geographies;
  DROP TABLE IF EXISTS see_units;
  DROP TABLE IF EXISTS see_study_options;
  DROP TABLE IF EXISTS see_bonsai_offerings;
  DROP TABLE IF EXISTS see_bonsai_providers;
  DROP TABLE IF EXISTS see_elementary_flows;
  DROP TABLE IF EXISTS see_climate_factors;
  DROP TABLE IF EXISTS see_reference_meta;

  CREATE TABLE dpp_schemas (
    id          TEXT PRIMARY KEY,
    label       TEXT NOT NULL,
    version     TEXT NOT NULL,
    codeberg    TEXT,
    schema_json TEXT NOT NULL
  );

  CREATE TABLE indicators (
    id    TEXT PRIMARY KEY,
    label TEXT NOT NULL
  );

  CREATE TABLE parameters (
    id            TEXT PRIMARY KEY,
    indicator_id  TEXT NOT NULL REFERENCES indicators(id),
    product_group TEXT NOT NULL,
    name          TEXT NOT NULL,
    weight        REAL NOT NULL,
    is_bonus      INTEGER NOT NULL DEFAULT 0,
    fixed_score   REAL,
    is_general    INTEGER NOT NULL DEFAULT 0,
    description   TEXT,
    sort_order    INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE questions (
    id           TEXT PRIMARY KEY,
    parameter_id TEXT NOT NULL REFERENCES parameters(id),
    text         TEXT NOT NULL,
    weight       REAL NOT NULL,
    is_general   INTEGER NOT NULL DEFAULT 0,
    description  TEXT,
    sort_order   INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE answer_options (
    id          TEXT PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES questions(id),
    text        TEXT NOT NULL,
    score       REAL NOT NULL
  );

  CREATE TABLE products (
    product_id TEXT PRIMARY KEY,
    sn TEXT NOT NULL,
    name TEXT NOT NULL,
    product_group TEXT NOT NULL,
    manufacturer_name TEXT,
    manufacturing_date TEXT,
    dpp_issue_date TEXT,
    created TEXT NOT NULL,
    see_status TEXT NOT NULL DEFAULT 'No Data',
    weight TEXT,
    dimensions TEXT,
    volume TEXT,
    material_identification TEXT,
    gtin14 TEXT,
    dpp_data TEXT,
    see_data TEXT,
    -- NULL = a seeded product, visible to everyone. Set to a Keycloak sub for products a
    -- user uploaded, which only that user sees.
    owner_sub TEXT
  );

  CREATE TABLE product_calculators (
    product_id          TEXT NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    indicator_id        TEXT NOT NULL REFERENCES indicators(id),
    score               REAL,
    data_inputs_status  TEXT NOT NULL DEFAULT 'No Data',
    computation_status  TEXT NOT NULL DEFAULT 'No Data',
    last_updated        TEXT,
    PRIMARY KEY (product_id, indicator_id)
  );

  CREATE TABLE product_answers (
    product_id   TEXT NOT NULL,
    indicator_id TEXT NOT NULL,
    question_id  TEXT NOT NULL REFERENCES questions(id),
    answer_id    TEXT NOT NULL REFERENCES answer_options(id),
    PRIMARY KEY (product_id, indicator_id, question_id),
    FOREIGN KEY (product_id, indicator_id) REFERENCES product_calculators(product_id, indicator_id)
  );

  -- ─── SEE reference data (PEF/LCI) ───────────────────────────────────────────
  -- Read-only lookups for the SEE calculator. The authored dataset itself lives
  -- in products.see_data as a JSON blob — see ai-stuff/SEE-Calculator-Port-Notes.md.

  CREATE TABLE see_geographies (
    uri        TEXT PRIMARY KEY,
    label      TEXT NOT NULL,
    identifier TEXT
  );

  CREATE TABLE see_units (
    uri            TEXT PRIMARY KEY,
    label          TEXT NOT NULL,
    identifier     TEXT,
    ontology_class TEXT
  );

  -- kind: boundaryTypes | lifeCycleStages | quantityUnits | durationUnits | impactCategories
  CREATE TABLE see_study_options (
    kind       TEXT NOT NULL,
    uri        TEXT NOT NULL,
    label      TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, uri)
  );

  -- treats_waste: a ProductFlow provider that is really a waste-treatment service, so the waste
  -- search offers it. See wasteTreatmentService() below.
  CREATE TABLE see_bonsai_providers (
    code        TEXT PRIMARY KEY,
    label       TEXT NOT NULL,
    class_name  TEXT NOT NULL,
    treats_waste INTEGER NOT NULL DEFAULT 0,
    search_text TEXT NOT NULL
  );

  CREATE TABLE see_bonsai_offerings (
    code           TEXT NOT NULL REFERENCES see_bonsai_providers(code),
    region         TEXT NOT NULL,
    reference_unit TEXT NOT NULL,
    gwp100         REAL NOT NULL,
    emission_unit  TEXT NOT NULL,
    activity_uri   TEXT NOT NULL,
    PRIMARY KEY (code, region, reference_unit)
  );

  CREATE TABLE see_elementary_flows (
    uri                  TEXT PRIMARY KEY,
    label                TEXT NOT NULL,
    identifier           TEXT,
    classification_uri   TEXT,
    classification_label TEXT,
    preferred_unit_uri   TEXT,
    cas_number           TEXT,
    ec_number            TEXT,
    version_info         TEXT,
    search_text          TEXT NOT NULL
  );

  -- EF 3.1 Climate change factors for elementary flows (1,099 flows, kg CO2e per reference
  -- unit). A flow with no row here is unresolved, never zero — only a published 0 is a zero.
  CREATE TABLE see_climate_factors (
    flow_id            TEXT NOT NULL,
    reference_unit_uri TEXT NOT NULL,
    known_direction    TEXT NOT NULL,
    region             TEXT NOT NULL,
    direction          TEXT NOT NULL,
    kg_co2e            REAL NOT NULL,
    PRIMARY KEY (flow_id, region, direction)
  );

  -- Upstream provenance (generatedAt, source, version) so the UI can show what it is using.
  CREATE TABLE see_reference_meta (
    key       TEXT PRIMARY KEY,
    meta_json TEXT NOT NULL
  );
`);

db.pragma("foreign_keys = ON");

// ─── Seed DPP schemas ─────────────────────────────────────────────────────────

const MODELS_DIR = join(__dirname, "models");
const stmtInsertSchema = db.prepare("INSERT INTO dpp_schemas (id, label, version, codeberg, schema_json) VALUES (@id, @label, @version, @codeberg, @schema_json)");

const schemaFiles = readdirSync(MODELS_DIR).filter((f) => f.endsWith(".json"));
db.transaction(() => {
  for (const file of schemaFiles) {
    const schema = JSON.parse(readFileSync(join(MODELS_DIR, file), "utf8"));
    stmtInsertSchema.run({ id: schema.id, label: schema.label, version: schema.version, codeberg: schema.codeberg ?? null, schema_json: JSON.stringify(schema) });
  }
})();
console.log(`  ${schemaFiles.length} DPP schemas seeded`);

// ─── Seed SEE reference data ──────────────────────────────────────────────────

{
  const insGeo   = db.prepare("INSERT INTO see_geographies (uri, label, identifier) VALUES (@uri, @label, @identifier)");
  const insUnit  = db.prepare("INSERT INTO see_units (uri, label, identifier, ontology_class) VALUES (@uri, @label, @identifier, @ontology_class)");
  const insOpt   = db.prepare("INSERT INTO see_study_options (kind, uri, label, sort_order) VALUES (@kind, @uri, @label, @sort_order)");
  const insProv  = db.prepare("INSERT INTO see_bonsai_providers (code, label, class_name, treats_waste, search_text) VALUES (@code, @label, @class_name, @treats_waste, @search_text)");

  // Upstream's isBonsaiWasteTreatment, verbatim: BONSAI classes some recycling and treatment
  // services as ProductFlow, but they are what a waste flow is treated by.
  const wasteTreatmentService = (p) =>
    p.className === "ProductFlow" &&
    p.offerings.some((o) => String(o.referenceUnit).replace(/\s/g, "").toLowerCase() === "tonnes(service)") &&
    /\b(recycl|treat|disposal|incinerat|landfill|compost|biogasification)/i.test(p.label);
  const insOffer = db.prepare("INSERT OR IGNORE INTO see_bonsai_offerings (code, region, reference_unit, gwp100, emission_unit, activity_uri) VALUES (@code, @region, @reference_unit, @gwp100, @emission_unit, @activity_uri)");
  const insFlow  = db.prepare(`
    INSERT INTO see_elementary_flows (uri, label, identifier, classification_uri, classification_label, preferred_unit_uri, cas_number, ec_number, version_info, search_text)
    VALUES (@uri, @label, @identifier, @classification_uri, @classification_label, @preferred_unit_uri, @cas_number, @ec_number, @version_info, @search_text)
  `);
  const insClimate = db.prepare(`
    INSERT INTO see_climate_factors (flow_id, reference_unit_uri, known_direction, region, direction, kg_co2e)
    VALUES (@flow_id, @reference_unit_uri, @known_direction, @region, @direction, @kg_co2e)
  `);
  const insMeta  = db.prepare("INSERT INTO see_reference_meta (key, meta_json) VALUES (@key, @meta_json)");

  db.transaction(() => {
    for (const g of seeRef.geographies) insGeo.run({ uri: g.uri, label: g.label, identifier: g.identifier ?? null });
    for (const u of seeRef.units) insUnit.run({ uri: u.uri, label: u.label, identifier: u.identifier ?? null, ontology_class: u.ontologyClass ?? null });

    for (const kind of ["boundaryTypes", "lifeCycleStages", "quantityUnits", "durationUnits", "impactCategories"]) {
      (seeRef.study[kind] ?? []).forEach((o, i) => insOpt.run({ kind, uri: o.uri, label: o.label, sort_order: i }));
    }

    for (const p of seeRef.bonsai) {
      insProv.run({
        code: p.code,
        label: p.label,
        class_name: p.className,
        treats_waste: wasteTreatmentService(p) ? 1 : 0,
        search_text: normalizeSearchText(`${p.code} ${p.label}`)
      });
      // Same (code, region, referenceUnit) can repeat upstream — first wins, hence INSERT OR IGNORE.
      for (const o of p.offerings) {
        insOffer.run({
          code: p.code,
          region: o.region,
          reference_unit: o.referenceUnit,
          gwp100: o.gwp100,
          emission_unit: o.emissionUnit,
          activity_uri: o.activityUri
        });
      }
    }

    for (const f of seeRef.elementary) {
      insFlow.run({
        uri: f.uri,
        label: f.label,
        identifier: f.identifier ?? null,
        classification_uri: f.classificationUri || null,
        classification_label: f.classificationLabel ?? null,
        preferred_unit_uri: f.preferredUnitUri || null,
        cas_number: f.casNumber ?? null,
        ec_number: f.ecNumber ?? null,
        version_info: f.versionInfo ?? null,
        search_text: normalizeSearchText([f.identifier, f.label, f.classificationLabel, f.casNumber, f.ecNumber].join(" "))
      });
    }

    for (const f of seeRef.climateFactors) {
      insClimate.run({
        flow_id: f.flowId,
        reference_unit_uri: f.referenceUnitUri,
        known_direction: f.knownDirection,
        region: f.region,
        direction: f.direction,
        kg_co2e: f.kgCo2e
      });
    }

    insMeta.run({ key: "bonsai", meta_json: JSON.stringify(seeRef.bonsaiMeta) });
    insMeta.run({ key: "elementary", meta_json: JSON.stringify(seeRef.elementaryMeta) });
    insMeta.run({ key: "climate", meta_json: JSON.stringify(seeRef.climateMeta) });
  })();

  // Search is a LIKE scan over search_text. 94k rows scans in well under 100 ms, which is fine
  // for a debounced typeahead.
  // ponytail: LIKE scan, switch to FTS5 if the typeahead ever feels slow
  db.exec("CREATE INDEX idx_see_offerings_code ON see_bonsai_offerings(code);");

  console.log(`  SEE reference: ${seeRef.geographies.length} geographies, ${seeRef.units.length} units, ${seeRef.bonsai.length} BONSAI providers, ${seeRef.elementary.length} elementary flows, ${seeRef.climateFactors.length} EF climate factors`);
}

// ─── Prepared statements ──────────────────────────────────────────────────────

const stmtInsertIndicator   = db.prepare("INSERT OR IGNORE INTO indicators (id, label) VALUES (@id, @label)");
const stmtInsertParameter   = db.prepare("INSERT INTO parameters (id, indicator_id, product_group, name, weight, is_bonus, fixed_score, is_general, description, sort_order) VALUES (@id, @indicator_id, @product_group, @name, @weight, @is_bonus, @fixed_score, @is_general, @description, @sort_order)");
const stmtInsertQuestion    = db.prepare("INSERT INTO questions (id, parameter_id, text, weight, is_general, description, sort_order) VALUES (@id, @parameter_id, @text, @weight, @is_general, @description, @sort_order)");
const stmtInsertAnswer      = db.prepare("INSERT INTO answer_options (id, question_id, text, score) VALUES (@id, @question_id, @text, @score)");
const stmtInsertProduct     = db.prepare(`
  INSERT INTO products (product_id, sn, name, product_group, manufacturer_name, manufacturing_date, dpp_issue_date, created, see_status, weight, dimensions, volume, material_identification, gtin14, dpp_data)
  VALUES (@product_id, @sn, @name, @product_group, @manufacturer_name, @manufacturing_date, @dpp_issue_date, @created, @see_status, @weight, @dimensions, @volume, @material_identification, @gtin14, @dpp_data)
`);
const stmtInsertProductCalc = db.prepare("INSERT INTO product_calculators (product_id, indicator_id, score, data_inputs_status, computation_status, last_updated) VALUES (@product_id, @indicator_id, @score, @data_inputs_status, @computation_status, @last_updated)");

// ─── Seed RE indicators ───────────────────────────────────────────────────────

// Build a map: productGroup → [indicatorId, ...] from the fetched configs
const indicatorsByGroup = {};

db.transaction(() => {
  for (const [configKey, config] of Object.entries(reConfigs)) {
    const sep = configKey.indexOf("_");
    const indicatorId = configKey.slice(0, sep);
    const productGroup = configKey.slice(sep + 1);

    stmtInsertIndicator.run({ id: indicatorId, label: LABEL_MAP[indicatorId] ?? indicatorId });

    if (!indicatorsByGroup[productGroup]) indicatorsByGroup[productGroup] = [];
    if (!indicatorsByGroup[productGroup].includes(indicatorId)) {
      indicatorsByGroup[productGroup].push(indicatorId);
    }

    config.parameters.forEach((p, pi) => {
      const paramId = `${configKey}_${p.id}`;
      stmtInsertParameter.run({
        id: paramId,
        indicator_id: indicatorId,
        product_group: productGroup,
        name: p.name,
        weight: p.weight,
        is_bonus: p.is_bonus ? 1 : 0,
        fixed_score: p.fixed_score ?? null,
        is_general: p.is_general ? 1 : 0,
        description: getParamDescription(p.id, p.name),
        sort_order: pi
      });

      p.questions.forEach((q, qi) => {
        const questionId = `${configKey}_${q.id}`;
        stmtInsertQuestion.run({
          id: questionId,
          parameter_id: paramId,
          text: q.text,
          weight: q.weight,
          is_general: q.is_general ? 1 : 0,
          description: getQuestionDescription(configKey, indicatorId, q.id, q.text),
          sort_order: qi
        });
        q.answers.forEach(a => {
          stmtInsertAnswer.run({ id: `${questionId}_${a.id}`, question_id: questionId, text: a.text, score: a.score });
        });
      });
    });
  }
})();

// ─── Seed products ────────────────────────────────────────────────────────────

function insertProduct(p) {
  stmtInsertProduct.run({
    ...p,
    material_identification: p.material_identification ? JSON.stringify(p.material_identification) : null,
    gtin14: p.gtin14 ?? null,
    dpp_data: JSON.stringify(generateDppData(p))
  });
  for (const indicatorId of indicatorsByGroup[p.product_group] ?? []) {
    stmtInsertProductCalc.run({ product_id: p.product_id, indicator_id: indicatorId, score: null, data_inputs_status: "No Data", computation_status: "No Data", last_updated: null });
  }
}

// One dummy per product group the spec defines, so a group added upstream gets one too. Seed and
// reference date are both pinned so every build yields the same dummies — date.past() and friends
// count back from today, which a seed alone does not fix.
faker.seed(1);
faker.setDefaultRefDate("2026-09-30T00:00:00Z");

db.transaction(() => {
  for (const group of Object.keys(indicatorsByGroup).sort()) insertProduct(generateProduct(group));
})();

const indicatorCount  = db.prepare("SELECT COUNT(*) as n FROM indicators").get().n;
const paramCount      = db.prepare("SELECT COUNT(*) as n FROM parameters").get().n;
const questionCount   = db.prepare("SELECT COUNT(*) as n FROM questions").get().n;
const answerCount     = db.prepare("SELECT COUNT(*) as n FROM answer_options").get().n;
const productCount    = db.prepare("SELECT COUNT(*) as n FROM products").get().n;
const calcCount       = db.prepare("SELECT COUNT(*) as n FROM product_calculators").get().n;
db.close();

console.log(`  ${indicatorCount} indicators, ${paramCount} parameters, ${questionCount} questions, ${answerCount} answer options`);
console.log(`  ${productCount} products, ${calcCount} calculator entries`);
console.log(`\nWritten → api/data/products.db`);
console.log("Done. Restart the API dev server to pick up the new data.");




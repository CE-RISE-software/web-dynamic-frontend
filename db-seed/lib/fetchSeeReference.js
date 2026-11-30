/**
 * SEE (PEF/LCI) reference data.
 *
 * Unlike fetchReIndicators.js, these files are committed under db-seed/see-reference/ and read
 * from disk. They are ~28 MB raw but ~3.7 MB in git, and pinning them buys two things the RE
 * fetch does not have: the seed is reproducible (upstream is fetched from HEAD, so an unpinned
 * fetch can silently change what a build produces), and the image build needs no network.
 *
 * To refresh from upstream: delete db-seed/see-reference/*.json and re-run the seed. The files
 * are re-downloaded and written back, so the refresh is a normal reviewable diff.
 * PROVENANCE.json records where the current copies came from.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOCAL_DIR = join(__dirname, "../see-reference");
const BASE = "https://raw.githubusercontent.com/Giterborista/PEFDPP_Dataset_builder/HEAD/data";

const FILES = [
  "ontology-options.json",
  "study-options.json",
  "bonsai-catalogue-index.json",
  "elementary-flows-index.json",
  "climate-characterisation-index.json"
];

// The one EF method the climate index is allowed to carry — total EF 3.1 Climate change. A file
// built from another method, or one that treats a missing factor as zero, must not seed silently.
const EF31_CLIMATE_UUID = "6209b35f-9447-40b5-b68c-a1099e3674a0";

async function loadFile(name) {
  const local = join(LOCAL_DIR, name);
  if (existsSync(local)) {
    console.log(`  ${name} (committed copy)`);
    return JSON.parse(readFileSync(local, "utf8"));
  }

  // Missing locally — pull it and write it back so the next seed is offline again, and so the
  // refresh shows up as a normal file change rather than hiding in a cache directory.
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} ${res.statusText}`);
  const text = await res.text();

  mkdirSync(LOCAL_DIR, { recursive: true });
  writeFileSync(local, text);
  console.log(`  ${name} (${(text.length / 1048576).toFixed(1)} MB downloaded → see-reference/)`);
  return JSON.parse(text);
}

export async function fetchSeeReference() {
  console.log("\nLoading SEE reference data (db-seed/see-reference/):");

  const loaded = {};
  for (const name of FILES) loaded[name] = await loadFile(name);

  const efMeta = loaded["elementary-flows-index.json"].metadata;
  const flowBase = efMeta.uriBases.flow;
  const unitBase = efMeta.uriBases.unit;

  const climate = loaded["climate-characterisation-index.json"];
  if (climate.metadata?.method?.uuid !== EF31_CLIMATE_UUID || climate.metadata.missingFactorPolicy !== "unresolved") {
    throw new Error("climate-characterisation-index.json: expected total EF 3.1 Climate change with missing factors unresolved");
  }
  // knownFlowsByUnitAndDirection: { "Kilogram|output": [flowId, ...] } — only kept for flows
  // that carry a factor, the rest of the 94k are never looked up.
  const known = new Map();
  for (const [group, ids] of Object.entries(climate.knownFlowsByUnitAndDirection)) {
    const [unit, direction] = group.split("|");
    for (const id of ids) if (climate.factors[id]) known.set(id, { unit, direction });
  }
  const climateFactors = Object.entries(climate.factors).flatMap(([flowId, rows]) =>
    rows.map(([region, direction, kgCo2e]) => ({
      flowId,
      referenceUnitUri: `${unitBase}${known.get(flowId).unit}`,
      knownDirection: known.get(flowId).direction,
      region,
      direction,
      kgCo2e
    }))
  );
  if (climateFactors.length !== climate.metadata.factorCount) {
    throw new Error(`climate-characterisation-index.json: ${climateFactors.length} factors, metadata says ${climate.metadata.factorCount}`);
  }

  return {
    geographies: loaded["ontology-options.json"].geographies,
    units: loaded["ontology-options.json"].units,
    study: loaded["study-options.json"],

    // [code, label, className, [[region, referenceUnit, gwp100, emissionUnit, activityUri], ...]]
    // Offerings without a published activity URI are unusable as a source — dropped, as upstream does.
    bonsai: loaded["bonsai-catalogue-index.json"].entries
      .map(([code, label, className, offerings]) => ({
        code,
        label,
        className,
        offerings: offerings
          .map(([region, referenceUnit, gwp100, emissionUnit, activityUri]) => ({ region, referenceUnit, gwp100, emissionUnit, activityUri }))
          .filter((o) => o.activityUri)
      }))
      .filter((e) => e.offerings.length),
    bonsaiMeta: loaded["bonsai-catalogue-index.json"].metadata,

    // [id, label, identifier, classificationId, classificationLabel, unit, cas, ec, version]
    elementary: loaded["elementary-flows-index.json"].entries.map((row) => ({
      uri: `${flowBase}${row[0]}`,
      label: row[1],
      identifier: row[2],
      classificationUri: row[3] ? `${flowBase}${row[3]}` : "",
      classificationLabel: row[4],
      preferredUnitUri: row[5] ? `${unitBase}${row[5]}` : "",
      casNumber: row[6],
      ecNumber: row[7],
      versionInfo: row[8]
    })),
    elementaryMeta: efMeta,

    climateFactors,
    // The 3 MB known-flow list is dropped; method and source identity are what the export cites.
    climateMeta: { ...climate.metadata, locations: undefined, directions: undefined }
  };
}

/** Mirrors upstream's normalizeSearchText so our search behaves the same. */
export function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

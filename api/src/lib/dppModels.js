import { db } from "./db.js";

const SECTION_ORDER = [
  "general-information",
  "material-composition",
  "instructions-maintenance",
  "compliance",
  "circularity"
];

function loadModels() {
  const rows = db.prepare("SELECT schema_json FROM dpp_schemas").all();
  const models = rows.map((r) => JSON.parse(r.schema_json));
  models.sort((a, b) => {
    const ai = SECTION_ORDER.indexOf(a.id);
    const bi = SECTION_ORDER.indexOf(b.id);
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
  });
  return models;
}

const models = loadModels();
const modelsById = Object.fromEntries(models.map((m) => [m.id, m]));

export function getAllModels() {
  return models;
}

export function getModelById(id) {
  return modelsById[id] ?? null;
}

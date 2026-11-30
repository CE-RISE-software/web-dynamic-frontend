import { randomUUID } from "crypto";
import { db } from "./db.js";
import { generateDppData } from "./generateDppData.js";

// ─── Helpers ────────────────────────────────────────────────────────────────

function getProductAnswers(productId, indicatorId) {
  const rows = db.prepare(`
    SELECT pa.question_id, ao.id, ao.text, ao.score
    FROM product_answers pa
    JOIN answer_options ao ON ao.id = pa.answer_id
    WHERE pa.product_id = ? AND pa.indicator_id = ?
  `).all(productId, indicatorId);

  return Object.fromEntries(rows.map((r) => [r.question_id, { id: r.id, text: r.text, score: r.score }]));
}

/**
 * Materials come from two places with different shapes: the seeder hands us a real array, a CSV
 * cell is always a string. Both are stored as JSON text, so normalise on the way in and out —
 * stringifying an already-JSON string double-encoded it, and it read back as a string, which
 * silently gave CSV-added products zero material inputs in the SEE prefill.
 */
export function normaliseMaterials(value) {
  if (value === null || value === undefined || value === "") return null;
  const array = typeof value === "string" ? safeParse(value) : value;
  return Array.isArray(array) ? JSON.stringify(array) : null;
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parseMaterials(stored) {
  if (!stored) return [];
  const parsed = safeParse(stored);
  return Array.isArray(parsed) ? parsed : [];
}

/**
 * Rows a user may see: everything seeded (owner_sub IS NULL) plus their own uploads.
 * Applied in the two functions every route reads through, so no endpoint can skip it.
 */
function visibleTo(ownerSub) {
  return ownerSub
    ? { clause: "(owner_sub IS NULL OR owner_sub = ?)", params: [ownerSub] }
    : { clause: "owner_sub IS NULL", params: [] };
}

function hydrateProductSummary(row) {
  const calcs = db.prepare(`
    SELECT pc.indicator_id, i.label, pc.score, pc.data_inputs_status, pc.computation_status
    FROM product_calculators pc
    JOIN indicators i ON i.id = pc.indicator_id
    WHERE pc.product_id = ?
  `).all(row.product_id);

  calcs.sort((a, b) => {
    const order = ['REcycle', 'REpair', 'REuse', 'REfurbish', 'REmanufacture'];
    return order.indexOf(a.indicator_id) - order.indexOf(b.indicator_id);
  });

  return {
    product_id: row.product_id,
    sn: row.sn,
    name: row.name,
    product_group: row.product_group,
    manufacturer_name: row.manufacturer_name,
    manufacturing_date: row.manufacturing_date,
    dpp_issue_date: row.dpp_issue_date,
    created: row.created,
    see_status: row.see_status,
    owned: Boolean(row.owner_sub),
    re_calculators: calcs.map((c) => ({
      indicator: c.indicator_id,
      label: c.label,
      score: c.score,
      data_inputs_status: c.data_inputs_status,
      computation_status: c.computation_status
    }))
  };
}

function hydrateProduct(row) {
  const INDICATOR_ORDER = ['REcycle', 'REpair', 'REuse', 'REfurbish', 'REmanufacture'];
  
  const calcs = db.prepare(`
    SELECT pc.indicator_id, i.label, pc.score, pc.data_inputs_status, pc.computation_status, pc.last_updated
    FROM product_calculators pc
    JOIN indicators i ON i.id = pc.indicator_id
    WHERE pc.product_id = ?
  `).all(row.product_id);
  
  // Sort by the defined order
  calcs.sort((a, b) => {
    const orderA = INDICATOR_ORDER.indexOf(a.indicator_id);
    const orderB = INDICATOR_ORDER.indexOf(b.indicator_id);
    return orderA - orderB;
  });

  return {
    ...row,
    material_identification: parseMaterials(row.material_identification),
    re_calculators: calcs.map((c) => ({
      indicator: c.indicator_id,
      label: c.label,
      score: c.score,
      data_inputs_status: c.data_inputs_status,
      computation_status: c.computation_status,
      answers: getProductAnswers(row.product_id, c.indicator_id),
      last_updated: c.last_updated
    }))
  };
}

function getApplicableIndicators(productGroup) {
  return db.prepare("SELECT DISTINCT indicator_id FROM parameters WHERE product_group = ?")
    .all(productGroup)
    .map((r) => r.indicator_id);
}

const stmtInsertProduct = db.prepare(`
  INSERT INTO products (product_id, sn, name, product_group, manufacturer_name, manufacturing_date, dpp_issue_date, created, see_status, weight, dimensions, volume, material_identification, gtin14, dpp_data, owner_sub)
  VALUES (@product_id, @sn, @name, @product_group, @manufacturer_name, @manufacturing_date, @dpp_issue_date, @created, @see_status, @weight, @dimensions, @volume, @material_identification, @gtin14, @dpp_data, @owner_sub)
`);

const stmtInsertProductCalc = db.prepare(
  "INSERT INTO product_calculators (product_id, indicator_id, score, data_inputs_status, computation_status, last_updated) VALUES (@product_id, @indicator_id, @score, @data_inputs_status, @computation_status, @last_updated)"
);

// ─── Public API ──────────────────────────────────────────────────────────────

export function getProducts(ownerSub = null) {
  const { clause, params } = visibleTo(ownerSub);
  const rows = db.prepare(`
    SELECT product_id, sn, name, product_group, manufacturer_name,
           manufacturing_date, dpp_issue_date, created, see_status, owner_sub
    FROM products WHERE ${clause} ORDER BY created DESC
  `).all(...params);
  return rows.map(hydrateProductSummary);
}

export function getProductById(productId, ownerSub = null) {
  const { clause, params } = visibleTo(ownerSub);
  const row = db.prepare(`SELECT * FROM products WHERE product_id = ? AND ${clause}`).get(productId, ...params);
  return row ? hydrateProduct(row) : null;
}

export function addProducts(newProductsData, createDummyDpp = false, ownerSub = null) {
    // Only clash with rows this user can actually see — another user's private product must not
  // reserve an id globally.
  const { clause, params } = visibleTo(ownerSub);
  const existingIds = new Set(
    db.prepare(`SELECT product_id FROM products WHERE ${clause}`).all(...params).map((r) => r.product_id)
  );
  const duplicates = newProductsData.filter((p) => existingIds.has(p.product_id));

  if (duplicates.length > 0) {
    throw new Error(`Product ID(s) already exist: ${duplicates.map((d) => d.product_id).join(", ")}`);
  }

  const toInsert = newProductsData.map((data) => ({
    ...data,
    created: new Date().toISOString(),
    dpp_issue_date: data.dpp_issue_date || new Date().toISOString().split("T")[0],
    see_status: "No Data"
  }));

  db.transaction(() => {
    for (const p of toInsert) {
      stmtInsertProduct.run({
        product_id: p.product_id,
        sn: p.sn,
        name: p.name,
        product_group: p.product_group,
        manufacturer_name: p.manufacturer_name ?? null,
        manufacturing_date: p.manufacturing_date ?? null,
        dpp_issue_date: p.dpp_issue_date,
        created: p.created,
        see_status: p.see_status,
        weight: p.weight ?? null,
        dimensions: p.dimensions ?? null,
        volume: p.volume ?? null,
        material_identification: normaliseMaterials(p.material_identification),
        gtin14: p.gtin14 ?? null,
        dpp_data: createDummyDpp ? JSON.stringify(generateDppData(p)) : null,
        owner_sub: ownerSub
      });
      for (const indicatorId of getApplicableIndicators(p.product_group)) {
        stmtInsertProductCalc.run({ product_id: p.product_id, indicator_id: indicatorId, score: null, data_inputs_status: "No Data", computation_status: "No Data", last_updated: null });
      }
    }
  })();

  return toInsert;
}

/**
 * Material names already in use, for a suggestion list.
 *
 * Deliberately suggestions and not a fixed vocabulary: the upstream material model defines this
 * as free text, and a closed list would block anything it had not anticipated. The point is to
 * stop "Aluminium" and "Aluminum" becoming two materials by accident.
 */
export function knownMaterials(ownerSub = null) {
  const { clause, params } = visibleTo(ownerSub);
  const rows = db.prepare(`SELECT material_identification FROM products WHERE material_identification IS NOT NULL AND ${clause}`).all(...params);
  const names = new Set();
  for (const row of rows) {
    for (const entry of parseMaterials(row.material_identification)) {
      if (entry?.material?.trim()) names.add(entry.material.trim());
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/** Product groups with seeded RE indicators — the only ones that yield calculators. */
export function productGroups() {
  return db.prepare("SELECT DISTINCT product_group FROM parameters ORDER BY product_group").all().map((r) => r.product_group);
}

/** Which RE calculators a group implies, rebuilt whenever the group changes. */
function syncCalculators(productId, productGroup) {
  const wanted = getApplicableIndicators(productGroup);
  const current = db.prepare("SELECT indicator_id FROM product_calculators WHERE product_id = ?").all(productId).map((r) => r.indicator_id);

  for (const id of current.filter((c) => !wanted.includes(c))) {
    // Answers belong to the calculator, so they go with it. Changing group is destructive by
    // nature — an assessment for REpair means nothing once the product is a Battery.
    db.prepare("DELETE FROM product_answers WHERE product_id = ? AND indicator_id = ?").run(productId, id);
    db.prepare("DELETE FROM product_calculators WHERE product_id = ? AND indicator_id = ?").run(productId, id);
  }
  for (const id of wanted.filter((w) => !current.includes(w))) {
    stmtInsertProductCalc.run({ product_id: productId, indicator_id: id, score: null, data_inputs_status: "No Data", computation_status: "No Data", last_updated: null });
  }
}

/**
 * A near-empty product the user fills in afterwards.
 *
 * Only the fields the database cannot invent are set: an id, a serial in the house format, a
 * placeholder name and a real product group, because a group with no seeded indicators would
 * leave the product with no RE calculators and no clue why.
 */
export function createBlankProduct(ownerSub) {
  const groups = productGroups();
  if (!groups.length) throw new Error("No seeded product groups — run the seed first");

  const year = new Date().getFullYear();
  const block = () => randomUUID().replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 4);
  const productId = randomUUID();

  const product = {
    product_id: productId,
    sn: `CE-${year}-${block()}-${block()}`,
    name: "Untitled product",
    product_group: groups[0],
    manufacturer_name: null,
    manufacturing_date: null,
    dpp_issue_date: new Date().toISOString().split("T")[0],
    created: new Date().toISOString(),
    see_status: "No Data",
    weight: null,
    dimensions: null,
    volume: null,
    material_identification: null,
    gtin14: null,
    dpp_data: null,
    owner_sub: ownerSub
  };

  db.transaction(() => {
    stmtInsertProduct.run(product);
    syncCalculators(productId, product.product_group);
  })();

  return getProductById(productId, ownerSub);
}

/**
 * The minimum a product must carry. These are the NOT NULL columns a user controls: without a
 * name it cannot be found in the grid, and without a group it gets no RE calculators.
 *
 * Creation deliberately does not require them — a new product is a draft with a placeholder
 * name, which is the point of "start empty and fill it in". They are enforced on update, so a
 * product can never be *saved* into an unusable state.
 *
 * The edit form mirrors this list for immediate feedback; this copy is the one that decides.
 */
export const REQUIRED_FIELDS = { name: "Product name", product_group: "Product group" };

/** Field-level problems with a proposed change, as { field, message }. */
export function validateProductFields(fields) {
  return Object.entries(REQUIRED_FIELDS)
    .filter(([key]) => key in fields)
    .filter(([key]) => typeof fields[key] !== "string" || !fields[key].trim())
    .map(([key, label]) => ({ field: key, message: `${label} is required.` }));
}

/** Columns a user may change. Everything else is server-managed. */
const EDITABLE = ["name", "product_group", "manufacturer_name", "manufacturing_date", "dpp_issue_date", "weight", "dimensions", "volume", "gtin14", "material_identification"];

/**
 * Update an owned product. Returns null if it does not exist or belongs to someone else, so the
 * caller answers 404 either way and cannot probe for other people's ids.
 */
export function updateProduct(productId, ownerSub, fields) {
  const existing = getProductById(productId, ownerSub);
  if (!existing || !existing.owner_sub) return null; // seeded products are read-only

  const patch = {};
  for (const key of EDITABLE) {
    if (!(key in fields)) continue;
    patch[key] = key === "material_identification" ? normaliseMaterials(fields[key]) : (fields[key] ?? null);
  }
  if (!Object.keys(patch).length) return existing;

  db.transaction(() => {
    const assignments = Object.keys(patch).map((k) => `${k} = @${k}`).join(", ");
    db.prepare(`UPDATE products SET ${assignments} WHERE product_id = @product_id`).run({ ...patch, product_id: productId });

    if (patch.product_group && patch.product_group !== existing.product_group) {
      syncCalculators(productId, patch.product_group);
    }
  })();

  return getProductById(productId, ownerSub);
}

/** Only an owned product can be deleted; seeded ones are shared and stay put. */
export function deleteProduct(productId, ownerSub) {
  const existing = getProductById(productId, ownerSub);
  if (!existing || !existing.owner_sub) return false;

  db.transaction(() => {
    db.prepare("DELETE FROM product_answers WHERE product_id = ?").run(productId);
    db.prepare("DELETE FROM product_calculators WHERE product_id = ?").run(productId);
    db.prepare("DELETE FROM products WHERE product_id = ?").run(productId);
  })();
  return true;
}

export function saveDppSection(productId, sectionId, sectionData) {
  const row = db.prepare("SELECT dpp_data FROM products WHERE product_id = ?").get(productId);
  if (!row) throw new Error("Product not found");

  const existing = row.dpp_data ? JSON.parse(row.dpp_data) : {};
  existing[sectionId] = sectionData;

  db.prepare("UPDATE products SET dpp_data = ? WHERE product_id = ?").run(JSON.stringify(existing), productId);
}

function upsertAnswers(productId, indicatorId, answers) {
  const now = new Date().toISOString();
  db.prepare("DELETE FROM product_answers WHERE product_id = ? AND indicator_id = ?").run(productId, indicatorId);
  const stmtInsertAnswer = db.prepare(
    "INSERT INTO product_answers (product_id, indicator_id, question_id, answer_id) VALUES (@product_id, @indicator_id, @question_id, @answer_id)"
  );
  for (const [questionId, answer] of Object.entries(answers)) {
    stmtInsertAnswer.run({ product_id: productId, indicator_id: indicatorId, question_id: questionId, answer_id: answer.id });
  }
  return now;
}

export function savePartialAnswers(productId, indicatorId, answers, score) {
  db.transaction(() => {
    const now = upsertAnswers(productId, indicatorId, answers);
    db.prepare(`
      UPDATE product_calculators SET score = ?, data_inputs_status = 'In Progress', last_updated = ?
      WHERE product_id = ? AND indicator_id = ?
    `).run(score, now, productId, indicatorId);
  })();
}

export function saveCalculatorAnswers(productId, indicatorId, answers, score) {
  db.transaction(() => {
    const now = upsertAnswers(productId, indicatorId, answers);
    db.prepare(`
      UPDATE product_calculators SET score = ?, data_inputs_status = 'Ready', computation_status = 'Ready', last_updated = ?
      WHERE product_id = ? AND indicator_id = ?
    `).run(score, now, productId, indicatorId);
  })();
}

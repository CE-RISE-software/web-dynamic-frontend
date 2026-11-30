import Papa from "papaparse";
import { db } from "./db.js";

/**
 * CSV validation for uploaded products.
 *
 * Kept deliberately close to the products table: a column the table has but this file does not
 * know about is a column the UI silently loses. That is what happened between June and the SEE
 * work — weight and material_identification existed in the schema and in addProducts, but never
 * reached either, so an uploaded product produced an empty SEE pre-fill.
 */
const REQUIRED_HEADERS = ["product_id", "sn", "name", "product_group", "manufacturer_name", "manufacturing_date"];

/**
 * Accepted but not required. Everything the products table stores and a person could reasonably
 * supply; `weight` and `material_identification` in particular drive the SEE pre-fill.
 */
const OPTIONAL_HEADERS = ["dpp_issue_date", "weight", "dimensions", "volume", "material_identification", "gtin14"];

export const KNOWN_HEADERS = [...REQUIRED_HEADERS, ...OPTIONAL_HEADERS];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SN_RE = /^CE-\d{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/** Product groups the seeded RE indicators actually cover. */
function knownProductGroups() {
  return db.prepare("SELECT DISTINCT product_group FROM parameters ORDER BY product_group").all().map((r) => r.product_group);
}

/**
 * material_identification arrives as a JSON string in a CSV cell. Parsed here so a malformed
 * value is a validation error the uploader can see, rather than a product that looks fine and
 * quietly yields no material inputs downstream.
 */
function parseMaterials(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, message: 'Must be JSON, e.g. [{"material":"Steel","percentage":"60%","country_code":"DE"}]' };
  }
  if (!Array.isArray(parsed)) return { ok: false, message: "Must be a JSON array of materials" };

  for (const entry of parsed) {
    if (!entry || typeof entry !== "object" || !entry.material) {
      return { ok: false, message: 'Every entry needs at least a "material" name' };
    }
  }
  return { ok: true, value: parsed };
}

export function validateProductCsv(csvText) {
  const sanitized = csvText.replace(/^﻿/, "");
  const results = Papa.parse(sanitized, { header: true, skipEmptyLines: true });

  const errors = [];
  const products = [];

  if (results.errors.length > 0) {
    return {
      valid: false,
      errors: results.errors.map((e) => ({ row: e.row, field: "CSV", message: e.message })),
      products: []
    };
  }

  const headers = results.meta.fields ?? [];
  const missingHeaders = REQUIRED_HEADERS.filter((h) => !headers.includes(h));
  if (missingHeaders.length > 0) {
    return {
      valid: false,
      errors: [{ row: 0, field: "Headers", message: `Missing required headers: ${missingHeaders.join(", ")}` }],
      products: []
    };
  }

  // A misspelled optional header would be dropped without trace, so name it up front.
  const unknown = headers.filter((h) => h && !KNOWN_HEADERS.includes(h));
  if (unknown.length > 0) {
    errors.push({
      row: 0,
      field: "Headers",
      message: `Unrecognised column(s): ${unknown.join(", ")}. Known columns: ${KNOWN_HEADERS.join(", ")}`
    });
  }

  const groups = knownProductGroups();
  const seenIds = new Set();

  results.data.forEach((row, index) => {
    const rowNum = index + 1;
    const fail = (field, message) => errors.push({ row: rowNum, field, message });

    REQUIRED_HEADERS.forEach((field) => {
      if (!row[field] || String(row[field]).trim() === "") fail(field, "Field is required");
    });

    // Duplicates inside one file — addProducts only checks against rows already stored.
    if (row.product_id) {
      if (seenIds.has(row.product_id)) fail("product_id", "Duplicate product_id in this file");
      seenIds.add(row.product_id);
    }

    if (row.manufacturing_date && !DATE_RE.test(row.manufacturing_date)) {
      fail("manufacturing_date", "Invalid date format. Use YYYY-MM-DD");
    } else if (row.manufacturing_date && isNaN(new Date(row.manufacturing_date).getTime())) {
      fail("manufacturing_date", "Invalid date");
    }
    if (row.dpp_issue_date && !DATE_RE.test(row.dpp_issue_date)) {
      fail("dpp_issue_date", "Invalid date format. Use YYYY-MM-DD");
    }

    if (row.sn && !SN_RE.test(row.sn)) {
      fail("sn", "Invalid serial number format. Expected CE-YYYY-XXXX-XXXX");
    }

    // A group with no seeded indicators yields a product with zero RE calculators and no hint
    // as to why, so reject it rather than let it through.
    if (row.product_group && !groups.includes(row.product_group)) {
      fail("product_group", `Unknown product group. Must be one of: ${groups.join(", ")}`);
    }

    if (row.gtin14 && !/^\d{14}$/.test(String(row.gtin14).trim())) {
      fail("gtin14", "GTIN-14 must be exactly 14 digits");
    }

    let materials;
    if (row.material_identification && String(row.material_identification).trim() !== "") {
      const parsed = parseMaterials(row.material_identification);
      if (!parsed.ok) fail("material_identification", parsed.message);
      else materials = parsed.value;
    }

    if (errors.length === 0) {
      // Hand on the parsed array, not the raw cell — addProducts stores it as JSON.
      products.push(materials ? { ...row, material_identification: materials } : row);
    }
  });

  if (errors.length > 0) return { valid: false, errors, products: [] };
  return { valid: true, errors: [], products };
}

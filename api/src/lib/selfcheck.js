/**
 * Self-check for product upload: CSV validation, the material round-trip, and per-user
 * visibility.
 *
 *   node api/src/lib/selfcheck.js
 *
 * The material round-trip is here because it broke silently once: a CSV cell is a string, the
 * insert stringified it again, and it read back as a string — so every uploaded product produced
 * an empty SEE pre-fill. The "Add product" button was disabled, so nobody noticed for months.
 */
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

import { validateProductCsv, KNOWN_HEADERS } from "./csvValidator.js";
import {
  addProducts,
  getProducts,
  getProductById,
  normaliseMaterials,
  createBlankProduct,
  updateProduct,
  deleteProduct,
  productGroups,
  validateProductFields,
  REQUIRED_FIELDS,
  knownMaterials
} from "./productsDb.js";
import { searchBonsaiProviders, getSeeOptions } from "./seeDb.js";
import { db } from "./db.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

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

console.log("Product upload self-check\n");

const group = db.prepare("SELECT product_group FROM parameters LIMIT 1").get()?.product_group ?? "Laptop";
const header = "product_id,sn,name,product_group,manufacturer_name,manufacturing_date";
const row = (id, extra = "") => `${id},CE-2026-AAAA-BBBB,Test,${group},ACME,2026-01-01${extra}`;

check("the validator knows every column the products table stores", () => {
  const columns = db.prepare("SELECT name FROM pragma_table_info('products')").all().map((r) => r.name);
  // Server-managed columns are not uploadable and are excluded deliberately.
  const managed = ["created", "see_status", "dpp_data", "see_data", "owner_sub"];
  const missing = columns.filter((c) => !managed.includes(c) && !KNOWN_HEADERS.includes(c));
  assert.deepEqual(missing, [], `columns the CSV cannot supply: ${missing.join(", ")}`);
});

check("a valid row passes", () => {
  const r = validateProductCsv(`${header}\n${row("SC-1")}\n`);
  assert.equal(r.valid, true, JSON.stringify(r.errors));
  assert.equal(r.products.length, 1);
});

check("an unseeded product group is rejected, not silently left calculator-less", () => {
  const r = validateProductCsv(`${header}\nSC-2,CE-2026-AAAA-BBBB,Test,Electronics,ACME,2026-01-01\n`);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.field === "product_group"), JSON.stringify(r.errors));
});

check("a misspelled column is reported rather than dropped", () => {
  const r = validateProductCsv(`${header},wieght\n${row("SC-3", ",1 kg")}\n`);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => /Unrecognised column/.test(e.message)));
});

check("malformed material_identification is an error, not an empty product", () => {
  const r = validateProductCsv(`${header},material_identification\n${row("SC-4", ",not-json")}\n`);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.field === "material_identification"));
});

check("duplicate ids inside one file are caught", () => {
  const r = validateProductCsv(`${header}\n${row("SC-5")}\n${row("SC-5")}\n`);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.field === "product_id"));
});

check("materials survive the CSV round-trip as an array", () => {
  // The regression: stringify(string) stored double-encoded JSON that parsed back to a string.
  const stored = normaliseMaterials('[{"material":"Steel","percentage":"60%","country_code":"DE"}]');
  assert.equal(typeof stored, "string");
  const back = JSON.parse(stored);
  assert.ok(Array.isArray(back), "must read back as an array, or the SEE pre-fill gets no inputs");
  assert.equal(back[0].material, "Steel");

  // And an array (how the seeder supplies it) must behave identically.
  assert.equal(normaliseMaterials([{ material: "Steel" }]), '[{"material":"Steel"}]');
  assert.equal(normaliseMaterials(""), null);
});

check("the shipped example CSV actually validates", () => {
  const text = readFileSync(join(__dirname, "../../../csv/example-products.csv"), "utf8");
  const r = validateProductCsv(text);
  assert.equal(r.valid, true, JSON.stringify(r.errors));
  assert.ok(r.products.every((p) => Array.isArray(p.material_identification)), "materials must be parsed");
  assert.ok(r.products.every((p) => p.weight), "weight drives the SEE functional unit");
});

check("an uploaded product is visible to its owner and nobody else", () => {
  const id = `SC-OWNED-${Date.now()}`;
  const parsed = validateProductCsv(`${header},weight,material_identification\n${row(id, ',"2 kg","[{""material"":""Steel"",""percentage"":""100%""}]"')}\n`);
  assert.equal(parsed.valid, true, JSON.stringify(parsed.errors));

  try {
    addProducts(parsed.products, false, "user-a");

    assert.ok(getProductById(id, "user-a"), "owner must see their own product");
    assert.equal(getProductById(id, "user-b"), null, "another user must not see it");
    assert.equal(getProductById(id, null), null, "an anonymous caller must not see it");

    assert.ok(getProducts("user-a").some((p) => p.product_id === id), "owner's list includes it");
    assert.ok(!getProducts("user-b").some((p) => p.product_id === id), "other user's list excludes it");

    // Seeded products stay shared.
    const seeded = db.prepare("SELECT product_id FROM products WHERE owner_sub IS NULL LIMIT 1").get();
    if (seeded) assert.ok(getProductById(seeded.product_id, "user-b"), "seeded products remain visible to everyone");

    // The materials must arrive as an array, or the SEE pre-fill is empty.
    const loaded = getProductById(id, "user-a");
    assert.ok(Array.isArray(loaded.material_identification), "materials must hydrate as an array");
    assert.equal(loaded.material_identification[0].material, "Steel");
  } finally {
    db.prepare("DELETE FROM product_calculators WHERE product_id = ?").run(id);
    db.prepare("DELETE FROM products WHERE product_id = ?").run(id);
  }
});

check("a new product starts usable: real group, calculators, owned", () => {
  const created = createBlankProduct("user-new");
  try {
    assert.ok(productGroups().includes(created.product_group), "must land on a seeded group");
    assert.ok(created.re_calculators.length > 0, "a real group means real calculators");
    assert.match(created.sn, /^CE-\d{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/, "serial must match the house format");
    assert.equal(created.owner_sub, "user-new");
    assert.equal(getProductById(created.product_id, "someone-else"), null, "private to its creator");
  } finally {
    deleteProduct(created.product_id, "user-new");
  }
});

check("editing changes only what was sent", () => {
  const created = createBlankProduct("user-edit");
  try {
    const updated = updateProduct(created.product_id, "user-edit", { name: "Renamed" });
    assert.equal(updated.name, "Renamed");
    assert.equal(updated.sn, created.sn, "untouched fields must survive");
    assert.equal(updated.product_group, created.product_group);
  } finally {
    deleteProduct(created.product_id, "user-edit");
  }
});

check("changing the product group rebuilds its calculators", () => {
  const created = createBlankProduct("user-group");
  try {
    // Laptop has the most indicators, so the change is visible whatever the default group is.
    const updated = updateProduct(created.product_id, "user-group", { product_group: "Laptop" });
    const expected = db.prepare("SELECT COUNT(DISTINCT indicator_id) n FROM parameters WHERE product_group = 'Laptop'").get().n;
    assert.equal(updated.product_group, "Laptop");
    assert.equal(updated.re_calculators.length, expected, "calculators must match the new group");
  } finally {
    deleteProduct(created.product_id, "user-group");
  }
});

check("materials set through the form reach the SEE pre-fill as an array", () => {
  const created = createBlankProduct("user-mat");
  try {
    const updated = updateProduct(created.product_id, "user-mat", {
      weight: "3 kg",
      material_identification: [{ material: "Steel", percentage: "60%", country_code: "DE" }]
    });
    assert.ok(Array.isArray(updated.material_identification));
    assert.equal(updated.material_identification[0].country_code, "DE");
  } finally {
    deleteProduct(created.product_id, "user-mat");
  }
});

check("seeded products cannot be edited or deleted", () => {
  const seeded = db.prepare("SELECT product_id FROM products WHERE owner_sub IS NULL LIMIT 1").get();
  if (!seeded) return; // nothing seeded in this database
  assert.equal(updateProduct(seeded.product_id, "user-x", { name: "hijack" }), null, "shared catalogue is read-only");
  assert.equal(deleteProduct(seeded.product_id, "user-x"), false);
});

check("another user cannot edit or delete your product", () => {
  const created = createBlankProduct("owner-a");
  try {
    assert.equal(updateProduct(created.product_id, "owner-b", { name: "hijack" }), null);
    assert.equal(deleteProduct(created.product_id, "owner-b"), false);
    assert.ok(getProductById(created.product_id, "owner-a"), "still there for its owner");
  } finally {
    deleteProduct(created.product_id, "owner-a");
  }
});

check("deleting a product takes its assessments with it", () => {
  const created = createBlankProduct("user-del");
  const id = created.product_id;
  assert.ok(db.prepare("SELECT COUNT(*) n FROM product_calculators WHERE product_id = ?").get(id).n > 0);
  assert.equal(deleteProduct(id, "user-del"), true);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM product_calculators WHERE product_id = ?").get(id).n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM products WHERE product_id = ?").get(id).n, 0);
});

check("required fields are refused server-side, not just by the form", () => {
  // The form used to be the only thing stopping a blank name: the API stored whitespace and
  // raised a 500 on null.
  assert.deepEqual(validateProductFields({ weight: "2 kg" }), [], "absent fields are not required");
  assert.equal(validateProductFields({ name: "   " }).length, 1, "whitespace is not a name");
  assert.equal(validateProductFields({ name: null }).length, 1, "null is not a name");
  assert.equal(validateProductFields({ name: "Fine" }).length, 0);
  assert.ok("product_group" in REQUIRED_FIELDS, "group decides the calculators, so it is required");
});
check("a blank product is still creatable — drafts are the point", () => {
  const created = createBlankProduct("user-draft");
  try {
    assert.deepEqual(validateProductFields(created), [], "a fresh record already satisfies the minimum");
    assert.equal(created.weight, null, "and is empty everywhere it is allowed to be");
    assert.equal(created.manufacturer_name, null);
  } finally {
    deleteProduct(created.product_id, "user-draft");
  }
});

check("material suggestions come from what is in use, deduplicated", () => {
  // A suggestion list, not a vocabulary: the upstream model defines materials as free text and
  // four of the eleven seeded names have no BONSAI equivalent at all.
  const names = knownMaterials(null);
  assert.ok(names.length > 0, "seeded products should contribute names");
  assert.equal(names.length, new Set(names).size, "must be deduplicated");
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), "and sorted");
});

check("a product input is never offered waste-treatment datasets", () => {
  // Not porting upstream className filter made the catalogue look far worse than it is:
  // searching glass returned "landfill of glass" above any glass production dataset.
  const products = searchBonsaiProviders("glass", 20, "ProductFlow");
  assert.ok(products.length > 0);
  assert.ok(products.every((p) => p.className === "ProductFlow"), "waste datasets must be filtered out");

  const waste = searchBonsaiProviders("glass", 20, "WasteFlow");
  assert.ok(waste.some((p) => /landfill/i.test(p.label)), "they are still reachable for a waste flow");
});

check("a waste flow is also offered the treatment services BONSAI classes as products", () => {
  // Upstream's isBonsaiWasteTreatment: a recycling or disposal service with a tonnes (service)
  // reference unit treats waste, whatever BONSAI's own class says.
  const waste = searchBonsaiProviders("disposal", 50, "WasteFlow");
  const services = waste.filter((p) => p.className === "ProductFlow");
  assert.ok(services.length > 0, "treatment services must be reachable from a waste flow");
  assert.ok(services.every((p) => p.offerings.some((o) => o.referenceUnit.replace(/\s/g, "") === "tonnes(service)")));
  assert.ok(searchBonsaiProviders("disposal", 50, "ProductFlow").length > 0, "and they stay available to product inputs");
});

check("EF 3.1 climate factors reach the client with the options", () => {
  const { climateFactors, meta } = getSeeOptions();
  assert.equal(Object.keys(climateFactors).length, 1099);
  // CO2 fossil, methane fossil, N2O — the anchor values from upstream's own tests.
  assert.deepEqual(climateFactors["08a91e70-3ddc-11dd-923d-0050c2490048"].factors, [["GLO", "output", 1]]);
  assert.deepEqual(climateFactors["08a91e70-3ddc-11dd-9610-0050c2490048"].factors, [["GLO", "output", 29.8]]);
  assert.deepEqual(climateFactors["08a91e70-3ddc-11dd-94c3-0050c2490048"].factors, [["GLO", "output", 273]]);
  assert.equal(meta.climate.method.uuid, "6209b35f-9447-40b5-b68c-a1099e3674a0");
});

check("aluminium and aluminum find the same providers", () => {
  const a = searchBonsaiProviders("aluminium", 40).map((p) => p.code).sort();
  const b = searchBonsaiProviders("aluminum", 40).map((p) => p.code).sort();
  assert.deepEqual(a, b, "one spelling must not hide half the catalogue");
  assert.ok(a.length > 3);
});

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);

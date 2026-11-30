import { Hono } from "hono";
import {
  addProducts,
  getProducts,
  getProductById,
  createBlankProduct,
  updateProduct,
  deleteProduct,
  productGroups,
  validateProductFields,
  knownMaterials
} from "../lib/productsDb.js";
import { validateProductCsv } from "../lib/csvValidator.js";
import { currentUser } from "../lib/currentUser.js";
import { generateDppData } from "../lib/generateDppData.js";

const products = new Hono();

products.get("/", (c) => {
  const productsList = getProducts(currentUser(c));
  return c.json(productsList);
});

// The valid choices for a product-group field. Served rather than hardcoded in the client so
// the form cannot drift from what the seed actually supports.
products.get("/groups", (c) => c.json(productGroups()));

// Suggestions for the material field — what is already in use, not a closed list.
products.get("/materials", (c) => c.json(knownMaterials(currentUser(c))));

// Create a near-empty product for the caller to fill in.
products.post("/new", (c) => {
  const ownerSub = currentUser(c);
  if (!ownerSub) return c.json({ error: "Sign in to add products" }, 401);
  return c.json(createBlankProduct(ownerSub), 201);
});

products.get("/:id", (c) => {
  const productId = c.req.param("id");
  const product = getProductById(productId, currentUser(c));

  if (!product) {
    return c.json({ error: "Product not found" }, 404);
  }

  const storedDpp = product.dpp_data ? JSON.parse(product.dpp_data) : {};

  const dpp = {
    "general-information": {
      general_product_information: {
        lot_batch_number: `BATCH-${product.sn.split("-")[1]}`,
        gtin14: product.gtin14 ?? null,
        serial_number: product.sn,
        product_type: product.product_group,
        unique_product_identifier: product.product_id
      },
      manufacturers_information: {
        name: product.manufacturer_name ?? null,
        manufacturing_date: product.manufacturing_date ?? null
      },
      importer_information: {},
      product_specification: {
        weight: product.weight ?? null,
        dimensions: product.dimensions ?? null,
        volume: product.volume ?? null
      },
      ...storedDpp["general-information"]
    },
    "material-composition": {
      material_identification: product.material_identification ?? [],
      ...storedDpp["material-composition"]
    },
    "instructions-maintenance": storedDpp["instructions-maintenance"] ?? {},
    "compliance": storedDpp["compliance"] ?? {},
    "circularity": storedDpp["circularity"] ?? {}
  };

  return c.json({ ...product, dpp, re_calculators: product.re_calculators });
});

products.post("/", async (c) => {
  try {
    // Uploaded products belong to their uploader. Without a caller we cannot attribute one,
    // and an ownerless product would silently become visible to everyone.
    const ownerSub = currentUser(c);
    if (!ownerSub) return c.json({ error: "Sign in to add products" }, 401);

    const formData = await c.req.formData();
    const files = formData.getAll("files");
    const createDummyDpp = formData.get("createDummyDpp") === "true";

    if (!files || files.length === 0) {
      return c.json({ error: "No files uploaded" }, 400);
    }

    // First pass: validate all files and collect all products
    const allProducts = [];
    for (const file of files) {
      if (!file.name.endsWith(".csv")) {
        return c.json({ error: `File "${file.name}" is not a CSV file` }, 400);
      }

      const csvText = await file.text();
      const validation = validateProductCsv(csvText);

      if (!validation.valid) {
        const errorDetails = validation.errors.map((e) => `Row ${e.row}, ${e.field}: ${e.message}`).join("; ");
        return c.json({ error: `Validation failed for "${file.name}": ${errorDetails}` }, 400);
      }

      allProducts.push(...validation.products);
    }

    try {
      const newProducts = addProducts(allProducts, createDummyDpp, ownerSub);

      return c.json(
        {
          success: true,
          message: `Successfully added ${newProducts.length} products from ${files.length} file(s)`,
          totalAdded: newProducts.length,
          filesProcessed: files.length
        },
        200
      );
    } catch (err) {
      return c.json({ error: err.message }, 400);
    }
  } catch (error) {
    return c.json({ error: error.message }, 500);
  }
});

// Edit an owned product. Seeded products are shared and stay read-only; a product owned by
// someone else answers 404 rather than 403, so ids cannot be probed.
products.patch("/:id", async (c) => {
  const ownerSub = currentUser(c);
  if (!ownerSub) return c.json({ error: "Sign in to edit products" }, 401);

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") return c.json({ error: "Body must be a JSON object of fields" }, 400);

  // Blank or null required fields would otherwise reach SQLite and surface as a 500.
  const fieldErrors = validateProductFields(body);
  if (fieldErrors.length) return c.json({ error: fieldErrors.map((e) => e.message).join(" "), fields: fieldErrors }, 400);

  if (body.product_group !== undefined && !productGroups().includes(body.product_group)) {
    return c.json({ error: `Unknown product group. Must be one of: ${productGroups().join(", ")}` }, 400);
  }
  if (body.material_identification !== undefined && body.material_identification !== null && !Array.isArray(body.material_identification)) {
    return c.json({ error: "material_identification must be an array" }, 400);
  }

  const updated = updateProduct(c.req.param("id"), ownerSub, body);
  if (!updated) return c.json({ error: "Product not found" }, 404);
  return c.json(updated);
});

products.delete("/:id", (c) => {
  const ownerSub = currentUser(c);
  if (!ownerSub) return c.json({ error: "Sign in to delete products" }, 401);
  return deleteProduct(c.req.param("id"), ownerSub)
    ? c.json({ success: true })
    : c.json({ error: "Product not found" }, 404);
});

export default products;

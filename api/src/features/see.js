import { Hono } from "hono";
import { getProductById } from "../lib/productsDb.js";
import {
  getSeeOptions,
  searchElementaryFlows,
  getElementaryFlow,
  searchBonsaiProviders,
  getBonsaiProvider,
  bonsaiOfferingsByActivity,
  getSeeDataset,
  saveSeeDataset
} from "../lib/seeDb.js";
import { buildPrefillDataset } from "../lib/seePrefill.js";
import { currentUser } from "../lib/currentUser.js";

// ─── Reference data — mounted at /api/see ────────────────────────────────────

const seeReference = new Hono();

seeReference.get("/options", (c) => c.json(getSeeOptions()));

seeReference.get("/elementary-flows", (c) => {
  const uri = c.req.query("uri");
  if (uri) {
    const flow = getElementaryFlow(uri);
    return flow ? c.json(flow) : c.json({ error: "Elementary flow not found" }, 404);
  }
  const limit = Math.min(parseInt(c.req.query("limit") ?? "50", 10) || 50, 200);
  return c.json(searchElementaryFlows(c.req.query("q") ?? "", limit));
});

seeReference.get("/bonsai", (c) => {
  const code = c.req.query("code");
  if (code) {
    const provider = getBonsaiProvider(code);
    return provider ? c.json(provider) : c.json({ error: "BONSAI provider not found" }, 404);
  }
  const limit = Math.min(parseInt(c.req.query("limit") ?? "50", 10) || 50, 200);
  const className = c.req.query("class") || null;
  return c.json(searchBonsaiProviders(c.req.query("q") ?? "", limit, className));
});

// An imported supplier file names BONSAI sources by activity URI only. POST because a large
// passport names a few hundred of them.
seeReference.post("/bonsai/by-activity", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!Array.isArray(body?.uris)) return c.json({ error: "Body must be { uris: [...] }" }, 400);
  return c.json(bonsaiOfferingsByActivity(body.uris));
});

// ─── Per-product dataset — mounted at /api/products ──────────────────────────

const seeDataset = new Hono();

// Returns the stored dataset, or a DPP pre-filled draft if nothing is saved yet.
//
// Upstream starts empty, and the activity we scaffold (one Manufacturing activity, GLO, all
// materials entering at one point) asserts structure the DPP does not actually know. That is a
// deliberate trade: the pre-fill is the reason this tool beats the upstream MVP, and hiding it
// behind a button means most users never find it. The scaffold is therefore always labelled as
// pre-filled in the UI (StepDataset banner) and is fully editable/removable — `stored: false`
// tells the client nothing has been saved yet.
seeDataset.get("/:id/see", (c) => {
  const product = getProductById(c.req.param("id"), currentUser(c));
  if (!product) return c.json({ error: "Product not found" }, 404);

  const stored = getSeeDataset(product.product_id);
  return c.json({
    stored: stored !== null,
    status: product.see_status,
    dataset: stored ?? buildPrefillDataset(product)
  });
});

// Build a starting dataset from the DPP's materials. Replaces whatever is in the editor, so the
// client confirms first when there is existing work.
seeDataset.post("/:id/see/prefill", (c) => {
  const product = getProductById(c.req.param("id"), currentUser(c));
  if (!product) return c.json({ error: "Product not found" }, 404);
  return c.json({ stored: false, status: product.see_status, dataset: buildPrefillDataset(product) });
});

// POST rather than PUT to match how recalculators.js saves — same client helper, same auth path.
seeDataset.post("/:id/see", async (c) => {
  const product = getProductById(c.req.param("id"), currentUser(c));
  if (!product) return c.json({ error: "Product not found" }, 404);

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || !body.dataset || typeof body.dataset !== "object") {
    return c.json({ error: "Body must be { dataset, status? }" }, 400);
  }

  const status = body.status === "Ready" ? "Ready" : "In Progress";
  saveSeeDataset(product.product_id, body.dataset, status);
  return c.json({ stored: true, status });
});

export { seeReference, seeDataset };

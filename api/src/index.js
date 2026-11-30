import { serve } from "@hono/node-server";
import { Hono } from "hono";
import products from "./features/products.js";
import recalculators from "./features/recalculators.js";
import reIndicators from "./features/reIndicators.js";
import dppSchema from "./features/dppSchema.js";
import { seeReference, seeDataset } from "./features/see.js";

const app = new Hono();

// Health check endpoint
app.get("/api/health", (c) => c.json({ status: "ok" }));

// Mount feature routes
app.route("/api/products", products);
app.route("/api/products", recalculators);
app.route("/api/products", seeDataset);
app.route("/api/re-indicators", reIndicators);
app.route("/api/dpp-schema", dppSchema);
app.route("/api/see", seeReference);

const port = 5000;
console.log(`Server is running on port ${port}`);

serve({
  fetch: app.fetch,
  port
});

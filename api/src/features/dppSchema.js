import { Hono } from "hono";
import { getAllModels, getModelById } from "../lib/dppModels.js";

const dppSchema = new Hono();

dppSchema.get("/", (c) => {
  return c.json(getAllModels());
});

dppSchema.get("/:sectionId", (c) => {
  const model = getModelById(c.req.param("sectionId"));
  if (!model) return c.json({ error: "Schema section not found" }, 404);
  return c.json(model);
});

export default dppSchema;

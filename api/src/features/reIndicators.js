import { Hono } from "hono";
import { getIndicatorConfig, listConfigs } from "../lib/reIndicators.js";

const reIndicators = new Hono();

reIndicators.get("/", (c) => {
  return c.json(listConfigs());
});

reIndicators.get("/:config", (c) => {
  const configKey = c.req.param("config");
  const sep = configKey.indexOf("_");
  const data = getIndicatorConfig(configKey.slice(0, sep), configKey.slice(sep + 1));
  if (!data) return c.json({ error: "Configuration not found" }, 404);
  return c.json(data);
});

export default reIndicators;

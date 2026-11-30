/**
 * Connecting a supplier's passport to a product input — port of upstream's dpp-connections.js
 * (Oct 2026), made pure.
 *
 * The supplier is another dataset: one of our products' saved SEE datasets, or a Turtle/JSON-LD
 * file parsed by seeImport.js. Only the activities that supply the chosen output are copied in,
 * tagged with `sourceDppUri` so they stay read-only and can be removed again. The receiving input
 * becomes an ordinary activity link, so productSystemScaling() and climateReport() need nothing
 * new: supplier scale = receiving scale × required amount / supplier output.
 *
 * ponytail: the supplier is copied, not referenced. A later edit to the supplying product does not
 * reach datasets that connected it; Replace refreshes. Upstream works the same way.
 */

import { convertToProviderDemand } from "./seeCalc.js";

let counter = 0;
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;
const clone = (value) => JSON.parse(JSON.stringify(value));

const classOf = (types, flow) => types.find((t) => t.uri === flow.flowTypeUri)?.className;
const isProduct = (types, flow) => classOf(types, flow) === "ProductFlow";

/**
 * Turn an imported file's BONSAI activity URIs into selected offerings, as upstream's
 * reconcileImportedBonsaiSources does. `byActivity` is /api/see/bonsai/by-activity's answer. Of
 * the offerings behind one URI, take one the flow's unit converts to, physical units first. A URI
 * the catalogue does not know stays unresolved and shows as such in the climate result.
 */
export function applyBonsaiOfferings(source, byActivity, units) {
  const rank = (unit) => (["Meuro", "TJ"].includes(unit) ? 1 : 0);
  for (const flow of source.dataset.activities.flatMap((a) => a.flows)) {
    if (flow.sourceMode !== "bonsai" || flow.backgroundProvider || !flow.providerActivityUri) continue;
    const matches = byActivity[flow.providerActivityUri] ?? [];
    const pool = matches.filter((o) => convertToProviderDemand(units, 1, flow.unitUri, o.referenceUnit).ok);
    const chosen = [...(pool.length ? pool : matches)].sort((a, b) => rank(a.referenceUnit) - rank(b.referenceUnit))[0];
    if (!chosen) continue;
    const { rawLabel, className, ...offering } = chosen;
    flow.backgroundProvider = offering;
  }
  return source;
}

/** Determining product outputs a connection can draw on. */
export function supplierOutputs(source) {
  return source.dataset.activities.flatMap((activity) =>
    activity.flows.filter((f) => f.direction === "output" && f.determining && isProduct(source.flowTypes, f)).map((flow) => ({ activity, flow }))
  );
}

/**
 * The activities that supply `outputUri`, following activity links upstream. Throws on a cycle,
 * a broken link or a mismatched unit — the same checks upstream's dppInventoryClosure makes.
 */
export function supplyClosure(source, outputUri) {
  const { activities } = source.dataset;
  const owners = new Map();
  for (const activity of activities) {
    for (const flow of activity.flows) {
      if (owners.has(flow.uri)) throw new Error("The supplier dataset uses one flow URI twice.");
      owners.set(flow.uri, { activity, flow });
    }
  }
  const root = owners.get(outputUri);
  if (!root || root.flow.direction !== "output" || !root.flow.determining || !isProduct(source.flowTypes, root.flow))
    throw new Error("Choose a determining product output of the supplier.");

  const visited = new Set();
  const visit = (activity, path) => {
    if (path.has(activity.uri)) throw new Error("The supplier contains an activity connection cycle.");
    if (visited.has(activity.uri)) return;
    for (const input of activity.flows.filter((f) => f.direction === "input" && f.sourceMode === "activity")) {
      const provider = owners.get(input.linkedOutputFlowUri);
      if (!provider || provider.flow.direction !== "output") throw new Error(`${input.label}: its supplying output is missing from the supplier dataset.`);
      if (input.unitUri !== provider.flow.unitUri) throw new Error(`${input.label}: connected flows must share a unit.`);
      visit(provider.activity, new Set([...path, activity.uri]));
    }
    visited.add(activity.uri);
  };
  visit(root.activity, new Set());
  return { activities: activities.filter((a) => visited.has(a.uri)), output: root.flow, owner: root.activity };
}

/** What identifies an activity's inventory, for telling a shared supplier from a clash. */
function signature(activity) {
  return JSON.stringify([
    activity.uri, activity.name, activity.geographyUri, activity.lifeCycleStageUri,
    activity.flows
      .map((f) => [f.uri, f.direction, f.flowTypeUri, Number(f.amount), f.unitUri, Boolean(f.determining), f.linkedOutputFlowUri || "", f.backgroundProvider?.activityUri || f.providerActivityUri || ""])
      .sort((a, b) => a[0].localeCompare(b[0]))
  ]);
}

/**
 * Keep our own activities and whatever they still reach through links; drop the rest of the
 * imported ones, the FlowTypes only they used, and connections nothing refers to any more.
 */
export function pruneConnected(model) {
  const byOutput = new Map(model.dataset.activities.flatMap((a) => a.flows.filter((f) => f.direction === "output").map((f) => [f.uri, a])));
  const keep = new Set();
  const visit = (activity) => {
    if (keep.has(activity.id)) return;
    keep.add(activity.id);
    activity.flows.filter((f) => f.sourceMode === "activity").forEach((f) => byOutput.has(f.linkedOutputFlowUri) && visit(byOutput.get(f.linkedOutputFlowUri)));
  };
  model.dataset.activities.filter((a) => !a.sourceDppUri).forEach(visit);
  model.dataset.activities = model.dataset.activities.filter((a) => keep.has(a.id));

  const used = new Set(model.dataset.activities.flatMap((a) => a.flows.map((f) => f.flowTypeUri)));
  model.flowTypes = model.flowTypes.filter((t) => !t.sourcedFromUri || used.has(t.uri));

  const referenced = new Set(model.dataset.activities.flatMap((a) => [a.sourceDppUri, ...a.flows.map((f) => f.connectedDppUri)]).filter(Boolean));
  model.connectedDpps = (model.connectedDpps ?? []).filter((s) => referenced.has(s.uri));
  return model;
}

/**
 * Connect `source`'s `outputUri` to the input `flowId`, `amount` of it (in the output's unit) per
 * receiving output. `provenance` is stored on the connection: `{ title, productId?, fileName? }`.
 * Returns a new model; the original is untouched, so a failure leaves the user's work as it was.
 */
export function connectSupplier(model, flowId, source, outputUri, amount, provenance = {}) {
  const next = clone(model);
  next.connectedDpps ??= [];
  const receiver = next.dataset.activities.find((a) => a.flows.some((f) => f.id === flowId));
  const input = receiver?.flows.find((f) => f.id === flowId);
  if (!input || input.direction !== "input" || !isProduct(next.flowTypes, input)) throw new Error("Only a product input can be supplied by another passport.");
  if (receiver.sourceDppUri) throw new Error("This input belongs to a connected passport and cannot be changed here.");
  if (!(Number(amount) > 0)) throw new Error("Enter a required quantity greater than zero.");

  const sourceUri = source.dataset.uri;
  if (sourceUri === next.dataset.uri || (source.connectedDpps ?? []).some((s) => s.uri === next.dataset.uri))
    throw new Error("A passport cannot contain itself. If this is a different product, give one of the two datasets a different title.");

  const closure = supplyClosure(source, outputUri);

  // Fresh ids, URIs kept: links and dcterms:source refer to URIs, the editor to ids.
  const imported = clone(closure.activities);
  const idMap = new Map();
  imported.forEach((activity) => {
    idMap.set(activity.id, uid("dpp-act"));
    activity.sourceDppUri ||= sourceUri;
  });
  imported.forEach((activity) => {
    activity.id = idMap.get(activity.id);
    activity.flows.forEach((flow) => {
      flow.id = uid("dpp-flow");
      if (flow.sourceActivityId) flow.sourceActivityId = idMap.get(flow.sourceActivityId) ?? "";
    });
  });

  // A supplier this dataset already holds (two inputs from one passport, or a shared
  // sub-supplier) is stored once — but only if it really is the same inventory.
  const ownedFlowUris = new Set(next.dataset.activities.flatMap((a) => a.flows.map((f) => f.uri)));
  for (const activity of imported) {
    const existing = next.dataset.activities.find((a) => a.uri === activity.uri);
    if (existing) {
      if (existing.sourceDppUri !== activity.sourceDppUri || signature(existing) !== signature(activity))
        throw new Error(`${activity.name}: an activity with the same URI and different data is already in this dataset. Disconnect the old source first.`);
      continue;
    }
    if (activity.flows.some((f) => ownedFlowUris.has(f.uri))) throw new Error(`${activity.name}: one of its flow URIs is already used in this dataset.`);
    next.dataset.activities.push(activity);
  }

  // FlowTypes travel with the inventory and remember which dataset defines them, so the export
  // states the supplier — not us — as their source.
  const usedTypes = new Set(imported.flatMap((a) => a.flows.map((f) => f.flowTypeUri)));
  for (const type of source.flowTypes.filter((t) => usedTypes.has(t.uri))) {
    const existing = next.flowTypes.find((t) => t.uri === type.uri);
    if (existing && existing.className !== type.className) throw new Error(`${type.label}: the supplier gives this flow type a different class.`);
    if (!existing) next.flowTypes.push({ ...clone(type), id: uid("dpp-ft"), sourcedFromUri: type.ontologyManaged ? type.sourcedFromUri || "" : type.sourcedFromUri || sourceUri });
  }

  // Sources nested inside the supplier come along, so their provenance survives export.
  const sources = [
    ...(source.connectedDpps ?? []),
    { uri: sourceUri, title: provenance.title || source.dataset.title, productId: provenance.productId ?? null, fileName: provenance.fileName ?? "", referenceFlowUri: outputUri, study: source.study ?? null }
  ];
  const needed = new Set(imported.flatMap((a) => [a.sourceDppUri, ...a.flows.map((f) => f.connectedDppUri)]).filter(Boolean));
  for (const s of sources.filter((s) => needed.has(s.uri))) {
    if (!next.connectedDpps.some((item) => item.uri === s.uri)) next.connectedDpps.push(clone(s));
  }

  // Remember the input as it was, so Disconnect can put it back.
  input.dppPrevious ??= clone({
    flowTypeUri: input.flowTypeUri, label: input.label, amount: input.amount, unitUri: input.unitUri,
    sourceMode: input.sourceMode ?? "", linkedOutputFlowUri: input.linkedOutputFlowUri ?? "", sourceActivityId: input.sourceActivityId ?? "",
    backgroundProvider: input.backgroundProvider ?? null
  });
  Object.assign(input, {
    flowTypeUri: closure.output.flowTypeUri,
    unitUri: closure.output.unitUri,
    amount: String(amount),
    sourceMode: "activity",
    linkedOutputFlowUri: outputUri,
    sourceActivityId: next.dataset.activities.find((a) => a.uri === closure.owner.uri).id,
    backgroundProvider: undefined,
    connectedDppUri: sourceUri
  });

  return pruneConnected(next);
}

/** Restore the input as it was before it was connected, and drop what nothing needs any more. */
export function disconnectSupplier(model, flowId) {
  const next = clone(model);
  const input = next.dataset.activities.flatMap((a) => a.flows).find((f) => f.id === flowId);
  if (!input?.connectedDppUri) return next;
  const previous = input.dppPrevious;
  Object.assign(input, previous ?? { sourceMode: "", linkedOutputFlowUri: "", sourceActivityId: "", backgroundProvider: null });
  if (!input.backgroundProvider) delete input.backgroundProvider;
  input.connectedDppUri = "";
  input.dppPrevious = null;
  // The input's own type may have been pruned while it pointed at the supplier's.
  if (!next.flowTypes.some((t) => t.uri === input.flowTypeUri))
    next.flowTypes.push({ id: uid("ft"), uri: input.flowTypeUri, label: input.label, className: "ProductFlow", ontologyManaged: false, preferredUnitUri: "" });
  return pruneConnected(next);
}

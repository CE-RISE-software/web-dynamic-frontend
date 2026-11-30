/**
 * Product-system scaling and the climate-change result.
 *
 * Ported from the PEFDPP Dataset Builder (src/app.js) but made pure — every function takes the
 * model instead of reading a global. Behaviour is deliberately identical, including which flows
 * are excluded from the total.
 *
 * Only climate change is computed, as two separate figures that are never added:
 *   - BONSAI background — GWP100 from the static BONSAI catalogue, for sourced inputs and waste
 *   - direct elementary — EF 3.1 Climate change factors applied to elementary flows
 * Upstream keeps them apart because BONSAI's method equivalence with EF 3.1 and the overlap
 * between a background footprint and explicitly modelled emissions are both unverified.
 * The other 15 PEF impact categories are declarable scope only.
 */
import { NS } from "./seeExport.js";

export const FLOW_CLASSES = ["ProductFlow", "WasteFlow", "ElementaryFlow"];

// ─── Model lookups ───────────────────────────────────────────────────────────

export function getFlowType(model, uri) {
  return model.flowTypes.find((t) => t.uri === uri) ?? null;
}

export function flowClass(model, flow) {
  return getFlowType(model, flow.flowTypeUri)?.className ?? null;
}

export function allFlows(model) {
  return model.dataset.activities.flatMap((activity) => activity.flows.map((flow) => ({ activity, flow })));
}

export function unitLabel(units, uri) {
  return units.find((u) => u.uri === uri)?.label ?? uri?.split(/[#/]/).pop() ?? "";
}

/** Product outputs of other activities that an input can be sourced from. */
export function productOutputs(model, exceptActivityId = "") {
  return model.dataset.activities
    .filter((a) => a.id !== exceptActivityId)
    .flatMap((activity) =>
      activity.flows
        .filter((flow) => flow.direction === "output" && flowClass(model, flow) === "ProductFlow")
        .map((flow) => ({ activity, flow }))
    );
}

export function linkedOutputForInput(model, flow, ownerActivityId = "") {
  if (flow.sourceMode !== "activity") return null;
  return (
    productOutputs(model, ownerActivityId).find(
      (candidate) => candidate.flow.uri === flow.linkedOutputFlowUri || candidate.activity.id === flow.sourceActivityId
    ) ?? null
  );
}

/** Determining ProductFlow outputs — the candidates a functional unit can be fulfilled by. */
export function determiningProductOutputs(model) {
  return model.dataset.activities.flatMap((activity) =>
    activity.flows
      .filter((flow) => flow.direction === "output" && flow.determining && flowClass(model, flow) === "ProductFlow")
      .map((flow) => ({ activity, flow, uri: flow.uri }))
  );
}

// ─── Units ───────────────────────────────────────────────────────────────────

/**
 * Only explicitly supported conversions, as upstream. No generic unit algebra — a wrong
 * conversion here silently corrupts a footprint, so unknown pairs must fail loudly.
 */
export function convertToProviderDemand(units, amount, sourceUnitUri, providerUnit) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return { ok: false, reason: "Enter a numeric amount." };

  const source = unitLabel(units, sourceUnitUri).toLowerCase();
  const target = String(providerUnit || "").toLowerCase();

  if (source === target || (source === "item(s)" && target === "items")) return { ok: true, demand: value };
  if (source === "kg" && (target === "tonnes" || target === "tonnes (service)")) return { ok: true, demand: value / 1000 };
  if (source === "eur" && target === "meuro") return { ok: true, demand: value / 1e6 };
  if (source === "mj" && target === "tj") return { ok: true, demand: value / 1e6 };

  return { ok: false, reason: `${unitLabel(units, sourceUnitUri)} cannot be converted to BONSAI reference unit ${providerUnit}.` };
}

export function formatImpact(value, digits = 3) {
  if (!Number.isFinite(value)) return "Not calculated";
  return `${Number(value).toLocaleString(undefined, { maximumSignificantDigits: digits })} kg CO2e`;
}

// ─── BONSAI contribution ─────────────────────────────────────────────────────

/** A flow's BONSAI dataset is counted when it supplies a product input, or treats a waste output. */
export function bonsaiAffectsClimate(model, flow) {
  const className = flowClass(model, flow);
  return (flow.direction === "input" && className === "ProductFlow") || (flow.direction === "output" && className === "WasteFlow");
}

/**
 * Flows the background result is incomplete without. Wider than bonsaiAffectsClimate(): incoming
 * waste must be identified too, but its dataset is not counted — its treatment is charged on the
 * waste output that sends it, and counting both ends would charge it twice.
 */
export function needsBackground(model, flow) {
  return bonsaiAffectsClimate(model, flow) || (flow.direction === "input" && flowClass(model, flow) === "WasteFlow");
}

/**
 * The chosen offering is stored flattened on the flow — code, region, unit and the gwp100 that
 * was in force when it was chosen. The provider's other ~100 offerings are fetched on demand for
 * the picker and deliberately not persisted: they multiplied a one-activity dataset to 22 KB.
 * Keeping the selected gwp100 also means a saved result stays reproducible if the catalogue moves.
 */
function selectedOffering(flow) {
  const p = flow.backgroundProvider;
  return p?.code && Number.isFinite(Number(p.gwp100)) ? p : null;
}

export function bonsaiContribution(units, activity, flow) {
  const offering = selectedOffering(flow);
  if (!offering) return { activity, flow, ok: false, reason: "Select a BONSAI provider, region and reference unit." };

  const conversion = convertToProviderDemand(units, flow.amount, flow.unitUri, offering.referenceUnit);
  if (!conversion.ok) return { activity, flow, offering, ok: false, reason: conversion.reason };

  const intensity = Number(offering.gwp100);
  if (!Number.isFinite(intensity)) return { activity, flow, offering, ok: false, reason: "BONSAI GWP100 intensity is unavailable." };

  // Catalogue intensities are tonnes CO2e per reference unit — ×1000 gives kg.
  return { activity, flow, offering, conversion, intensity, contributionKg: conversion.demand * intensity * 1000, ok: true };
}

// ─── Scaling ─────────────────────────────────────────────────────────────────

/**
 * Walks back from the functional unit's reference output through linked activity inputs,
 * scaling each upstream activity by (input needed / output produced).
 */
export function productSystemScaling(model) {
  const scales = new Map();
  const issues = [];

  const reference = determiningProductOutputs(model).find((item) => item.uri === model.study.functionalUnit.referenceFlowUri);
  if (!reference) return { scales, issues: ["Select a determining output for the functional unit."], reference: null };

  const requiredQuantity = Number(model.study.functionalUnit.conversionFactor);
  if (!Number.isFinite(requiredQuantity) || requiredQuantity <= 0) {
    return { scales, issues: ["Enter a functional-unit quantity greater than zero."], reference };
  }

  const referenceAmount = Number(reference.flow.amount);
  if (!Number.isFinite(referenceAmount) || referenceAmount <= 0) {
    return { scales, issues: ["The functional-unit reference output must have an amount greater than zero."], reference };
  }

  const visit = (activity, activityScale, path) => {
    if (path.includes(activity.id)) {
      issues.push(`Activity connection cycle detected at ${activity.name || "an unnamed activity"}.`);
      return;
    }
    scales.set(activity.id, (scales.get(activity.id) || 0) + activityScale);

    activity.flows
      .filter((flow) => flow.direction === "input" && flow.sourceMode === "activity")
      .forEach((input) => {
        const provider = linkedOutputForInput(model, input, activity.id);
        if (!provider) {
          issues.push(`${activity.name || "Untitled activity"}: select the supplying activity output for ${input.label || "an input"}.`);
          return;
        }
        const inputAmount = Number(input.amount);
        const outputAmount = Number(provider.flow.amount);
        if (!Number.isFinite(inputAmount) || inputAmount <= 0 || !Number.isFinite(outputAmount) || outputAmount <= 0) {
          issues.push(`${input.label || "Linked flow"}: linked input and output amounts must be greater than zero.`);
          return;
        }
        if (input.unitUri !== provider.flow.unitUri) {
          issues.push(`${input.label || "Linked flow"}: linked input and output units must match.`);
          return;
        }
        visit(provider.activity, (activityScale * inputAmount) / outputAmount, [...path, activity.id]);
      });
  };

  visit(reference.activity, requiredQuantity / referenceAmount, []);

  model.dataset.activities.forEach((activity) => {
    if (!scales.has(activity.id)) {
      issues.push(`${activity.name || "Untitled activity"}: activity does not contribute to the selected functional-unit output.`);
    }
  });

  return { scales, issues: [...new Set(issues)], reference };
}

// ─── Direct elementary characterisation ──────────────────────────────────────

/**
 * One elementary exchange against EF 3.1 Climate change — port of upstream's
 * EFClimate.characterise().
 *
 * `climateFactors` is the /api/see/options map: { [EF flow id]: { referenceUnitUri,
 * knownDirection, factors: [[region, direction, kgCo2e]] } }. Only a published factor resolves a
 * flow, a published 0 included. A flow with no factor is unresolved, never zero — absence of a
 * factor is not evidence of no contribution.
 *
 * No unit conversion: the flow picker sets the EF reference unit and validation keeps it there.
 * Upstream converts a few OM mass units, which only matter for imported files.
 */
export function characteriseElementary(climateFactors, activity, flow) {
  const fail = (reason) => ({ activity, flow, ok: false, reason });
  if (!climateFactors) return fail("EF 3.1 climate factors are not loaded.");
  if (!flow.flowTypeUri?.startsWith(NS.elementary)) return fail("Select an EF 3.1 elementary flow.");

  const entry = climateFactors[flow.flowTypeUri.slice(NS.elementary.length)];
  if (!entry) return fail("No published EF 3.1 climate factor for this flow, so it is not counted (not counted as zero either).");
  if (flow.direction !== entry.knownDirection) return fail("Direction does not match the EF resource or emission compartment.");
  if (flow.unitUri !== entry.referenceUnitUri) return fail("Use the elementary flow's reference unit.");

  const amount = Number(flow.amount);
  if (!String(flow.amount ?? "").trim() || !Number.isFinite(amount) || amount < 0) return fail("Enter a non-negative amount.");

  // Exact activity region first, else the published global factor. All 1,099 are GLO today.
  const sameDirection = entry.factors.filter(([, direction]) => direction === flow.direction);
  const region = activity.geographyUri?.split("#").pop();
  const row = sameDirection.find(([r]) => r === region) ?? sameDirection.find(([r]) => r === "GLO");
  if (!row) return fail("No regional or global EF 3.1 climate factor for this exchange.");

  return { activity, flow, ok: true, factor: row[2], region: row[0], verifiedZero: row[2] === 0, contributionKg: amount * row[2] };
}

// ─── Climate report ──────────────────────────────────────────────────────────

export function climateReport(model, units, climateFactors = null) {
  const flows = allFlows(model);
  const scaling = productSystemScaling(model);

  const bonsai = flows
    .filter(({ flow }) => flow.sourceMode === "bonsai" && bonsaiAffectsClimate(model, flow))
    .map(({ activity, flow }) => bonsaiContribution(units, activity, flow));

  // Incoming waste names its BONSAI dataset without being counted (see needsBackground), but a
  // broken mapping is still a broken mapping.
  const incomingWaste = flows
    .filter(({ flow }) => flow.sourceMode === "bonsai" && needsBackground(model, flow) && !bonsaiAffectsClimate(model, flow))
    .map(({ activity, flow }) => bonsaiContribution(units, activity, flow));

  const unresolvedBonsai = [...bonsai, ...incomingWaste].filter((row) => !row.ok);

  const direct = bonsai
    .filter((row) => row.ok)
    .map((row) => {
      const activityScale = scaling.scales.get(row.activity.id) || 0;
      return { ...row, activityScale, scaledContributionKg: row.contributionKg * activityScale };
    });

  // Inventory that should draw on the background system but has no BONSAI source and no
  // upstream activity — the total cannot claim completeness while any of these exist.
  const nonBonsaiInventory = flows
    .filter(({ flow }) => needsBackground(model, flow))
    .filter(({ flow }) => !["bonsai", "activity"].includes(flow.sourceMode));

  const elementaryRows = flows
    .filter(({ flow }) => flowClass(model, flow) === "ElementaryFlow")
    .map(({ activity, flow }) => {
      const row = characteriseElementary(climateFactors, activity, flow);
      const activityScale = scaling.scales.get(activity.id);
      if (!row.ok) return row;
      if (activityScale === undefined) return { ...row, ok: false, reason: "Activity does not contribute to the functional-unit output." };
      return { ...row, activityScale, scaledContributionKg: row.contributionKg * activityScale };
    });
  const uncharacterisedElementary = elementaryRows.filter((row) => !row.ok);

  const missingReferenceOutputs = model.dataset.activities.filter(
    (activity) => !activity.flows.some((flow) => flow.direction === "output" && flow.determining)
  );
  const structureOk = !missingReferenceOutputs.length && !scaling.issues.length;

  const directTotal = direct.reduce((sum, row) => sum + row.scaledContributionKg, 0);
  const elementaryTotal = elementaryRows.filter((r) => r.ok).reduce((sum, row) => sum + row.scaledContributionKg, 0);

  const backgroundCalculated = direct.length > 0 && !unresolvedBonsai.length && !nonBonsaiInventory.length && structureOk;
  const elementaryCalculated = elementaryRows.length > 0 && !uncharacterisedElementary.length && structureOk;
  const hasBackground = direct.length > 0 || unresolvedBonsai.length > 0 || nonBonsaiInventory.length > 0;
  // Everything climate-relevant resolved. The two figures still stay separate.
  const calculated =
    (hasBackground || elementaryRows.length > 0) &&
    (!hasBackground || backgroundCalculated) &&
    (!elementaryRows.length || elementaryCalculated);

  const reasons = [
    // Nothing draws on the background system, so there is no arithmetic to do. Without this
    // the panel showed "Not calculated" against an empty reason list — the one case upstream
    // never explains, and the easiest one to reach.
    ...(!hasBackground && !elementaryRows.length
      ? ["No flow draws on background data yet — source at least one input from a BONSAI dataset."]
      : []),
    ...unresolvedBonsai.map((row) => `${row.flow.label}: ${row.reason}`),
    ...nonBonsaiInventory.map(({ flow }) => `${flow.label}: has no background data, so its burden is not counted.`),
    ...uncharacterisedElementary.map((row) => `${row.flow.label}: ${row.reason}`),
    ...missingReferenceOutputs.map((a) => `${a.name || "Untitled activity"}: reference output missing`),
    ...scaling.issues
  ];

  // Per-activity totals for the contribution bars. Recycling credits make a total negative, so
  // only an exact zero is dropped.
  const byActivity = model.dataset.activities
    .map((activity) => ({
      activity,
      kg: direct.filter((r) => r.activity.id === activity.id).reduce((s, r) => s + r.scaledContributionKg, 0)
    }))
    .filter((row) => row.kg !== 0)
    .sort((a, b) => Math.abs(b.kg) - Math.abs(a.kg));

  return {
    direct,
    byActivity,
    unresolvedBonsai,
    nonBonsaiInventory,
    elementaryRows,
    uncharacterisedElementary,
    missingReferenceOutputs,
    activityScales: scaling.scales,
    scalingIssues: scaling.issues,
    directTotal,
    elementaryTotal,
    hasBackground,
    backgroundCalculated,
    elementaryCalculated,
    calculated,
    reasons: [...new Set(reasons)]
  };
}

/**
 * Give every linked input its supplier's FlowType.
 *
 * The publication format finds a supplier through the shared FlowType, so the two ends must
 * carry the same URI. Datasets saved before Nov 2026 linked through FlowLink instead and did not
 * share it; this repairs them on load. Units are left alone — a mismatch there is a real error
 * the user has to see.
 */
export function adoptSupplierFlowTypes(model) {
  model.dataset.activities.forEach((activity) =>
    activity.flows.forEach((flow) => {
      const supplier = linkedOutputForInput(model, flow, activity.id);
      if (supplier) flow.flowTypeUri = supplier.flow.flowTypeUri;
    })
  );
  return model;
}

// ─── Keeping linked flows consistent ─────────────────────────────────────────

/**
 * Keep inputs that draw on this output in step with it.
 *
 * Scaling requires a linked input and output to share a unit and flow type, so an edit to the
 * output has to reach its consumers — otherwise the link goes stale and only surfaces later as a
 * validation error. An output that stops being a product flow can no longer supply anything, so
 * those links are cleared instead.
 */
export function syncLinkedInputs(model, output, previousUnitUri = output.unitUri) {
  if (output.direction !== "output") return;
  const stillProduct = flowClass(model, output) === "ProductFlow";

  model.dataset.activities.forEach((activity) =>
    activity.flows
      .filter((f) => f.direction === "input" && f.sourceMode === "activity" && f.linkedOutputFlowUri === output.uri)
      .forEach((input) => {
        if (!stillProduct) {
          input.sourceMode = "";
          input.sourceActivityId = "";
          input.linkedOutputFlowUri = "";
          input.amount = "";
          return;
        }
        input.flowTypeUri = output.flowTypeUri;
        if (input.unitUri !== output.unitUri) {
          input.unitUri = output.unitUri;
          // The old amount was expressed in the old unit — clear it rather than silently
          // reinterpreting the same number under a different one.
          if (previousUnitUri !== output.unitUri) input.amount = "";
        }
      })
  );
}

/** Drop links pointing at an output that is about to disappear. */
export function unlinkInputsFromOutput(model, output) {
  model.dataset.activities.forEach((activity) =>
    activity.flows
      .filter((f) => f.direction === "input" && f.linkedOutputFlowUri === output.uri)
      .forEach((input) => {
        input.sourceMode = "";
        input.sourceActivityId = "";
        input.linkedOutputFlowUri = "";
      })
  );
}

// ─── Validation ──────────────────────────────────────────────────────────────


/**
 * Validation, grouped by the wizard step that owns the fields.
 *
 * Parity with upstream's structureValidationIssues + studyValidationIssues +
 * activityValidationItems, but split per step so the wizard can gate Continue on the step in
 * front of the user rather than on the whole dataset — otherwise step 1 could never be left,
 * because a fresh dataset always has unresolved inputs and study fields further on.
 *
 * `options` is the /api/see/options payload; ontology-membership rules need it, so a caller
 * without options loaded gets the structural subset only.
 */
export function validationIssuesByStep(model, options = null) {
  const dataset = [];
  const activities = [];
  const scope = [];

  const uriOk = (value) => {
    const raw = String(value || "").trim();
    if (!raw || /[\s<>"{}|\\^`]/.test(raw)) return false;
    try {
      return ["http:", "https:"].includes(new URL(raw).protocol);
    } catch {
      return false;
    }
  };
  // Without options loaded we cannot check ontology membership — don't invent failures.
  const has = (list, uri) => !options || (list ?? []).some((o) => o.uri === uri);

  // ── Step 1: dataset identity ──
  if (!model.dataset.title?.trim()) dataset.push("Dataset title is required.");
  if (!model.productSystem.name?.trim() || !uriOk(model.productSystem.uri)) {
    dataset.push("Complete the product system name and URI.");
  }
  if (!uriOk(model.dataset.uri)) dataset.push("The dataset URI is not a valid http(s) URI.");

  // ── Step 2: activities and flows ──
  if (!model.dataset.activities.length) activities.push("Add at least one activity.");

  model.dataset.activities.forEach((activity) => {
    // A connected supplier's activities are read-only here; they were checked when connected,
    // and an unresolved background in them shows in the climate result instead.
    if (activity.sourceDppUri) return;
    const name = activity.name || "Untitled activity";
    const push = (m) => activities.push(m);

    if (!activity.name?.trim()) push(`${name}: enter an activity name.`);
    if (!activity.geographyUri) push(`${name}: select a geography.`);
    if (!has(options?.lifeCycleStages, activity.lifeCycleStageUri)) push(`${name}: select a lifecycle stage.`);
    if (!uriOk(activity.activityLinkUri)) push(`${name}: ActivityLink identifier is invalid.`);
    if (!activity.flows.some((f) => f.direction === "output")) push(`${name}: add at least one output.`);

    const references = activity.flows.filter((f) => f.direction === "output" && f.determining);
    if (references.length !== 1) push(`${name}: exactly one output must be marked determining.`);
    else if (flowClass(model, references[0]) !== "ProductFlow") push(`${name}: use a product flow as the reference output.`);

    activity.flows.forEach((flow) => {
      const label = flow.label || "an unnamed flow";
      const where = `${name} / ${label}`;
      const type = getFlowType(model, flow.flowTypeUri);

      if (!flow.label?.trim()) push(`${name}: every flow needs a label.`);
      if (!flow.flowTypeUri) push(`${where}: select a flow type.`);
      if (!String(flow.amount).trim() || !Number.isFinite(Number(flow.amount)) || Number(flow.amount) <= 0) {
        push(`${where}: enter an amount greater than zero.`);
      }
      if (!flow.unitUri) push(`${where}: select a unit.`);

      if (type?.className === "ElementaryFlow") {
        if (!has(options?.units, flow.unitUri)) push(`${where}: select a recognised ontology unit.`);
        if (type.preferredUnitUri && flow.unitUri !== type.preferredUnitUri) {
          push(`${where}: use the unit the elementary flow requires.`);
        }
      }

      // A provider is only resolved once it carries an intensity — see selectedOffering().
      const bonsaiUnresolved = flow.sourceMode === "bonsai" && !Number.isFinite(Number(flow.backgroundProvider?.gwp100));

      if (flow.direction === "input" && ["ProductFlow", "WasteFlow"].includes(type?.className)) {
        if (flow.sourceMode === "bonsai") {
          if (bonsaiUnresolved) push(`${where}: select a BONSAI dataset and region.`);
        } else if (flow.sourceMode === "activity") {
          const provider = linkedOutputForInput(model, flow, activity.id);
          if (!provider) push(`${where}: select a connected output.`);
          else if (provider.flow.unitUri !== flow.unitUri) push(`${where}: use the same unit as the connected output.`);
        } else if (!flow.sourceMode) {
          push(`${where}: resolve the source of this input.`);
        }
      }

      if (flow.direction === "output" && ["ProductFlow", "WasteFlow"].includes(type?.className) && bonsaiUnresolved) {
        push(`${where}: select a BONSAI dataset and region.`);
      }
      if (flow.direction === "output" && type?.className === "WasteFlow" && !flow.sourceMode) {
        push(`${where}: select a treatment dataset for this waste output.`);
      }
    });
  });

  // Every activity must reach the rest of the system through a linked flow.
  if (model.dataset.activities.length > 1) {
    const linked = new Map(model.dataset.activities.map((a) => [a.id, new Set()]));
    model.dataset.activities.forEach((activity) =>
      activity.flows
        .filter((f) => f.direction === "input")
        .forEach((flow) => {
          const provider = linkedOutputForInput(model, flow, activity.id);
          if (provider) {
            linked.get(activity.id).add(provider.activity.id);
            linked.get(provider.activity.id).add(activity.id);
          }
        })
    );
    const seen = new Set();
    const queue = [model.dataset.activities[0].id];
    while (queue.length) {
      const id = queue.shift();
      if (seen.has(id)) continue;
      seen.add(id);
      linked.get(id)?.forEach((next) => queue.push(next));
    }
    if (seen.size !== model.dataset.activities.length) {
      activities.push("Activities are disconnected. Link a product-flow input to an output from another activity.");
    }
  }

  // ── Step 3: goal and scope ──
  const { goal, scope: sc, functionalUnit: fu, systemBoundary: sb } = model.study;
  const push = (m) => scope.push(m);

  if (!model.study.title?.trim() || !uriOk(model.study.uri)) push("Complete the study title and URI.");
  if (!uriOk(goal.uri) || !goal.intendedApplication?.trim()) push("Complete the goal URI and intended application.");
  if (!goal.commissionerName?.trim() || !uriOk(goal.commissionerUri)) push("Complete the commissioner name and URI.");
  if (!goal.verifierName?.trim() || !uriOk(goal.verifierUri)) push("Complete the verifier name and URI.");
  if (!uriOk(sc.uri)) push("Complete the scope URI.");

  if (!uriOk(fu.uri) || !fu.whatProvided?.trim() || !fu.howWellProvided?.trim()) {
    push("Complete what and how well the functional unit provides.");
  }
  if (!Number.isFinite(Number(fu.howMuchValue)) || Number(fu.howMuchValue) <= 0 || !has(options?.quantityUnits, fu.howMuchUnitUri)) {
    push("Enter a functional-unit quantity greater than zero with a recognised unit.");
  }
  if (!Number.isFinite(Number(fu.howLongValue)) || Number(fu.howLongValue) <= 0 || !has(options?.durationUnits, fu.howLongUnitUri)) {
    push("Enter a functional-unit duration greater than zero with a recognised unit.");
  }
  if (!determiningProductOutputs(model).some((item) => item.uri === fu.referenceFlowUri)) {
    push("Select one determining product output as the functional-unit reference flow.");
  }
  if (!String(fu.conversionFactor).trim() || !Number.isFinite(Number(fu.conversionFactor)) || Number(fu.conversionFactor) <= 0) {
    push("Enter a quantity greater than zero to fulfil the functional unit.");
  }

  if (!uriOk(sb.uri) || !has(options?.boundaryTypes, sb.boundaryTypeUri)) push("Complete the system-boundary URI and boundary type.");
  if (!sb.cutOffCriteria?.trim() || !sb.justification?.trim()) push("Complete the system-boundary cut-off criteria and justification.");

  // An EFCompliant dataset must declare the complete EF impact-category set.
  const selected = sc.impactCategoryUris ?? [];
  if (options) {
    const known = new Set((options.impactCategories ?? []).map((c) => c.uri));
    if (!selected.length || selected.some((uri) => !known.has(uri))) push("Select the required EF impact categories.");
    if (model.dataset.complianceLevel === "EFCompliant" && selected.length !== known.size) {
      push("The EF compliance profile requires the complete impact-category set.");
    }
  } else if (!selected.length) {
    push("Select the required EF impact categories.");
  }

  // Cradle-to-grave claims every lifecycle stage is modelled.
  const boundaryLabel = (options?.boundaryTypes ?? []).find((b) => b.uri === sb.boundaryTypeUri)?.label ?? "";
  if (options && /cradle[- ]?to[- ]?grave/i.test(boundaryLabel)) {
    const represented = new Set(model.dataset.activities.map((a) => a.lifeCycleStageUri));
    if ((options.lifeCycleStages ?? []).some((stage) => !represented.has(stage.uri))) {
      push("The selected cradle-to-grave boundary is not yet represented by all lifecycle stages.");
    }
  }

  return {
    dataset: [...new Set(dataset)],
    activities: [...new Set(activities)],
    scope: [...new Set(scope)]
  };
}

/** Every issue across the dataset, in step order. */
export function validationIssues(model, options = null) {
  const byStep = validationIssuesByStep(model, options);
  return [...byStep.dataset, ...byStep.activities, ...byStep.scope];
}

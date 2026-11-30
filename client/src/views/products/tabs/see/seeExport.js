/**
 * JSON-LD and Turtle export.
 *
 * Direct port of the PEFDPP Dataset Builder's exportGraph/toJson/toTtl, made pure. The URIs and
 * predicate names must stay byte-identical to upstream — this output is consumed as an ontology
 * dataset, so a "tidier" predicate name here produces a file that no longer validates.
 */

export const NS = {
  dataset: "https://w3id.org/mintjesba/pefdpp/dataset#",
  activity: "https://w3id.org/mintjesba/pefdpp/activity#",
  flow: "https://w3id.org/mintjesba/pefdpp/flow#",
  productSystem: "https://w3id.org/mintjesba/pefdpp/product-system#",
  pefStudy: "https://w3id.org/mintjesba/pefdpp/pefstudy#",
  lcia: "https://w3id.org/mintjesba/pefdpp/lcia#",
  impactCategory: "https://w3id.org/mintjesba/pefdpp/skos/ef31-impactcategories#",
  geography: "https://w3id.org/mintjesba/pefdpp/skos/pef-geographies#",
  elementary: "https://w3id.org/mintjesba/pefdpp/skos/ef31-elementaryflows#",
  bonsai: "https://w3id.org/mintjesba/pefdpp/bonsai#",
  unit: "https://w3id.org/mintjesba/pefdpp/ef31-units#",
  om: "http://www.ontology-of-units-of-measure.org/resource/om-2/",
  dcterms: "http://purl.org/dc/terms/",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
  foaf: "http://xmlns.com/foaf/0.1/"
};

/** Upstream's local extension for connected-passport provenance (ontology/dpp-connections.ttl). */
export const DPP_NS = "https://w3id.org/cerise-see/dpp-connections#";

const DEFAULT_NAMESPACE = "https://w3id.org/cerise-see/datasets/simple-product#";

export function slug(value) {
  return (
    String(value || "item")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "item"
  );
}

function escapeTtl(value) {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\n", "\\n")
    .replaceAll("\t", "\\t")
    .replaceAll("\b", "\\b")
    .replaceAll("\f", "\\f")
    .replaceAll("\r", "");
}

function iri(value) {
  const raw = String(value || "").trim();
  try {
    return `<${encodeURI(raw).replaceAll("<", "%3C").replaceAll(">", "%3E")}>`;
  } catch {
    return `<${raw.replaceAll("<", "%3C").replaceAll(">", "%3E").replace(/\s/g, "%20")}>`;
  }
}

function ensureNamespace(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  return /[#/]$/.test(trimmed) ? trimmed : `${trimmed}#`;
}

export function graphUris(model) {
  const namespace = ensureNamespace(model.dataset.namespace) || DEFAULT_NAMESPACE;
  return { namespace, datasetUri: model.dataset.uri || `${namespace}${slug(model.dataset.title)}` };
}

function flowUri(model, flow) {
  return flow.uri || `${graphUris(model).namespace}${slug(flow.id)}`;
}

/**
 * What a flow's dcterms:source points at: the supplying output for an internally linked input,
 * otherwise the selected BONSAI activity.
 *
 * Upstream dropped FlowLink in Oct 2026 — the publication ontology never declared it, and their
 * importer now rejects any file that uses it. A supplier is found through the shared FlowType
 * (FlowType → sourcedFrom → dataset → determining output), and dcterms:source pins the exact
 * output. That is why linkToOutput() gives an input its supplier's FlowType.
 */
function inventorySourceUri(flow) {
  if (flow.sourceMode === "activity") return flow.linkedOutputFlowUri || null;
  // providerActivityUri: a source an imported file named that we could not resolve, kept as given.
  return flow.backgroundProvider?.activityUri ?? flow.providerActivityUri ?? null;
}

/** Output→input pairs. View-only — not exported as a node of their own. */
export function activityConnections(model) {
  return model.dataset.activities.flatMap((activity) =>
    activity.flows
      .filter((flow) => flow.direction === "input" && flow.sourceMode === "activity" && flow.linkedOutputFlowUri)
      .map((flow) => ({ outputFlowUri: flow.linkedOutputFlowUri, inputFlowUri: flowUri(model, flow) }))
  );
}

/**
 * xsd:decimal has no exponent form, so "2.5e-6" is an invalid literal. Elementary emissions are
 * routinely that small. Rewrites the digits without rounding; anything else passes through.
 */
export function decimalLexical(value) {
  const text = String(value);
  const match = text.match(/^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/);
  if (!match || !(match[2] || match[3]) || !Number.isFinite(Number(text))) return text;
  const exponent = Number(match[4] || 0);
  if (Math.abs(exponent) > 1000) return text;
  const digits = match[2] + (match[3] || "");
  const point = match[2].length + exponent;
  return (
    match[1] +
    (point <= 0
      ? `0.${"0".repeat(-point)}${digits}`
      : point >= digits.length
        ? digits + "0".repeat(point - digits.length)
        : `${digits.slice(0, point)}.${digits.slice(point)}`)
  );
}

// ─── Direct elementary results ───────────────────────────────────────────────

/**
 * Resolved direct EF 3.1 contributions as lcia:ContributionResult nodes — port of upstream's
 * elementaryResultGraph. Uses only relations the publication ontology already has, and never
 * asserts a study-level hasLCIAResult: the figure is partial by construction (BONSAI background
 * excluded, unresolved exchanges left out).
 *
 * `report` is climateReport()'s output; `climateMeta` is options.meta.climate. Without both, or
 * while the product system cannot be scaled, there is nothing honest to export.
 */
export function elementaryResultGraph(model, report, climateMeta) {
  if (!report || !climateMeta?.method || report.scalingIssues.length || report.missingReferenceOutputs.length) return [];
  const rows = report.elementaryRows.filter((row) => row.ok);
  if (!rows.length) return [];

  const { namespace } = graphUris(model);
  const { method, source } = climateMeta;
  const refs = rows.map(({ flow }) => ({ "@id": `${flowUri(model, flow)}-ef31-climate-contribution` }));

  return [
    { "@id": model.study.uri, [`${NS.pefStudy}hasContributionResult`]: refs },
    { "@id": method.categoryUri, [`${NS.lcia}calculatedByMethod`]: { "@id": method.uri }, [`${NS.lcia}hasIndicatorUnit`]: { "@id": method.resultUnitUri } },
    { "@id": method.resultUnitUri, "@type": `${NS.lcia}ImpactIndicatorUnit` },
    {
      "@id": method.uri,
      "@type": `${NS.lcia}ImpactAssessmentMethod`,
      [`${NS.dcterms}identifier`]: method.uuid,
      [`${NS.dcterms}hasVersion`]: method.version,
      [`${NS.rdfs}label`]: method.profile,
      [`${NS.dcterms}source`]: `${source.filename}; SHA-256 ${source.sha256}`
    },
    ...rows.map((row, i) => ({
      ...refs[i],
      "@type": `${NS.lcia}ContributionResult`,
      [`${NS.lcia}forImpactCategory`]: { "@id": method.categoryUri },
      [`${NS.lcia}hasLCIAResultType`]: { "@id": `${NS.lcia}Characterised` },
      [`${NS.lcia}forActivityLink`]: { "@id": row.activity.activityLinkUri || `${namespace}activity-link-${slug(row.activity.id)}` },
      [`${NS.lcia}forElementaryFlow`]: { "@id": row.flow.flowTypeUri },
      ...(row.activity.lifeCycleStageUri ? { [`${NS.lcia}forLifeCycleStage`]: { "@id": row.activity.lifeCycleStageUri } } : {}),
      [`${NS.dcterms}source`]: { "@id": flowUri(model, row.flow) },
      [`${NS.dcterms}description`]:
        `Direct elementary contribution per functional unit of ${model.study.functionalUnit.uri}; partial study result, excludes BONSAI background. ` +
        `Quantity ${row.flow.amount}; CF ${row.factor}; factor location ${row.region}; activity scale ${row.activityScale}.`,
      [`${NS.lcia}hasMeasure`]: {
        "@type": `${NS.om}Measure`,
        [`${NS.om}hasUnit`]: { "@id": method.resultUnitUri },
        [`${NS.om}hasNumericalValue`]: { "@value": String(row.scaledContributionKg), "@type": `${NS.xsd}double` }
      }
    }))
  ];
}

/** The same nodes as Turtle, one statement per predicate. */
function elementaryResultTtl(nodes) {
  const object = (value) => {
    if (typeof value === "string") return `"${escapeTtl(value)}"`;
    if (value["@id"]) return iri(value["@id"]);
    if (value["@value"] !== undefined) return `"${escapeTtl(value["@value"])}"^^${iri(value["@type"])}`;
    return `[ ${Object.entries(value)
      .map(([key, item]) => (key === "@type" ? `a ${iri(item)}` : `${iri(key)} ${object(item)}`))
      .join(" ; ")} ]`;
  };
  return nodes.flatMap((node) =>
    Object.entries(node)
      .filter(([key]) => key !== "@id")
      .map(([key, value]) =>
        key === "@type"
          ? `${iri(node["@id"])} a ${iri(value)} .`
          : `${iri(node["@id"])} ${iri(key)} ${(Array.isArray(value) ? value : [value]).map(object).join(", ")} .`
      )
  );
}

// ─── JSON-LD ─────────────────────────────────────────────────────────────────

/**
 * FlowTypes to declare: our own, plus the EF elementary flows we use. Only those a flow still
 * uses — re-pointing a flow leaves the old local type behind.
 *
 * Elementary flows are declared (class and label, no sourcedFrom) as upstream does since Oct
 * 2026; its importer otherwise falls back to the bare UUID as the label. BONSAI types stay
 * undeclared, as upstream leaves them.
 */
function exportedFlowTypes(model) {
  const used = new Set(model.dataset.activities.flatMap((a) => a.flows.map((f) => f.flowTypeUri)));
  return model.flowTypes.filter((item) => used.has(item.uri) && (!item.ontologyManaged || item.className === "ElementaryFlow"));
}

export function exportGraph(model) {
  const { namespace, datasetUri } = graphUris(model);
  const { study, productSystem } = model;
  const { goal, scope, functionalUnit, systemBoundary } = study;

  const english = (value) => ({ "@value": String(value), "@language": "en" });
  const xsdString = (value) => ({ "@value": String(value), "@type": `${NS.xsd}string` });
  const measure = (unitUri, value) => ({
    "@type": `${NS.om}Measure`,
    [`${NS.om}hasUnit`]: { "@id": unitUri },
    [`${NS.om}hasNumericalValue`]: { "@value": decimalLexical(value), "@type": `${NS.xsd}decimal` }
  });

  const activityLinkUris = model.dataset.activities.map((a) => a.activityLinkUri || `${namespace}activity-link-${slug(a.id)}`);

  const graph = [
    {
      "@id": study.uri,
      "@type": `${NS.pefStudy}PEFStudy`,
      [`${NS.dcterms}title`]: english(study.title),
      [`${NS.pefStudy}hasGoal`]: { "@id": goal.uri },
      [`${NS.pefStudy}hasScope`]: { "@id": scope.uri },
      [`${NS.pefStudy}hasProductSystem`]: { "@id": productSystem.uri }
    },
    {
      "@id": goal.uri,
      "@type": `${NS.pefStudy}Goal`,
      [`${NS.pefStudy}intendedApplication`]: xsdString(goal.intendedApplication),
      ...(goal.decisionContext ? { [`${NS.pefStudy}decisionContext`]: xsdString(goal.decisionContext) } : {}),
      [`${NS.pefStudy}commissioner`]: { "@id": goal.commissionerUri },
      [`${NS.pefStudy}verifier`]: { "@id": goal.verifierUri }
    },
    { "@id": goal.commissionerUri, "@type": `${NS.foaf}Agent`, [`${NS.foaf}name`]: goal.commissionerName },
    { "@id": goal.verifierUri, "@type": `${NS.foaf}Agent`, [`${NS.foaf}name`]: goal.verifierName },
    {
      "@id": scope.uri,
      "@type": `${NS.pefStudy}Scope`,
      [`${NS.pefStudy}hasFunctionalUnit`]: { "@id": functionalUnit.uri },
      [`${NS.pefStudy}hasSystemBoundary`]: { "@id": systemBoundary.uri },
      [`${NS.pefStudy}includesImpactCategory`]: (scope.impactCategoryUris ?? []).map((uri) => ({ "@id": uri })),
      ...(scope.assumption ? { [`${NS.pefStudy}hasAssumption`]: xsdString(scope.assumption) } : {}),
      ...(scope.limitation ? { [`${NS.pefStudy}hasLimitation`]: xsdString(scope.limitation) } : {}),
      ...(scope.biodiversityRelevance ? { [`${NS.pefStudy}biodiversityRelevance`]: xsdString(scope.biodiversityRelevance) } : {})
    },
    {
      "@id": functionalUnit.uri,
      "@type": `${NS.pefStudy}FunctionalUnit`,
      [`${NS.pefStudy}whatProvided`]: xsdString(functionalUnit.whatProvided),
      [`${NS.pefStudy}howWellProvided`]: xsdString(functionalUnit.howWellProvided),
      [`${NS.pefStudy}howMuchProvided`]: measure(functionalUnit.howMuchUnitUri, functionalUnit.howMuchValue),
      [`${NS.pefStudy}howLongProvided`]: measure(functionalUnit.howLongUnitUri, functionalUnit.howLongValue),
      [`${NS.pefStudy}hasReferenceFlow`]: { "@id": functionalUnit.referenceFlowUri },
      [`${NS.pefStudy}RFtoFUConversion`]: { "@value": functionalUnit.conversionFactor, "@type": `${NS.xsd}double` },
      ...(functionalUnit.notCoveredAspect ? { [`${NS.pefStudy}notCoveredAspect`]: xsdString(functionalUnit.notCoveredAspect) } : {})
    },
    {
      "@id": systemBoundary.uri,
      "@type": `${NS.pefStudy}SystemBoundary`,
      [`${NS.pefStudy}hasBoundaryType`]: { "@id": systemBoundary.boundaryTypeUri },
      [`${NS.pefStudy}cutOffCriteria`]: xsdString(systemBoundary.cutOffCriteria),
      [`${NS.pefStudy}hasJustification`]: xsdString(systemBoundary.justification),
      ...(systemBoundary.excludesActivity ? { [`${NS.pefStudy}excludesActivity`]: xsdString(systemBoundary.excludesActivity) } : {}),
      ...(systemBoundary.exclusionJustification ? { [`${NS.pefStudy}exclusionJustification`]: xsdString(systemBoundary.exclusionJustification) } : {})
    },
    {
      "@id": datasetUri,
      "@type": `${NS.dataset}LCIDataset`,
      [`${NS.dcterms}title`]: english(model.dataset.title),
      [`${NS.dataset}hasDatasetType`]: { "@id": `${NS.dataset}${model.dataset.type}` },
      [`${NS.dataset}hasComplianceLevel`]: { "@id": `${NS.dataset}${model.dataset.complianceLevel}` },
      [`${NS.dataset}containsActivity`]: model.dataset.activities.map((a) => ({ "@id": a.uri || `${namespace}${slug(a.id)}` }))
    },
    {
      "@id": productSystem.uri,
      "@type": `${NS.productSystem}ProductSystem`,
      [`${NS.rdfs}label`]: english(productSystem.name),
      [`${NS.productSystem}hasActivityLink`]: activityLinkUris.map((uri) => ({ "@id": uri }))
    }
  ];

  // Our own FlowTypes are sourcedFrom this dataset, a connected supplier's from its own. An EF
  // flow gets none — claiming one would assert we define a term we do not own.
  exportedFlowTypes(model)
    .forEach((item) =>
      graph.push({
        "@id": item.uri,
        "@type": `${NS.flow}${item.className}`,
        ...(item.ontologyManaged ? {} : { [`${NS.flow}sourcedFrom`]: { "@id": item.sourcedFromUri || datasetUri } }),
        [`${NS.rdfs}label`]: english(item.label)
      })
    );

  model.dataset.activities.forEach((activity) => {
    const activityUri = activity.uri || `${namespace}${slug(activity.id)}`;
    const activityLinkUri = activity.activityLinkUri || `${namespace}activity-link-${slug(activity.id)}`;
    const determining = activity.flows.find((flow) => flow.determining);

    graph.push({
      "@id": activityLinkUri,
      "@type": `${NS.productSystem}ActivityLink`,
      [`${NS.productSystem}forActivity`]: { "@id": activityUri },
      ...(activity.lifeCycleStageUri ? { [`${NS.productSystem}hasLifeCycleStage`]: { "@id": activity.lifeCycleStageUri } } : {})
    });

    graph.push({
      "@id": activityUri,
      "@type": `${NS.activity}Activity`,
      [`${NS.rdfs}label`]: english(activity.name),
      [`${NS.activity}isCompanySpecific`]: activity.companySpecific,
      [`${NS.activity}hasGeography`]: { "@id": activity.geographyUri },
      ...(activity.sourceDppUri ? { [`${DPP_NS}sourceDPP`]: { "@id": activity.sourceDppUri } } : {}),
      ...(determining ? { [`${NS.activity}hasDeterminingFlow`]: { "@id": determining.uri || `${namespace}${slug(determining.id)}` } } : {})
    });

    activity.flows.forEach((flow) => {
      const sourceUri = inventorySourceUri(flow);
      graph.push({
        "@id": flowUri(model, flow),
        "@type": `${NS.flow}Flow`,
        [`${NS.flow}hasFlowType`]: { "@id": flow.flowTypeUri },
        // The publication ontology types contextualLabel as xsd:string, not a language string.
        [`${NS.flow}contextualLabel`]: xsdString(flow.label),
        [flow.direction === "output" ? `${NS.activity}outputOf` : `${NS.activity}inputOf`]: { "@id": activityUri },
        ...(sourceUri ? { [`${NS.dcterms}source`]: { "@id": sourceUri } } : {}),
        ...(flow.connectedDppUri ? { [`${DPP_NS}connectedDPP`]: { "@id": flow.connectedDppUri } } : {}),
        [`${NS.flow}hasMeasure`]: measure(flow.unitUri, flow.amount)
      });
    });
  });

  return [...graph, ...connectedDppGraph(model)];
}

/**
 * One ConnectedDPP node per supplier passport, as upstream writes them — its importer refuses a
 * file whose sourceDPP/connectedDPP references have no matching node.
 */
function connectedDppGraph(model) {
  return (model.connectedDpps ?? []).map((source) => ({
    "@id": `${source.uri}${source.uri.includes("#") ? "-" : "#"}connection-provenance`,
    "@type": `${DPP_NS}ConnectedDPP`,
    [`${NS.dcterms}title`]: source.title,
    [`${DPP_NS}originalDataset`]: { "@id": source.uri },
    [`${DPP_NS}fileName`]: source.fileName || "",
    ...(source.referenceFlowUri ? { [`${DPP_NS}referenceOutput`]: { "@id": source.referenceFlowUri } } : {}),
    [`${DPP_NS}studyContext`]: JSON.stringify(source.study ?? null)
  }));
}

/** Pass { report, climateMeta } to include the direct elementary contributions. */
export function toJson(model, { report = null, climateMeta = null } = {}) {
  const graph = [...exportGraph(model), ...elementaryResultGraph(model, report, climateMeta)];
  return JSON.stringify({ "@context": { "@vocab": NS.flow, dcterms: NS.dcterms }, "@graph": graph }, null, 2);
}

// ─── Turtle ──────────────────────────────────────────────────────────────────

export function toTtl(model, { report = null, climateMeta = null } = {}) {
  const { namespace, datasetUri } = graphUris(model);
  const { study, productSystem } = model;
  const { goal, scope, functionalUnit, systemBoundary } = study;

  const lines = [
    `@prefix : <${namespace}> .`,
    `@prefix dataset: <${NS.dataset}> .`,
    `@prefix act: <${NS.activity}> .`,
    `@prefix flow: <${NS.flow}> .`,
    `@prefix prs: <${NS.productSystem}> .`,
    `@prefix ps: <${NS.pefStudy}> .`,
    `@prefix om: <${NS.om}> .`,
    `@prefix dcterms: <${NS.dcterms}> .`,
    `@prefix foaf: <${NS.foaf}> .`,
    `@prefix rdfs: <${NS.rdfs}> .`,
    `@prefix xsd: <${NS.xsd}> .`,
    ""
  ];

  lines.push(
    `${iri(study.uri)} a ps:PEFStudy ;`,
    `  dcterms:title "${escapeTtl(study.title)}"@en ;`,
    `  ps:hasGoal ${iri(goal.uri)} ;`,
    `  ps:hasScope ${iri(scope.uri)} ;`,
    `  ps:hasProductSystem ${iri(productSystem.uri)} .`,
    ""
  );

  lines.push(`${iri(goal.uri)} a ps:Goal ;`, `  ps:intendedApplication "${escapeTtl(goal.intendedApplication)}"^^xsd:string ;`);
  if (goal.decisionContext) lines.push(`  ps:decisionContext "${escapeTtl(goal.decisionContext)}"^^xsd:string ;`);
  lines.push(`  ps:commissioner ${iri(goal.commissionerUri)} ;`, `  ps:verifier ${iri(goal.verifierUri)} .`, "");

  lines.push(
    `${iri(goal.commissionerUri)} a foaf:Agent ; foaf:name "${escapeTtl(goal.commissionerName)}" .`,
    `${iri(goal.verifierUri)} a foaf:Agent ; foaf:name "${escapeTtl(goal.verifierName)}" .`,
    ""
  );

  const scopeProperties = [
    ["ps:hasFunctionalUnit", iri(functionalUnit.uri)],
    ["ps:hasSystemBoundary", iri(systemBoundary.uri)],
    ...((scope.impactCategoryUris ?? []).length ? [["ps:includesImpactCategory", scope.impactCategoryUris.map(iri).join(", ")]] : []),
    ...[
      ["hasAssumption", scope.assumption],
      ["hasLimitation", scope.limitation],
      ["biodiversityRelevance", scope.biodiversityRelevance]
    ]
      .filter(([, value]) => value)
      .map(([property, value]) => [`ps:${property}`, `"${escapeTtl(value)}"^^xsd:string`])
  ];
  lines.push(`${iri(scope.uri)} a ps:Scope ;`);
  scopeProperties.forEach(([property, value], i) => lines.push(`  ${property} ${value}${i === scopeProperties.length - 1 ? " ." : " ;"}`));
  lines.push("");

  lines.push(
    `${iri(functionalUnit.uri)} a ps:FunctionalUnit ;`,
    `  ps:whatProvided "${escapeTtl(functionalUnit.whatProvided)}"^^xsd:string ;`,
    `  ps:howWellProvided "${escapeTtl(functionalUnit.howWellProvided)}"^^xsd:string ;`,
    `  ps:howMuchProvided [ a om:Measure ; om:hasUnit ${iri(functionalUnit.howMuchUnitUri)} ; om:hasNumericalValue "${escapeTtl(decimalLexical(functionalUnit.howMuchValue))}"^^xsd:decimal ] ;`,
    `  ps:howLongProvided [ a om:Measure ; om:hasUnit ${iri(functionalUnit.howLongUnitUri)} ; om:hasNumericalValue "${escapeTtl(decimalLexical(functionalUnit.howLongValue))}"^^xsd:decimal ] ;`,
    `  ps:hasReferenceFlow ${iri(functionalUnit.referenceFlowUri)} ;`,
    `  ps:RFtoFUConversion "${escapeTtl(functionalUnit.conversionFactor)}"^^xsd:double${functionalUnit.notCoveredAspect ? " ;" : " ."}`
  );
  if (functionalUnit.notCoveredAspect) lines.push(`  ps:notCoveredAspect "${escapeTtl(functionalUnit.notCoveredAspect)}"^^xsd:string .`);
  lines.push("");

  const boundaryOptional = [
    ["excludesActivity", systemBoundary.excludesActivity],
    ["exclusionJustification", systemBoundary.exclusionJustification]
  ].filter(([, value]) => value);
  lines.push(
    `${iri(systemBoundary.uri)} a ps:SystemBoundary ;`,
    `  ps:hasBoundaryType ${iri(systemBoundary.boundaryTypeUri)} ;`,
    `  ps:cutOffCriteria "${escapeTtl(systemBoundary.cutOffCriteria)}"^^xsd:string ;`,
    `  ps:hasJustification "${escapeTtl(systemBoundary.justification)}"^^xsd:string${boundaryOptional.length ? " ;" : " ."}`
  );
  boundaryOptional.forEach(([property, value], i) =>
    lines.push(`  ps:${property} "${escapeTtl(value)}"^^xsd:string${i === boundaryOptional.length - 1 ? " ." : " ;"}`)
  );
  lines.push("");

  const activityUris = model.dataset.activities.map((a) => a.uri || `${namespace}${slug(a.id)}`);
  lines.push(
    `${iri(datasetUri)} a dataset:LCIDataset ;`,
    `  dcterms:title "${escapeTtl(model.dataset.title)}"@en ;`,
    `  dataset:hasDatasetType dataset:${model.dataset.type} ;`,
    `  dataset:hasComplianceLevel dataset:${model.dataset.complianceLevel}${activityUris.length ? " ;" : " ."}`
  );
  if (activityUris.length) lines.push(`  dataset:containsActivity ${activityUris.map(iri).join(", ")} .`);
  lines.push("");

  const activityLinkUris = model.dataset.activities.map((a) => a.activityLinkUri || `${namespace}activity-link-${slug(a.id)}`);
  lines.push(
    `${iri(productSystem.uri)} a prs:ProductSystem ;`,
    `  rdfs:label "${escapeTtl(productSystem.name)}"@en${activityLinkUris.length ? " ;" : " ."}`
  );
  if (activityLinkUris.length) lines.push(`  prs:hasActivityLink ${activityLinkUris.map(iri).join(", ")} .`);
  lines.push("");

  exportedFlowTypes(model)
    .forEach((item) =>
      lines.push(
        `${iri(item.uri)} a flow:${item.className} ;`,
        ...(item.ontologyManaged ? [] : [`  flow:sourcedFrom ${iri(item.sourcedFromUri || datasetUri)} ;`]),
        `  rdfs:label "${escapeTtl(item.label)}"@en .`,
        ""
      )
    );

  model.dataset.activities.forEach((activity) => {
    const activityUri = activity.uri || `${namespace}${slug(activity.id)}`;
    const activityLinkUri = activity.activityLinkUri || `${namespace}activity-link-${slug(activity.id)}`;
    const determining = activity.flows.find((flow) => flow.determining);

    lines.push(`${iri(activityLinkUri)} a prs:ActivityLink ;`, `  prs:forActivity ${iri(activityUri)}${activity.lifeCycleStageUri ? " ;" : " ."}`);
    if (activity.lifeCycleStageUri) lines.push(`  prs:hasLifeCycleStage ${iri(activity.lifeCycleStageUri)} .`);
    lines.push("");

    lines.push(
      `${iri(activityUri)} a act:Activity ;`,
      `  rdfs:label "${escapeTtl(activity.name)}"@en ;`,
      `  act:isCompanySpecific "${activity.companySpecific}"^^xsd:boolean ;`,
      `  act:hasGeography ${iri(activity.geographyUri)}${determining ? " ;" : " ."}`
    );
    if (determining) lines.push(`  act:hasDeterminingFlow ${iri(determining.uri || `${namespace}${slug(determining.id)}`)} .`);
    lines.push("");

    activity.flows.forEach((flow) => {
      const sourceUri = inventorySourceUri(flow);
      lines.push(
        `${iri(flowUri(model, flow))} a flow:Flow ;`,
        `  flow:hasFlowType ${iri(flow.flowTypeUri)} ;`,
        `  flow:contextualLabel "${escapeTtl(flow.label)}"^^xsd:string ;`,
        `  ${flow.direction === "output" ? "act:outputOf" : "act:inputOf"} ${iri(activityUri)} ;`,
        ...(sourceUri ? [`  dcterms:source ${iri(sourceUri)} ;`] : []),
        `  flow:hasMeasure [ a om:Measure ; om:hasUnit ${iri(flow.unitUri)} ; om:hasNumericalValue "${escapeTtl(decimalLexical(flow.amount))}"^^xsd:decimal ] .`,
        ""
      );
    });
  });

  // Provenance as plain triples after the inventory, as upstream writes it.
  model.dataset.activities.forEach((activity) => {
    if (activity.sourceDppUri) lines.push(`${iri(activity.uri || `${namespace}${slug(activity.id)}`)} ${iri(`${DPP_NS}sourceDPP`)} ${iri(activity.sourceDppUri)} .`);
    activity.flows.forEach((flow) => {
      if (flow.connectedDppUri) lines.push(`${iri(flowUri(model, flow))} ${iri(`${DPP_NS}connectedDPP`)} ${iri(flow.connectedDppUri)} .`);
    });
  });
  lines.push(...elementaryResultTtl(connectedDppGraph(model)));
  lines.push(...elementaryResultTtl(elementaryResultGraph(model, report, climateMeta)));
  return lines.join("\n");
}

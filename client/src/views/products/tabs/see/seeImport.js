/**
 * Turtle / JSON-LD import — just enough to connect a supplier passport.
 *
 * Port of the PEFDPP Dataset Builder's parseTtlSubset() and dppReadText() (src/app.js,
 * src/dpp-connections.js, Oct 2026), made pure and returning our model shape. Like upstream it
 * reads the publication format this calculator and upstream write, not arbitrary RDF: statements
 * are split on top-level dots and predicates are looked up per subject. A file using prefixed
 * names we don't know, collections, or multi-line literals is outside that subset.
 *
 * Only what a connection needs is read: dataset, product system, activities, flows, FlowTypes,
 * the functional unit and the scope texts shown as context. BONSAI sources come back as
 * `providerActivityUri` only — resolving them to an offering needs the catalogue, which is the
 * caller's job (/api/see/bonsai/by-activity).
 */
import { NS, DPP_NS } from "./seeExport.js";
const FLOW_CLASSES = ["ProductFlow", "WasteFlow", "ElementaryFlow"];
const MAX_BYTES = 20 * 1024 * 1024;

let counter = 0;
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;
const localName = (uri) => String(uri || "").split(/[#/]/).filter(Boolean).pop() || "";
const namespaceOf = (uri) => {
  const s = String(uri || "");
  const i = Math.max(s.lastIndexOf("#"), s.lastIndexOf("/"));
  return i >= 0 ? s.slice(0, i + 1) : s;
};

// ─── JSON-LD → Turtle ────────────────────────────────────────────────────────

const escapeTtl = (value) => String(value ?? "").replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n").replaceAll("\r", "");
const iri = (value) => `<${value}>`;

/** A JSON-LD export becomes Turtle text, so one parser serves both. Turtle passes through. */
export function readText(text) {
  if (!String(text).trimStart().startsWith("{")) return text;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON-LD file.");
  }
  if (!Array.isArray(data["@graph"]) || !data["@graph"].length) throw new Error("Use the calculator's JSON-LD export or a Turtle file.");
  const context = data["@context"] || {};
  if (typeof context !== "object" || Array.isArray(context)) throw new Error("Use a JSON-LD export with a local object context; remote contexts are not fetched.");
  const expand = (value) => {
    if (typeof value !== "string") throw new Error("Invalid JSON-LD identifier.");
    if (/^https?:|^urn:/.test(value)) return value;
    const colon = value.indexOf(":");
    if (colon > 0 && typeof context[value.slice(0, colon)] === "string") return context[value.slice(0, colon)] + value.slice(colon + 1);
    if (!value.includes(":") && typeof context["@vocab"] === "string") return context["@vocab"] + value;
    throw new Error("JSON-LD identifiers must expand to absolute IRIs.");
  };
  const literal = (value) => `"${escapeTtl(value)}"`;
  const term = (value) => {
    if (typeof value === "string") return literal(value);
    if (typeof value === "boolean") return `${literal(value)}^^<${NS.xsd}boolean>`;
    if (typeof value === "number") return `${literal(value)}^^<${NS.xsd}decimal>`;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Unsupported JSON-LD value.");
    if (value["@id"]) return iri(expand(value["@id"]));
    if (Object.hasOwn(value, "@value"))
      return literal(value["@value"]) + (value["@type"] ? `^^${iri(expand(value["@type"]))}` : value["@language"] ? `@${String(value["@language"]).replace(/[^a-zA-Z-]/g, "")}` : "");
    return `[ ${properties(value)} ]`;
  };
  const properties = (node) =>
    Object.entries(node)
      .filter(([key]) => key !== "@id" && key !== "@context")
      .map(([key, value]) => {
        const values = Array.isArray(value) ? value : [value];
        if (!values.length) return "";
        return `${key === "@type" ? "a" : iri(expand(key))} ${values.map((item) => (key === "@type" ? iri(expand(item)) : term(item))).join(", ")}`;
      })
      .filter(Boolean)
      .join(" ; ");
  return data["@graph"]
    .map((node) => {
      if (!node?.["@id"]) throw new Error("Each JSON-LD graph node must have an absolute identity.");
      return `${iri(expand(node["@id"]))} ${properties(node)} .`;
    })
    .join("\n");
}

// ─── Turtle subset ───────────────────────────────────────────────────────────

function parsePrefixes(text) {
  const prefixes = {};
  for (const match of text.matchAll(/@prefix\s+([\w-]*):\s*<([^>]+)>\s*\./g)) prefixes[match[1]] = match[2];
  return prefixes;
}

function expandToken(token, prefixes) {
  const clean = String(token || "").trim().replace(/[;,]$/g, "");
  if (!clean) return "";
  if (clean.startsWith("<")) return clean.replace(/^<|>$/g, "");
  const match = clean.match(/^([\w-]*):(.*)$/);
  return match && Object.hasOwn(prefixes, match[1]) ? `${prefixes[match[1]]}${match[2]}` : clean;
}

/** Splits on statement-ending dots outside strings, IRIs, comments and blank-node brackets. */
function ttlStatements(text) {
  const statements = [];
  let buffer = "";
  let quoted = false, iriOpen = false, escaped = false, comment = false, depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (comment) { if (char === "\n") { comment = false; buffer += " "; } continue; }
    if (escaped) { buffer += char; escaped = false; continue; }
    if (quoted && char === "\\") { buffer += char; escaped = true; continue; }
    if (!iriOpen && char === '"') quoted = !quoted;
    if (!quoted) {
      if (char === "<") iriOpen = true;
      else if (char === ">") iriOpen = false;
      else if (!iriOpen && char === "#") { comment = true; continue; }
      else if (!iriOpen && char === "[") depth += 1;
      else if (!iriOpen && char === "]") { depth -= 1; if (depth < 0) throw new Error("Invalid Turtle: unexpected closing bracket."); }
    }
    buffer += char;
    if (char === "." && !quoted && !iriOpen && depth === 0 && (!text[i + 1] || /\s|#/.test(text[i + 1]))) {
      const statement = buffer.trim();
      if (!statement.startsWith("@prefix")) statements.push(statement);
      buffer = "";
    }
  }
  if (quoted || iriOpen || depth || buffer.trim()) throw new Error("Invalid or incomplete Turtle. Check closing quotes, brackets and statement dots.");
  return statements;
}

/** Splits a subject's body into `predicate objects` parts at top-level semicolons. */
function bodyParts(body) {
  let quoted = false, iriOpen = false, escaped = false, depth = 0, start = 0;
  const parts = [];
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (escaped) { escaped = false; continue; }
    if (quoted && char === "\\") { escaped = true; continue; }
    if (!iriOpen && char === '"') quoted = !quoted;
    if (!quoted) {
      if (char === "<") iriOpen = true;
      else if (char === ">") iriOpen = false;
      else if (!iriOpen && char === "[") depth += 1;
      else if (!iriOpen && char === "]") depth -= 1;
      else if (!iriOpen && !depth && char === ";") { parts.push(body.slice(start, i).trim()); start = i + 1; }
    }
  }
  parts.push(body.slice(start).trim());
  return parts.filter(Boolean);
}

function literalValue(value) {
  const match = String(value || "").match(/"(?:\\.|[^"\\])*"/);
  if (!match) return "";
  try {
    return JSON.parse(match[0]);
  } catch {
    throw new Error("Unsupported or invalid Turtle string escape.");
  }
}

const tokenList = (value) => String(value || "").split(",").map((item) => item.trim().replace(/[.;]$/g, "")).filter(Boolean);

/**
 * Every subject's properties keyed by full predicate IRI. Upstream re-normalises prefixes on each
 * lookup; expanding once up front reads the same files and accepts any prefix spelling.
 */
function indexNodes(statements, prefixes) {
  const nodes = new Map();
  for (const statement of statements) {
    const match = statement.match(/^(\S+)\s+([\s\S]*?)\s*\.$/);
    if (!match) continue;
    const subject = expandToken(match[1], prefixes);
    const node = nodes.get(subject) ?? { subject, props: new Map() };
    for (const part of bodyParts(match[2])) {
      const predicate = part.match(/^(\S+)/)[1];
      const key = predicate === "a" ? "a" : expandToken(predicate, prefixes);
      const object = part.slice(predicate.length).trim();
      node.props.set(key, node.props.has(key) ? `${node.props.get(key)}, ${object}` : object);
    }
    nodes.set(subject, node);
  }
  return nodes;
}

function parseMeasure(raw, prefixes) {
  const inner = String(raw || "").replace(/^\[|\]$/g, "");
  const parts = new Map(bodyParts(inner).map((part) => {
    const predicate = part.match(/^(\S+)/)[1];
    return [predicate === "a" ? "a" : expandToken(predicate, prefixes), part.slice(predicate.length).trim()];
  }));
  return {
    unitUri: expandToken(parts.get(`${NS.om}hasUnit`), prefixes),
    amount: literalValue(parts.get(`${NS.om}hasNumericalValue`)) || String(parts.get(`${NS.om}hasNumericalValue`) || "").split("^^")[0]
  };
}

const FORBIDDEN = new Set(["FlowLink", "hasFlowLink", "flowFrom", "toFlow"].map((name) => NS.productSystem + name));

/**
 * Parse a publication-format Turtle (or our JSON-LD) into our model shape, plus the list of
 * determining product outputs a connection can use. Throws with a user-facing message.
 */
export function parseDataset(text) {
  if (typeof text !== "string" || text.length > MAX_BYTES) throw new Error("Choose a file smaller than 20 MB.");
  const ttl = readText(text);
  const prefixes = parsePrefixes(ttl);
  const statements = ttlStatements(ttl);

  // Upstream rejects FlowLink outright since Oct 2026 — a file using it predates the publication
  // ontology and its supplier references cannot be trusted.
  for (const statement of statements) {
    const terms = statement.replace(/"(?:\\.|[^"\\])*"/g, " ").match(/<[^>]*>|(?:[A-Za-z][\w-]*|):[A-Za-z_][\w.-]*/g) || [];
    if (terms.some((term) => FORBIDDEN.has(expandToken(term.replace(/\.$/, ""), prefixes))))
      throw new Error("This file uses FlowLink terms outside the publication ontology. Export it again from a current calculator.");
  }

  const nodes = indexNodes(statements, prefixes);
  const get = (node, ns, local) => node?.props.get(`${ns}${local}`) ?? "";
  const ref = (node, ns, local) => expandToken(get(node, ns, local), prefixes);
  const text_ = (node, ns, local) => literalValue(get(node, ns, local));
  const isA = (node, uri) => tokenList(node.props.get("a")).some((t) => expandToken(t, prefixes) === uri);
  const ofType = (uri) => [...nodes.values()].filter((node) => isA(node, uri));

  const datasets = ofType(`${NS.dataset}LCIDataset`);
  const datasetNode = datasets[0];
  if (!datasetNode) throw new Error("No dataset:LCIDataset found in the file.");
  if (datasets.length > 1) throw new Error("The file holds more than one LCIDataset.");
  const datasetUri = datasetNode.subject;

  // FlowTypes declared in the file keep their class, label and the dataset that defines them.
  const flowTypes = new Map();
  nodes.forEach((node) => {
    const className = FLOW_CLASSES.find((name) => isA(node, `${NS.flow}${name}`));
    if (!className) return;
    flowTypes.set(node.subject, {
      id: uid("ft"), uri: node.subject, label: text_(node, NS.rdfs, "label") || localName(node.subject), className,
      ontologyManaged: node.subject.startsWith(NS.elementary) || node.subject.startsWith(NS.bonsai),
      sourcedFromUri: ref(node, NS.flow, "sourcedFrom"), preferredUnitUri: ""
    });
  });

  const linksByActivity = new Map(
    ofType(`${NS.productSystem}ActivityLink`).map((node) => [ref(node, NS.productSystem, "forActivity"), { uri: node.subject, stageUri: ref(node, NS.productSystem, "hasLifeCycleStage") }])
  );

  const flowsByActivity = new Map();
  for (const node of ofType(`${NS.flow}Flow`)) {
    const owner = ref(node, NS.activity, "inputOf") || ref(node, NS.activity, "outputOf");
    if (!owner) throw new Error(`Flow ${node.subject} belongs to no activity.`);
    if (!flowsByActivity.has(owner)) flowsByActivity.set(owner, []);
    flowsByActivity.get(owner).push(node);
  }

  const activityNodes = ofType(`${NS.activity}Activity`);
  const known = new Set(activityNodes.map((node) => node.subject));
  for (const owner of flowsByActivity.keys()) if (!known.has(owner)) throw new Error(`Flows refer to an undefined activity: ${owner}.`);

  const activities = activityNodes.map((node) => {
    const determiningUri = ref(node, NS.activity, "hasDeterminingFlow");
    const link = linksByActivity.get(node.subject);
    return {
      id: uid("act"),
      uri: node.subject,
      name: text_(node, NS.rdfs, "label") || localName(node.subject),
      activityLinkUri: link?.uri || `${namespaceOf(datasetUri)}activity-link-${localName(node.subject)}`,
      lifeCycleStageUri: link?.stageUri || "",
      geographyUri: ref(node, NS.activity, "hasGeography"),
      companySpecific: get(node, NS.activity, "isCompanySpecific").includes("true"),
      sourceDppUri: ref(node, DPP_NS, "sourceDPP"),
      flows: (flowsByActivity.get(node.subject) || []).map((flowNode) => {
        const flowTypeUri = ref(flowNode, NS.flow, "hasFlowType");
        const measure = parseMeasure(get(flowNode, NS.flow, "hasMeasure"), prefixes);
        // An undeclared type is classed by its namespace, as upstream does; anything else is a
        // product — the file gave no class statement to go on.
        if (flowTypeUri && !flowTypes.has(flowTypeUri)) {
          const elementary = flowTypeUri.startsWith(NS.elementary);
          flowTypes.set(flowTypeUri, {
            id: uid("ft"), uri: flowTypeUri, label: localName(flowTypeUri), className: elementary ? "ElementaryFlow" : "ProductFlow",
            ontologyManaged: elementary || flowTypeUri.startsWith(NS.bonsai), sourcedFromUri: "", preferredUnitUri: ""
          });
        }
        const source = ref(flowNode, NS.dcterms, "source");
        return {
          id: uid("flow"),
          uri: flowNode.subject,
          label: text_(flowNode, NS.flow, "contextualLabel") || flowTypes.get(flowTypeUri)?.label || localName(flowNode.subject),
          direction: get(flowNode, NS.activity, "outputOf") ? "output" : "input",
          flowTypeUri,
          amount: measure.amount || "1",
          unitUri: measure.unitUri,
          determining: Boolean(determiningUri && flowNode.subject === determiningUri),
          sourceMode: source.startsWith(NS.bonsai) ? "bonsai" : source ? "external" : "",
          providerActivityUri: source,
          linkedOutputFlowUri: "",
          connectedDppUri: ref(flowNode, DPP_NS, "connectedDPP")
        };
      })
    };
  });

  resolveSuppliers(activities, flowTypes, datasetNode, prefixes);

  // Study context — shown to the user before connecting, kept as provenance afterwards.
  const study = ofType(`${NS.pefStudy}PEFStudy`)[0];
  const scope = nodes.get(ref(study, NS.pefStudy, "hasScope")) ?? ofType(`${NS.pefStudy}Scope`)[0];
  const fu = nodes.get(ref(scope, NS.pefStudy, "hasFunctionalUnit")) ?? ofType(`${NS.pefStudy}FunctionalUnit`)[0];

  const connectedDpps = ofType(`${DPP_NS}ConnectedDPP`).map((node) => ({
    uri: ref(node, DPP_NS, "originalDataset"),
    title: text_(node, NS.dcterms, "title") || localName(ref(node, DPP_NS, "originalDataset")),
    fileName: text_(node, DPP_NS, "fileName"),
    referenceFlowUri: ref(node, DPP_NS, "referenceOutput"),
    study: (() => { try { return JSON.parse(text_(node, DPP_NS, "studyContext") || "null"); } catch { throw new Error(`Invalid studyContext in ${node.subject}.`); } })()
  }));
  for (const activity of activities) {
    if (activity.sourceDppUri && !connectedDpps.some((s) => s.uri === activity.sourceDppUri)) throw new Error("An activity refers to an undefined connected DPP.");
  }

  const productSystem = ofType(`${NS.productSystem}ProductSystem`)[0];
  return {
    dataset: { uri: datasetUri, namespace: namespaceOf(datasetUri), title: text_(datasetNode, NS.dcterms, "title") || localName(datasetUri), activities },
    productSystem: { uri: productSystem?.subject || `${namespaceOf(datasetUri)}product-system`, name: text_(productSystem, NS.rdfs, "label") || "Product system" },
    flowTypes: [...flowTypes.values()],
    study: {
      title: text_(study, NS.dcterms, "title"),
      functionalUnit: { whatProvided: text_(fu, NS.pefStudy, "whatProvided"), referenceFlowUri: ref(fu, NS.pefStudy, "hasReferenceFlow") },
      scope: { assumption: text_(scope, NS.pefStudy, "hasAssumption"), limitation: text_(scope, NS.pefStudy, "hasLimitation") }
    },
    connectedDpps
  };
}

/**
 * Port of upstream's resolvePublishedSources: an input's supplier is the output its dcterms:source
 * names, or failing that the single determining output with the same FlowType in the dataset that
 * declares the type. Two candidates is ambiguous and is an error rather than a guess.
 */
function resolveSuppliers(activities, flowTypes, datasetNode, prefixes) {
  const owners = new Map(activities.flatMap((activity) => activity.flows.map((flow) => [flow.uri, { activity, flow }])));
  const members = new Set(tokenList(datasetNode.props.get(`${NS.dataset}containsActivity`)).map((t) => expandToken(t, prefixes)));

  for (const receiver of activities) {
    for (const input of receiver.flows) {
      if (input.direction !== "input" || flowTypes.get(input.flowTypeUri)?.className !== "ProductFlow") continue;
      let supplier = owners.get(input.providerActivityUri);
      if (supplier) {
        if (supplier.activity === receiver || supplier.flow.direction !== "output") throw new Error(`The source of ${input.label} must be an output of another activity.`);
      } else if (!input.providerActivityUri) {
        const declaring = flowTypes.get(input.flowTypeUri)?.sourcedFromUri;
        const candidates = activities
          .filter((a) => a !== receiver && declaring === datasetNode.subject && members.has(a.uri))
          .flatMap((a) => a.flows.filter((f) => f.direction === "output" && f.determining && f.flowTypeUri === input.flowTypeUri).map((flow) => ({ activity: a, flow })));
        if (candidates.length > 1) throw new Error(`${input.label}: its FlowType has more than one producer in the file, so the supplier is ambiguous.`);
        supplier = candidates[0];
      }
      if (!supplier) continue;
      Object.assign(input, { sourceMode: "activity", linkedOutputFlowUri: supplier.flow.uri, sourceActivityId: supplier.activity.id, providerActivityUri: "" });
    }
  }
}

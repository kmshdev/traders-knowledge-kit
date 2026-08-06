import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const researchDir = dirname(fileURLToPath(import.meta.url));
const clusterDir = resolve(researchDir, "..");
const repoRoot = resolve(clusterDir, "..", "..");

const requiredNodeTypes = [
  "Concept",
  "Category",
  "Alias",
  "Criterion",
  "TimeframeApplicability",
  "Source",
  "WikiDocument",
  "Actor",
  "Claim",
];

const allowedEdgeTypes = [
  "DocumentsConcept",
  "CategorizedIn",
  "HasAlias",
  "HasCriterion",
  "AppliesAt",
  "CitesSource",
  "ReferencesConcept",
  "ClaimAboutConcept",
  "ClaimSupportedBySource",
  "ClaimAssertedByActor",
  "ClaimRecordedInDocument",
];

const requiredQueryNames = [
  "get_concept",
  "resolve_alias",
  "search_concepts",
  "concept_context",
  "concepts_by_category",
  "concepts_by_confidence",
  "concepts_by_year",
  "source_impact",
  "reference_neighbors",
  "ontology_quality",
];

const allowedExperimentPaths = [
  /^omnigraph\/ict-knowledge\/schema\.pg$/,
  /^omnigraph\/ict-knowledge\/cluster\.yaml$/,
  /^omnigraph\/ict-knowledge\/policy\.yaml$/,
  /^omnigraph\/ict-knowledge\/queries\//,
  /^omnigraph\/ict-knowledge\/tools\//,
  /^omnigraph\/ict-knowledge\/package\.json$/,
  /^omnigraph\/ict-knowledge\/tsconfig\.json$/,
];

const checks = [];
let score = 0;
let hardGate = true;

function award(name, points, passed, detail) {
  checks.push({ name, points, passed, detail });
  if (passed) score += points;
}

function hardCheck(name, passed, detail) {
  checks.push({ name, points: 0, passed, hardGate: true, detail });
  if (!passed) hardGate = false;
}

function normalizeAlias(value) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function sortedUnique(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, canonical(nested)]),
    );
  }
  return value;
}

function canonicalJson(value) {
  return JSON.stringify(canonical(value));
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function topMatter(text, field) {
  const pattern = new RegExp(
    `^\\*\\*${field.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}:\\*\\*\\s*(.+)$`,
    "m",
  );
  return text.match(pattern)?.[1]?.trim() ?? "";
}

function section(text, heading) {
  const pattern = new RegExp(
    `^## ${heading.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\s*\\n([\\s\\S]*?)(?=^## |\\s*$)`,
    "m",
  );
  return text.match(pattern)?.[1]?.trim() ?? "";
}

function machineJson(text, file) {
  const match = text.match(/```json\s*\n([\s\S]*?)\n```/);
  if (!match) throw new Error(`missing machine-readable JSON: ${file}`);
  return JSON.parse(match[1]);
}

function markdownFiles(root) {
  const files = [];
  for (const directory of readdirSync(root).sort()) {
    const directoryPath = join(root, directory);
    if (!statSync(directoryPath).isDirectory()) continue;
    for (const entry of readdirSync(directoryPath).sort()) {
      if (!entry.endsWith(".md") || entry === "README.md") continue;
      files.push(join(directoryPath, entry));
    }
  }
  return files;
}

function parseSourceIds() {
  const text = readFileSync(join(repoRoot, "SOURCES.md"), "utf8");
  const ids = new Set();
  for (const line of text.split("\n")) {
    if (!line.startsWith("- `")) continue;
    const matches = [...line.matchAll(/`([A-Z][A-Z0-9-]+)`/g)].map(
      (match) => match[1],
    );
    for (const id of matches) ids.add(id);
    if (
      matches.length === 2 &&
      line.includes(" through ") &&
      /^(.*-E)(\d{2})$/.test(matches[0]) &&
      /^(.*-E)(\d{2})$/.test(matches[1])
    ) {
      const start = matches[0].match(/^(.*-E)(\d{2})$/);
      const end = matches[1].match(/^(.*-E)(\d{2})$/);
      if (start[1] === end[1]) {
        for (let index = Number(start[2]); index <= Number(end[2]); index += 1) {
          ids.add(`${start[1]}${String(index).padStart(2, "0")}`);
        }
      }
    }
  }
  return [...ids].sort();
}

function expectedCorpus() {
  const concepts = [];
  const conceptFiles = markdownFiles(join(repoRoot, "concepts"));
  for (const file of conceptFiles) {
    const text = readFileSync(file, "utf8");
    const json = machineJson(text, file);
    const relativePath = relative(repoRoot, file).replaceAll("\\", "/");
    const title = text.match(/^# (.+)$/m)?.[1]?.trim() ?? "";
    const humanAliases = topMatter(text, "Aliases")
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value && !/^(none|n\/a|—|-)$/.test(value.toLowerCase()));
    const tags = topMatter(text, "Tags")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const aliases = sortedUnique([
      ...humanAliases,
      ...(Array.isArray(json.aliases) ? json.aliases : []),
    ]);
    concepts.push({
      id: json.id,
      title,
      category: json.category,
      aliases,
      confidence: json.confidence,
      yearIntroduced: String(json.year_introduced),
      yearRefined: String(json.year_refined),
      tags: sortedUnique(tags),
      definition: section(text, "Definition"),
      criteria: [...(json.criteria ?? [])].map((criterion) => ({
        id: String(criterion.id),
        expr: String(criterion.expr),
      })),
      timeframes: sortedUnique((json.timeframes ?? []).map(String)),
      related: sortedUnique((json.related ?? []).map(String)),
      sourceIds: sortedUnique((json.sources ?? []).map(String)),
      path: relativePath,
      sha256: sha256(text),
    });
  }
  concepts.sort((left, right) => left.id.localeCompare(right.id));
  return { concepts, sourceIds: parseSourceIds() };
}

function expectedSets(corpus) {
  const nodeSets = new Map();
  const edgeSets = new Map();
  const addNode = (type, key) => {
    if (!nodeSets.has(type)) nodeSets.set(type, new Set());
    nodeSets.get(type).add(key);
  };
  const addEdge = (type, from, to) => {
    if (!edgeSets.has(type)) edgeSets.set(type, new Set());
    edgeSets.get(type).add(`${from}|${to}`);
  };

  for (const concept of corpus.concepts) {
    addNode("Concept", concept.id);
    addNode("Category", concept.category);
    addNode("WikiDocument", concept.path);
    addEdge("DocumentsConcept", concept.path, concept.id);
    addEdge("CategorizedIn", concept.id, concept.category);
    for (const alias of concept.aliases) {
      const key = `${concept.id}::${normalizeAlias(alias)}`;
      addNode("Alias", key);
      addEdge("HasAlias", concept.id, key);
    }
    for (const criterion of concept.criteria) {
      const key = `${concept.id}::${criterion.id}`;
      addNode("Criterion", key);
      addEdge("HasCriterion", concept.id, key);
    }
    for (const timeframe of concept.timeframes) {
      addNode("TimeframeApplicability", timeframe);
      addEdge("AppliesAt", concept.id, timeframe);
    }
    for (const sourceId of concept.sourceIds) {
      addEdge("CitesSource", concept.id, sourceId);
    }
    for (const related of concept.related) {
      addEdge("ReferencesConcept", concept.id, related);
    }
  }
  for (const sourceId of corpus.sourceIds) addNode("Source", sourceId);
  return { nodeSets, edgeSets };
}

function actualSets(projection) {
  const nodeSets = new Map();
  const edgeSets = new Map();
  for (const node of projection.nodes ?? []) {
    if (!nodeSets.has(node.type)) nodeSets.set(node.type, new Set());
    nodeSets.get(node.type).add(String(node.key));
  }
  for (const edge of projection.edges ?? []) {
    if (!edgeSets.has(edge.type)) edgeSets.set(edge.type, new Set());
    edgeSets.get(edge.type).add(`${String(edge.from)}|${String(edge.to)}`);
  }
  return { nodeSets, edgeSets };
}

function setEqual(left = new Set(), right = new Set()) {
  if (left.size !== right.size) return false;
  for (const value of left) if (!right.has(value)) return false;
  return true;
}

function nodeIndex(projection, type) {
  return new Map(
    (projection.nodes ?? [])
      .filter((node) => node.type === type)
      .map((node) => [String(node.key), node]),
  );
}

function run(command, args) {
  try {
    return {
      ok: true,
      output: execFileSync(command, args, {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 300_000,
      }),
    };
  } catch (error) {
    return {
      ok: false,
      output: [
        error.stdout?.toString() ?? "",
        error.stderr?.toString() ?? "",
        error.message ?? String(error),
      ].join("\n"),
    };
  }
}

function queryFiles() {
  const root = join(clusterDir, "queries");
  if (!existsSync(root)) return [];
  const files = [];
  const visit = (directory) => {
    for (const entry of readdirSync(directory).sort()) {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) visit(path);
      else if (entry.endsWith(".gq")) files.push(path);
    }
  };
  visit(root);
  return files;
}

const changed = run("git", [
  "diff-tree",
  "--no-commit-id",
  "--name-only",
  "-r",
  "HEAD",
]);
const changedPaths = changed.output.trim().split("\n").filter(Boolean);
const scopeSafe =
  changed.ok &&
  changedPaths.every((path) =>
    allowedExperimentPaths.some((pattern) => pattern.test(path)),
  );
hardCheck(
  "experiment_scope",
  scopeSafe,
  scopeSafe
    ? `last commit stayed in scope (${changedPaths.length} files)`
    : `out-of-scope paths in last commit: ${changedPaths.filter((path) => !allowedExperimentPaths.some((pattern) => pattern.test(path))).join(", ")}`,
);

let corpus;
try {
  corpus = expectedCorpus();
  hardCheck(
    "authoritative_corpus_readable",
    corpus.concepts.length > 0,
    `${corpus.concepts.length} concept files parsed`,
  );
} catch (error) {
  hardCheck("authoritative_corpus_readable", false, error.message);
  corpus = { concepts: [], sourceIds: [] };
}

let projection;
let deterministic = false;
const projectionPath = join(clusterDir, "tools", "projection.mjs");
if (existsSync(projectionPath)) {
  try {
    const moduleUrl = `${pathToFileURL(projectionPath).href}?metric=${Date.now()}`;
    const module = await import(moduleUrl);
    if (typeof module.buildProjection === "function") {
      const first = await module.buildProjection(repoRoot);
      const second = await module.buildProjection(repoRoot);
      projection = first;
      deterministic = canonicalJson(first) === canonicalJson(second);
    }
  } catch (error) {
    checks.push({
      name: "projection_load",
      points: 0,
      passed: false,
      detail: error.stack ?? error.message,
    });
  }
}

const interfaceValid =
  projection?.framework === "TRACE" &&
  Array.isArray(projection?.nodes) &&
  Array.isArray(projection?.edges);
award(
  "projection_interface",
  50,
  interfaceValid,
  interfaceValid ? "TRACE nodes/edges contract returned" : "missing TRACE projection",
);

if (interfaceValid) {
  const expected = expectedSets(corpus);
  const actual = actualSets(projection);
  const conceptsExpected = expected.nodeSets.get("Concept");
  const conceptsActual = actual.nodeSets.get("Concept");
  const conceptIdsExact = setEqual(conceptsExpected, conceptsActual);
  award(
    "concept_identity",
    40,
    conceptIdsExact,
    `${conceptsActual?.size ?? 0}/${conceptsExpected?.size ?? 0} concept keys`,
  );

  const concepts = nodeIndex(projection, "Concept");
  let conceptMetadataExact = conceptIdsExact;
  let definitionsPresent = conceptIdsExact;
  for (const expectedConcept of corpus.concepts) {
    const actualConcept = concepts.get(expectedConcept.id)?.data;
    if (!actualConcept) {
      conceptMetadataExact = false;
      definitionsPresent = false;
      continue;
    }
    const fields = {
      id: expectedConcept.id,
      title: expectedConcept.title,
      category: expectedConcept.category,
      aliases: expectedConcept.aliases,
      confidence: expectedConcept.confidence,
      yearIntroduced: expectedConcept.yearIntroduced,
      yearRefined: expectedConcept.yearRefined,
      tags: expectedConcept.tags,
      sourceIds: expectedConcept.sourceIds,
      timeframes: expectedConcept.timeframes,
    };
    for (const [field, expectedValue] of Object.entries(fields)) {
      if (canonicalJson(actualConcept[field]) !== canonicalJson(expectedValue)) {
        conceptMetadataExact = false;
      }
    }
    if (actualConcept.definition !== expectedConcept.definition) {
      definitionsPresent = false;
    }
  }
  award(
    "concept_metadata",
    70,
    conceptMetadataExact,
    conceptMetadataExact
      ? "all governed metadata preserved"
      : "one or more governed concept fields differ",
  );
  award(
    "definitions",
    20,
    definitionsPresent,
    definitionsPresent
      ? "all definitions preserved"
      : "one or more definitions missing or changed",
  );

  const nodeChecks = [
    ["categories", "Category", 40],
    ["aliases", "Alias", 70],
    ["criteria", "Criterion", 70],
    ["timeframes", "TimeframeApplicability", 40],
    ["sources", "Source", 50],
    ["documents", "WikiDocument", 50],
  ];
  for (const [name, type, points] of nodeChecks) {
    const passed = setEqual(
      expected.nodeSets.get(type),
      actual.nodeSets.get(type),
    );
    award(
      name,
      points,
      passed,
      `${actual.nodeSets.get(type)?.size ?? 0}/${expected.nodeSets.get(type)?.size ?? 0} ${type} keys`,
    );
  }

  const documentNodes = nodeIndex(projection, "WikiDocument");
  const hashesExact = corpus.concepts.every(
    (concept) =>
      documentNodes.get(concept.path)?.data?.sha256 === concept.sha256,
  );
  hardCheck(
    "document_hash_integrity",
    hashesExact,
    hashesExact
      ? "all source document hashes match"
      : "source document path/hash mismatch",
  );

  const edgeChecks = [
    ["documents_concept_edges", "DocumentsConcept", 20],
    ["category_edges", "CategorizedIn", 20],
    ["alias_edges", "HasAlias", 30],
    ["criterion_edges", "HasCriterion", 30],
    ["timeframe_edges", "AppliesAt", 20],
    ["citation_edges", "CitesSource", 40],
    ["reference_edges", "ReferencesConcept", 50],
  ];
  for (const [name, type, points] of edgeChecks) {
    const passed = setEqual(
      expected.edgeSets.get(type),
      actual.edgeSets.get(type),
    );
    award(
      name,
      points,
      passed,
      `${actual.edgeSets.get(type)?.size ?? 0}/${expected.edgeSets.get(type)?.size ?? 0} ${type} edges`,
    );
  }

  const unexpectedEdgeTypes = sortedUnique(
    projection.edges
      .map((edge) => edge.type)
      .filter((type) => !allowedEdgeTypes.includes(type)),
  );
  hardCheck(
    "no_inferred_relation_types",
    unexpectedEdgeTypes.length === 0,
    unexpectedEdgeTypes.length === 0
      ? "no unapproved semantic edge types"
      : `unapproved edge types: ${unexpectedEdgeTypes.join(", ")}`,
  );
}

const schemaPath = join(clusterDir, "schema.pg");
const schema = existsSync(schemaPath) ? readFileSync(schemaPath, "utf8") : "";
const missingNodeDeclarations = requiredNodeTypes.filter(
  (type) => !new RegExp(`\\bnode\\s+${type}\\b`).test(schema),
);
const missingEdgeDeclarations = allowedEdgeTypes.filter(
  (type) => !new RegExp(`\\bedge\\s+${type}\\b`).test(schema),
);
award(
  "schema_declarations",
  80,
  missingNodeDeclarations.length === 0 && missingEdgeDeclarations.length === 0,
  missingNodeDeclarations.length === 0 && missingEdgeDeclarations.length === 0
    ? "all TRACE node and edge types declared"
    : `missing nodes=[${missingNodeDeclarations.join(",")}], edges=[${missingEdgeDeclarations.join(",")}]`,
);

const queries = queryFiles();
const querySource = queries
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const declaredQueryNames = new Set(
  [...querySource.matchAll(/\bquery\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)].map(
    (match) => match[1],
  ),
);
const missingQueries = requiredQueryNames.filter(
  (name) => !declaredQueryNames.has(name),
);
award(
  "stored_query_surface",
  60,
  missingQueries.length === 0,
  missingQueries.length === 0
    ? "all required stored queries declared"
    : `missing queries: ${missingQueries.join(", ")}`,
);

let allQueriesLint = queries.length > 0 && existsSync(schemaPath);
const lintFailures = [];
for (const query of queries) {
  const lint = run("omnigraph", [
    "lint",
    "--schema",
    schemaPath,
    "--query",
    query,
  ]);
  if (!lint.ok) {
    allQueriesLint = false;
    lintFailures.push(`${relative(clusterDir, query)}: ${lint.output.trim()}`);
  }
}
award(
  "query_lint",
  80,
  allQueriesLint,
  allQueriesLint
    ? `${queries.length} query files lint cleanly`
    : lintFailures.join("\n") || "no lintable query files",
);

const clusterValidation = existsSync(join(clusterDir, "cluster.yaml"))
  ? run("omnigraph", [
      "cluster",
      "validate",
      "--config",
      clusterDir,
      "--json",
    ])
  : { ok: false, output: "cluster.yaml missing" };
award(
  "cluster_validation",
  50,
  clusterValidation.ok,
  clusterValidation.ok
    ? "cluster validate passed"
    : clusterValidation.output.trim(),
);

award(
  "determinism",
  20,
  deterministic,
  deterministic
    ? "two independent projection builds were byte-equivalent"
    : "projection unavailable or non-deterministic",
);

if (!hardGate) score = 0;

const result = {
  score,
  maxScore: 1000,
  hardGate,
  framework: "TRACE",
  concepts: corpus.concepts.length,
  checks,
};

process.stdout.write(`${JSON.stringify(result)}\n`);

if (!hardGate || score !== result.maxScore) process.exitCode = 1;

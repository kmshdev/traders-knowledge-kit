import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const researchDir = dirname(fileURLToPath(import.meta.url));
const clusterDir = resolve(researchDir, "..");
const repoRoot = resolve(clusterDir, "..", "..");
const metricPath = fileURLToPath(import.meta.url);
const metricRelativePath = relative(repoRoot, metricPath).replaceAll("\\", "/");
const acceptedBaseline = "dc67cef3f0a17a7feadaa01af4ad02a8c29b6d04";
const acceptedProjectionHash =
  "8ad1aedc6c28f283b74967a7582120d6a8c8440365379d8f9fd34048fe690513";
const immutableBaselinePaths = [
  "omnigraph/ict-knowledge/schema.pg",
  "omnigraph/ict-knowledge/cluster.yaml",
  "omnigraph/ict-knowledge/policy.yaml",
  "omnigraph/ict-knowledge/queries",
  "omnigraph/ict-knowledge/research/metric.mjs",
];
const authoritativePaths = [
  "AGENTS.md",
  "TEMPLATE.md",
  "CONTRIBUTING.md",
  "INDEX.md",
  "GLOSSARY.md",
  "TIMELINE.md",
  "READING-ORDER.md",
  "SOURCES.md",
  "concepts",
];
const governedRootDocuments = [
  "AGENTS.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "GLOSSARY.md",
  "INDEX.md",
  "READING-ORDER.md",
  "README.md",
  "SOURCES.md",
  "TEMPLATE.md",
  "TIMELINE.md",
  "log.md",
];

const expectedFailureModes = [
  {
    code: "MISSING_CONCEPT_ID",
    mutate(records) {
      delete records[0].json.id;
      records[0].write();
    },
  },
  {
    code: "FILENAME_ID_MISMATCH",
    mutate(records) {
      records[0].json.id = "__filename_mismatch__";
      records[0].write();
    },
  },
  {
    code: "UNKNOWN_RELATED_CONCEPT",
    mutate(records) {
      records[0].json.related = [
        ...(records[0].json.related ?? []),
        "__unknown_related_concept__",
      ];
      records[0].write();
    },
  },
  {
    code: "UNKNOWN_SOURCE_ID",
    mutate(records) {
      records[0].json.sources = [
        ...(records[0].json.sources ?? []),
        "UNKNOWN-2099-SOURCE",
      ];
      records[0].write();
    },
  },
  {
    code: "DUPLICATE_NODE_KEY",
    mutate(records) {
      records[1].json.id = records[0].json.id;
      records[1].write();
    },
  },
  {
    code: "DUPLICATE_UNIQUE_EDGE",
    mutate(records) {
      const record =
        records.find((candidate) => candidate.json.related?.length > 0) ??
        records[0];
      const target = record.json.related?.[0] ?? records[1].json.id;
      record.json.related = [...(record.json.related ?? []), target];
      record.write();
    },
  },
  {
    code: "INVALID_CONFIDENCE",
    mutate(records) {
      records[0].json.confidence = "unverified";
      records[0].write();
    },
  },
  {
    code: "INVALID_YEAR",
    mutate(records) {
      records[0].json.year_introduced = "not-a-year";
      records[0].write();
    },
  },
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

function run(command, args, options = {}) {
  try {
    return {
      ok: true,
      output: execFileSync(command, args, {
        cwd: options.cwd ?? repoRoot,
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

function gitPathsUnchanged(paths) {
  return run("git", [
    "diff",
    "--quiet",
    acceptedBaseline,
    "--",
    ...paths,
  ]).ok;
}

function metricSourceUnchanged() {
  const introduction = run("git", [
    "log",
    "--diff-filter=A",
    "--format=%H",
    "--reverse",
    "--",
    metricRelativePath,
  ]);
  const commit = introduction.output.trim().split("\n").filter(Boolean)[0];
  if (!introduction.ok || !commit) return false;
  const original = run("git", ["show", `${commit}:${metricRelativePath}`]);
  return original.ok && original.output === readFileSync(metricPath, "utf8");
}

function conceptFiles(root) {
  const files = [];
  const conceptsRoot = join(root, "concepts");
  for (const directory of readdirSync(conceptsRoot).sort()) {
    const directoryPath = join(conceptsRoot, directory);
    if (!statSync(directoryPath).isDirectory()) continue;
    for (const entry of readdirSync(directoryPath).sort()) {
      if (!entry.endsWith(".md") || entry === "README.md") continue;
      files.push(join(directoryPath, entry));
    }
  }
  return files;
}

function fixtureRecords(root) {
  return conceptFiles(root).map((file) => {
    const text = readFileSync(file, "utf8");
    const match = text.match(/```json\s*\n([\s\S]*?)\n```/);
    if (!match) throw new Error(`fixture lacks machine JSON: ${file}`);
    const json = JSON.parse(match[1]);
    return {
      file,
      json,
      write() {
        const next = text.replace(
          match[0],
          `\`\`\`json\n${JSON.stringify(json, null, 2)}\n\`\`\``,
        );
        writeFileSync(file, next);
      },
    };
  });
}

function createFixture() {
  const root = mkdtempSync(join(tmpdir(), "ict-seed-metric-"));
  cpSync(join(repoRoot, "concepts"), join(root, "concepts"), {
    recursive: true,
  });
  for (const document of governedRootDocuments) {
    cpSync(join(repoRoot, document), join(root, document));
  }
  return root;
}

function countTypes(items) {
  const counts = {};
  for (const item of items) counts[item.type] = (counts[item.type] ?? 0) + 1;
  return Object.fromEntries(
    Object.entries(counts).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
}

function expectedAliasCollisions(projection) {
  const groups = new Map();
  for (const node of projection.nodes.filter((item) => item.type === "Alias")) {
    const normalized = node.data.normalized;
    if (!groups.has(normalized)) {
      groups.set(normalized, {
        normalized,
        conceptIds: new Set(),
        labels: new Set(),
      });
    }
    groups.get(normalized).conceptIds.add(node.data.conceptId);
    groups.get(normalized).labels.add(node.data.label);
  }
  return [...groups.values()]
    .filter((group) => group.conceptIds.size > 1)
    .map((group) => ({
      normalized: group.normalized,
      conceptIds: [...group.conceptIds].sort(),
      labels: [...group.labels].sort(),
    }))
    .sort((left, right) => left.normalized.localeCompare(right.normalized));
}

function expectedConfidenceCounts(projection) {
  const counts = {};
  for (const node of projection.nodes.filter((item) => item.type === "Concept")) {
    const confidence = node.data.confidence;
    counts[confidence] = (counts[confidence] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
}

function expectedSourceCoverage(projection) {
  const sourceIds = new Set(
    projection.nodes
      .filter((item) => item.type === "Source")
      .map((item) => item.key),
  );
  const citedSourceIds = new Set(
    projection.edges
      .filter((item) => item.type === "CitesSource")
      .map((item) => item.to),
  );
  const conceptIds = projection.nodes
    .filter((item) => item.type === "Concept")
    .map((item) => item.key);
  const conceptsWithSources = new Set(
    projection.edges
      .filter((item) => item.type === "CitesSource")
      .map((item) => item.from),
  );
  return {
    registeredSources: sourceIds.size,
    citedSources: citedSourceIds.size,
    uncitedSources: [...sourceIds].filter((id) => !citedSourceIds.has(id)).length,
    conceptsWithSources: conceptsWithSources.size,
    conceptsWithoutSources: conceptIds.filter(
      (id) => !conceptsWithSources.has(id),
    ).length,
  };
}

function expectedSamples(projection) {
  const concepts = projection.nodes
    .filter((item) => item.type === "Concept")
    .sort((left, right) => left.key.localeCompare(right.key));
  const samples = {};
  for (const confidence of ["high", "community-attributed", "demo-stage"]) {
    samples[confidence] =
      concepts.find((item) => item.data.confidence === confidence)?.key ?? null;
  }
  return samples;
}

function parseLastJson(output) {
  const lines = output.trim().split("\n").reverse();
  for (const line of lines) {
    try {
      return JSON.parse(line);
    } catch {
      // Continue until the last JSON record is found.
    }
  }
  return null;
}

hardCheck(
  "fixed_metric_unchanged",
  metricSourceUnchanged(),
  "seed metric matches its introduction commit",
);
hardCheck(
  "authoritative_wiki_unchanged",
  gitPathsUnchanged(authoritativePaths),
  "canonical wiki paths match the accepted TRACE baseline",
);
hardCheck(
  "retained_trace_contract_unchanged",
  gitPathsUnchanged(immutableBaselinePaths),
  "schema, queries, cluster, policy, and prior metric match the baseline",
);
hardCheck(
  "no_seed_jsonl",
  !existsSync(join(clusterDir, "seed.jsonl")),
  "seed.jsonl remains outside the assessment loop",
);

let projectionModule;
let projection;
try {
  projectionModule = await import(
    `${pathToFileURL(join(clusterDir, "tools", "projection.mjs")).href}?metric=${Date.now()}`
  );
  projection = await projectionModule.buildProjection(repoRoot);
} catch (error) {
  checks.push({
    name: "projection_load",
    points: 0,
    passed: false,
    detail: error.stack ?? error.message,
  });
}

hardCheck(
  "retained_projection_exact",
  projection && sha256(JSON.stringify(projection)) === acceptedProjectionHash,
  projection
    ? `projection hash ${sha256(JSON.stringify(projection))}`
    : "projection unavailable",
);

const hasValidationApi =
  typeof projectionModule?.validateCorpus === "function";
award(
  "validation_api",
  30,
  hasValidationApi,
  hasValidationApi ? "validateCorpus exported" : "validateCorpus missing",
);

let canonicalValidation;
let canonicalValidationSecond;
if (hasValidationApi) {
  try {
    canonicalValidation = await projectionModule.validateCorpus(repoRoot);
    canonicalValidationSecond =
      await projectionModule.validateCorpus(repoRoot);
  } catch (error) {
    checks.push({
      name: "canonical_validation_error",
      points: 0,
      passed: false,
      detail: error.stack ?? error.message,
    });
  }
}

award(
  "canonical_validation",
  30,
  canonicalValidation?.ok === true &&
    Array.isArray(canonicalValidation?.issues) &&
    canonicalValidation.issues.length === 0,
  canonicalValidation
    ? `${canonicalValidation.issues?.length ?? "unknown"} issues`
    : "validation unavailable",
);
award(
  "validation_determinism",
  20,
  canonicalValidation &&
    canonicalJson(canonicalValidation) ===
      canonicalJson(canonicalValidationSecond),
  "two validation passes are equivalent",
);
award(
  "validation_corpus_shape",
  40,
  Array.isArray(canonicalValidation?.corpus?.concepts) &&
    canonicalValidation.corpus.concepts.length === 226 &&
    Array.isArray(canonicalValidation?.corpus?.sourceIds) &&
    canonicalValidation.corpus.sourceIds.length === 53,
  canonicalValidation?.corpus
    ? `${canonicalValidation.corpus.concepts?.length ?? 0} concepts, ${canonicalValidation.corpus.sourceIds?.length ?? 0} sources`
    : "validated corpus unavailable",
);

if (hasValidationApi) {
  for (const failureMode of expectedFailureModes) {
    const fixtureRoot = createFixture();
    let validation;
    let projectionRejected = false;
    try {
      const records = fixtureRecords(fixtureRoot);
      failureMode.mutate(records);
      validation = await projectionModule.validateCorpus(fixtureRoot);
      try {
        await projectionModule.buildProjection(fixtureRoot);
      } catch {
        projectionRejected = true;
      }
    } catch (error) {
      checks.push({
        name: `${failureMode.code.toLowerCase()}_fixture_error`,
        points: 0,
        passed: false,
        detail: error.stack ?? error.message,
      });
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true });
    }

    const issue = validation?.issues?.find(
      (candidate) => candidate.code === failureMode.code,
    );
    award(
      `${failureMode.code.toLowerCase()}_detected`,
      20,
      validation?.ok === false && Boolean(issue),
      issue?.message ?? `${failureMode.code} not detected`,
    );
    award(
      `${failureMode.code.toLowerCase()}_diagnostic`,
      10,
      Boolean(
        issue &&
          typeof issue.path === "string" &&
          issue.path.length > 0 &&
          typeof issue.message === "string" &&
          issue.message.length > 0,
      ),
      issue ? `path=${issue.path}` : "structured issue unavailable",
    );
    award(
      `${failureMode.code.toLowerCase()}_projection_rejected`,
      10,
      projectionRejected,
      projectionRejected
        ? "buildProjection rejected the invalid fixture"
        : "buildProjection accepted the invalid fixture",
    );
  }
} else {
  for (const failureMode of expectedFailureModes) {
    award(
      `${failureMode.code.toLowerCase()}_detected`,
      20,
      false,
      "validation API unavailable",
    );
    award(
      `${failureMode.code.toLowerCase()}_diagnostic`,
      10,
      false,
      "validation API unavailable",
    );
    award(
      `${failureMode.code.toLowerCase()}_projection_rejected`,
      10,
      false,
      "validation API unavailable",
    );
  }
}

let reviewModule;
let review;
let reviewSecond;
const reviewPath = join(clusterDir, "tools", "seed-review.mjs");
if (existsSync(reviewPath)) {
  try {
    reviewModule = await import(
      `${pathToFileURL(reviewPath).href}?metric=${Date.now()}`
    );
    if (typeof reviewModule.buildSeedReview === "function") {
      review = await reviewModule.buildSeedReview(repoRoot);
      reviewSecond = await reviewModule.buildSeedReview(repoRoot);
    }
  } catch (error) {
    checks.push({
      name: "review_module_error",
      points: 0,
      passed: false,
      detail: error.stack ?? error.message,
    });
  }
}

award(
  "review_determinism",
  50,
  review && canonicalJson(review) === canonicalJson(reviewSecond),
  review ? "two review models are equivalent" : "review model unavailable",
);
award(
  "review_no_volatile_fields",
  25,
  review &&
    !Object.hasOwn(review, "generatedAt") &&
    !Object.hasOwn(review, "importedAt"),
  "review model excludes wall-clock metadata",
);
award(
  "review_authority",
  25,
  review?.framework === "TRACE" && review?.authority === "Markdown",
  review
    ? `framework=${review.framework}, authority=${review.authority}`
    : "review model unavailable",
);

if (projection) {
  const expectedNodeCounts = countTypes(projection.nodes);
  const expectedEdgeCounts = countTypes(projection.edges);
  const expectedCollisions = expectedAliasCollisions(projection);
  const expectedConfidences = expectedConfidenceCounts(projection);
  const expectedCoverage = expectedSourceCoverage(projection);
  const expectedSampleSet = expectedSamples(projection);

  award(
    "review_node_counts",
    60,
    canonicalJson(review?.counts?.nodes) === canonicalJson(expectedNodeCounts),
    review?.counts?.nodes
      ? "node counts match the retained projection"
      : "node counts unavailable",
  );
  award(
    "review_edge_counts",
    60,
    canonicalJson(review?.counts?.edges) === canonicalJson(expectedEdgeCounts),
    review?.counts?.edges
      ? "edge counts match the retained projection"
      : "edge counts unavailable",
  );
  award(
    "review_alias_collisions",
    60,
    canonicalJson(review?.aliasCollisions) ===
      canonicalJson(expectedCollisions),
    review?.aliasCollisions
      ? `${review.aliasCollisions.length}/${expectedCollisions.length} collision groups`
      : "collision inventory unavailable",
  );
  award(
    "review_confidence_counts",
    40,
    canonicalJson(review?.confidenceCounts) ===
      canonicalJson(expectedConfidences),
    review?.confidenceCounts
      ? "confidence distribution matches"
      : "confidence distribution unavailable",
  );
  award(
    "review_source_coverage",
    40,
    canonicalJson(review?.sourceCoverage) === canonicalJson(expectedCoverage),
    review?.sourceCoverage
      ? "source coverage matches"
      : "source coverage unavailable",
  );
  award(
    "review_samples",
    40,
    canonicalJson(review?.samples) === canonicalJson(expectedSampleSet),
    review?.samples ? "representative samples match" : "samples unavailable",
  );
}

let rendered;
let renderedSecond;
if (review && typeof reviewModule?.renderSeedReview === "function") {
  try {
    rendered = reviewModule.renderSeedReview(review);
    renderedSecond = reviewModule.renderSeedReview(reviewSecond);
  } catch (error) {
    checks.push({
      name: "review_render_error",
      points: 0,
      passed: false,
      detail: error.stack ?? error.message,
    });
  }
}
award(
  "review_renderer",
  20,
  typeof reviewModule?.renderSeedReview === "function",
  "renderSeedReview export",
);
award(
  "review_render_determinism",
  20,
  typeof rendered === "string" && rendered === renderedSecond,
  "two Markdown renders are equivalent",
);
award(
  "review_render_heading",
  10,
  rendered?.startsWith("# TRACE Seed Review\n") ?? false,
  "canonical review heading",
);
award(
  "review_render_inventory",
  20,
  Boolean(
    rendered?.includes("## Node inventory") &&
      rendered.includes("## Edge inventory") &&
      rendered.includes("## Alias collisions"),
  ),
  "required inventory sections",
);
award(
  "review_render_portable",
  10,
  Boolean(rendered && !rendered.includes(repoRoot)),
  "render excludes absolute repository paths",
);

let packageJson;
try {
  packageJson = JSON.parse(
    readFileSync(join(clusterDir, "package.json"), "utf8"),
  );
} catch {
  packageJson = {};
}
award(
  "seed_review_script",
  10,
  packageJson?.scripts?.["seed:review"] === "node tools/seed-review.mjs",
  packageJson?.scripts?.["seed:review"] ?? "seed:review script missing",
);

const cliRoot = mkdtempSync(join(tmpdir(), "ict-seed-cli-"));
const cliOutput = join(cliRoot, "seed.md");
const cli = existsSync(reviewPath)
  ? run(
      "npm",
      [
        "--prefix",
        clusterDir,
        "run",
        "seed:review",
        "--",
        "--repo",
        repoRoot,
        "--output",
        cliOutput,
        "--json",
      ],
      { cwd: repoRoot },
    )
  : { ok: false, output: "seed-review.mjs missing" };
const cliJson = parseLastJson(cli.output);
award(
  "seed_review_cli",
  30,
  cli.ok && cliJson?.ok === true,
  cli.ok ? "seed:review completed" : cli.output.trim(),
);
award(
  "seed_review_cli_output",
  15,
  existsSync(cliOutput) &&
    typeof rendered === "string" &&
    readFileSync(cliOutput, "utf8") === rendered,
  existsSync(cliOutput)
    ? "CLI output matches renderer"
    : "CLI output missing",
);
rmSync(cliRoot, { recursive: true, force: true });

const tests =
  typeof packageJson?.scripts?.test === "string"
    ? run("npm", ["--prefix", clusterDir, "test"], { cwd: repoRoot })
    : { ok: false, output: "test script missing" };
award(
  "seed_review_tests",
  25,
  tests.ok,
  tests.ok ? "package tests pass" : tests.output.trim(),
);

if (!hardGate) score = 0;

const result = {
  score,
  maxScore: 1000,
  hardGate,
  baseline: acceptedBaseline.slice(0, 7),
  framework: "TRACE",
  checks,
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result));
} else {
  console.log(`TRACE seed-readiness score: ${score}/1000`);
  for (const check of checks) {
    console.log(
      `${check.passed ? "PASS" : "FAIL"} ${check.name} (${check.points}) — ${check.detail}`,
    );
  }
}

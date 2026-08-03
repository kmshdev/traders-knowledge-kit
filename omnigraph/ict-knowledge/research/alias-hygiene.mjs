import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildProjection } from "../tools/projection.mjs";
import {
  buildSeedReview,
  renderSeedReview,
} from "../tools/seed-review.mjs";

const researchDir = dirname(fileURLToPath(import.meta.url));
const clusterDir = resolve(researchDir, "..");
const repoRoot = resolve(clusterDir, "..", "..");
const acceptedBaseline = "dc67cef3f0a17a7feadaa01af4ad02a8c29b6d04";
const seedAssessmentBaseline = "aec35c90e15f7cb2709d9a91b8a03c949a89b252";
const acceptedProjectionHash =
  "f18e417aa6821415b7ae323828e95f7bc66ec8a538ddbbae76e8e48277bf4451";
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
const traceContractPaths = [
  "omnigraph/ict-knowledge/schema.pg",
  "omnigraph/ict-knowledge/cluster.yaml",
  "omnigraph/ict-knowledge/policy.yaml",
  "omnigraph/ict-knowledge/queries",
  "omnigraph/ict-knowledge/research/metric.mjs",
];

const checks = [];
let score = 0;
let hardGate = true;

function check(name, points, passed, detail) {
  checks.push({ name, points, passed, detail });
  if (passed) score += points;
}

function hardCheck(name, passed, detail) {
  checks.push({ name, points: 0, passed, hardGate: true, detail });
  if (!passed) hardGate = false;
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
      ]
        .join("\n")
        .trim(),
    };
  }
}

function gitPathsUnchanged(reference, paths) {
  return run("git", ["diff", "--quiet", reference, "--", ...paths]).ok;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function total(counts) {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

hardCheck(
  "authoritative_wiki_unchanged",
  gitPathsUnchanged(acceptedBaseline, authoritativePaths),
  "canonical wiki paths match the accepted TRACE baseline",
);
hardCheck(
  "retained_trace_contract_unchanged",
  gitPathsUnchanged(acceptedBaseline, traceContractPaths),
  "schema, queries, cluster, policy, and the first metric remain fixed",
);
hardCheck(
  "historical_seed_metric_unchanged",
  gitPathsUnchanged(seedAssessmentBaseline, [
    "omnigraph/ict-knowledge/research/seed-metric.mjs",
  ]),
  "the Batch 2 seed metric remains an immutable historical gate",
);
hardCheck(
  "no_seed_jsonl",
  !existsSync(join(clusterDir, "seed.jsonl")),
  "seed.jsonl remains outside this review-only assessment",
);

let projection;
let projectionSecond;
let review;
let rendered;
try {
  projection = buildProjection(repoRoot);
  projectionSecond = buildProjection(repoRoot);
  review = buildSeedReview(repoRoot);
  rendered = renderSeedReview(review);
} catch (error) {
  hardCheck("projection_and_review_load", false, error.stack ?? error.message);
}

const projectionJson = projection ? JSON.stringify(projection) : "";
check(
  "accepted_projection_hash",
  200,
  sha256(projectionJson) === acceptedProjectionHash &&
    projectionJson === JSON.stringify(projectionSecond),
  projection
    ? `deterministic projection hash ${sha256(projectionJson)}`
    : "projection unavailable",
);
check(
  "inventory_totals",
  150,
  total(review?.counts?.nodes ?? {}) === 1824 &&
    total(review?.counts?.edges ?? {}) === 4655,
  review
    ? `${total(review.counts.nodes)} nodes, ${total(review.counts.edges)} edges`
    : "review unavailable",
);
check(
  "alias_inventory",
  100,
  review?.counts?.nodes?.Alias === 713 &&
    review?.counts?.edges?.HasAlias === 713,
  review
    ? `${review.counts.nodes.Alias} Alias nodes, ${review.counts.edges.HasAlias} HasAlias edges`
    : "review unavailable",
);

const pseudoAliasPresent = projection?.nodes?.some(
  (node) =>
    node.type === "Alias" &&
    /^(?:none|n\/a)(?:\s|$)/.test(node.data.normalized),
);
check(
  "human_alias_sentinels_absent",
  100,
  pseudoAliasPresent === false,
  pseudoAliasPresent
    ? "a none or n/a pseudo-alias remains in the projection"
    : "none and n/a Markdown sentinels are absent",
);
check(
  "collision_inventory",
  50,
  review?.aliasCollisions?.length === 14 &&
    !review.aliasCollisions.some(
      (collision) => collision.normalized === "none disambiguation page",
    ),
  review
    ? `${review.aliasCollisions.length} collision groups`
    : "review unavailable",
);
check(
  "review_matches_projection",
  100,
  review?.counts?.nodes?.Alias ===
      projection?.nodes?.filter((node) => node.type === "Alias").length &&
    review?.counts?.edges?.HasAlias ===
      projection?.edges?.filter((edge) => edge.type === "HasAlias").length,
  "review alias counts match the projection",
);

const seedPath = join(clusterDir, "seed.md");
check(
  "seed_review_current",
  100,
  existsSync(seedPath) && readFileSync(seedPath, "utf8") === rendered,
  existsSync(seedPath)
    ? "seed.md matches the current deterministic renderer"
    : "seed.md is absent",
);

const tests = run("npm", ["--prefix", clusterDir, "test"]);
check(
  "package_tests",
  100,
  tests.ok,
  tests.ok ? "package tests pass" : tests.output,
);

const clusterValidation = run("omnigraph", [
  "cluster",
  "validate",
  "--config",
  clusterDir,
  "--json",
]);
check(
  "cluster_validation",
  100,
  clusterValidation.ok,
  clusterValidation.ok ? "cluster validates without diagnostics" : clusterValidation.output,
);

if (!hardGate) score = 0;

const result = {
  score,
  maxScore: 1000,
  hardGate,
  baseline: seedAssessmentBaseline.slice(0, 7),
  framework: "TRACE",
  checks,
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result));
} else {
  console.log(`TRACE alias-hygiene score: ${score}/1000`);
  for (const item of checks) {
    console.log(
      `${item.passed ? "PASS" : "FAIL"} ${item.name} (${item.points}) — ${item.detail}`,
    );
  }
}

if (score !== 1000 || !hardGate) process.exitCode = 1;

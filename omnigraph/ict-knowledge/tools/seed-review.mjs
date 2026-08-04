import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildProjection } from "./projection.mjs";

function countTypes(items) {
  const counts = {};
  for (const item of items) {
    counts[item.type] = (counts[item.type] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
}

function aliasCollisions(projection) {
  const groups = new Map();
  for (const alias of projection.nodes.filter(
    (node) => node.type === "Alias",
  )) {
    const normalized = alias.data.normalized;
    if (!groups.has(normalized)) {
      groups.set(normalized, {
        normalized,
        conceptIds: new Set(),
        labels: new Set(),
      });
    }
    groups.get(normalized).conceptIds.add(alias.data.conceptId);
    groups.get(normalized).labels.add(alias.data.label);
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

function confidenceCounts(projection) {
  const counts = {};
  for (const concept of projection.nodes.filter(
    (node) => node.type === "Concept",
  )) {
    const confidence = concept.data.confidence;
    counts[confidence] = (counts[confidence] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
}

function sourceCoverage(projection) {
  const registeredSources = new Set(
    projection.nodes
      .filter((node) => node.type === "Source")
      .map((node) => node.key),
  );
  const citationEdges = projection.edges.filter(
    (edge) => edge.type === "CitesSource",
  );
  const citedSources = new Set(citationEdges.map((edge) => edge.to));
  const conceptsWithSources = new Set(citationEdges.map((edge) => edge.from));
  const conceptIds = projection.nodes
    .filter((node) => node.type === "Concept")
    .map((node) => node.key);

  return {
    registeredSources: registeredSources.size,
    citedSources: citedSources.size,
    uncitedSources: [...registeredSources].filter(
      (sourceId) => !citedSources.has(sourceId),
    ).length,
    conceptsWithSources: conceptsWithSources.size,
    conceptsWithoutSources: conceptIds.filter(
      (conceptId) => !conceptsWithSources.has(conceptId),
    ).length,
  };
}

function representativeSamples(projection) {
  const concepts = projection.nodes
    .filter((node) => node.type === "Concept")
    .sort((left, right) => left.key.localeCompare(right.key));
  const samples = {};
  for (const confidence of [
    "high",
    "community-attributed",
    "demo-stage",
  ]) {
    samples[confidence] =
      concepts.find((concept) => concept.data.confidence === confidence)?.key ??
      null;
  }
  return samples;
}

export function buildSeedReview(repoRoot) {
  const projection = buildProjection(repoRoot);
  return {
    framework: "TRACE",
    authority: "Markdown",
    counts: {
      nodes: countTypes(projection.nodes),
      edges: countTypes(projection.edges),
    },
    aliasCollisions: aliasCollisions(projection),
    confidenceCounts: confidenceCounts(projection),
    sourceCoverage: sourceCoverage(projection),
    samples: representativeSamples(projection),
  };
}

function escapeCell(value) {
  return String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
}

function inventoryTable(counts) {
  return [
    "| Type | Records |",
    "|---|---:|",
    ...Object.entries(counts).map(
      ([type, count]) => `| ${escapeCell(type)} | ${count} |`,
    ),
  ];
}

export function renderSeedReview(review) {
  const lines = [
    "# TRACE Seed Review",
    "",
    "> Review artifact only. Markdown remains authoritative; generating this file does not load graph data.",
    "",
    `- **Framework:** ${review.framework}`,
    `- **Authority:** ${review.authority}`,
    "",
    "## Node inventory",
    "",
    ...inventoryTable(review.counts.nodes),
    "",
    "## Edge inventory",
    "",
    ...inventoryTable(review.counts.edges),
    "",
    "## Confidence distribution",
    "",
    ...inventoryTable(review.confidenceCounts),
    "",
    "## Source coverage",
    "",
    `- Registered sources: **${review.sourceCoverage.registeredSources}**`,
    `- Cited sources: **${review.sourceCoverage.citedSources}**`,
    `- Uncited sources: **${review.sourceCoverage.uncitedSources}**`,
    `- Concepts with sources: **${review.sourceCoverage.conceptsWithSources}**`,
    `- Concepts without sources: **${review.sourceCoverage.conceptsWithoutSources}**`,
    "",
    "## Representative records",
    "",
    ...Object.entries(review.samples).map(
      ([confidence, conceptId]) =>
        `- **${escapeCell(confidence)}:** \`${escapeCell(conceptId)}\``,
    ),
    "",
    "## Alias collisions",
    "",
    "| Normalized alias | Concept IDs | Authored labels |",
    "|---|---|---|",
    ...review.aliasCollisions.map(
      (collision) =>
        `| ${escapeCell(collision.normalized)} | ${collision.conceptIds.map((id) => `\`${escapeCell(id)}\``).join(", ")} | ${collision.labels.map(escapeCell).join(", ")} |`,
    ),
  ];
  return `${lines.join("\n")}\n`;
}

function parseArguments(argv) {
  const toolsDir = dirname(fileURLToPath(import.meta.url));
  const options = {
    repoRoot: resolve(toolsDir, "..", "..", ".."),
    output: resolve(toolsDir, "..", "seed.md"),
    json: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--repo") {
      options.repoRoot = resolve(argv[++index]);
    } else if (argument === "--output") {
      options.output = resolve(argv[++index]);
    } else if (argument === "--json") {
      options.json = true;
    } else {
      throw new Error(`unknown argument: ${argument}`);
    }
  }
  return options;
}

export function runSeedReview(options) {
  const review = buildSeedReview(options.repoRoot);
  const markdown = renderSeedReview(review);
  writeFileSync(options.output, markdown, "utf8");
  return {
    ok: true,
    output: options.output,
    nodes: Object.values(review.counts.nodes).reduce(
      (total, count) => total + count,
      0,
    ),
    edges: Object.values(review.counts.edges).reduce(
      (total, count) => total + count,
      0,
    ),
  };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const options = parseArguments(process.argv.slice(2));
    const result = runSeedReview(options);
    if (options.json) {
      console.log(JSON.stringify(result));
    } else {
      console.log(
        `Wrote TRACE seed review to ${result.output} (${result.nodes} nodes, ${result.edges} edges)`,
      );
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        ok: false,
        error: error.message,
        issues: error.issues ?? [],
      }),
    );
    process.exitCode = 1;
  }
}

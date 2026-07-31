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
  };
}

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

export function buildSeedReview(repoRoot) {
  const projection = buildProjection(repoRoot);
  return {
    framework: "TRACE",
    authority: "Markdown",
    counts: {
      nodes: countTypes(projection.nodes),
      edges: countTypes(projection.edges),
    },
  };
}

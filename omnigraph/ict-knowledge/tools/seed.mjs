import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildProjection } from "./projection.mjs";

function integer(value, field, key) {
  const result = Number(value);
  if (!Number.isInteger(result)) {
    throw new Error(`${field} for ${key} must be an integer`);
  }
  return result;
}

function nodeRecord(node) {
  const { data, key, type } = node;
  switch (type) {
    case "Concept":
      return {
        type,
        data: {
          id: data.id,
          slug: data.id,
          title: data.title,
          definition: data.definition,
          confidence: data.confidence,
          yearIntroduced: integer(data.yearIntroduced, "yearIntroduced", key),
          yearRefined: integer(data.yearRefined, "yearRefined", key),
          tags: data.tags,
        },
      };
    case "Category":
      return { type, data: { id: data.id, slug: data.id } };
    case "Alias":
      return {
        type,
        data: {
          id: data.id,
          aliasKey: data.id,
          label: data.label,
          normalized: data.normalized,
        },
      };
    case "Criterion":
      return {
        type,
        data: {
          id: data.id,
          criterionKey: data.id,
          criterionId: data.criterionId,
          expression: data.expression,
        },
      };
    case "TimeframeApplicability":
      return {
        type,
        data: {
          id: data.id,
          code: data.id,
          kind: data.kind,
        },
      };
    case "Source":
      return { type, data: { id: data.id, sourceId: data.id } };
    case "WikiDocument":
      return {
        type,
        data: {
          id: data.path,
          path: data.path,
          sha256: data.sha256,
        },
      };
    default:
      throw new Error(`unsupported TRACE seed node type: ${type}`);
  }
}

function edgeRecord(edge) {
  return {
    edge: edge.type,
    from: edge.from,
    to: edge.to,
    data: edge.data,
  };
}

export function buildSeedRecords(repoRoot) {
  const projection = buildProjection(repoRoot);
  return [
    ...projection.nodes.map(nodeRecord),
    ...projection.edges.map(edgeRecord),
  ];
}

export function renderSeedJsonl(records) {
  return `${records.map((record) => JSON.stringify(record)).join("\n")}\n`;
}

function parseArguments(argv) {
  const toolsDir = dirname(fileURLToPath(import.meta.url));
  const options = {
    repoRoot: resolve(toolsDir, "..", "..", ".."),
    output: resolve(toolsDir, "..", "seed.jsonl"),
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

export function runSeed(options) {
  const records = buildSeedRecords(options.repoRoot);
  const jsonl = renderSeedJsonl(records);
  writeFileSync(options.output, jsonl, "utf8");
  const nodes = records.filter((record) => Object.hasOwn(record, "type")).length;
  const edges = records.length - nodes;
  return {
    ok: true,
    output: options.output,
    sha256: createHash("sha256").update(jsonl).digest("hex"),
    records: records.length,
    nodes,
    edges,
  };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const options = parseArguments(process.argv.slice(2));
    const result = runSeed(options);
    if (options.json) {
      console.log(JSON.stringify(result));
    } else {
      console.log(
        `Wrote TRACE seed to ${result.output} (${result.nodes} nodes, ${result.edges} edges)`,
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

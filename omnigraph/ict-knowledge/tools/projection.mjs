import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

function sortedUnique(values) {
  return [...new Set(values.filter(Boolean))].sort((left, right) =>
    left.localeCompare(right),
  );
}

function normalizeAlias(value) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function topMatter(text, field) {
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.match(new RegExp(`^\\*\\*${escaped}:\\*\\*\\s*(.+)$`, "m"))?.[1]?.trim() ?? "";
}

function section(text, heading) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.match(new RegExp(`^## ${escaped}\\s*\\n([\\s\\S]*?)(?=^## |\\s*$)`, "m"))?.[1]?.trim() ?? "";
}

function machineJson(text, file) {
  const match = text.match(/```json\s*\n([\s\S]*?)\n```/);
  if (!match) throw new Error(`missing machine-readable JSON: ${file}`);
  return JSON.parse(match[1]);
}

function conceptFiles(repoRoot) {
  const root = join(repoRoot, "concepts");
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

function sourceIds(repoRoot) {
  const text = readFileSync(join(repoRoot, "SOURCES.md"), "utf8");
  const ids = new Set();
  for (const line of text.split("\n")) {
    if (!line.startsWith("- `")) continue;
    const matches = [...line.matchAll(/`([A-Z][A-Z0-9-]+)`/g)].map(
      (match) => match[1],
    );
    for (const id of matches) ids.add(id);
    if (matches.length !== 2 || !line.includes(" through ")) continue;
    const start = matches[0].match(/^(.*-E)(\d{2})$/);
    const end = matches[1].match(/^(.*-E)(\d{2})$/);
    if (!start || !end || start[1] !== end[1]) continue;
    for (let index = Number(start[2]); index <= Number(end[2]); index += 1) {
      ids.add(`${start[1]}${String(index).padStart(2, "0")}`);
    }
  }
  return [...ids].sort();
}

function addNode(nodes, type, key, data) {
  nodes.set(`${type}|${key}`, { type, key, data });
}

function addEdge(edges, type, from, to, data = {}) {
  edges.set(`${type}|${from}|${to}`, { type, from, to, data });
}

export function buildProjection(repoRoot) {
  const nodes = new Map();
  const edges = new Map();

  for (const file of conceptFiles(repoRoot)) {
    const text = readFileSync(file, "utf8");
    const json = machineJson(text, file);
    const path = relative(repoRoot, file).replaceAll("\\", "/");
    const title = text.match(/^# (.+)$/m)?.[1]?.trim() ?? "";
    const humanAliases = topMatter(text, "Aliases")
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value && !/^(none|n\/a|—|-)$/.test(value.toLowerCase()));
    const aliases = sortedUnique([
      ...humanAliases,
      ...(Array.isArray(json.aliases) ? json.aliases : []),
    ]);
    const tags = sortedUnique(
      topMatter(text, "Tags")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    const sourceIdsForConcept = sortedUnique((json.sources ?? []).map(String));
    const timeframes = sortedUnique((json.timeframes ?? []).map(String));

    addNode(nodes, "Concept", json.id, {
      id: json.id,
      title,
      category: json.category,
      aliases,
      confidence: json.confidence,
      yearIntroduced: String(json.year_introduced),
      yearRefined: String(json.year_refined),
      tags,
      definition: section(text, "Definition"),
      sourceIds: sourceIdsForConcept,
      timeframes,
    });
    addNode(nodes, "Category", json.category, {
      id: json.category,
    });
    addNode(nodes, "WikiDocument", path, {
      path,
      sha256: sha256(text),
    });
    addEdge(edges, "DocumentsConcept", path, json.id);
    addEdge(edges, "CategorizedIn", json.id, json.category);

    for (const alias of aliases) {
      const normalized = normalizeAlias(alias);
      const key = `${json.id}::${normalized}`;
      addNode(nodes, "Alias", key, {
        id: key,
        conceptId: json.id,
        label: alias,
        normalized,
      });
      addEdge(edges, "HasAlias", json.id, key);
    }

    for (const criterion of json.criteria ?? []) {
      const key = `${json.id}::${String(criterion.id)}`;
      addNode(nodes, "Criterion", key, {
        id: key,
        conceptId: json.id,
        criterionId: String(criterion.id),
        expression: String(criterion.expr),
      });
      addEdge(edges, "HasCriterion", json.id, key);
    }

    for (const timeframe of timeframes) {
      addNode(nodes, "TimeframeApplicability", timeframe, {
        id: timeframe,
        kind: timeframe === "all" || timeframe === "unknown" ? timeframe : "specific",
      });
      addEdge(edges, "AppliesAt", json.id, timeframe);
    }

    for (const sourceId of sourceIdsForConcept) {
      addEdge(edges, "CitesSource", json.id, sourceId);
    }
    for (const related of sortedUnique((json.related ?? []).map(String))) {
      addEdge(edges, "ReferencesConcept", json.id, related);
    }
  }

  for (const sourceId of sourceIds(repoRoot)) {
    addNode(nodes, "Source", sourceId, { id: sourceId });
  }

  return {
    framework: "TRACE",
    nodes: [...nodes.values()].sort(
      (left, right) =>
        left.type.localeCompare(right.type) || left.key.localeCompare(right.key),
    ),
    edges: [...edges.values()].sort(
      (left, right) =>
        left.type.localeCompare(right.type) ||
        left.from.localeCompare(right.from) ||
        left.to.localeCompare(right.to),
    ),
  };
}

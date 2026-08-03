import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

const CONFIDENCE_LEVELS = new Set([
  "high",
  "medium",
  "community-attributed",
  "disputed",
  "demo-stage",
]);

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

function isHumanAliasSentinel(value) {
  const normalized = value.trim().toLowerCase();
  return (
    /^(?:none|n\/a)(?:\s*\([^)]*\))?$/.test(normalized) ||
    normalized === "—" ||
    normalized === "–" ||
    normalized === "-"
  );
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

function issue(code, path, message) {
  return { code, path, message };
}

function validYear(value) {
  return typeof value === "string" && /^\d{4}$/.test(value);
}

export class CorpusValidationError extends Error {
  constructor(issues) {
    super(
      `TRACE corpus validation failed with ${issues.length} issue${issues.length === 1 ? "" : "s"}`,
    );
    this.name = "CorpusValidationError";
    this.issues = issues;
  }
}

export function validateCorpus(repoRoot) {
  const issues = [];
  const concepts = [];
  const conceptIds = new Map();

  for (const file of conceptFiles(repoRoot)) {
    const path = relative(repoRoot, file).replaceAll("\\", "/");
    const text = readFileSync(file, "utf8");
    let json;
    try {
      json = machineJson(text, file);
    } catch (error) {
      issues.push(issue("INVALID_MACHINE_JSON", path, error.message));
      continue;
    }

    const filenameId = basename(file, ".md");
    if (typeof json.id !== "string" || json.id.length === 0) {
      issues.push(
        issue(
          "MISSING_CONCEPT_ID",
          path,
          "machine-readable JSON requires a non-empty id",
        ),
      );
    } else {
      if (json.id !== filenameId) {
        issues.push(
          issue(
            "FILENAME_ID_MISMATCH",
            path,
            `concept id '${json.id}' does not match filename '${filenameId}'`,
          ),
        );
      }
      if (conceptIds.has(json.id)) {
        issues.push(
          issue(
            "DUPLICATE_NODE_KEY",
            path,
            `concept id '${json.id}' is also declared by ${conceptIds.get(json.id)}`,
          ),
        );
      } else {
        conceptIds.set(json.id, path);
      }
    }

    if (!CONFIDENCE_LEVELS.has(json.confidence)) {
      issues.push(
        issue(
          "INVALID_CONFIDENCE",
          path,
          `unsupported confidence '${String(json.confidence)}'`,
        ),
      );
    }
    for (const [field, value] of [
      ["year_introduced", json.year_introduced],
      ["year_refined", json.year_refined],
    ]) {
      if (!validYear(value)) {
        issues.push(
          issue(
            "INVALID_YEAR",
            path,
            `${field} must be a four-digit string, got '${String(value)}'`,
          ),
        );
      }
    }

    const related = (json.related ?? []).map(String);
    const relatedSeen = new Set();
    for (const target of related) {
      if (relatedSeen.has(target)) {
        issues.push(
          issue(
            "DUPLICATE_UNIQUE_EDGE",
            path,
            `ReferencesConcept edge '${json.id}' -> '${target}' is duplicated`,
          ),
        );
      }
      relatedSeen.add(target);
    }

    concepts.push({ path, json });
  }

  const knownConceptIds = new Set(conceptIds.keys());
  const registeredSourceIds = sourceIds(repoRoot);
  const knownSourceIds = new Set(registeredSourceIds);
  for (const concept of concepts) {
    for (const target of (concept.json.related ?? []).map(String)) {
      if (!knownConceptIds.has(target)) {
        issues.push(
          issue(
            "UNKNOWN_RELATED_CONCEPT",
            concept.path,
            `related concept '${target}' is not declared by the corpus`,
          ),
        );
      }
    }
    for (const sourceId of (concept.json.sources ?? []).map(String)) {
      if (!knownSourceIds.has(sourceId)) {
        issues.push(
          issue(
            "UNKNOWN_SOURCE_ID",
            concept.path,
            `source '${sourceId}' is not registered in SOURCES.md`,
          ),
        );
      }
    }
  }

  issues.sort(
    (left, right) =>
      left.path.localeCompare(right.path) ||
      left.code.localeCompare(right.code) ||
      left.message.localeCompare(right.message),
  );

  return {
    ok: issues.length === 0,
    issues,
    corpus: {
      concepts,
      sourceIds: registeredSourceIds,
    },
  };
}

export function buildProjection(repoRoot) {
  const validation = validateCorpus(repoRoot);
  if (!validation.ok) throw new CorpusValidationError(validation.issues);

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
      .filter((value) => value && !isHumanAliasSentinel(value));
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

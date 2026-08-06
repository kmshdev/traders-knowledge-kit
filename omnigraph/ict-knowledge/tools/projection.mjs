import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const CONFIDENCE_LEVELS = new Set([
  "high",
  "medium",
  "community-attributed",
  "disputed",
  "demo-stage",
]);

const ROOT_DOCUMENTS = [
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

const REQUIRED_TOP_MATTER = [
  "Category",
  "Aliases",
  "ICT Confidence",
  "Year Introduced",
  "Year Refined",
  "Source IDs",
  "Tags",
];

const REQUIRED_SECTIONS = [
  "Definition",
  "Formal Criteria",
  "Formula / Math",
  "Machine-Readable",
  "Visual Pattern",
  "Timeframes",
  "Examples",
  "Common Mistakes",
  "Related Concepts",
  "Citations",
];

const REQUIRED_MACHINE_FIELDS = [
  "id",
  "category",
  "aliases",
  "criteria",
  "timeframes",
  "confidence",
  "year_introduced",
  "year_refined",
  "related",
  "sources",
];

const ROOT_DOCUMENT_KINDS = new Map([
  ["AGENTS.md", "governance"],
  ["CHANGELOG.md", "history"],
  ["CONTRIBUTING.md", "governance"],
  ["GLOSSARY.md", "glossary"],
  ["INDEX.md", "index"],
  ["READING-ORDER.md", "reading-guide"],
  ["README.md", "guide"],
  ["SOURCES.md", "source-registry"],
  ["TEMPLATE.md", "governance"],
  ["TIMELINE.md", "timeline"],
  ["log.md", "history"],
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

function conceptSearchText(title, aliases) {
  const sourceValues = [title, ...aliases];
  const normalized = sourceValues.map(normalizeAlias);
  return sortedUnique([
    ...sourceValues,
    ...normalized,
    ...normalized.map((value) => value.toUpperCase()),
  ]).join(" ");
}

function conceptEmbeddingText({ title, aliases, category, definition, criteria, tags }) {
  return [
    `Title: ${title}`,
    aliases.length > 0 ? `Aliases: ${aliases.join(", ")}` : "",
    `Category: ${category}`,
    `Definition: ${definition}`,
    criteria ? `Formal criteria: ${criteria}` : "",
    tags.length > 0 ? `Tags: ${tags.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function criterionEmbeddingText({ conceptTitle, criterionId, expression }) {
  return [
    `Concept: ${conceptTitle}`,
    `Criterion: ${criterionId}`,
    `Expression: ${expression}`,
  ].join("\n");
}

function documentEmbeddingText({ path, title, kind, sections }) {
  return [
    `Document: ${title}`,
    `Path: ${path}`,
    `Kind: ${kind}`,
    `Sections: ${sections.map((candidate) => candidate.heading).join(", ")}`,
  ].join("\n");
}

function sectionEmbeddingText({ path, title, heading, content }) {
  return [
    `Document: ${title}`,
    `Path: ${path}`,
    `Section: ${heading}`,
    content,
  ].join("\n");
}

function artifactEmbeddingText({ id, description, publisher, year }) {
  return [
    `Information artifact: ${id}`,
    publisher ? `Publisher label: ${publisher}` : "",
    year === undefined ? "" : `Year: ${year}`,
    description ? `Description: ${description}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function sourceEmbeddingText({ name, kind, description }) {
  return [
    `Publication source: ${name}`,
    `Kind: ${kind}`,
    description ? `Description: ${description}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function actorEmbeddingText({ name, kind }) {
  return [`Domain actor: ${name}`, `Kind: ${kind}`].join("\n");
}

function citationEmbeddingText({ conceptTitle, artifactId, note, locator }) {
  return [
    `Concept: ${conceptTitle}`,
    `Information artifact: ${artifactId}`,
    note ? `Citation note: ${note}` : "",
    locator ? `Exact locator: ${locator}` : "",
  ]
    .filter(Boolean)
    .join("\n");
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

function corpusSha256(wikiDocuments) {
  return sha256(
    JSON.stringify(
      wikiDocuments.map((document) => ({
        path: document.path,
        sha256: sha256(document.text),
      })),
    ),
  );
}

function stableSlug(value) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "section";
}

function topMatter(text, field) {
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.match(new RegExp(`^\\*\\*${escaped}:\\*\\*\\s*(.+)$`, "m"))?.[1]?.trim() ?? "";
}

export function parseDocumentSections(text) {
  const headings = [...text.matchAll(/^## (.+)$/gm)];
  const sections = [];
  const preambleEnd = headings[0]?.index ?? text.length;
  const preamble = text.slice(0, preambleEnd).trim();
  if (preamble) {
    sections.push({
      heading: "Preamble",
      sectionSlug: "preamble",
      ordinal: 0,
      content: preamble,
    });
  }
  for (const [index, match] of headings.entries()) {
    const heading = match[1].trim();
    const start = match.index + match[0].length;
    const end = headings[index + 1]?.index ?? text.length;
    sections.push({
      heading,
      sectionSlug: stableSlug(heading),
      ordinal: index + 1,
      content: text.slice(start, end).trim(),
    });
  }
  return sections;
}

function section(text, heading) {
  return (
    parseDocumentSections(text).find(
      (candidate) => candidate.heading === heading,
    )?.content ?? ""
  );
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

function wikiFiles(repoRoot) {
  const files = ROOT_DOCUMENTS.map((entry) => join(repoRoot, entry));
  const conceptsRoot = join(repoRoot, "concepts");
  for (const directory of readdirSync(conceptsRoot).sort()) {
    const directoryPath = join(conceptsRoot, directory);
    if (!statSync(directoryPath).isDirectory()) continue;
    for (const entry of readdirSync(directoryPath).sort()) {
      if (entry.endsWith(".md")) files.push(join(directoryPath, entry));
    }
  }
  return files.sort((left, right) =>
    relative(repoRoot, left).localeCompare(relative(repoRoot, right)),
  );
}

function documentKind(path) {
  if (path.startsWith("concepts/") && path.endsWith("/README.md")) {
    return "index";
  }
  if (path.startsWith("concepts/")) return "concept";
  return ROOT_DOCUMENT_KINDS.get(path) ?? "guide";
}

function documentTitle(text, path) {
  return text.match(/^# (.+)$/m)?.[1]?.trim() ?? basename(path, ".md");
}

function splitList(value) {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function sameStringSet(left, right) {
  return (
    JSON.stringify(sortedUnique(left.map(String))) ===
    JSON.stringify(sortedUnique(right.map(String)))
  );
}

export function parseCitations(text) {
  const citations = [];
  const body = section(text, "Citations");
  for (const line of body.split("\n")) {
    const match = line.match(/^- `([^`]+)`((?:,\s*`[^`]+`)*)\s*(.*)$/);
    if (!match) continue;
    const sourceIds = [
      match[1],
      ...[...match[2].matchAll(/`([^`]+)`/g)].map((candidate) => candidate[1]),
    ];
    const note = match[3]
      .trim()
      .replace(/^\.\s*/, "")
      .replace(/^[—-]\s+/, "")
      .trim();
    for (const sourceId of sourceIds) {
      citations.push({
        sourceId,
        note,
        ordinal: citations.length,
      });
    }
  }
  return citations;
}

function sourcePublisher(sourceId) {
  if (sourceId.startsWith("ICT-") || sourceId.startsWith("X-ICT-")) return "ICT";
  if (sourceId.startsWith("ROMEO-")) return "Romeo";
  if (sourceId.startsWith("TTRADES-")) return "TTrades";
  if (sourceId.startsWith("SMC-")) return "SMC Community";
  return sourceId.split("-")[0];
}

function publicationIdentity(sourceId) {
  if (sourceId.startsWith("X-ICT-")) {
    return {
      id: "source:ict-x",
      name: "ICT on X",
      kind: "social-account",
      description: "The ICT social account represented by X-prefixed registry items.",
      actor: { id: "actor:ict", name: "ICT", kind: "publisher" },
    };
  }
  if (sourceId.startsWith("ROMEO-")) {
    return {
      id: "source:romeo",
      name: "Romeo publications",
      kind: "publisher",
      description: "Romeo publication items registered by the ICT wiki.",
      actor: { id: "actor:romeo", name: "Romeo", kind: "explainer" },
    };
  }
  if (sourceId.startsWith("TTRADES-")) {
    return {
      id: "source:ttrades",
      name: "TTrades channel",
      kind: "channel",
      description: "TTrades video or explainer items registered by the ICT wiki.",
      actor: { id: "actor:ttrades", name: "TTrades", kind: "explainer" },
    };
  }
  if (sourceId.startsWith("SMC-")) {
    return {
      id: "source:smc-community",
      name: "SMC community publications",
      kind: "community",
      description: "Community publication items represented by the SMC registry prefix.",
      actor: {
        id: "actor:smc-community",
        name: "SMC Community",
        kind: "community",
      },
    };
  }
  return {
    id: "source:ict",
    name: "ICT publications",
    kind: "publisher",
    description: "ICT mentorship, lecture, video, and methodology publication items.",
    actor: { id: "actor:ict", name: "ICT", kind: "publisher" },
  };
}

function sourceYear(sourceId) {
  const match = sourceId.match(/(?:^|-)((?:19|20)\d{2})(?:-|$)/);
  return match ? Number(match[1]) : undefined;
}

export function sourceCatalog(repoRoot) {
  const text = readFileSync(join(repoRoot, "SOURCES.md"), "utf8");
  const sources = new Map();
  let registrySectionSlug = "preamble";
  for (const line of text.split("\n")) {
    const sectionMatch = line.match(/^## (.+)$/);
    if (sectionMatch) {
      registrySectionSlug = stableSlug(sectionMatch[1]);
      continue;
    }
    if (!line.startsWith("- `")) continue;
    const matches = [...line.matchAll(/`([A-Z][A-Z0-9-]+)`/g)].map(
      (match) => match[1],
    );
    const description = line.split(" — ").slice(1).join(" — ").trim();
    const ids = [...matches];
    if (matches.length === 2 && line.includes(" through ")) {
      const start = matches[0].match(/^(.*-E)(\d{2})$/);
      const end = matches[1].match(/^(.*-E)(\d{2})$/);
      if (start && end && start[1] === end[1]) {
        ids.length = 0;
        for (let index = Number(start[2]); index <= Number(end[2]); index += 1) {
          ids.push(`${start[1]}${String(index).padStart(2, "0")}`);
        }
      }
    }
    for (const id of ids) {
      sources.set(id, {
        id,
        description,
        publisher: sourcePublisher(id),
        year: sourceYear(id),
        registrySectionKey: `SOURCES.md#${registrySectionSlug}`,
        publication: publicationIdentity(id),
      });
    }
  }
  return [...sources.values()].sort((left, right) => left.id.localeCompare(right.id));
}

function citationLocatorCatalog(repoRoot) {
  const path = join(repoRoot, "omnigraph", "ict-knowledge", "claims", "citation-locators.json");
  if (!existsSync(path)) return new Map();
  const value = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(value)) {
    throw new Error("claims/citation-locators.json must contain a JSON array");
  }
  const result = new Map();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || typeof entry.citationKey !== "string") {
      throw new Error("each citation locator requires citationKey");
    }
    if (result.has(entry.citationKey)) {
      throw new Error(`duplicate citation locator: ${entry.citationKey}`);
    }
    if (entry.locatorStatus === "verified" && (!entry.locator || !entry.locatorKind)) {
      throw new Error(`verified citation locator is incomplete: ${entry.citationKey}`);
    }
    result.set(entry.citationKey, {
      locator: entry.locator,
      locatorKind: entry.locatorKind,
      locatorStatus: entry.locatorStatus ?? "proposed",
      quotedEvidence: entry.quotedEvidence,
    });
  }
  return result;
}

function sourceIds(repoRoot) {
  return sourceCatalog(repoRoot).map((source) => source.id);
}

function categoryName(category) {
  const acronyms = new Set(["amd", "crt", "htf", "ipda", "pd", "smt"]);
  return category
    .replace(/^\d+-/, "")
    .split("-")
    .map((part) =>
      acronyms.has(part)
        ? part.toUpperCase()
        : `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`,
    )
    .join(" ");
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

function localMarkdownTargets(file, text) {
  const targets = [];
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    let target = match[1].trim().replace(/^<|>$/g, "");
    if (
      !target ||
      target.startsWith("#") ||
      target.includes("<") ||
      target.includes(">") ||
      /^[a-z][a-z0-9+.-]*:/i.test(target)
    ) {
      continue;
    }
    target = target.split("#", 1)[0];
    if (!target.endsWith(".md")) continue;
    try {
      target = decodeURIComponent(target);
    } catch {
      // Keep the authored spelling so the missing-link diagnostic is useful.
    }
    targets.push(resolve(dirname(file), target));
  }
  return targets;
}

function duplicateValues(values) {
  const seen = new Set();
  const duplicates = new Set();
  for (const value of values.map(String)) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return [...duplicates].sort();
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

  for (const rootDocument of ROOT_DOCUMENTS) {
    if (!existsSync(join(repoRoot, rootDocument))) {
      issues.push(
        issue(
          "MISSING_ROOT_DOCUMENT",
          rootDocument,
          "document is required by the governed LLM-wiki schema",
        ),
      );
    }
  }

  const wikiDocuments = [];
  for (const file of wikiFiles(repoRoot)) {
    const path = relative(repoRoot, file).replaceAll("\\", "/");
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    const sections = parseDocumentSections(text);
    const duplicatedSectionSlugs = duplicateValues(
      sections.map((candidate) => candidate.sectionSlug),
    );
    for (const sectionSlug of duplicatedSectionSlugs) {
      issues.push(
        issue(
          "DUPLICATE_DOCUMENT_SECTION",
          path,
          `section identity '${sectionSlug}' occurs more than once`,
        ),
      );
    }
    for (const target of localMarkdownTargets(file, text)) {
      if (!existsSync(target)) {
        issues.push(
          issue(
            "BROKEN_MARKDOWN_LINK",
            path,
            `linked Markdown file does not exist: ${relative(repoRoot, target).replaceAll("\\", "/")}`,
          ),
        );
      }
    }
    wikiDocuments.push({
      path,
      title: documentTitle(text, path),
      kind: documentKind(path),
      text,
      sections,
    });
  }

  for (const file of conceptFiles(repoRoot)) {
    const path = relative(repoRoot, file).replaceAll("\\", "/");
    const text = readFileSync(file, "utf8");
    const sections = parseDocumentSections(text);
    const sectionNames = sections.map((candidate) => candidate.heading);
    for (const field of REQUIRED_TOP_MATTER) {
      if (!topMatter(text, field)) {
        issues.push(
          issue(
            "MISSING_TOP_MATTER",
            path,
            `required top-matter field '${field}' is missing or empty`,
          ),
        );
      }
    }
    for (const heading of REQUIRED_SECTIONS) {
      if (!sectionNames.includes(heading)) {
        issues.push(
          issue(
            "MISSING_REQUIRED_SECTION",
            path,
            `required section '## ${heading}' is missing`,
          ),
        );
      } else if (!section(text, heading)) {
        issues.push(
          issue(
            "EMPTY_REQUIRED_SECTION",
            path,
            `required section '## ${heading}' is empty`,
          ),
        );
      }
    }
    let json;
    try {
      json = machineJson(text, file);
    } catch (error) {
      issues.push(issue("INVALID_MACHINE_JSON", path, error.message));
      continue;
    }

    for (const field of REQUIRED_MACHINE_FIELDS) {
      if (!Object.hasOwn(json, field)) {
        issues.push(
          issue(
            "MISSING_MACHINE_FIELD",
            path,
            `machine-readable JSON requires field '${field}'`,
          ),
        );
      }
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
    if (topMatter(text, "Category") !== String(json.category ?? "")) {
      issues.push(
        issue(
          "TOP_MACHINE_CATEGORY_MISMATCH",
          path,
          "top-matter Category must equal machine-readable category",
        ),
      );
    }
    if (basename(dirname(path)) !== String(json.category ?? "")) {
      issues.push(
        issue(
          "DIRECTORY_CATEGORY_MISMATCH",
          path,
          "machine-readable category must match the concept directory",
        ),
      );
    }
    if (topMatter(text, "ICT Confidence") !== String(json.confidence ?? "")) {
      issues.push(
        issue(
          "TOP_MACHINE_CONFIDENCE_MISMATCH",
          path,
          "top-matter ICT Confidence must equal machine-readable confidence",
        ),
      );
    }
    if (
      topMatter(text, "Year Introduced") !==
      String(json.year_introduced ?? "")
    ) {
      issues.push(
        issue(
          "TOP_MACHINE_YEAR_INTRODUCED_MISMATCH",
          path,
          "top-matter Year Introduced must equal machine-readable year_introduced",
        ),
      );
    }
    if (
      topMatter(text, "Year Refined") !== String(json.year_refined ?? "")
    ) {
      issues.push(
        issue(
          "TOP_MACHINE_YEAR_REFINED_MISMATCH",
          path,
          "top-matter Year Refined must equal machine-readable year_refined",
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

    for (const field of [
      "aliases",
      "criteria",
      "timeframes",
      "related",
      "sources",
    ]) {
      if (!Array.isArray(json[field])) {
        issues.push(
          issue(
            "INVALID_MACHINE_FIELD_TYPE",
            path,
            `machine-readable '${field}' must be an array`,
          ),
        );
      }
    }

    for (const criterion of json.criteria ?? []) {
      if (
        !criterion ||
        typeof criterion !== "object" ||
        typeof criterion.id !== "string" ||
        !criterion.id ||
        typeof criterion.expr !== "string" ||
        !criterion.expr
      ) {
        issues.push(
          issue(
            "INVALID_CRITERION",
            path,
            "each machine-readable criterion requires non-empty string id and expr fields",
          ),
        );
      }
    }

    const topSources = splitList(topMatter(text, "Source IDs"));
    const machineSources = (json.sources ?? []).map(String);
    if (!sameStringSet(topSources, machineSources)) {
      issues.push(
        issue(
          "TOP_MACHINE_SOURCE_MISMATCH",
          path,
          "top-matter Source IDs must equal machine-readable sources",
        ),
      );
    }

    const citations = parseCitations(text);
    const citationSourceIds = citations.map((citation) => citation.sourceId);
    if (!sameStringSet(citationSourceIds, machineSources)) {
      issues.push(
        issue(
          "CITATION_SOURCE_MISMATCH",
          path,
          "authored Citations Source IDs must equal machine-readable sources",
        ),
      );
    }
    for (const duplicate of duplicateValues(citationSourceIds)) {
      issues.push(
        issue(
          "DUPLICATE_CITATION",
          path,
          `citation Source ID '${duplicate}' occurs more than once`,
        ),
      );
    }
    for (const citation of citations) {
      if (!citation.note) {
        issues.push(
          issue(
            "EMPTY_CITATION_NOTE",
            path,
            `citation '${citation.sourceId}' requires an authored note`,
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

    concepts.push({ path, json, citations, sections });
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
    for (const citation of concept.citations) {
      if (!knownSourceIds.has(citation.sourceId)) {
        issues.push(
          issue(
            "UNKNOWN_CITATION_SOURCE_ID",
            concept.path,
            `citation source '${citation.sourceId}' is not registered in SOURCES.md`,
          ),
        );
      }
    }
  }

  const indexText = readFileSync(join(repoRoot, "INDEX.md"), "utf8");
  const timelineText = readFileSync(join(repoRoot, "TIMELINE.md"), "utf8");
  for (const concept of concepts) {
    if (!indexText.includes(concept.path)) {
      issues.push(
        issue(
          "CONCEPT_MISSING_FROM_INDEX",
          concept.path,
          "concept path is absent from INDEX.md",
        ),
      );
    }
    if (!timelineText.includes(concept.path)) {
      issues.push(
        issue(
          "CONCEPT_MISSING_FROM_TIMELINE",
          concept.path,
          "concept path is absent from TIMELINE.md",
        ),
      );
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
      wikiDocuments,
    },
  };
}

export function buildProjection(repoRoot) {
  const validation = validateCorpus(repoRoot);
  if (!validation.ok) throw new CorpusValidationError(validation.issues);

  const nodes = new Map();
  const edges = new Map();
  const citationLocators = citationLocatorCatalog(repoRoot);
  const conceptByPath = new Map(
    validation.corpus.concepts.map((concept) => [
      concept.path,
      String(concept.json.id),
    ]),
  );

  for (const document of validation.corpus.wikiDocuments) {
    addNode(nodes, "WikiDocument", document.path, {
      path: document.path,
      title: document.title,
      kind: document.kind,
      content: document.text,
      sha256: sha256(document.text),
      embeddingText: documentEmbeddingText(document),
    });
    for (const sectionRecord of document.sections) {
      const key = `${document.path}#${sectionRecord.sectionSlug}`;
      addNode(nodes, "DocumentSection", key, {
        id: key,
        sectionKey: key,
        heading: sectionRecord.heading,
        sectionSlug: sectionRecord.sectionSlug,
        ordinal: sectionRecord.ordinal,
        content: sectionRecord.content,
        sha256: sha256(sectionRecord.content),
        embeddingText: sectionEmbeddingText({
          path: document.path,
          title: document.title,
          heading: sectionRecord.heading,
          content: sectionRecord.content,
        }),
      });
      addEdge(edges, "ContainsSection", document.path, key);
      const conceptId = conceptByPath.get(document.path);
      if (conceptId) {
        addEdge(edges, "SectionDescribesConcept", key, conceptId);
      }
    }
  }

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
    const definition = section(text, "Definition");
    const formalCriteria = section(text, "Formal Criteria");

    addNode(nodes, "Concept", json.id, {
      id: json.id,
      title,
      searchText: conceptSearchText(title, aliases),
      embeddingText: conceptEmbeddingText({
        title,
        aliases,
        category: json.category,
        definition,
        criteria: formalCriteria,
        tags,
      }),
      category: json.category,
      aliases,
      confidence: json.confidence,
      yearIntroduced: String(json.year_introduced),
      yearRefined: String(json.year_refined),
      tags,
      definition,
      sourceIds: sourceIdsForConcept,
      timeframes,
    });
    addNode(nodes, "Category", json.category, {
      id: json.category,
      name: categoryName(json.category),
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
        embeddingText: criterionEmbeddingText({
          conceptTitle: title,
          criterionId: String(criterion.id),
          expression: String(criterion.expr),
        }),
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
      addEdge(edges, "CitesArtifact", json.id, sourceId);
    }
    for (const related of sortedUnique((json.related ?? []).map(String))) {
      addEdge(edges, "ReferencesConcept", json.id, related);
    }

    const citationsSectionKey = `${path}#citations`;
    for (const citation of parseCitations(text)) {
      const key = `${json.id}::${citation.sourceId}`;
      const locator = citationLocators.get(key) ?? {
        locatorStatus: "missing",
      };
      addNode(nodes, "Citation", key, {
        id: key,
        citationKey: key,
        ordinal: citation.ordinal,
        note: citation.note,
        ...locator,
        embeddingText: citationEmbeddingText({
          conceptTitle: title,
          artifactId: citation.sourceId,
          note: citation.note,
          locator: locator.locator,
        }),
      });
      addEdge(edges, "CitationForConcept", key, json.id);
      addEdge(edges, "CitationLocatesArtifact", key, citation.sourceId);
      addEdge(edges, "CitationRecordedInSection", key, citationsSectionKey);
    }
  }

  for (const artifact of sourceCatalog(repoRoot)) {
    addNode(nodes, "InformationArtifact", artifact.id, {
      ...artifact,
      embeddingText: artifactEmbeddingText(artifact),
    });
    addNode(nodes, "Source", artifact.publication.id, {
      ...artifact.publication,
      embeddingText: sourceEmbeddingText(artifact.publication),
    });
    addNode(nodes, "Actor", artifact.publication.actor.id, {
      ...artifact.publication.actor,
      embeddingText: actorEmbeddingText(artifact.publication.actor),
    });
    addEdge(edges, "ArtifactRegisteredIn", artifact.id, "SOURCES.md");
    addEdge(edges, "ArtifactPublishedBy", artifact.id, artifact.publication.id);
    addEdge(
      edges,
      "ArtifactAttributedToActor",
      artifact.id,
      artifact.publication.actor.id,
    );
    addEdge(
      edges,
      "ActorCataloguedIn",
      artifact.publication.actor.id,
      artifact.registrySectionKey,
    );
    addEdge(
      edges,
      "SourceCataloguedIn",
      artifact.publication.id,
      artifact.registrySectionKey,
    );
  }

  const manifestNodeCount = nodes.size + 1;
  const manifestEdgeCount = edges.size;
  addNode(nodes, "ProjectionManifest", "ict-llmwiki", {
    projectionId: "ict-llmwiki",
    framework: "TRACE",
    schemaVersion: "llmwiki-trace-v2",
    corpusSha256: corpusSha256(validation.corpus.wikiDocuments),
    documentCount: validation.corpus.wikiDocuments.length,
    sectionCount: [...nodes.values()].filter(
      (node) => node.type === "DocumentSection",
    ).length,
    citationCount: [...nodes.values()].filter(
      (node) => node.type === "Citation",
    ).length,
    nodeCount: manifestNodeCount,
    edgeCount: manifestEdgeCount,
    recordCount: manifestNodeCount + manifestEdgeCount,
  });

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

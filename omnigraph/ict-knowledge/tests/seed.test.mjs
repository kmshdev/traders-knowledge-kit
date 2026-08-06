import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildSeedRecords,
  renderSeedJsonl,
  runSeed,
} from "../tools/seed.mjs";
import { parseCitations } from "../tools/projection.mjs";

const repoRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

test("citation parser expands grouped source IDs without retaining IDs as notes", () => {
  const citations = parseCitations(`## Citations

- \`A\`, \`B\`.
- \`C\`, \`D\` — shared source context.
- \`E\` — source-specific \`demo-stage\` refinement.\n`);

  assert.deepEqual(citations, [
    {
      sourceId: "A",
      note: "",
      ordinal: 0,
    },
    {
      sourceId: "B",
      note: "",
      ordinal: 1,
    },
    {
      sourceId: "C",
      note: "shared source context.",
      ordinal: 2,
    },
    {
      sourceId: "D",
      note: "shared source context.",
      ordinal: 3,
    },
    {
      sourceId: "E",
      note: "source-specific `demo-stage` refinement.",
      ordinal: 4,
    },
  ]);
});

test("TRACE seed records are deterministic and schema-facing", () => {
  const records = buildSeedRecords(repoRoot);
  assert.deepEqual(records, buildSeedRecords(repoRoot));
  assert.equal(records.length, 16116);
  assert.equal(
    records.filter((record) => Object.hasOwn(record, "type")).length,
    4885,
  );
  assert.equal(
    records.filter((record) => Object.hasOwn(record, "edge")).length,
    11231,
  );
  assert.equal(
    records.filter((record) => record.type === "Actor").length,
    4,
  );
  assert.equal(records.some((record) => record.type === "Claim"), false);

  for (const [edgeType, ownerEndpoint] of [
    ["DocumentsConcept", "from"],
    ["HasAlias", "to"],
    ["HasCriterion", "to"],
    ["CitationForConcept", "from"],
    ["CitationLocatesArtifact", "from"],
    ["CitationRecordedInSection", "from"],
  ]) {
    const edges = records.filter((record) => record.edge === edgeType);
    assert.equal(
      new Set(edges.map((record) => record[ownerEndpoint])).size,
      edges.length,
      `${edgeType} violates its single-owner projection contract`,
    );
  }

  const concept = records.find(
    (record) =>
      record.type === "Concept" && record.data.id === "fair-value-gap",
  );
  assert.equal(typeof concept.data.yearIntroduced, "number");
  assert.equal(typeof concept.data.yearRefined, "number");
  assert.deepEqual(Object.keys(concept.data), [
    "id",
    "slug",
    "title",
    "searchText",
    "embeddingText",
    "definition",
    "confidence",
    "yearIntroduced",
    "yearRefined",
    "tags",
  ]);
  assert.match(concept.data.searchText, /fair value gap/);
  assert.match(concept.data.searchText, /fvg/);
  assert.match(concept.data.embeddingText, /Title: Fair Value Gap/);
  assert.match(concept.data.embeddingText, /Formal criteria:/);
  assert.equal(Object.hasOwn(concept.data, "embedding"), false);

  const category = records.find(
    (record) =>
      record.type === "Category" &&
      record.data.id === "06-fair-value-gaps",
  );
  assert.equal(category.data.name, "Fair Value Gaps");

  const artifact = records.find(
    (record) =>
      record.type === "InformationArtifact" &&
      record.data.id === "ICT-2022-MENTORSHIP-OVERVIEW",
  );
  assert.deepEqual(artifact.data, {
    id: "ICT-2022-MENTORSHIP-OVERVIEW",
    artifactId: "ICT-2022-MENTORSHIP-OVERVIEW",
    description: "2022 mentorship season.",
    publisherLabel: "ICT",
    year: 2022,
    embeddingText:
      "Information artifact: ICT-2022-MENTORSHIP-OVERVIEW\nPublisher label: ICT\nYear: 2022\nDescription: 2022 mentorship season.",
  });
  const source = records.find(
    (record) => record.type === "Source" && record.data.id === "source:ict",
  );
  assert.equal(source.data.name, "ICT publications");
  assert.equal(source.data.kind, "publisher");
  const actor = records.find(
    (record) => record.type === "Actor" && record.data.id === "actor:ict",
  );
  assert.equal(actor.data.name, "ICT");
  assert.equal(actor.data.kind, "publisher");
  assert.notEqual(actor.data.id, source.data.id);

  const alias = records.find((record) => record.type === "Alias");
  assert.equal(alias.data.id, alias.data.aliasKey);
  assert.equal(Object.hasOwn(alias.data, "conceptId"), false);
  const criterion = records.find((record) => record.type === "Criterion");
  assert.equal(criterion.data.id, criterion.data.criterionKey);
  assert.equal(Object.hasOwn(criterion.data, "conceptId"), false);
  const document = records.find((record) => record.type === "WikiDocument");
  assert.equal(document.data.id, document.data.path);
  assert.match(document.data.embeddingText, /^Document:/);

  const agentsDocument = records.find(
    (record) =>
      record.type === "WikiDocument" && record.data.id === "AGENTS.md",
  );
  assert.equal(agentsDocument.data.kind, "governance");
  assert.match(agentsDocument.data.content, /Karpathy LLM Wiki/);

  const fvgSections = records.filter(
    (record) =>
      record.type === "DocumentSection" &&
      record.data.id.startsWith(
        "concepts/06-fair-value-gaps/fair-value-gap.md#",
      ),
  );
  assert.equal(fvgSections.length, 11);
  assert.ok(
    fvgSections.some(
      (record) =>
        record.data.sectionSlug === "formula-math" &&
        record.data.content.includes("bullish_FVG"),
    ),
  );
  assert.ok(fvgSections.every((record) => record.data.embeddingText.length > 0));

  const fvgCitations = records.filter(
    (record) =>
      record.type === "Citation" &&
      record.data.id.startsWith("fair-value-gap::"),
  );
  assert.equal(fvgCitations.length, 4);
  assert.ok(fvgCitations.every((record) => record.data.note.length > 0));
  assert.ok(
    fvgCitations.every(
      (record) =>
        record.data.locatorStatus === "missing" &&
        !Object.hasOwn(record.data, "locator") &&
        record.data.embeddingText.length > 0,
    ),
  );

  const manifest = records.find(
    (record) => record.type === "ProjectionManifest",
  );
  assert.deepEqual(
    {
      projectionId: manifest.data.projectionId,
      framework: manifest.data.framework,
      schemaVersion: manifest.data.schemaVersion,
      documentCount: manifest.data.documentCount,
      sectionCount: manifest.data.sectionCount,
      citationCount: manifest.data.citationCount,
      nodeCount: manifest.data.nodeCount,
      edgeCount: manifest.data.edgeCount,
      recordCount: manifest.data.recordCount,
    },
    {
      projectionId: "ict-llmwiki",
      framework: "TRACE",
      schemaVersion: "llmwiki-trace-v2",
      documentCount: 238,
      sectionCount: 2607,
      citationCount: 432,
      nodeCount: 4885,
      edgeCount: 11231,
      recordCount: 16116,
    },
  );
  assert.match(manifest.data.corpusSha256, /^[a-f0-9]{64}$/);
});

test("TRACE seed JSONL is complete, parseable, and byte-deterministic", () => {
  const records = buildSeedRecords(repoRoot);
  const jsonl = renderSeedJsonl(records);
  assert.equal(jsonl.endsWith("\n"), true);
  const parsed = jsonl
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(parsed, records);
  assert.equal(renderSeedJsonl(buildSeedRecords(repoRoot)), jsonl);
});

test("seed CLI writes only the requested JSONL artifact", () => {
  const directory = mkdtempSync(join(tmpdir(), "ict-seed-test-"));
  try {
    const output = join(directory, "seed.jsonl");
    const result = runSeed({ repoRoot, output });
    assert.deepEqual(
      {
        ok: result.ok,
        records: result.records,
        nodes: result.nodes,
        edges: result.edges,
      },
      { ok: true, records: 16116, nodes: 4885, edges: 11231 },
    );
    assert.equal(
      readFileSync(output, "utf8"),
      renderSeedJsonl(buildSeedRecords(repoRoot)),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

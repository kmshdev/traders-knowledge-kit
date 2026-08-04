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

const repoRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

test("TRACE seed records are deterministic and schema-facing", () => {
  const records = buildSeedRecords(repoRoot);
  assert.deepEqual(records, buildSeedRecords(repoRoot));
  assert.equal(records.length, 6479);
  assert.equal(
    records.filter((record) => Object.hasOwn(record, "type")).length,
    1824,
  );
  assert.equal(
    records.filter((record) => Object.hasOwn(record, "edge")).length,
    4655,
  );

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
    "definition",
    "confidence",
    "yearIntroduced",
    "yearRefined",
    "tags",
  ]);

  const alias = records.find((record) => record.type === "Alias");
  assert.equal(alias.data.id, alias.data.aliasKey);
  assert.equal(Object.hasOwn(alias.data, "conceptId"), false);
  const criterion = records.find((record) => record.type === "Criterion");
  assert.equal(criterion.data.id, criterion.data.criterionKey);
  assert.equal(Object.hasOwn(criterion.data, "conceptId"), false);
  const document = records.find((record) => record.type === "WikiDocument");
  assert.equal(document.data.id, document.data.path);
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
      { ok: true, records: 6479, nodes: 1824, edges: 4655 },
    );
    assert.equal(
      readFileSync(output, "utf8"),
      renderSeedJsonl(buildSeedRecords(repoRoot)),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

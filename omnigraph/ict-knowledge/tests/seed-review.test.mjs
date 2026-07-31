import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildProjection,
  validateCorpus,
} from "../tools/projection.mjs";
import {
  buildSeedReview,
  renderSeedReview,
  runSeedReview,
} from "../tools/seed-review.mjs";

const repoRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

test("canonical corpus validates and projects deterministically", () => {
  const validation = validateCorpus(repoRoot);
  assert.equal(validation.ok, true);
  assert.deepEqual(validation.issues, []);
  assert.equal(validation.corpus.concepts.length, 226);
  assert.equal(validation.corpus.sourceIds.length, 53);
  assert.deepEqual(buildProjection(repoRoot), buildProjection(repoRoot));
});

test("seed review preserves the complete TRACE inventory", () => {
  const review = buildSeedReview(repoRoot);
  assert.equal(review.framework, "TRACE");
  assert.equal(review.authority, "Markdown");
  assert.equal(
    Object.values(review.counts.nodes).reduce(
      (total, count) => total + count,
      0,
    ),
    1835,
  );
  assert.equal(
    Object.values(review.counts.edges).reduce(
      (total, count) => total + count,
      0,
    ),
    4666,
  );
  assert.equal(review.aliasCollisions.length, 15);
  assert.match(renderSeedReview(review), /^# TRACE Seed Review\n/);
});

test("seed review writes only the requested Markdown artifact", () => {
  const directory = mkdtempSync(join(tmpdir(), "ict-seed-review-test-"));
  try {
    const output = join(directory, "seed.md");
    const result = runSeedReview({ repoRoot, output });
    assert.equal(result.ok, true);
    assert.equal(readFileSync(output, "utf8"), renderSeedReview(buildSeedReview(repoRoot)));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("invalid concept identity produces an actionable diagnostic", () => {
  const fixtureRoot = mkdtempSync(join(tmpdir(), "ict-seed-invalid-"));
  try {
    cpSync(join(repoRoot, "concepts"), join(fixtureRoot, "concepts"), {
      recursive: true,
    });
    cpSync(join(repoRoot, "SOURCES.md"), join(fixtureRoot, "SOURCES.md"));
    const file = join(
      fixtureRoot,
      "concepts",
      "01-market-structure",
      "bos-bearish.md",
    );
    const text = readFileSync(file, "utf8");
    writeFileSync(
      file,
      text.replace('"id": "bos-bearish"', '"id": "wrong-id"'),
    );
    const validation = validateCorpus(fixtureRoot);
    assert.equal(validation.ok, false);
    assert.ok(
      validation.issues.some(
        (candidate) =>
          candidate.code === "FILENAME_ID_MISMATCH" &&
          candidate.path.endsWith("bos-bearish.md"),
      ),
    );
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
});

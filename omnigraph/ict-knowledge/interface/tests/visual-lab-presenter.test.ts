import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  assertTeachingFixture,
  type TeachingFixture,
} from "../src/visual-lab-contract.js";
import {
  createTeachingPresentation,
  normalizeTeachingStep,
  resolveTeachingStepSelection,
} from "../src/visual-lab-presenter.js";

const fixturePath = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "teaching-cycle.json",
);

test("presenter derives every visible step from the governed fixture", async () => {
  const fixture = await loadFixture();
  for (const step of fixture.steps) {
    const presentation = createTeachingPresentation(fixture, step.number);
    assert.equal(presentation.step, step);
    assert.equal(presentation.navigation.filter((item) => item.active).length, 1);
    assert.equal(presentation.navigation[step.number - 1]?.shortTitle, step.shortTitle);
    assert.ok(presentation.detector.length > 0);
    assert.ok(presentation.governed.length > 0);
    assert.ok(presentation.takeaway.length > 0);
    assert.ok(presentation.definitionPaths.every((path) => path.startsWith("concepts/")));
    assert.match(presentation.status, new RegExp(`Step ${step.number} of 7`));
  }
});

test("step selection is bounded and malformed input returns the teaching default", () => {
  assert.equal(normalizeTeachingStep(Number.NaN, 7), 3);
  assert.equal(normalizeTeachingStep(0, 7), 3);
  assert.equal(normalizeTeachingStep(999, 7), 3);
});

test("URL selection resolves numeric and slug forms through one contract", async () => {
  const fixture = await loadFixture();
  assert.equal(resolveTeachingStepSelection(fixture, "1"), 1);
  assert.equal(resolveTeachingStepSelection(fixture, "structure"), 1);
  assert.equal(resolveTeachingStepSelection(fixture, "999"), 3);
  assert.equal(resolveTeachingStepSelection(fixture, "unknown"), 3);
  assert.equal(resolveTeachingStepSelection(fixture, null), 3);
});

async function loadFixture(): Promise<TeachingFixture> {
  const value: unknown = JSON.parse(await readFile(fixturePath, "utf8"));
  assertTeachingFixture(value);
  return value;
}

import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  assertTeachingFixture,
  type TeachingEvidence,
  type TeachingFixture,
} from "../src/visual-lab-contract.js";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(packageRoot, "../../..");
const fixturePath = join(packageRoot, "fixtures", "teaching-cycle.json");

test("teaching fixture is bounded, deterministic, and source governed", async () => {
  const fixture = await loadFixture();
  assert.equal(fixture.candles.length, 128);
  assert.equal(fixture.candles[0]?.sourceIndex, 23139);
  assert.equal(fixture.candles.at(-1)?.sourceIndex, 23266);
  assert.equal(fixture.steps.length, 7);
  assert.equal(fixture.provenance.upstreamVersion, "0.0.27");
  assert.equal(
    fixture.provenance.upstreamCommit,
    "1b62fd6c41e1f508e7ed76831a039fa4c82d42f6",
  );
  assert.equal(fixture.provenance.upstreamLicense, "MIT");
  assert.match(fixture.story.caveat, /not a trade signal/i);

  for (let index = 1; index < fixture.candles.length; index += 1) {
    const previous = fixture.candles[index - 1];
    const current = fixture.candles[index];
    assert.ok(previous && current);
    assert.equal(current.time - previous.time, 15 * 60);
  }

  const serialized = JSON.stringify(fixture);
  assert.doesNotMatch(serialized, /"(?:OBVolume|Percentage|Tickvol|Volume)"/);
  assert.doesNotMatch(serialized, /profit|win rate|entry signal|buy signal|sell signal/i);

  const definitionPaths = new Set(
    fixture.evidence.flatMap((item) => item.definitionPaths),
  );
  for (const path of definitionPaths) {
    assert.equal((await stat(join(repositoryRoot, path))).isFile(), true, path);
  }
});

test("fixture demonstrates breach, close-back sweep, and mitigation thresholds", async () => {
  const fixture = await loadFixture();
  const breach = evidence(fixture, "breach-without-close-back");
  const sweep = evidence(fixture, "confirmed-sell-side-sweep");
  const mitigation = evidence(fixture, "fvg-mitigation-thresholds");
  assert.equal(breach.reconciliation, "divergent");
  assert.equal(sweep.reconciliation, "aligned");
  assert.equal(mitigation.reconciliation, "divergent");

  const breachCandle = candle(fixture, 23185);
  assert.ok(breachCandle.low < 1.074835);
  assert.ok(breachCandle.close < 1.074835);

  const sweepCandle = candle(fixture, 23210);
  assert.ok(sweepCandle.low < 1.07294);
  assert.ok(sweepCandle.close > 1.07294);

  const firstTouch = candle(fixture, 23184);
  const consequentEncroachment = candle(fixture, 23188);
  assert.ok(firstTouch.low <= 1.07411);
  assert.ok(firstTouch.low > 1.07351);
  assert.ok(consequentEncroachment.low <= 1.07351);
});

async function loadFixture(): Promise<TeachingFixture> {
  const value: unknown = JSON.parse(await readFile(fixturePath, "utf8"));
  assertTeachingFixture(value);
  return value;
}

function evidence(fixture: TeachingFixture, id: string): TeachingEvidence {
  const item = fixture.evidence.find((candidate) => candidate.id === id);
  assert.ok(item, `missing evidence ${id}`);
  return item;
}

function candle(fixture: TeachingFixture, sourceIndex: number) {
  const item = fixture.candles.find((candidate) => candidate.sourceIndex === sourceIndex);
  assert.ok(item, `missing candle ${sourceIndex}`);
  return item;
}

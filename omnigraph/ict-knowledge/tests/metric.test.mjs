import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const clusterDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("metric CLI emits JSON and exits according to its complete-score gate", () => {
  const result = spawnSync(process.execPath, ["research/metric.mjs"], {
    cwd: clusterDir,
    encoding: "utf8",
  });
  const lines = result.stdout.trim().split("\n").filter(Boolean);
  assert.equal(lines.length, 1);

  const metric = JSON.parse(lines[0]);
  assert.equal(typeof metric.score, "number");
  assert.equal(typeof metric.maxScore, "number");
  assert.equal(typeof metric.hardGate, "boolean");
  assert.equal(
    result.status,
    metric.hardGate && metric.score === metric.maxScore ? 0 : 1,
  );
});

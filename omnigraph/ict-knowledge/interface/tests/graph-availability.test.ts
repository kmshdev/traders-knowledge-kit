import assert from "node:assert/strict";
import test from "node:test";

import type { GraphStatus } from "../src/client.js";
import {
  GraphAvailabilityGate,
  isGraphAvailable,
} from "../src/graph-availability.js";

const nominal: GraphStatus = {
  status: "ok",
  compatible: true,
  serverVersion: "0.8.1",
  sdkVersion: "0.8.1",
  internalSchemaVersion: 4,
  graphId: "ict-knowledge",
  branch: "main",
  manifestVersion: 54,
  nodeCount: 4_876,
  edgeCount: 11_099,
  queryCount: 25,
};

test("availability gate shares in-flight probes and observes its TTL", async () => {
  let probes = 0;
  let now = 100;
  const gate = new GraphAvailabilityGate(
    "ict-knowledge",
    async () => {
      probes += 1;
      await Promise.resolve();
      return nominal;
    },
    () => now,
    10,
    5,
  );

  const [left, right] = await Promise.all([gate.read(), gate.read()]);
  assert.equal(probes, 1);
  assert.equal(left, right);
  assert.equal(isGraphAvailable(left), true);

  await gate.read();
  assert.equal(probes, 1);
  now = 111;
  await gate.read();
  assert.equal(probes, 2);
});

test("availability gate converts probe failure to a bounded unavailable state", async () => {
  const gate = new GraphAvailabilityGate("ict-knowledge", async () => {
    throw new Error("origin unavailable");
  });
  assert.deepEqual(await gate.read(), {
    status: "unavailable",
    compatible: false,
    graphId: "ict-knowledge",
  });
});

test("an observed proxy failure overrides a cached nominal probe", async () => {
  let probes = 0;
  const gate = new GraphAvailabilityGate("ict-knowledge", async () => {
    probes += 1;
    return nominal;
  });

  assert.equal(isGraphAvailable(await gate.read()), true);
  gate.recordUnavailable();
  assert.deepEqual(await gate.read(), {
    status: "unavailable",
    compatible: false,
    graphId: "ict-knowledge",
  });
  assert.equal(probes, 1);
});

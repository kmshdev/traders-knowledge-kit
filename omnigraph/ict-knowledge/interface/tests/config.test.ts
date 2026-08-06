import assert from "node:assert/strict";
import test from "node:test";

import { loadRuntimeConfig } from "../src/config.js";

test("loadRuntimeConfig supplies safe local defaults without inventing a token", () => {
  const config = loadRuntimeConfig({});
  assert.deepEqual(config, {
    baseUrl: "http://127.0.0.1:8080",
    graphId: "ict-knowledge",
    branch: "main",
    host: "127.0.0.1",
    port: 4321,
  });
});

test("loadRuntimeConfig normalizes URLs and validates ports", () => {
  const config = loadRuntimeConfig({
    OMNIGRAPH_BASE_URL: "https://graph.example.test/root/",
    OMNIGRAPH_GRAPH_ID: "trace",
    OMNIGRAPH_DEFAULT_BRANCH: "review",
    OMNIGRAPH_TOKEN: " secret-token ",
    EDGE_SHARED_SECRET: " edge-secret ",
    INTERFACE_HOST: "127.0.0.1",
    INTERFACE_PORT: "0",
  });

  assert.equal(config.baseUrl, "https://graph.example.test/root");
  assert.equal(config.token, "secret-token");
  assert.equal(config.edgeSharedSecret, "edge-secret");
  assert.equal(config.port, 0);
  assert.throws(
    () => loadRuntimeConfig({ INTERFACE_PORT: "70000" }),
    /INTERFACE_PORT/,
  );
});

test("loadRuntimeConfig accepts Railway PORT without overriding INTERFACE_PORT", () => {
  assert.equal(loadRuntimeConfig({ PORT: "8080" }).port, 8080);
  assert.equal(
    loadRuntimeConfig({ PORT: "8080", INTERFACE_PORT: "4322" }).port,
    4322,
  );
  assert.throws(() => loadRuntimeConfig({ PORT: "not-a-port" }), /PORT/);
});

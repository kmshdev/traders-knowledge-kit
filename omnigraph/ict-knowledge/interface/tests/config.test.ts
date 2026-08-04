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
    INTERFACE_HOST: "127.0.0.1",
    INTERFACE_PORT: "0",
  });

  assert.equal(config.baseUrl, "https://graph.example.test/root");
  assert.equal(config.token, "secret-token");
  assert.equal(config.port, 0);
  assert.throws(
    () => loadRuntimeConfig({ INTERFACE_PORT: "70000" }),
    /INTERFACE_PORT/,
  );
});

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
    requestTimeoutMs: 5_000,
  });
});

test("loadRuntimeConfig normalizes URLs and validates ports", () => {
  const config = loadRuntimeConfig({
    OMNIGRAPH_BASE_URL: "https://graph.example.test/root/",
    OMNIGRAPH_GRAPH_ID: "trace",
    OMNIGRAPH_DEFAULT_BRANCH: "review",
    OMNIGRAPH_TOKEN: " secret-token ",
    EDGE_SHARED_SECRET: " edge-secret ",
    PUBLIC_APP_URL: "https://public.example.test/",
    PUBLIC_REDIRECT_HOSTS: " APP.EXAMPLE.TEST,legacy.example.test,app.example.test ",
    INTERFACE_HOST: "127.0.0.1",
    INTERFACE_PORT: "0",
    OMNIGRAPH_REQUEST_TIMEOUT_MS: "1750",
  });

  assert.equal(config.baseUrl, "https://graph.example.test/root");
  assert.equal(config.token, "secret-token");
  assert.equal(config.edgeSharedSecret, "edge-secret");
  assert.equal(config.publicAppUrl, "https://public.example.test/");
  assert.deepEqual(config.publicRedirectHosts, [
    "app.example.test",
    "legacy.example.test",
  ]);
  assert.equal(config.port, 0);
  assert.equal(config.requestTimeoutMs, 1_750);
  assert.throws(
    () => loadRuntimeConfig({ INTERFACE_PORT: "70000" }),
    /INTERFACE_PORT/,
  );
  assert.throws(
    () => loadRuntimeConfig({ OMNIGRAPH_REQUEST_TIMEOUT_MS: "0" }),
    /OMNIGRAPH_REQUEST_TIMEOUT_MS/,
  );
});

test("loadRuntimeConfig rejects incomplete or unsafe redirect configuration", () => {
  assert.throws(
    () => loadRuntimeConfig({ PUBLIC_APP_URL: "https://public.example.test/" }),
    /configured together/,
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        PUBLIC_APP_URL: "http://public.example.test/",
        PUBLIC_REDIRECT_HOSTS: "app.example.test",
      }),
    /HTTPS origin URL/,
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        PUBLIC_APP_URL: "https://public.example.test/path",
        PUBLIC_REDIRECT_HOSTS: "app.example.test",
      }),
    /HTTPS origin URL/,
  );
  assert.throws(
    () =>
      loadRuntimeConfig({
        PUBLIC_APP_URL: "https://public.example.test/",
        PUBLIC_REDIRECT_HOSTS: "app.example.test:443",
      }),
    /without ports/,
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

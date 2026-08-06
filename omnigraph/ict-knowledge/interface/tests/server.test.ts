import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";

import type { GraphRuntimeConfig } from "../src/config.js";
import {
  createInterfaceServer,
  isPublicStoredQueryRequest,
  normalizeOmnigraphProxyBody,
} from "../src/server.js";

test("public graph proxy admits only the configured stored-query surface", () => {
  assert.equal(
    isPublicStoredQueryRequest(
      "/og/graphs/ict-knowledge/queries",
      "GET",
      "ict-knowledge",
    ),
    true,
  );
  assert.equal(
    isPublicStoredQueryRequest(
      "/og/graphs/ict-knowledge/queries/get_concept",
      "POST",
      "ict-knowledge",
    ),
    true,
  );
  for (const [path, method] of [
    ["/og/graphs/ict-knowledge/query/raw_manifest", "POST"],
    ["/og/graphs/ict-knowledge/mutate/rewrite", "POST"],
    ["/og/graphs/ict-knowledge/queries/get_concept", "GET"],
    ["/og/graphs/other/queries/get_concept", "POST"],
    ["/og/graphs/ict-knowledge/queries/get-concept", "POST"],
    ["/og/graphs/ict-knowledge/queries/internal_debug", "POST"],
  ] as const) {
    assert.equal(isPublicStoredQueryRequest(path, method, "ict-knowledge"), false);
  }
});

test("public query bodies normalize search inputs and enforce the configured branch", () => {
  const mixedCase = Buffer.from(
    JSON.stringify({ params: { q: "  Fair Value Gap  " }, branch: "main" }),
  );
  const normalized = normalizeOmnigraphProxyBody(
    "graphs/ict-knowledge/queries/search_concepts",
    "POST",
    mixedCase,
    "main",
  );
  assert.deepEqual(JSON.parse(normalized?.toString("utf8") ?? "null"), {
    params: { q: "fair value gap" },
    branch: "main",
  });
  const alias = Buffer.from(
    JSON.stringify({ params: { normalized: "  MSS / CHoCH  " }, branch: "main" }),
  );
  const normalizedAlias = normalizeOmnigraphProxyBody(
    "graphs/ict-knowledge/queries/resolve_alias",
    "POST",
    alias,
    "main",
  );
  assert.deepEqual(JSON.parse(normalizedAlias?.toString("utf8") ?? "null"), {
    params: { normalized: "mss choch" },
    branch: "main",
  });
  const branchPinned = normalizeOmnigraphProxyBody(
    "graphs/ict-knowledge/queries/get_concept",
    "POST",
    Buffer.from(
      JSON.stringify({
        params: { id: "fair-value-gap" },
        branch: "short-lived-review",
        snapshot: "historical-snapshot",
      }),
    ),
    "main",
  );
  assert.deepEqual(JSON.parse(branchPinned?.toString("utf8") ?? "null"), {
    params: { id: "fair-value-gap" },
    branch: "main",
  });
  const invalid = Buffer.from("not-json");
  assert.equal(
    normalizeOmnigraphProxyBody(
      "graphs/ict-knowledge/queries/search_concepts",
      "POST",
      invalid,
      "main",
    ),
    invalid,
  );
});

test("BFF serves the notebook shell without exposing the token and injects it upstream", async (t) => {
  const secret = "never-render-this-token";
  let proxiedAuthorization: string | undefined;
  let proxiedEdgeAuth: string | string[] | undefined;
  let proxiedPath: string | undefined;
  const upstream = http.createServer((request, response) => {
    const path = request.url ?? "/";
    if (path === "/healthz") {
      sendJson(response, {
        status: "ok",
        version: "0.8.1",
        internal_schema_version: 4,
      });
      return;
    }
    if (path.startsWith("/graphs/ict-knowledge/snapshot")) {
      sendJson(response, {
        branch: "main",
        manifest_version: 21,
        internal_schema_version: 4,
        tables: [
          table("node:Concept", 226),
          table("edge:ReferencesConcept", 1508),
        ],
      });
      return;
    }
    if (path === "/graphs/ict-knowledge/queries" && request.method === "GET") {
      sendJson(response, {
        queries: [
          { name: "get_concept", tool_name: "get_concept", mutation: false, params: [] },
          { name: "internal_debug", tool_name: "internal_debug", mutation: false, params: [] },
        ],
      });
      return;
    }

    proxiedAuthorization = request.headers.authorization;
    proxiedEdgeAuth = request.headers["x-edge-auth"];
    proxiedPath = path;
    const compressed = gzipSync(
      JSON.stringify({ rows: [], columns: [], row_count: 0 }),
    );
    response.writeHead(200, {
      "content-encoding": "gzip",
      "content-length": String(compressed.byteLength),
      "content-type": "application/json",
    });
    response.end(compressed);
  });
  const upstreamUrl = await listen(upstream);
  t.after(() => close(upstream));

  const config: GraphRuntimeConfig = {
    baseUrl: upstreamUrl,
    graphId: "ict-knowledge",
    branch: "main",
    token: secret,
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 5_000,
  };
  const app = createInterfaceServer({ config });
  const appUrl = await listen(app);
  t.after(() => close(app));

  const health = await fetch(`${appUrl}/healthz`);
  assert.equal(health.status, 200);
  assert.equal((await health.json())["version"], "0.8.1");

  const index = await fetch(`${appUrl}/`).then((response) => response.text());
  assert.match(index, /Concept<br>Signal Atlas/);
  assert.match(index, /neo-industrial\.css\?v=2026-08-06\.2/);
  assert.match(index, /neo-industrial\.js\?v=2026-08-06\.2/);
  assert.match(index, /window\.__DASHBOOK__/);
  assert.match(index, /VISUAL LAB \/ GUIDED EXPLANATIONS/);
  assert.doesNotMatch(index, /classList\.add\(['"]dark['"]\)/);
  assert.doesNotMatch(index, /theme:['"]dark['"]/);
  assert.doesNotMatch(index, new RegExp(secret));

  const visualLabResponse = await fetch(`${appUrl}/visual-lab?step=3`);
  const visualLab = await visualLabResponse.text();
  assert.equal(visualLabResponse.status, 200);
  assert.match(visualLab, /READ THE EVENT/);
  assert.match(visualLab, /BREACH ≠ SWEEP/);
  assert.match(visualLab, /ILLUSTRATIVE EURUSD M15 \/ NO TRADE SIGNAL/);
  assert.match(visualLab, /visual-lab\/assets\/visual-lab\.js/);
  assert.match(visualLab, /CHARTING BY TRADINGVIEW/);
  assert.match(visualLab, /ACCESSIBLE PRICE DATA \/ ACTIVE STEP/);
  assert.match(visualLab, /id="vl-step-status"/);
  assert.doesNotMatch(visualLab, /class="dark"/);
  assert.doesNotMatch(visualLab, /RESET VIEW/);
  assert.doesNotMatch(visualLab, new RegExp(secret));
  assert.match(
    visualLabResponse.headers.get("content-security-policy") ?? "",
    /default-src 'self'/,
  );
  assert.match(
    visualLabResponse.headers.get("content-security-policy") ?? "",
    /form-action 'self'/,
  );

  const firstStep = await fetch(`${appUrl}/visual-lab?step=1`).then((response) =>
    response.text(),
  );
  assert.match(firstStep, /REFERENCE STRUCTURE/);
  assert.match(firstStep, /data-step="1"[^>]*aria-current="step"/);
  const invalidStep = await fetch(`${appUrl}/visual-lab?step=999`).then((response) =>
    response.text(),
  );
  assert.match(invalidStep, /BREACH ≠ SWEEP/);

  const staticStep = await fetch(`${appUrl}/visual-lab?step=6`).then((response) =>
    response.text(),
  );
  assert.match(staticStep, /data-step="6"[^>]*aria-current="step"/);
  assert.match(
    staticStep,
    /<form[^>]*method="get"[^>]*>\s*<button[^>]*name="step"[^>]*value="1"/,
  );
  assert.match(staticStep, /id="vl-data-body">\s*<tr>/);
  assert.doesNotMatch(staticStep, /chart is loading/i);
  assert.match(staticStep, /COMMIT 1b62fd6c41e1/);

  const visualLabHead = await fetch(`${appUrl}/visual-lab`, { method: "HEAD" });
  assert.equal(visualLabHead.status, 200);
  assert.equal(await visualLabHead.text(), "");
  assert.ok(Number(visualLabHead.headers.get("content-length")) > 1000);

  const visualLabScript = await fetch(`${appUrl}/visual-lab/assets/visual-lab.js`);
  assert.equal(visualLabScript.status, 200);
  assert.match(visualLabScript.headers.get("content-type") ?? "", /text\/javascript/);
  assert.doesNotMatch(await visualLabScript.text(), /sourceMappingURL/);

  const visualLabSourceMap = await fetch(
    `${appUrl}/visual-lab/assets/visual-lab.js.map`,
  );
  assert.equal(visualLabSourceMap.status, 404);

  const notebookScriptPath = /<script[^>]+src="(\/assets\/[^"?]+\.js)(?:\?[^"']*)?"/.exec(
    index,
  )?.[1];
  assert.ok(notebookScriptPath, "Notebook shell should expose its current bundle path");
  const notebookSourceMap = await fetch(`${appUrl}${notebookScriptPath}.map`);
  assert.equal(notebookSourceMap.status, 404);

  const visualLabFixture = await fetch(
    `${appUrl}/visual-lab/assets/teaching-cycle.json`,
  );
  assert.equal(visualLabFixture.status, 200);
  const fixture = (await visualLabFixture.json()) as Record<string, unknown>;
  assert.equal(fixture["schemaVersion"], 1);

  const unknownVisualAsset = await fetch(
    `${appUrl}/visual-lab/assets/..%2F..%2Fpackage.json`,
  );
  assert.equal(unknownVisualAsset.status, 404);

  const visualLabPost = await fetch(`${appUrl}/visual-lab`, { method: "POST" });
  assert.equal(visualLabPost.status, 405);
  assert.equal(visualLabPost.headers.get("allow"), "GET, HEAD");

  const statusResponse = await fetch(`${appUrl}/api/status`);
  const status = (await statusResponse.json()) as Record<string, unknown>;
  assert.equal(statusResponse.status, 200);
  assert.equal(status["compatible"], true);
  assert.equal(status["nodeCount"], 226);
  assert.equal(status["edgeCount"], 1508);
  assert.equal(status["queryCount"], 2);

  const publicCatalog = await fetch(
    `${appUrl}/og/graphs/ict-knowledge/queries?branch=review&snapshot=historical`,
  );
  assert.equal(publicCatalog.status, 200);
  assert.deepEqual(await publicCatalog.json(), {
    queries: [
      { name: "get_concept", tool_name: "get_concept", mutation: false, params: [] },
    ],
  });

  const branchCatalog = await fetch(
    `${appUrl}/og/graphs/ict-knowledge/branches`,
    { headers: { authorization: "Bearer attacker-value" } },
  );
  assert.equal(branchCatalog.status, 200);
  assert.deepEqual(await branchCatalog.json(), { branches: ["main"] });
  assert.equal(proxiedAuthorization, undefined);

  const proxyResponse = await fetch(
    `${appUrl}/og/graphs/ict-knowledge/queries/get_concept?branch=review&snapshot=historical`,
    {
      method: "POST",
      headers: {
        authorization: "Bearer attacker-value",
        "content-type": "application/json",
        "x-edge-auth": "cloudflare-to-railway-secret",
      },
      body: JSON.stringify({ params: { id: "fair-value-gap" } }),
    },
  );
  assert.equal(proxyResponse.status, 200);
  assert.equal(proxyResponse.headers.get("content-length"), null);
  assert.deepEqual(await proxyResponse.json(), {
    rows: [],
    columns: [],
    row_count: 0,
  });
  assert.equal(proxiedAuthorization, `Bearer ${secret}`);
  assert.equal(proxiedEdgeAuth, undefined);
  assert.equal(proxiedPath, "/graphs/ict-knowledge/queries/get_concept");

  const originEscapeAttempt = await fetch(
    `${appUrl}/og//attacker.invalid/steal?probe=1`,
  );
  assert.equal(originEscapeAttempt.status, 404);
  assert.equal(proxiedPath, "/graphs/ict-knowledge/queries/get_concept");

  const rawQueryAttempt = await fetch(
    `${appUrl}/og/graphs/ict-knowledge/query/raw_manifest`,
    { method: "POST", body: "query raw_manifest() { ... }" },
  );
  assert.equal(rawQueryAttempt.status, 404);
  assert.equal(proxiedPath, "/graphs/ict-knowledge/queries/get_concept");
});

test("configured edge secret shields application routes but leaves Railway health available", async (t) => {
  const edgeSharedSecret = "cloudflare-to-railway-secret";
  let resolveAliasRequest: Request | undefined;
  const config: GraphRuntimeConfig = {
    baseUrl: "http://graph.internal",
    graphId: "ict-knowledge",
    branch: "main",
    token: "reader-token",
    edgeSharedSecret,
    publicAppUrl: "https://public.example.test/",
    publicRedirectHosts: ["127.0.0.1"],
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 5_000,
  };
  const app = createInterfaceServer({
    config,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      if (path === "/healthz") {
        return Response.json({
          status: "ok",
          version: "0.8.1",
          internal_schema_version: 4,
        });
      }
      if (path === "/graphs/ict-knowledge/snapshot") {
        return Response.json({
          branch: "main",
          manifest_version: 21,
          internal_schema_version: 4,
          tables: [table("node:Concept", 226)],
        });
      }
      if (path === "/graphs/ict-knowledge/queries") {
        return Response.json({ queries: [] });
      }
      if (path === "/graphs/ict-knowledge/queries/resolve_alias") {
        resolveAliasRequest = request;
        return Response.json({ rows: [] });
      }
      throw new Error(`unexpected upstream path ${path}`);
    },
  });
  const appUrl = await listen(app);
  t.after(() => close(app));

  const liveness = await fetch(`${appUrl}/livez`);
  assert.equal(liveness.status, 200);
  assert.deepEqual(await liveness.json(), {
    status: "ok",
    service: "ict-knowledge-interface",
  });
  assert.equal((await fetch(`${appUrl}/healthz`)).status, 200);
  const publicRoot = await fetch(`${appUrl}/`, { redirect: "manual" });
  assert.equal(publicRoot.status, 308);
  assert.equal(publicRoot.headers.get("location"), "https://public.example.test/");
  assert.equal(publicRoot.headers.get("cache-control"), "no-store");
  assert.equal(await publicRoot.text(), "");
  const publicRootHead = await fetch(`${appUrl}/`, {
    method: "HEAD",
    redirect: "manual",
  });
  assert.equal(publicRootHead.status, 308);
  assert.equal(publicRootHead.headers.get("location"), "https://public.example.test/");
  assert.equal((await fetch(`${appUrl}/?probe=1`, { redirect: "manual" })).status, 404);
  assert.equal((await fetch(`${appUrl}/visual-lab`, { redirect: "manual" })).status, 404);
  assert.equal(
    await statusWithHost(`${appUrl}/`, "not-allowlisted.example.test"),
    404,
  );
  assert.equal(
    (await fetch(`${appUrl}/`, { headers: { "x-edge-auth": "wrong" } })).status,
    404,
  );
  const resolveAliasUrl = `${appUrl}/og/graphs/ict-knowledge/queries/resolve_alias`;
  assert.equal(
    (
      await fetch(resolveAliasUrl, {
        method: "POST",
        body: JSON.stringify({ params: { normalized: "ＦＶＧ /  Fair—Value Gap " } }),
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await fetch(resolveAliasUrl, {
        method: "POST",
        headers: { "x-edge-auth": "wrong" },
        body: JSON.stringify({ params: { normalized: "ＦＶＧ /  Fair—Value Gap " } }),
      })
    ).status,
    404,
  );
  const resolved = await fetch(resolveAliasUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-edge-auth": edgeSharedSecret,
    },
    body: JSON.stringify({
      params: { normalized: "ＦＶＧ /  Fair—Value Gap " },
      branch: "short-lived-review",
    }),
  });
  assert.equal(resolved.status, 200);
  assert.deepEqual(await resolveAliasRequest?.json(), {
    params: { normalized: "fvg fair value gap" },
    branch: "main",
  });
  assert.equal(resolveAliasRequest?.headers.get("x-edge-auth"), null);
  assert.equal(resolveAliasRequest?.headers.get("authorization"), "Bearer reader-token");
  const authorized = await fetch(`${appUrl}/`, {
    headers: { "x-edge-auth": edgeSharedSecret },
  });
  assert.equal(authorized.status, 200);
  assert.match(await authorized.text(), /Concept<br>Signal Atlas/);
});

test("visual lab can read a soft offline status without a failed resource response", async (t) => {
  const config: GraphRuntimeConfig = {
    baseUrl: "http://127.0.0.1:1",
    graphId: "ict-knowledge",
    branch: "main",
    token: "offline-test-token",
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 5_000,
  };
  const app = createInterfaceServer({
    config,
    fetch: async () => {
      throw new Error("graph unavailable");
    },
  });
  const appUrl = await listen(app);
  t.after(() => close(app));

  const strictStatus = await fetch(`${appUrl}/api/status`);
  assert.equal(strictStatus.status, 503);

  const softStatus = await fetch(`${appUrl}/api/status?soft=1`);
  assert.equal(softStatus.status, 200);
  assert.deepEqual(await softStatus.json(), {
    status: "unavailable",
    compatible: false,
    graphId: "ict-knowledge",
  });

  const offlineIndex = await fetch(`${appUrl}/`);
  const offlineHtml = await offlineIndex.text();
  assert.equal(offlineIndex.status, 503);
  assert.match(offlineHtml, /THE GRAPH IS QUIET/);
  assert.match(offlineHtml, /OPEN VISUAL LAB/);
  assert.doesNotMatch(offlineHtml, /CALIBRATING|INITIALIZING/);
  assert.match(offlineHtml, /SYSTEM LINK \/ ORIGIN UNAVAILABLE/);
  assert.doesNotMatch(offlineHtml, /window\.__DASHBOOK__/);
  assert.doesNotMatch(offlineHtml, /\/assets\/index/);

  const blockedQuery = await fetch(
    `${appUrl}/og/graphs/ict-knowledge/queries/get_concept`,
    { method: "POST", body: JSON.stringify({ params: { id: "fair-value-gap" } }) },
  );
  assert.equal(blockedQuery.status, 503);
});

test("a proxied origin failure opens the graph circuit before query fan-out", async (t) => {
  let queryCalls = 0;
  const config: GraphRuntimeConfig = {
    baseUrl: "https://graph.internal",
    graphId: "ict-knowledge",
    branch: "main",
    token: "reader-token",
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 5_000,
  };
  const app = createInterfaceServer({
    config,
    fetch: async (input) => {
      const path = new URL(input instanceof Request ? input.url : input).pathname;
      if (path === "/healthz") {
        return Response.json({
          status: "ok",
          version: "0.8.1",
          internal_schema_version: 4,
        });
      }
      if (path === "/graphs/ict-knowledge/snapshot") {
        return Response.json({
          branch: "main",
          manifest_version: 54,
          internal_schema_version: 4,
          tables: [table("node:Concept", 226)],
        });
      }
      if (path === "/graphs/ict-knowledge/queries") {
        return Response.json({
          queries: [
            { name: "get_concept", mutation: false, params: [] },
          ],
        });
      }
      if (path.endsWith("/queries/get_concept")) {
        queryCalls += 1;
        return Response.json({ error: "origin failed" }, { status: 503 });
      }
      throw new Error(`unexpected upstream path ${path}`);
    },
  });
  const appUrl = await listen(app);
  t.after(() => close(app));

  assert.equal((await fetch(`${appUrl}/`)).status, 200);
  const queryUrl = `${appUrl}/og/graphs/ict-knowledge/queries/get_concept`;
  const first = await fetch(queryUrl, {
    method: "POST",
    body: JSON.stringify({ params: { id: "fair-value-gap" } }),
  });
  assert.equal(first.status, 503);

  const burst = await Promise.all(
    Array.from({ length: 8 }, () =>
      fetch(queryUrl, {
        method: "POST",
        body: JSON.stringify({ params: { id: "fair-value-gap" } }),
      }),
    ),
  );
  assert.ok(burst.every((response) => response.status === 503));
  assert.equal(queryCalls, 1);
});

test("a missing teaching fixture returns a governed Visual Lab unavailable page", async (t) => {
  const config: GraphRuntimeConfig = {
    baseUrl: "http://graph.internal",
    graphId: "ict-knowledge",
    branch: "main",
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 50,
  };
  const fixtureRoot = await mkdtemp(join(tmpdir(), "ict-interface-fixture-"));
  const fixtureDir = join(fixtureRoot, "fixtures");
  t.after(() => rm(fixtureRoot, { force: true, recursive: true }));
  const app = createInterfaceServer({ config, fixtureDir });
  const appUrl = await listen(app);
  t.after(() => close(app));

  const response = await fetch(`${appUrl}/visual-lab`);
  const html = await response.text();
  assert.equal(response.status, 503);
  assert.match(html, /VISUAL LAB UNAVAILABLE/);
  assert.match(html, /governed teaching fixture could not be loaded/i);
  assert.doesNotMatch(html, /visual-lab\/assets\/visual-lab\.js/);

  await mkdir(fixtureDir);
  await copyFile(
    new URL("../fixtures/teaching-cycle.json", import.meta.url),
    join(fixtureDir, "teaching-cycle.json"),
  );
  const recovered = await fetch(`${appUrl}/visual-lab`);
  assert.equal(recovered.status, 200);
  assert.match(await recovered.text(), /READ THE EVENT/);
});

test("a stalled upstream response body returns 502 and opens the graph circuit", async (t) => {
  let queryCalls = 0;
  const config: GraphRuntimeConfig = {
    baseUrl: "https://graph.internal",
    graphId: "ict-knowledge",
    branch: "main",
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 25,
  };
  const app = createInterfaceServer({
    config,
    fetch: async (input) => {
      const path = new URL(input instanceof Request ? input.url : input).pathname;
      if (path === "/healthz") {
        return Response.json({
          status: "ok",
          version: "0.8.1",
          internal_schema_version: 4,
        });
      }
      if (path === "/graphs/ict-knowledge/snapshot") {
        return Response.json({
          branch: "main",
          manifest_version: 54,
          internal_schema_version: 4,
          tables: [table("node:Concept", 226)],
        });
      }
      if (path === "/graphs/ict-knowledge/queries") {
        return Response.json({ queries: [] });
      }
      if (path.endsWith("/queries/get_concept")) {
        queryCalls += 1;
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('{"rows":['));
            },
            cancel: () => new Promise<void>(() => {}),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new Error(`unexpected upstream path ${path}`);
    },
  });
  const appUrl = await listen(app);
  t.after(() => close(app));

  const queryUrl = `${appUrl}/og/graphs/ict-knowledge/queries/get_concept`;
  const failed = await fetch(queryUrl, {
    method: "POST",
    body: JSON.stringify({ params: { id: "fair-value-gap" } }),
  });
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), {
    error: "graph origin response failed",
    graphId: "ict-knowledge",
  });

  const blocked = await fetch(queryUrl, {
    method: "POST",
    body: JSON.stringify({ params: { id: "fair-value-gap" } }),
  });
  assert.equal(blocked.status, 503);
  assert.equal(queryCalls, 1);
});

test("a downstream disconnect cancels body admission without opening the graph circuit", async (t) => {
  let queryMode: "stall" | "ok" = "stall";
  let cancelled = false;
  let markQueryStarted: (() => void) | undefined;
  const queryStarted = new Promise<void>((resolve) => {
    markQueryStarted = resolve;
  });
  const config: GraphRuntimeConfig = {
    baseUrl: "https://graph.internal",
    graphId: "ict-knowledge",
    branch: "main",
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 1_000,
  };
  const app = createInterfaceServer({
    config,
    fetch: async (input) => {
      const path = new URL(input instanceof Request ? input.url : input).pathname;
      if (path === "/healthz") {
        return Response.json({
          status: "ok",
          version: "0.8.1",
          internal_schema_version: 4,
        });
      }
      if (path === "/graphs/ict-knowledge/snapshot") {
        return Response.json({
          branch: "main",
          manifest_version: 54,
          internal_schema_version: 4,
          tables: [table("node:Concept", 226)],
        });
      }
      if (path === "/graphs/ict-knowledge/queries") {
        return Response.json({ queries: [] });
      }
      if (path.endsWith("/queries/get_concept")) {
        if (queryMode === "ok") return Response.json({ rows: [] });
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('{"rows":['));
              markQueryStarted?.();
            },
            cancel() {
              cancelled = true;
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new Error(`unexpected upstream path ${path}`);
    },
  });
  const appUrl = await listen(app);
  t.after(() => close(app));
  const queryUrl = `${appUrl}/og/graphs/ict-knowledge/queries/get_concept`;
  const downstream = new AbortController();
  const abandoned = fetch(queryUrl, {
    method: "POST",
    body: JSON.stringify({ params: { id: "fair-value-gap" } }),
    signal: downstream.signal,
  }).catch(() => undefined);
  await queryStarted;
  downstream.abort();
  await abandoned;
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(cancelled, true);

  queryMode = "ok";
  const recovered = await fetch(queryUrl, {
    method: "POST",
    body: JSON.stringify({ params: { id: "fair-value-gap" } }),
  });
  assert.equal(recovered.status, 200);
});

test("an invalid public catalog opens the graph circuit", async (t) => {
  let catalogCalls = 0;
  let queryCalls = 0;
  const config: GraphRuntimeConfig = {
    baseUrl: "https://graph.internal",
    graphId: "ict-knowledge",
    branch: "main",
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 100,
  };
  const app = createInterfaceServer({
    config,
    fetch: async (input) => {
      const path = new URL(input instanceof Request ? input.url : input).pathname;
      if (path === "/healthz") {
        return Response.json({
          status: "ok",
          version: "0.8.1",
          internal_schema_version: 4,
        });
      }
      if (path === "/graphs/ict-knowledge/snapshot") {
        return Response.json({
          branch: "main",
          manifest_version: 54,
          internal_schema_version: 4,
          tables: [table("node:Concept", 226)],
        });
      }
      if (path === "/graphs/ict-knowledge/queries") {
        catalogCalls += 1;
        return catalogCalls === 1
          ? Response.json({ queries: [] })
          : new Response("not-json", {
              status: 200,
              headers: { "content-type": "application/json" },
            });
      }
      if (path.endsWith("/queries/get_concept")) {
        queryCalls += 1;
        return Response.json({ rows: [] });
      }
      throw new Error(`unexpected upstream path ${path}`);
    },
  });
  const appUrl = await listen(app);
  t.after(() => close(app));

  const catalog = await fetch(`${appUrl}/og/graphs/ict-knowledge/queries`);
  assert.equal(catalog.status, 502);
  const blocked = await fetch(
    `${appUrl}/og/graphs/ict-knowledge/queries/get_concept`,
    { method: "POST", body: JSON.stringify({ params: {} }) },
  );
  assert.equal(blocked.status, 503);
  assert.equal(queryCalls, 0);
});

test("blackholed graph requests time out and a forced probe can recover", async (t) => {
  let available = false;
  const config: GraphRuntimeConfig = {
    baseUrl: "https://graph.internal",
    graphId: "ict-knowledge",
    branch: "main",
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 25,
  };
  const app = createInterfaceServer({
    config,
    fetch: async (input) => {
      if (!available) return new Promise<Response>(() => {});
      const path = new URL(input instanceof Request ? input.url : input).pathname;
      if (path === "/healthz") {
        return Response.json({
          status: "ok",
          version: "0.8.1",
          internal_schema_version: 4,
        });
      }
      if (path === "/graphs/ict-knowledge/snapshot") {
        return Response.json({
          branch: "main",
          manifest_version: 54,
          internal_schema_version: 4,
          tables: [table("node:Concept", 226)],
        });
      }
      if (path === "/graphs/ict-knowledge/queries") {
        return Response.json({ queries: [] });
      }
      throw new Error(`unexpected upstream path ${path}`);
    },
  });
  const appUrl = await listen(app);
  t.after(() => close(app));

  const startedAt = Date.now();
  assert.equal((await fetch(`${appUrl}/api/status`)).status, 503);
  assert.ok(Date.now() - startedAt < 250);
  assert.equal((await fetch(`${appUrl}/healthz`)).status, 503);

  available = true;
  const recovered = await fetch(`${appUrl}/api/status?fresh=1`);
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json())["compatible"], true);
});

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolvePromise();
    });
  });
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server): Promise<void> {
  if (!server.listening) return;
  await new Promise<void>((resolvePromise, reject) => {
    server.close((error) => (error ? reject(error) : resolvePromise()));
  });
}

async function statusWithHost(url: string, host: string): Promise<number> {
  return new Promise<number>((resolvePromise, reject) => {
    const request = http.get(url, { headers: { host } }, (response) => {
      response.resume();
      response.once("end", () => resolvePromise(response.statusCode ?? 0));
    });
    request.once("error", reject);
  });
}

function sendJson(response: http.ServerResponse, value: unknown): void {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

function table(tableKey: string, rowCount: number) {
  return {
    table_key: tableKey,
    table_path: tableKey,
    table_version: 1,
    table_branch: null,
    row_count: rowCount,
  };
}

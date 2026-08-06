import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCacheKey,
  buildOriginRequest,
  cachePolicy,
  isAllowedEdgeRequest,
} from "../src/index.js";
import worker from "../src/index.js";

test("edge admits only the public stored-query graph surface", () => {
  assert.equal(
    isAllowedEdgeRequest(
      new Request("https://edge.example/og/graphs/ict-knowledge/queries/get_concept", {
        method: "POST",
      }),
    ),
    true,
  );
  assert.equal(
    isAllowedEdgeRequest(
      new Request("https://edge.example/og/graphs/ict-knowledge/queries"),
    ),
    true,
  );
  assert.equal(
    isAllowedEdgeRequest(
      new Request(
        "https://edge.example/og/graphs/ict-knowledge/queries/internal_debug",
        { method: "POST" },
      ),
    ),
    false,
  );
  for (const [path, method] of [
    ["/og/graphs/ict-knowledge/query/raw_manifest", "POST"],
    ["/og/graphs/ict-knowledge/mutate/rewrite", "POST"],
    ["/og/graphs/ict-knowledge/export", "GET"],
    ["/og/graphs/other/queries/get_concept", "POST"],
  ] as const) {
    assert.equal(
      isAllowedEdgeRequest(new Request(`https://edge.example${path}`, { method })),
      false,
    );
  }
});

test("only safe public GET and HEAD surfaces receive cache policies", () => {
  assert.equal(
    cachePolicy(new Request("https://edge.example/visual-lab/assets/visual-lab.js"))
      ?.kind,
    "asset",
  );
  assert.equal(
    cachePolicy(new Request("https://edge.example/visual-lab?step=3"))?.kind,
    "document",
  );
  assert.equal(
    cachePolicy(new Request("https://edge.example/api/status?soft=1"))?.kind,
    "status",
  );
  assert.equal(
    cachePolicy(
      new Request("https://edge.example/og/graphs/ict-knowledge/queries/get_concept", {
        method: "POST",
      }),
    ),
    null,
  );
  assert.equal(
    cachePolicy(new Request("https://edge.example/api/status")),
    null,
  );
});

test("document cache keys are deployment-versioned and ignore client step state", () => {
  const request = new Request("https://edge.example/visual-lab?story=liquidity&step=3");
  const policy = cachePolicy(request);
  assert.ok(policy);
  const key = new URL(buildCacheKey(request, "release-42", policy).url);
  assert.equal(key.pathname, "/visual-lab");
  assert.equal(key.searchParams.get("story"), null);
  assert.equal(key.searchParams.get("step"), null);
  assert.equal(key.searchParams.get("__ict_edge_version"), "release-42");
});

test("origin requests strip caller credentials and inject the private edge credential", async () => {
  const request = new Request("https://edge.example/og/query?branch=main", {
    method: "POST",
    headers: {
      authorization: "Bearer caller-value",
      "content-type": "application/json",
      "x-edge-auth": "caller-value",
      "x-forwarded-for": "203.0.113.1",
    },
    body: '{"params":{"id":"fair-value-gap"}}',
  });

  const upstream = buildOriginRequest(
    request,
    "https://railway.example/base/",
    "worker-secret",
  );
  assert.equal(upstream.url, "https://railway.example/base/og/query?branch=main");
  assert.equal(upstream.headers.get("authorization"), null);
  assert.equal(upstream.headers.get("x-forwarded-for"), null);
  assert.equal(upstream.headers.get("x-edge-auth"), "worker-secret");
  assert.equal(await upstream.text(), '{"params":{"id":"fair-value-gap"}}');
});

test("a HEAD cache miss cannot poison the shared GET cache key", async (t) => {
  const originalCaches = globalThis.caches;
  const originalFetch = globalThis.fetch;
  const stored = new Map<string, Response>();
  const originMethods: string[] = [];
  const pendingCacheWrites: Promise<unknown>[] = [];
  const cache = {
    async match(request: Request): Promise<Response | undefined> {
      return stored.get(request.url)?.clone();
    },
    async put(request: Request, response: Response): Promise<void> {
      stored.set(request.url, response.clone());
    },
  };

  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: { default: cache },
  });
  globalThis.fetch = async (request: RequestInfo | URL): Promise<Response> => {
    const method = request instanceof Request ? request.method : "GET";
    originMethods.push(method);
    return new Response(method === "HEAD" ? null : "origin document", {
      headers: { "content-type": "text/plain" },
    });
  };
  t.after(() => {
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: originalCaches,
    });
    globalThis.fetch = originalFetch;
  });

  const env = {
    ASSET_VERSION: "release-42",
    ORIGIN_URL: "https://origin.example",
    EDGE_SHARED_SECRET: "worker-secret",
  } as Env & { EDGE_SHARED_SECRET: string };
  const ctx = {
    waitUntil(promise: Promise<unknown>) {
      pendingCacheWrites.push(promise);
    },
  } as ExecutionContext;
  const url = "https://edge.example/visual-lab";

  const head = await worker.fetch!(new Request(url, { method: "HEAD" }), env, ctx);
  assert.equal(head.headers.get("x-ict-edge-cache"), "BYPASS");
  assert.equal(head.headers.get("cache-control"), "no-store");
  assert.equal(head.headers.get("cdn-cache-control"), "no-store");
  assert.equal(await head.text(), "");
  assert.deepEqual(originMethods, ["HEAD"]);
  assert.equal(stored.size, 0);

  const miss = await worker.fetch!(new Request(url), env, ctx);
  assert.equal(miss.headers.get("x-ict-edge-cache"), "MISS");
  assert.equal(await miss.text(), "origin document");
  await Promise.all(pendingCacheWrites);
  assert.equal(stored.size, 1);

  const hit = await worker.fetch!(new Request(url), env, ctx);
  assert.equal(hit.headers.get("x-ict-edge-cache"), "HIT");
  assert.equal(await hit.text(), "origin document");
  assert.deepEqual(originMethods, ["HEAD", "GET"]);
});

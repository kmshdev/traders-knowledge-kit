import assert from "node:assert/strict";
import test from "node:test";

import type { FetchLike } from "@modernrelay/omnigraph";

import {
  createGraphClient,
  readGraphStatus,
  sameReleaseLine,
} from "../src/client.js";
import type { GraphRuntimeConfig } from "../src/config.js";

const config: GraphRuntimeConfig = {
  baseUrl: "http://graph.test",
  graphId: "ict-knowledge",
  branch: "main",
  token: "sdk-secret",
  host: "127.0.0.1",
  port: 0,
};

test("sameReleaseLine accepts patch drift but rejects minor drift", () => {
  assert.equal(sameReleaseLine("0.8.1", "0.8.0"), true);
  assert.equal(sameReleaseLine("0.9.0", "0.8.0"), false);
  assert.equal(sameReleaseLine("not-a-version", "0.8.0"), false);
});

test("SDK client routes graph calls and normalizes live status", async () => {
  const requests: Array<{ url: string; authorization: string | null }> = [];
  const fetchImpl: FetchLike = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    requests.push({ url, authorization: headers.get("authorization") });

    if (url.endsWith("/healthz")) {
      return json({
        status: "ok",
        version: "0.8.1",
        internal_schema_version: 4,
      });
    }
    if (url.includes("/graphs/ict-knowledge/snapshot")) {
      return json({
        branch: "main",
        manifest_version: 21,
        internal_schema_version: 4,
        tables: [
          table("node:Concept", 226),
          table("node:Source", 53),
          table("edge:ReferencesConcept", 1508),
          table("edge:CitesSource", 432),
        ],
      });
    }
    if (url.endsWith("/graphs/ict-knowledge/queries")) {
      return json({
        queries: [
          { name: "get_concept", tool_name: "get_concept", mutation: false, params: [] },
          { name: "search_concepts", tool_name: "search_concepts", mutation: false, params: [] },
        ],
      });
    }
    return new Response("not found", { status: 404 });
  };

  const status = await readGraphStatus(
    createGraphClient(config, fetchImpl),
    config,
  );

  assert.equal(status.compatible, true);
  assert.equal(status.nodeCount, 279);
  assert.equal(status.edgeCount, 1940);
  assert.equal(status.queryCount, 2);
  assert.equal(status.manifestVersion, 21);
  assert.ok(requests.some(({ url }) => url.includes("/graphs/ict-knowledge/")));
  assert.ok(requests.every(({ authorization }) => authorization === "Bearer sdk-secret"));
});

function json(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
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

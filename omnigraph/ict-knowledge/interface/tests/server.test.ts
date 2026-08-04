import assert from "node:assert/strict";
import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";

import type { GraphRuntimeConfig } from "../src/config.js";
import { createInterfaceServer } from "../src/server.js";

test("BFF serves the notebook shell without exposing the token and injects it upstream", async (t) => {
  const secret = "never-render-this-token";
  let proxiedAuthorization: string | undefined;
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
        ],
      });
      return;
    }

    proxiedAuthorization = request.headers.authorization;
    proxiedPath = path;
    sendJson(response, { rows: [], columns: [], row_count: 0 });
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
  };
  const app = createInterfaceServer({ config });
  const appUrl = await listen(app);
  t.after(() => close(app));

  const index = await fetch(`${appUrl}/`).then((response) => response.text());
  assert.match(index, /Concept<br>Signal Atlas/);
  assert.match(index, /neo-industrial\.css/);
  assert.match(index, /window\.__DASHBOOK__/);
  assert.doesNotMatch(index, new RegExp(secret));

  const statusResponse = await fetch(`${appUrl}/api/status`);
  const status = (await statusResponse.json()) as Record<string, unknown>;
  assert.equal(statusResponse.status, 200);
  assert.equal(status["compatible"], true);
  assert.equal(status["nodeCount"], 226);
  assert.equal(status["edgeCount"], 1508);
  assert.equal(status["queryCount"], 1);

  const proxyResponse = await fetch(
    `${appUrl}/og/graphs/ict-knowledge/queries/get_concept`,
    {
      method: "POST",
      headers: {
        authorization: "Bearer attacker-value",
        "content-type": "application/json",
      },
      body: JSON.stringify({ params: { id: "fair-value-gap" } }),
    },
  );
  assert.equal(proxyResponse.status, 200);
  assert.equal(proxiedAuthorization, `Bearer ${secret}`);
  assert.equal(proxiedPath, "/graphs/ict-knowledge/queries/get_concept");

  const sameOriginResponse = await fetch(
    `${appUrl}/og//attacker.invalid/steal?probe=1`,
  );
  assert.equal(sameOriginResponse.status, 200);
  assert.equal(proxiedPath, "/attacker.invalid/steal?probe=1");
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

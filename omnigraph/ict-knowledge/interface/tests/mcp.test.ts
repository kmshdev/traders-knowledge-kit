import assert from "node:assert/strict";
import test from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { createMcpServer } from "../src/mcp.js";

test("MCP entrypoint completes initialization and publishes the Omnigraph tools", async () => {
  const server = createMcpServer({
    baseUrl: "http://127.0.0.1:8080",
    graphId: "ict-knowledge",
    branch: "main",
    token: "local-test",
    host: "127.0.0.1",
    port: 0,
    requestTimeoutMs: 5_000,
  });
  const client = new Client({ name: "trace-contract-test", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  try {
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name);

    assert.ok(names.includes("health"));
    assert.ok(names.includes("snapshot"));
    assert.ok(names.includes("query"));
    assert.ok(names.includes("mutate"));
    assert.ok(names.includes("branches_merge"));
  } finally {
    await client.close();
    await server.close();
  }
});

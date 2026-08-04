import { pathToFileURL } from "node:url";

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createOmnigraphMcpServer } from "@modernrelay/omnigraph-mcp";

import { loadRuntimeConfig, type GraphRuntimeConfig } from "./config.js";

export function createMcpServer(config: GraphRuntimeConfig) {
  return createOmnigraphMcpServer({
    baseUrl: config.baseUrl,
    graphId: config.graphId,
    defaultBranch: config.branch,
    ...(config.token ? { token: config.token } : {}),
  });
}

async function main(): Promise<void> {
  const server = createMcpServer(loadRuntimeConfig());
  await server.connect(new StdioServerTransport());
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}

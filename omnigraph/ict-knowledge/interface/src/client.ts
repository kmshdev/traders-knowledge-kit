import Omnigraph, {
  SERVER_VERSION,
  type FetchLike,
  type SnapshotTable,
} from "@modernrelay/omnigraph";

import type { GraphRuntimeConfig } from "./config.js";

export interface GraphStatus {
  readonly status: string;
  readonly compatible: boolean;
  readonly serverVersion: string;
  readonly sdkVersion: string;
  readonly internalSchemaVersion: number;
  readonly graphId: string;
  readonly branch: string;
  readonly manifestVersion: number;
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly queryCount: number;
}

export function createGraphClient(
  config: GraphRuntimeConfig,
  fetchImpl?: FetchLike,
): Omnigraph {
  return new Omnigraph({
    baseUrl: config.baseUrl,
    graphId: config.graphId,
    ...(config.token ? { token: config.token } : {}),
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  });
}

export function sameReleaseLine(
  serverVersion: string,
  sdkVersion = SERVER_VERSION,
): boolean {
  return releaseLine(serverVersion) === releaseLine(sdkVersion);
}

export async function readGraphStatus(
  client: Omnigraph,
  config: GraphRuntimeConfig,
): Promise<GraphStatus> {
  // Health is intentionally sequential. When the origin is unreachable, do
  // not fan one readiness check out into two additional doomed requests.
  const health = await client.health();
  const [snapshot, catalog] = await Promise.all([
    client.snapshot({ branch: config.branch }),
    client.queries.list(),
  ]);

  return {
    status: health.status,
    compatible: sameReleaseLine(health.version),
    serverVersion: health.version,
    sdkVersion: SERVER_VERSION,
    internalSchemaVersion: health.internalSchemaVersion,
    graphId: config.graphId,
    branch: snapshot.branch,
    manifestVersion: snapshot.manifestVersion,
    nodeCount: tableRows(snapshot.tables, "node:"),
    edgeCount: tableRows(snapshot.tables, "edge:"),
    queryCount: catalog.queries.length,
  };
}

function releaseLine(version: string): string {
  const match = /^(\d+)\.(\d+)(?:\.|$)/.exec(version);
  if (!match) return "invalid";
  return `${match[1]}.${match[2]}`;
}

function tableRows(tables: readonly SnapshotTable[], prefix: string): number {
  return tables.reduce(
    (total, table) =>
      table.tableKey.startsWith(prefix) ? total + table.rowCount : total,
    0,
  );
}

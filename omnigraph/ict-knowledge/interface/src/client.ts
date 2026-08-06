import Omnigraph, {
  SERVER_VERSION,
  type FetchLike,
  type SnapshotTable,
} from "@modernrelay/omnigraph";

import type { GraphRuntimeConfig } from "./config.js";

export const MAX_GRAPH_RESPONSE_BODY = 8 * 1024 * 1024;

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
  const baseFetch = fetchImpl ?? globalThis.fetch;
  return new Omnigraph({
    baseUrl: config.baseUrl,
    graphId: config.graphId,
    ...(config.token ? { token: config.token } : {}),
    fetch: async (input, init) => {
      const response = await fetchWithDeadline(
        baseFetch,
        input,
        init,
        config.requestTimeoutMs,
      );
      if (response.body === null) return response;
      const body = await readBodyWithDeadline(
        response.body,
        config.requestTimeoutMs,
        MAX_GRAPH_RESPONSE_BODY,
      );
      return new Response(body, response);
    },
  });
}

export async function readBodyWithDeadline(
  body: ReadableStream<Uint8Array>,
  timeoutMs: number,
  maxBytes: number,
  callerSignal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const controller = new AbortController();
  const abortFromCaller = (): void => {
    controller.abort(callerSignal?.reason);
  };
  if (callerSignal?.aborted) abortFromCaller();
  else callerSignal?.addEventListener("abort", abortFromCaller, { once: true });

  const timeoutError = new Error(
    `graph origin response body timed out after ${timeoutMs}ms`,
  );
  timeoutError.name = "TimeoutError";
  const timer = setTimeout(() => controller.abort(timeoutError), timeoutMs);
  let rejectOnAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectOnAbort = (): void => reject(controller.signal.reason ?? timeoutError);
    if (controller.signal.aborted) rejectOnAbort();
    else controller.signal.addEventListener("abort", rejectOnAbort, { once: true });
  });

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let completed = false;
  let size = 0;
  try {
    while (true) {
      const chunk = await Promise.race([reader.read(), aborted]);
      if (chunk.done) {
        completed = true;
        break;
      }
      size += chunk.value.byteLength;
      if (size > maxBytes) {
        throw new Error(`graph origin response exceeds ${maxBytes} bytes`);
      }
      chunks.push(chunk.value);
    }
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
    if (rejectOnAbort) {
      controller.signal.removeEventListener("abort", rejectOnAbort);
    }
    if (!completed) {
      void reader.cancel("graph origin response admission failed").catch(() => undefined);
    }
    reader.releaseLock();
  }

  const joined = new Uint8Array(new ArrayBuffer(size));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return joined;
}

export async function fetchWithDeadline(
  fetchImpl: FetchLike,
  input: Parameters<FetchLike>[0],
  init: Parameters<FetchLike>[1],
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const callerSignal = init?.signal ??
    (input instanceof Request ? input.signal : undefined);
  const abortFromCaller = (): void => {
    controller.abort(callerSignal?.reason);
  };
  if (callerSignal?.aborted) abortFromCaller();
  else callerSignal?.addEventListener("abort", abortFromCaller, { once: true });

  const timeoutError = new Error(
    `graph origin request timed out after ${timeoutMs}ms`,
  );
  timeoutError.name = "TimeoutError";
  const timer = setTimeout(() => controller.abort(timeoutError), timeoutMs);
  let rejectOnAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectOnAbort = (): void => reject(controller.signal.reason ?? timeoutError);
    if (controller.signal.aborted) rejectOnAbort();
    else controller.signal.addEventListener("abort", rejectOnAbort, { once: true });
  });

  try {
    return await Promise.race([
      fetchImpl(input, { ...init, signal: controller.signal }),
      aborted,
    ]);
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
    if (rejectOnAbort) {
      controller.signal.removeEventListener("abort", rejectOnAbort);
    }
  }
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

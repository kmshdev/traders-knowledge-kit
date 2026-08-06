export interface GraphRuntimeConfig {
  readonly baseUrl: string;
  readonly graphId: string;
  readonly branch: string;
  readonly token?: string;
  readonly edgeSharedSecret?: string;
  readonly host: string;
  readonly port: number;
}

const DEFAULTS = {
  baseUrl: "http://127.0.0.1:8080",
  graphId: "ict-knowledge",
  branch: "main",
  host: "127.0.0.1",
  port: 4321,
} as const;

export function loadRuntimeConfig(
  env: Readonly<NodeJS.ProcessEnv> = process.env,
): GraphRuntimeConfig {
  const baseUrl = normalizedUrl(
    env["OMNIGRAPH_BASE_URL"] ?? DEFAULTS.baseUrl,
  );
  const graphId = requiredValue(
    env["OMNIGRAPH_GRAPH_ID"] ?? DEFAULTS.graphId,
    "OMNIGRAPH_GRAPH_ID",
  );
  const branch = requiredValue(
    env["OMNIGRAPH_DEFAULT_BRANCH"] ?? DEFAULTS.branch,
    "OMNIGRAPH_DEFAULT_BRANCH",
  );
  const host = requiredValue(
    env["INTERFACE_HOST"] ?? DEFAULTS.host,
    "INTERFACE_HOST",
  );
  const portSource = env["INTERFACE_PORT"] ?? env["PORT"];
  const port = parsePort(
    portSource,
    env["INTERFACE_PORT"] === undefined && env["PORT"] !== undefined
      ? "PORT"
      : "INTERFACE_PORT",
  );
  const token = env["OMNIGRAPH_TOKEN"]?.trim();
  const edgeSharedSecret = env["EDGE_SHARED_SECRET"]?.trim();

  return {
    baseUrl,
    graphId,
    branch,
    host,
    port,
    ...(token ? { token } : {}),
    ...(edgeSharedSecret ? { edgeSharedSecret } : {}),
  };
}

function normalizedUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("OMNIGRAPH_BASE_URL must be an absolute http(s) URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("OMNIGRAPH_BASE_URL must use http or https");
  }
  parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return parsed.toString().replace(/\/$/, "");
}

function requiredValue(value: string, name: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${name} must not be empty`);
  return normalized;
}

function parsePort(value: string | undefined, name: string): number {
  if (value === undefined || value.trim() === "") return DEFAULTS.port;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65_535) {
    throw new Error(`${name} must be an integer from 0 through 65535`);
  }
  return parsed;
}

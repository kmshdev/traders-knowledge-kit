export interface GraphRuntimeConfig {
  readonly baseUrl: string;
  readonly graphId: string;
  readonly branch: string;
  readonly token?: string;
  readonly edgeSharedSecret?: string;
  readonly publicAppUrl?: string;
  readonly publicRedirectHosts?: readonly string[];
  readonly host: string;
  readonly port: number;
  readonly requestTimeoutMs: number;
}

const DEFAULTS = {
  baseUrl: "http://127.0.0.1:8080",
  graphId: "ict-knowledge",
  branch: "main",
  host: "127.0.0.1",
  port: 4321,
  requestTimeoutMs: 5_000,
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
  const requestTimeoutMs = parsePositiveInteger(
    env["OMNIGRAPH_REQUEST_TIMEOUT_MS"],
    "OMNIGRAPH_REQUEST_TIMEOUT_MS",
    DEFAULTS.requestTimeoutMs,
  );
  const token = env["OMNIGRAPH_TOKEN"]?.trim();
  const edgeSharedSecret = env["EDGE_SHARED_SECRET"]?.trim();
  const publicAppUrlSource = env["PUBLIC_APP_URL"]?.trim();
  const publicRedirectHostsSource = env["PUBLIC_REDIRECT_HOSTS"]?.trim();
  if (Boolean(publicAppUrlSource) !== Boolean(publicRedirectHostsSource)) {
    throw new Error(
      "PUBLIC_APP_URL and PUBLIC_REDIRECT_HOSTS must be configured together",
    );
  }
  const publicAppUrl = publicAppUrlSource
    ? normalizedPublicAppUrl(publicAppUrlSource)
    : undefined;
  const publicRedirectHosts = publicRedirectHostsSource
    ? normalizedRedirectHosts(publicRedirectHostsSource)
    : undefined;

  return {
    baseUrl,
    graphId,
    branch,
    host,
    port,
    requestTimeoutMs,
    ...(token ? { token } : {}),
    ...(edgeSharedSecret ? { edgeSharedSecret } : {}),
    ...(publicAppUrl ? { publicAppUrl } : {}),
    ...(publicRedirectHosts ? { publicRedirectHosts } : {}),
  };
}

function normalizedPublicAppUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("PUBLIC_APP_URL must be an absolute HTTPS URL");
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.pathname !== "/" ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    throw new Error("PUBLIC_APP_URL must be an HTTPS origin URL");
  }
  return `${parsed.origin}/`;
}

function normalizedRedirectHosts(value: string): readonly string[] {
  const hosts = value.split(",").map((host) => host.trim().toLowerCase());
  if (
    hosts.length === 0 ||
    hosts.some(
      (host) =>
        host === "" ||
        host.includes(":") ||
        !/^[a-z0-9.-]+$/.test(host) ||
        host.startsWith(".") ||
        host.endsWith("."),
    )
  ) {
    throw new Error(
      "PUBLIC_REDIRECT_HOSTS must be a comma-separated list of hostnames without ports",
    );
  }
  return [...new Set(hosts)];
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

function parsePositiveInteger(
  value: string | undefined,
  name: string,
  fallback: number,
): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 120_000) {
    throw new Error(`${name} must be an integer from 1 through 120000`);
  }
  return parsed;
}

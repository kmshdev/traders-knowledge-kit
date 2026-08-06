import { PUBLIC_STORED_READ_QUERIES } from "./public-query-contract.js";

interface SecretBindings {
  readonly EDGE_SHARED_SECRET: string;
}

type RuntimeEnv = Env & SecretBindings;

class EdgeSetupError extends Error {
  constructor(readonly code: "headers" | "invalid_url" | "missing_secret" | "request") {
    super(code);
  }
}

export interface EdgeCachePolicy {
  readonly browserTtl: number;
  readonly edgeTtl: number;
  readonly kind: "asset" | "document" | "status";
}

const STRIPPED_REQUEST_HEADERS = [
  "authorization",
  "cf-connecting-ip",
  "cf-ray",
  "forwarded",
  "host",
  "x-edge-auth",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
] as const;
const PUBLIC_GRAPH_ID = "ict-knowledge";

const worker = {
  async fetch(request, env, ctx): Promise<Response> {
    const startedAt = Date.now();
    if (!isAllowedEdgeRequest(request)) {
      return decorateResponse(new Response("404 Not Found", { status: 404 }), "BYPASS", startedAt);
    }
    let failureStage: "request" | "fetch" = "request";
    const policy = cachePolicy(request);
    const cacheKey = policy ? buildCacheKey(request, env.ASSET_VERSION, policy) : null;

    if (cacheKey) {
      const cached = await caches.default.match(cacheKey);
      if (cached) {
        return decorateResponse(
          request.method === "HEAD" ? new Response(null, cached) : cached,
          "HIT",
          startedAt,
        );
      }
    }

    try {
      const upstreamRequest = buildOriginRequest(
        request,
        env.ORIGIN_URL,
        env.EDGE_SHARED_SECRET,
      );
      failureStage = "fetch";
      const upstream = await fetch(upstreamRequest);
      const response = request.method === "HEAD"
        ? withoutCaching(upstream)
        : withCachePolicy(upstream, policy);

      if (request.method === "GET" && cacheKey && policy && response.ok) {
        const stored = new Response(response.body, response);
        stored.headers.delete("set-cookie");
        ctx.waitUntil(caches.default.put(cacheKey, stored.clone()));
        return decorateResponse(stored, "MISS", startedAt);
      }

      return decorateResponse(response, "BYPASS", startedAt);
    } catch (error: unknown) {
      console.error(
        JSON.stringify({
          event: "origin_fetch_failed",
          stage: failureStage,
          code: error instanceof EdgeSetupError ? error.code : "unknown",
          method: request.method,
          path: new URL(request.url).pathname,
          message: error instanceof Error ? error.message : "unknown origin error",
        }),
      );
      return decorateResponse(
        Response.json(
          {
            status: "unavailable",
            error: "origin request failed",
          },
          { status: 502 },
        ),
        "BYPASS",
        startedAt,
      );
    }
  },
} satisfies ExportedHandler<RuntimeEnv>;

export default worker;

export function isAllowedEdgeRequest(request: Request): boolean {
  const { pathname } = new URL(request.url);
  try {
    if (decodeURIComponent(pathname).toLowerCase().endsWith(".map")) return false;
  } catch {
    return false;
  }
  if (pathname !== "/og" && !pathname.startsWith("/og/")) return true;

  const graphRoot = `/og/graphs/${PUBLIC_GRAPH_ID}`;
  if (pathname === `${graphRoot}/branches`) return request.method === "GET";
  if (pathname === `${graphRoot}/queries`) {
    return request.method === "GET" || request.method === "HEAD";
  }
  if (request.method !== "POST" || !pathname.startsWith(`${graphRoot}/queries/`)) {
    return false;
  }
  const queryName = pathname.slice(`${graphRoot}/queries/`.length);
  return PUBLIC_STORED_READ_QUERIES.has(queryName);
}

export function cachePolicy(request: Request): EdgeCachePolicy | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);

  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname === "/neo-industrial.css" ||
    url.pathname === "/neo-industrial.js"
  ) {
    return { kind: "asset", browserTtl: 3600, edgeTtl: 86_400 };
  }

  if (url.pathname.startsWith("/visual-lab/assets/")) {
    return { kind: "asset", browserTtl: 0, edgeTtl: 86_400 };
  }

  if (url.pathname === "/notebook.yaml") {
    return { kind: "document", browserTtl: 300, edgeTtl: 3600 };
  }

  if (
    url.pathname === "/visual-lab" ||
    url.pathname === "/visual-lab/"
  ) {
    const step = url.searchParams.get("step");
    if (step !== null && !/^[1-7]$/.test(step)) return null;
    return { kind: "document", browserTtl: 60, edgeTtl: 300 };
  }

  if (url.pathname === "/api/status" && url.searchParams.get("soft") === "1") {
    return { kind: "status", browserTtl: 0, edgeTtl: 5 };
  }

  return null;
}

export function buildCacheKey(
  request: Request,
  assetVersion: string,
  policy: EdgeCachePolicy,
): Request {
  const url = new URL(request.url);
  if (policy.kind === "document") {
    const step =
      url.pathname === "/visual-lab" || url.pathname === "/visual-lab/"
        ? url.searchParams.get("step")
        : null;
    url.search = "";
    if (step) url.searchParams.set("step", step);
  }
  if (policy.kind === "asset") url.search = "";
  if (policy.kind === "status") url.search = "?soft=1";
  url.searchParams.set("__ict_edge_version", assetVersion);
  return new Request(url, { method: "GET" });
}

export function buildOriginRequest(
  request: Request,
  originUrl: string,
  edgeSharedSecret: string,
): Request {
  if (!edgeSharedSecret) throw new EdgeSetupError("missing_secret");
  let incoming: URL;
  let origin: URL;
  try {
    incoming = new URL(request.url);
    origin = new URL(originUrl);
  } catch {
    throw new EdgeSetupError("invalid_url");
  }
  if (origin.protocol !== "https:" && origin.protocol !== "http:") {
    throw new Error("ORIGIN_URL must use http or https");
  }
  const basePath = origin.pathname.replace(/\/+$/, "");
  origin.pathname = `${basePath}${incoming.pathname}`;
  origin.search = incoming.search;
  origin.hash = "";

  let headers: Headers;
  try {
    headers = new Headers(request.headers);
    for (const name of STRIPPED_REQUEST_HEADERS) headers.delete(name);
    headers.set("x-edge-auth", edgeSharedSecret);
  } catch {
    throw new EdgeSetupError("headers");
  }

  const init: RequestInit = {
    method: request.method,
    headers,
    body:
      request.method === "GET" || request.method === "HEAD"
        ? undefined
        : request.body,
    redirect: "manual",
  };
  if (init.body === undefined) {
    try {
      return new Request(origin, init);
    } catch {
      throw new EdgeSetupError("request");
    }
  }

  try {
    return new Request(origin, { ...init, duplex: "half" } as RequestInit & {
      duplex: "half";
    });
  } catch {
    try {
      return new Request(origin, init);
    } catch {
      throw new EdgeSetupError("request");
    }
  }
}

function withCachePolicy(
  upstream: Response,
  policy: EdgeCachePolicy | null,
): Response {
  if (!policy || !upstream.ok) return upstream;
  const response = new Response(upstream.body, upstream);
  response.headers.set(
    "cache-control",
    `public, max-age=${policy.browserTtl}, s-maxage=${policy.edgeTtl}`,
  );
  response.headers.set("cdn-cache-control", `max-age=${policy.edgeTtl}`);
  return response;
}

function withoutCaching(upstream: Response): Response {
  const response = new Response(upstream.body, upstream);
  // Cloudflare's CDN may cache a HEAD response independently of the Worker
  // Cache API. A cached bodyless HEAD can then be selected for the shared GET
  // cache key, so every HEAD response must remain non-cacheable.
  response.headers.set("cache-control", "no-store");
  response.headers.set("cdn-cache-control", "no-store");
  return response;
}

function decorateResponse(
  response: Response,
  cacheStatus: "BYPASS" | "HIT" | "MISS",
  startedAt: number,
): Response {
  const decorated = new Response(response.body, response);
  decorated.headers.set("x-ict-edge-cache", cacheStatus);
  decorated.headers.set("server-timing", `ict-edge;dur=${Date.now() - startedAt}`);
  decorated.headers.set("x-content-type-options", "nosniff");
  decorated.headers.set("referrer-policy", "no-referrer");
  return decorated;
}

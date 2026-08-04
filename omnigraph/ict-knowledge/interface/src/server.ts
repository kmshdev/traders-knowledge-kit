import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http, {
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { FetchLike } from "@modernrelay/omnigraph";

import { createGraphClient, readGraphStatus } from "./client.js";
import { loadRuntimeConfig, type GraphRuntimeConfig } from "./config.js";

const MAX_PROXY_BODY = 2 * 1024 * 1024;
const MIME: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".yaml": "text/yaml; charset=utf-8",
  ".yml": "text/yaml; charset=utf-8",
};

export interface InterfaceServerOptions {
  readonly config: GraphRuntimeConfig;
  readonly notebookPath?: string;
  readonly publicDir?: string;
  readonly webDist?: string;
  readonly fetch?: FetchLike;
}

export function createInterfaceServer(options: InterfaceServerOptions): Server {
  const paths = resolvePaths(options);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const client = createGraphClient(options.config, fetchImpl);

  return http.createServer((request, response) => {
    applySecurityHeaders(response);
    void routeRequest(
      request,
      response,
      options.config,
      paths,
      client,
      fetchImpl,
    ).catch((error: unknown) => {
      if (response.headersSent) {
        response.end();
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`[trace-interface] ${message}\n`);
      sendJson(response, 500, { error: "interface request failed" });
    });
  });
}

export async function startInterfaceServer(
  options: InterfaceServerOptions,
): Promise<Server> {
  const server = createInterfaceServer(options);
  await new Promise<void>((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(options.config.port, options.config.host, () => {
      server.off("error", reject);
      resolvePromise();
    });
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  process.stdout.write(
    `TRACE knowledge interface → http://${options.config.host}:${port}\n` +
      `graph ${options.config.graphId} / branch ${options.config.branch}\n`,
  );
  return server;
}

interface ResolvedPaths {
  readonly notebookPath: string;
  readonly publicDir: string;
  readonly webDist: string;
}

function resolvePaths(options: InterfaceServerOptions): ResolvedPaths {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  return {
    notebookPath:
      options.notebookPath ?? join(packageRoot, "ict-knowledge.notebook.yaml"),
    publicDir: options.publicDir ?? join(packageRoot, "public"),
    webDist: options.webDist ?? resolveNotebookWebDist(),
  };
}

function resolveNotebookWebDist(): string {
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("@modernrelay/notebook/package.json");
  return join(dirname(manifest), "web-dist");
}

async function routeRequest(
  request: IncomingMessage,
  response: ServerResponse,
  config: GraphRuntimeConfig,
  paths: ResolvedPaths,
  client: ReturnType<typeof createGraphClient>,
  fetchImpl: FetchLike,
): Promise<void> {
  const method = request.method ?? "GET";
  const requestUrl = request.url ?? "/";
  let url: URL;
  try {
    url = new URL(requestUrl, "http://trace-interface.local");
  } catch {
    sendText(response, 400, "400 Bad Request");
    return;
  }

  if (url.pathname === "/api/status") {
    if (method !== "GET") {
      methodNotAllowed(response, "GET");
      return;
    }
    try {
      const status = await readGraphStatus(client, config);
      sendJson(response, status.compatible ? 200 : 502, status);
    } catch {
      sendJson(response, 503, {
        status: "unavailable",
        compatible: false,
        graphId: config.graphId,
      });
    }
    return;
  }

  if (url.pathname === "/og" || url.pathname.startsWith("/og/")) {
    await proxyOmnigraph(request, response, config, fetchImpl);
    return;
  }

  if (method !== "GET" && method !== "HEAD") {
    methodNotAllowed(response, "GET, HEAD");
    return;
  }

  if (url.pathname === "/notebook.yaml") {
    await sendFile(response, paths.notebookPath, method === "HEAD");
    return;
  }

  if (
    url.pathname === "/neo-industrial.css" ||
    url.pathname === "/neo-industrial.js"
  ) {
    const file = safeJoin(paths.publicDir, url.pathname);
    if (!file) {
      sendText(response, 404, "404 Not Found");
      return;
    }
    await sendFile(response, file, method === "HEAD");
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    const file = safeJoin(paths.webDist, url.pathname);
    if (file && (await isFile(file))) {
      await sendFile(response, file, method === "HEAD");
      return;
    }
    sendText(response, 404, "404 Not Found");
    return;
  }

  await sendIndex(response, paths.webDist, config, method === "HEAD");
}

async function sendIndex(
  response: ServerResponse,
  webDist: string,
  config: GraphRuntimeConfig,
  headOnly: boolean,
): Promise<void> {
  const source = await readFile(join(webDist, "index.html"), "utf8");
  const pageConfig = JSON.stringify({
    notebook: "/notebook.yaml",
    server: "/og",
    graph: config.graphId,
    branch: config.branch,
    canPersistLayout: false,
  }).replace(/</g, "\\u003c");

  const appearance =
    "<script>(function(){var k='dashbook:appearance:v1';" +
    "try{if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify({uiFont:'inter',monoFont:'jetbrains',theme:'dark'}));}}catch(e){}" +
    "document.documentElement.classList.add('dark');})();</script>";
  const additions =
    `<meta name="theme-color" content="#20221f">` +
    `<link rel="stylesheet" href="/neo-industrial.css">` +
    `<script>window.__DASHBOOK__=${pageConfig}</script>` +
    appearance;
  const shell = industrialShell(config);

  const html = source
    .replace("</head>", `${additions}</head>`)
    .replace(/<body([^>]*)>/, (body) => `${body}${shell.header}`)
    .replace("</body>", `${shell.footer}<script src="/neo-industrial.js"></script></body>`);
  sendBuffer(response, 200, "text/html; charset=utf-8", Buffer.from(html), headOnly);
}

function industrialShell(config: GraphRuntimeConfig): {
  readonly header: string;
  readonly footer: string;
} {
  const graphId = escapeHtml(config.graphId);
  const branch = escapeHtml(config.branch);
  return {
    header: `
<header class="neo-masthead" aria-label="TRACE system status">
  <div class="neo-classification"><span>DEFINITIONAL INTELLIGENCE</span><span>FIELD SYSTEM // ACTIVE</span><span>TRACE KNOWLEDGE UNIT</span></div>
  <div class="neo-identity">
    <a class="neo-mark" href="/" aria-label="TRACE home"><span aria-hidden="true">T</span><b>TRACE</b></a>
    <div class="neo-title-block"><p>ICT KNOWLEDGE OPERATIONS</p><h1>Concept<br>Signal Atlas<sup>®</sup></h1></div>
    <dl class="neo-telemetry">
      <div><dt>SERVER</dt><dd id="neo-server-version">CALIBRATING</dd></div>
      <div><dt>GRAPH</dt><dd>${graphId}</dd></div>
      <div><dt>BRANCH</dt><dd>${branch}</dd></div>
      <div><dt>ENTITIES</dt><dd id="neo-node-count">—</dd></div>
      <div><dt>RELATIONS</dt><dd id="neo-edge-count">—</dd></div>
      <div><dt>CATALOG</dt><dd id="neo-query-count">—</dd></div>
    </dl>
  </div>
  <div class="neo-system-line"><span><i id="neo-status-light" aria-hidden="true"></i><b id="neo-status-label">SYSTEM LINK / INITIALIZING</b></span><span>READ-ONLY NOTEBOOK LENSES</span><span>UNIT ID / ICT-2026-TRACE</span></div>
</header>`,
    footer: `
<footer class="neo-footer"><span>ALL TIMES // NEW YORK</span><span>CANONICAL SOURCE // MARKDOWN</span><span>OMNIGRAPH ${graphId.toUpperCase()}</span></footer>`,
  };
}

async function proxyOmnigraph(
  request: IncomingMessage,
  response: ServerResponse,
  config: GraphRuntimeConfig,
  fetchImpl: FetchLike,
): Promise<void> {
  const raw = request.url ?? "/og";
  const incoming = new URL(raw, "http://trace-interface.local");
  const upstreamPath = incoming.pathname.slice("/og".length).replace(/^\/+/, "");
  const target = new URL(config.baseUrl);
  const basePath = target.pathname.replace(/\/+$/, "");
  target.pathname = `${basePath}/${upstreamPath}`;
  target.search = incoming.search;
  target.hash = "";
  const headers = new Headers();

  for (const [name, value] of Object.entries(request.headers)) {
    const lower = name.toLowerCase();
    if (
      value === undefined ||
      lower === "authorization" ||
      lower === "connection" ||
      lower === "content-length" ||
      lower === "host" ||
      lower === "proxy-authorization" ||
      lower === "transfer-encoding"
    ) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else {
      headers.set(name, value);
    }
  }
  if (config.token) headers.set("authorization", `Bearer ${config.token}`);

  const method = request.method ?? "GET";
  const body = method === "GET" || method === "HEAD" ? undefined : await readBody(request);
  const init: RequestInit = { method, headers, redirect: "manual" };
  if (body && body.byteLength > 0) init.body = new Uint8Array(body);

  const upstream = await fetchImpl(target, init);
  const payload = Buffer.from(await upstream.arrayBuffer());
  const responseHeaders: Record<string, string> = {};
  for (const name of ["content-type", "x-request-id", "cache-control"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders[name] = value;
  }
  responseHeaders["content-length"] = String(payload.byteLength);
  response.writeHead(upstream.status, responseHeaders);
  response.end(payload);
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > MAX_PROXY_BODY) {
      throw new Error("proxied request body exceeds 2 MiB");
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

async function sendFile(
  response: ServerResponse,
  file: string,
  headOnly: boolean,
): Promise<void> {
  const info = await stat(file);
  if (!info.isFile()) {
    sendText(response, 404, "404 Not Found");
    return;
  }
  const contentType = MIME[extname(file).toLowerCase()] ?? "application/octet-stream";
  response.writeHead(200, {
    "content-type": contentType,
    "content-length": String(info.size),
    "cache-control": file.includes(`${sep}assets${sep}`)
      ? "public, max-age=31536000, immutable"
      : "no-store",
  });
  if (headOnly) {
    response.end();
    return;
  }
  await new Promise<void>((resolvePromise, reject) => {
    const stream = createReadStream(file);
    stream.once("error", reject);
    response.once("finish", resolvePromise);
    stream.pipe(response);
  });
}

function safeJoin(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const joined = normalize(join(root, decoded));
  return joined === root || joined.startsWith(`${root}${sep}`) ? joined : null;
}

async function isFile(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

function applySecurityHeaders(response: ServerResponse): void {
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("referrer-policy", "no-referrer");
  response.setHeader("x-frame-options", "DENY");
  response.setHeader("cross-origin-resource-policy", "same-origin");
}

function methodNotAllowed(response: ServerResponse, allow: string): void {
  response.setHeader("allow", allow);
  sendText(response, 405, "405 Method Not Allowed");
}

function sendJson(
  response: ServerResponse,
  status: number,
  value: unknown,
): void {
  const body = Buffer.from(`${JSON.stringify(value)}\n`);
  sendBuffer(response, status, "application/json; charset=utf-8", body, false);
}

function sendText(response: ServerResponse, status: number, value: string): void {
  sendBuffer(
    response,
    status,
    "text/plain; charset=utf-8",
    Buffer.from(value),
    false,
  );
}

function sendBuffer(
  response: ServerResponse,
  status: number,
  contentType: string,
  body: Buffer,
  headOnly: boolean,
): void {
  response.writeHead(status, {
    "content-type": contentType,
    "content-length": String(body.byteLength),
    "cache-control": "no-store",
  });
  response.end(headOnly ? undefined : body);
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

async function main(): Promise<void> {
  const server = await startInterfaceServer({ config: loadRuntimeConfig() });
  const close = (): void => {
    server.close(() => process.exit(0));
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}

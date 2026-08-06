import { timingSafeEqual } from "node:crypto";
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

import {
  createGraphClient,
  fetchWithDeadline,
  MAX_GRAPH_RESPONSE_BODY,
  readBodyWithDeadline,
  readGraphStatus,
} from "./client.js";
import { loadRuntimeConfig, type GraphRuntimeConfig } from "./config.js";
import {
  GraphAvailabilityGate,
  isGraphAvailable,
} from "./graph-availability.js";
import {
  filterPublicQueryCatalog,
  PUBLIC_STORED_READ_QUERIES,
} from "./public-query-contract.js";
import {
  assertTeachingFixture,
  type TeachingFixture,
} from "./visual-lab-contract.js";
import {
  createTeachingPresentation,
  resolveTeachingStepSelection,
} from "./visual-lab-presenter.js";

const MAX_PROXY_BODY = 2 * 1024 * 1024;
const NEO_INDUSTRIAL_ASSET_VERSION = "2026-08-06.2";
const MIME: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".yaml": "text/yaml; charset=utf-8",
  ".yml": "text/yaml; charset=utf-8",
};
const NEW_YORK_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export interface InterfaceServerOptions {
  readonly config: GraphRuntimeConfig;
  readonly fixtureDir?: string;
  readonly notebookPath?: string;
  readonly publicDir?: string;
  readonly visualLabDist?: string;
  readonly webDist?: string;
  readonly fetch?: FetchLike;
}

export function createInterfaceServer(options: InterfaceServerOptions): Server {
  const paths = resolvePaths(options);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const upstreamFetch: FetchLike = (input, init) =>
    fetchWithDeadline(
      fetchImpl,
      input,
      init,
      options.config.requestTimeoutMs,
    );
  const client = createGraphClient(options.config, fetchImpl);
  const graphAvailability = new GraphAvailabilityGate(
    options.config.graphId,
    () => readGraphStatus(client, options.config),
  );
  let admittedTeachingFixture: Promise<TeachingFixture> | undefined;
  const getTeachingFixture = async (): Promise<TeachingFixtureResult> => {
    admittedTeachingFixture ??= loadTeachingFixture(paths.fixtureDir).catch(
      (error: unknown) => {
        admittedTeachingFixture = undefined;
        throw error;
      },
    );
    try {
      return { ok: true, fixture: await admittedTeachingFixture };
    } catch {
      return { ok: false };
    }
  };

  return http.createServer((request, response) => {
    applySecurityHeaders(response);
    void routeRequest(
      request,
      response,
      options.config,
      paths,
      upstreamFetch,
        getTeachingFixture,
      graphAvailability,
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
  readonly fixtureDir: string;
  readonly notebookPath: string;
  readonly publicDir: string;
  readonly visualLabDist: string;
  readonly webDist: string;
}

function resolvePaths(options: InterfaceServerOptions): ResolvedPaths {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  return {
    fixtureDir: options.fixtureDir ?? join(packageRoot, "fixtures"),
    notebookPath:
      options.notebookPath ?? join(packageRoot, "ict-knowledge.notebook.yaml"),
    publicDir: options.publicDir ?? join(packageRoot, "public"),
    visualLabDist: options.visualLabDist ?? join(packageRoot, "dist", "public"),
    webDist: options.webDist ?? resolveNotebookWebDist(),
  };
}

function resolveNotebookWebDist(): string {
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("@modernrelay/notebook/package.json");
  return join(dirname(manifest), "web-dist");
}

async function loadTeachingFixture(fixtureDir: string): Promise<TeachingFixture> {
  const value: unknown = JSON.parse(
    await readFile(join(fixtureDir, "teaching-cycle.json"), "utf8"),
  );
  assertTeachingFixture(value);
  return value;
}

type TeachingFixtureResult =
  | { readonly ok: true; readonly fixture: TeachingFixture }
  | { readonly ok: false };

async function routeRequest(
  request: IncomingMessage,
  response: ServerResponse,
  config: GraphRuntimeConfig,
  paths: ResolvedPaths,
  fetchImpl: FetchLike,
  getTeachingFixture: () => Promise<TeachingFixtureResult>,
  graphAvailability: GraphAvailabilityGate,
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

  if (url.pathname === "/livez") {
    if (method !== "GET" && method !== "HEAD") {
      methodNotAllowed(response, "GET, HEAD");
      return;
    }
    const body = JSON.stringify({
      status: "ok",
      service: "ict-knowledge-interface",
    });
    response.writeHead(200, {
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8",
    });
    response.end(method === "HEAD" ? undefined : body);
    return;
  }

  if (url.pathname === "/healthz") {
    if (method !== "GET" && method !== "HEAD") {
      methodNotAllowed(response, "GET, HEAD");
      return;
    }
    await proxyHealth(response, config, fetchImpl, method === "HEAD");
    return;
  }

  const isAuthorized = isAuthorizedEdgeRequest(
    request,
    config.edgeSharedSecret,
  );
  if (!isAuthorized) {
    if (shouldRedirectPublicRoot(request, url, method, config)) {
      sendPublicRedirect(response, config.publicAppUrl!, method === "HEAD");
      return;
    }
    sendText(response, 404, "404 Not Found");
    return;
  }

  if (url.pathname === "/api/status") {
    if (method !== "GET") {
      methodNotAllowed(response, "GET");
      return;
    }
    const status = await graphAvailability.read(url.searchParams.get("fresh") === "1");
    const unavailable = status.status === "unavailable";
    const statusCode = status.compatible ? 200 : unavailable ? 503 : 502;
    sendJson(
      response,
      url.searchParams.get("soft") === "1" ? 200 : statusCode,
      status,
    );
    return;
  }

  if (
    method === "GET" &&
    url.pathname ===
      `/og/graphs/${encodeURIComponent(config.graphId)}/branches`
  ) {
    // The public notebook is intentionally pinned to one protected branch.
    // Do not grant the reader token graph-wide branch-list permission merely
    // to populate Notebook's selector: that would expose short-lived review
    // branch names. Return the configured public branch at the BFF boundary.
    sendJson(response, 200, { branches: [config.branch] });
    return;
  }

  if (url.pathname === "/og" || url.pathname.startsWith("/og/")) {
    if (!isPublicStoredQueryRequest(url.pathname, method, config.graphId)) {
      sendText(response, 404, "404 Not Found");
      return;
    }
    const availability = await graphAvailability.read();
    if (!isGraphAvailable(availability)) {
      sendJson(response, 503, {
        error: "graph origin unavailable",
        graphId: config.graphId,
      });
      return;
    }
    await proxyOmnigraph(
      request,
      response,
      config,
      fetchImpl,
      graphAvailability,
    );
    return;
  }

  if (method !== "GET" && method !== "HEAD") {
    methodNotAllowed(response, "GET, HEAD");
    return;
  }

  if (url.pathname === "/visual-lab" || url.pathname === "/visual-lab/") {
    const fixtureResult = await getTeachingFixture();
    if (!fixtureResult.ok) {
      sendVisualLabUnavailable(response, config, method === "HEAD");
      return;
    }
    sendVisualLab(
      response,
      config,
      fixtureResult.fixture,
      url.searchParams.get("step"),
      method === "HEAD",
    );
    return;
  }

  if (url.pathname.startsWith("/visual-lab/assets/")) {
    const name = url.pathname.slice("/visual-lab/assets/".length);
    const file =
      name === "visual-lab.css"
        ? join(paths.publicDir, name)
        : name === "teaching-cycle.json"
          ? join(paths.fixtureDir, name)
        : name === "visual-lab.js"
            ? join(paths.visualLabDist, name)
            : null;
    if (file && (await isFile(file))) {
      await sendFile(response, file, method === "HEAD");
      return;
    }
    sendText(response, 404, "404 Not Found");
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
    if (
      file &&
      extname(file).toLowerCase() !== ".map" &&
      (await isFile(file))
    ) {
      await sendFile(response, file, method === "HEAD");
      return;
    }
    sendText(response, 404, "404 Not Found");
    return;
  }

  const availability = await graphAvailability.read();
  if (!isGraphAvailable(availability)) {
    sendOfflineIndex(response, config, availability.status, method === "HEAD");
    return;
  }
  await sendIndex(response, paths.webDist, config, method === "HEAD");
}

export function isPublicStoredQueryRequest(
  pathname: string,
  method: string,
  graphId: string,
): boolean {
  const queryRoot = `/og/graphs/${encodeURIComponent(graphId)}/queries`;
  if (pathname === queryRoot) return method === "GET" || method === "HEAD";
  if (method !== "POST" || !pathname.startsWith(`${queryRoot}/`)) return false;
  const queryName = pathname.slice(queryRoot.length + 1);
  return PUBLIC_STORED_READ_QUERIES.has(queryName);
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

  const additions =
    `<meta name="theme-color" content="#efe3cf">` +
    `<link rel="stylesheet" href="${neoIndustrialAsset("css")}">` +
    `<script>window.__DASHBOOK__=${pageConfig}</script>`;
  const shell = industrialShell(config);

  const html = source
    .replace("</head>", `${additions}</head>`)
    .replace(/<body([^>]*)>/, (body) => `${body}${shell.header}`)
    .replace(
      "</body>",
      `${shell.footer}<script src="${neoIndustrialAsset("js")}"></script></body>`,
    );
  sendBuffer(response, 200, "text/html; charset=utf-8", Buffer.from(html), headOnly);
}

function sendOfflineIndex(
  response: ServerResponse,
  config: GraphRuntimeConfig,
  graphStatus: string,
  headOnly: boolean,
): void {
  const state = graphStatus === "unavailable" ? "ORIGIN UNAVAILABLE" : "VERSION DRIFT";
  const shell = industrialShell(
    config,
    graphStatus === "unavailable" ? "unavailable" : "incompatible",
  );
  response.setHeader(
    "content-security-policy",
    "default-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#efe3cf">
  <meta name="description" content="TRACE graph recovery console.">
  <title>Graph recovery · Concept Signal Atlas</title>
  <link rel="stylesheet" href="${neoIndustrialAsset("css")}">
</head>
<body class="neo-recovery-page">
  ${shell.header}
  <main class="neo-recovery" aria-labelledby="recovery-title">
    <p class="neo-recovery-kicker">CONTROLLED DEGRADATION // ${state}</p>
    <h2 id="recovery-title">THE GRAPH IS QUIET.<br>THE KNOWLEDGE IS NOT LOST.</h2>
    <p>The interactive Notebook is held behind a readiness gate so an unavailable origin cannot trigger a cascade of failed queries. Retry the graph connection, or continue into the locally governed Visual Lab.</p>
    <div class="neo-recovery-actions">
      <a href="/">RETRY GRAPH LINK</a>
      <a href="/visual-lab">OPEN VISUAL LAB</a>
    </div>
    <dl class="neo-recovery-telemetry">
      <div><dt>GRAPH</dt><dd>${escapeHtml(config.graphId)}</dd></div>
      <div><dt>BRANCH</dt><dd>${escapeHtml(config.branch)}</dd></div>
      <div><dt>STATE</dt><dd>${state}</dd></div>
    </dl>
  </main>
  ${shell.footer}
</body>
</html>`;
  sendBuffer(response, 503, "text/html; charset=utf-8", Buffer.from(html), headOnly);
}

function sendVisualLabUnavailable(
  response: ServerResponse,
  config: GraphRuntimeConfig,
  headOnly: boolean,
): void {
  response.setHeader(
    "content-security-policy",
    "default-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  );
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#efe3cf">
  <meta name="description" content="Visual Lab recovery state.">
  <title>Visual Lab unavailable · Concept Signal Atlas</title>
  <link rel="stylesheet" href="${neoIndustrialAsset("css")}">
  <link rel="stylesheet" href="/visual-lab/assets/visual-lab.css">
</head>
<body class="visual-lab-page neo-recovery-page">
  <main class="neo-recovery" aria-labelledby="visual-lab-unavailable-title">
    <p class="neo-recovery-kicker">CONTROLLED DEGRADATION // VISUAL LAB UNAVAILABLE</p>
    <h1 id="visual-lab-unavailable-title">VISUAL LAB UNAVAILABLE</h1>
    <p>The governed teaching fixture could not be loaded, so no partial or invented explanation is being shown.</p>
    <div class="neo-recovery-actions">
      <a href="/visual-lab">RETRY VISUAL LAB</a>
      <a href="/">OPEN NOTEBOOK</a>
    </div>
    <dl class="neo-recovery-telemetry">
      <div><dt>GRAPH</dt><dd>${escapeHtml(config.graphId)}</dd></div>
      <div><dt>BRANCH</dt><dd>${escapeHtml(config.branch)}</dd></div>
      <div><dt>STATE</dt><dd>FIXTURE UNAVAILABLE</dd></div>
    </dl>
  </main>
</body>
</html>`;
  sendBuffer(response, 503, "text/html; charset=utf-8", Buffer.from(html), headOnly);
}

function sendVisualLab(
  response: ServerResponse,
  config: GraphRuntimeConfig,
  fixture: TeachingFixture,
  requestedStep: string | null,
  headOnly: boolean,
): void {
  const presentation = createTeachingPresentation(
    fixture,
    resolveTeachingStepSelection(fixture, requestedStep),
  );
  const { provenance, story } = fixture;
  const { reconciliation, step } = presentation;
  const activeCandles = fixture.candles.filter(
    (candle) =>
      candle.time >= step.range.fromTime && candle.time <= step.range.toTime,
  );
  const dataRows = activeCandles
    .map(
      (candle) =>
        `<tr><td>${escapeHtml(formatNewYorkDateTime(candle.time))}</td><td>${candle.open.toFixed(5)}</td><td>${candle.high.toFixed(5)}</td><td>${candle.low.toFixed(5)}</td><td>${candle.close.toFixed(5)}</td></tr>`,
    )
    .join("");
  const previousStep = Math.max(1, step.number - 1);
  const nextStep = Math.min(fixture.steps.length, step.number + 1);
  const graphId = escapeHtml(config.graphId);
  const branch = escapeHtml(config.branch);
  const definitionLinks = presentation.definitionPaths
    .map(
      (path) =>
        `<li><a href="${escapeHtml(`${provenance.canonicalRepository}/${path}`)}" rel="noreferrer">${escapeHtml(definitionLabel(path))}</a></li>`,
    )
    .join("");
  const stepNavigation = presentation.navigation
    .map(
      (item) =>
        `<li><form action="/visual-lab" method="get"><button type="submit" name="step" value="${item.number}" data-step="${item.number}" aria-controls="vl-explainer"${item.active ? ' aria-current="step"' : ""}><b>${String(item.number).padStart(2, "0")}</b><span>${escapeHtml(item.shortTitle.toUpperCase())}</span></button></form></li>`,
    )
    .join("");
  response.setHeader(
    "content-security-policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  );
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#efe3cf">
  <meta name="description" content="Governed multi-step visual explanations for ICT concepts.">
  <title>Visual Lab · ${escapeHtml(story.title)}</title>
  <link rel="stylesheet" href="${neoIndustrialAsset("css")}">
  <link rel="stylesheet" href="/visual-lab/assets/visual-lab.css">
  <script type="module" src="/visual-lab/assets/visual-lab.js"></script>
</head>
<body class="visual-lab-page">
  <a class="vl-skip-link" href="#vl-explainer">Skip to explanation</a>
  <header class="vl-masthead">
    <a class="vl-brand" href="/" aria-label="Concept Signal Atlas notebook">
      <span class="vl-brand-mark" aria-hidden="true">T</span>
      <span><b>CONCEPT SIGNAL ATLAS</b><small>ICT KNOWLEDGE OPERATIONS</small></span>
    </a>
    <nav class="vl-primary-nav" aria-label="Primary">
      <a href="/">NOTEBOOK</a>
      <a href="/visual-lab" aria-current="page">VISUAL LAB</a>
    </nav>
    <div class="vl-runtime" aria-live="polite">
      <span id="vl-system-status">SYSTEM LINK / STATUS PENDING</span>
      <small>GRAPH ${graphId} / ${branch}</small>
    </div>
  </header>

  <main id="visual-lab-app" class="vl-shell" data-fixture="/visual-lab/assets/teaching-cycle.json">
    <section class="vl-intro" aria-labelledby="vl-insight">
      <p>VISUAL LAB // ${escapeHtml(story.title.toUpperCase())}</p>
      <h1 id="vl-insight">${escapeHtml(story.insight.toUpperCase())}</h1>
      <p class="vl-intro-note">${escapeHtml(story.caveat)}</p>
    </section>

    <section class="vl-workbench" aria-label="Interactive concept explanation">
      <figure class="vl-chart-panel" aria-labelledby="vl-chart-title" aria-describedby="vl-chart-caption">
        <header class="vl-panel-header">
          <div><span>ILLUSTRATIVE ${escapeHtml(story.market)} ${escapeHtml(story.timeframe)}</span><h2 id="vl-chart-title">${escapeHtml(step.title.toUpperCase())}</h2></div>
        </header>
        <div id="vl-chart" class="vl-chart" role="img" aria-label="${escapeHtml(`${story.market} ${story.timeframe} candlestick example. Step ${step.number}: ${step.title}. Reconciliation ${reconciliation}.`)}"></div>
        <p id="vl-chart-fallback" class="vl-chart-fallback" role="status">The interactive chart requires JavaScript. The active-step values and complete governed explanation are available in this document.</p>
        <figcaption id="vl-chart-caption">SOURCE CLOCK DISPLAYED IN NEW YORK // EXACT VALUES ARE HISTORICAL AND ILLUSTRATIVE</figcaption>
        <details class="vl-data-access">
          <summary>ACCESSIBLE PRICE DATA / ACTIVE STEP</summary>
          <div class="vl-data-table-wrap">
            <table class="vl-data-table">
              <caption id="vl-data-caption">${escapeHtml(`${story.market} ${story.timeframe}. Step ${step.number}: ${step.title}. ${activeCandles.length} candles in the active teaching range.`)}</caption>
              <thead><tr><th scope="col">NEW YORK</th><th scope="col">OPEN</th><th scope="col">HIGH</th><th scope="col">LOW</th><th scope="col">CLOSE</th></tr></thead>
              <tbody id="vl-data-body">${dataRows}</tbody>
            </table>
          </div>
        </details>
      </figure>

      <aside class="vl-rail" aria-label="Explanation steps">
        <ol id="vl-step-list" class="vl-step-list">
          ${stepNavigation}
        </ol>

        <section id="vl-explainer" class="vl-explainer" tabindex="-1">
          <header>
            <span id="vl-step-number">${presentation.stepLabel}</span>
            <p id="vl-reconciliation" data-state="${reconciliation}">RECONCILIATION / ${reconciliation.toUpperCase()}</p>
          </header>
          <h2 id="vl-step-title">${escapeHtml(step.title.toUpperCase())}</h2>
          <p id="vl-step-summary">${escapeHtml(step.summary)}</p>
          <dl class="vl-comparison">
            <div><dt>RAW DETECTOR</dt><dd id="vl-detector">${escapeMultilineHtml(presentation.detector)}</dd></div>
            <div><dt>GOVERNED ICT</dt><dd id="vl-governed">${escapeMultilineHtml(presentation.governed)}</dd></div>
          </dl>
          <p id="vl-takeaway" class="vl-takeaway">${escapeHtml(presentation.takeaway)}</p>
          <div class="vl-definitions"><b>CANONICAL DEFINITIONS</b><ul id="vl-definition-links">${definitionLinks}</ul></div>
          <p id="vl-step-status" class="vl-step-status" role="status" aria-live="polite" aria-atomic="true">${escapeHtml(presentation.status)}</p>
        </section>

        <div class="vl-step-controls">
          <form action="/visual-lab" method="get"><button id="vl-previous" type="submit" name="step" value="${previousStep}" aria-controls="vl-explainer" aria-label="Previous explanation step"${step.number === 1 ? " disabled" : ""}><span aria-hidden="true">←</span> PREVIOUS</button></form>
          <form action="/visual-lab" method="get"><button id="vl-next" type="submit" name="step" value="${nextStep}" aria-controls="vl-explainer" aria-label="Next explanation step"${step.number === fixture.steps.length ? " disabled" : ""}>NEXT <span aria-hidden="true">→</span></button></form>
        </div>
      </aside>
    </section>
  </main>

  <footer class="vl-source-strip">
    <span>COMMUNITY DETECTOR / PINNED ${escapeHtml(provenance.upstreamVersion)} / COMMIT ${escapeHtml(provenance.upstreamCommit.slice(0, 12))}</span>
    <span>GOVERNED DEFINITION / CANONICAL MARKDOWN</span>
    <span>ILLUSTRATIVE ${escapeHtml(story.market)} ${escapeHtml(story.timeframe)} / NO TRADE SIGNAL</span>
    <span><a href="${escapeHtml(provenance.upstreamRepository)}" rel="noreferrer">UPSTREAM / ${escapeHtml(provenance.upstreamLicense)}</a> · <a href="https://www.tradingview.com/" rel="noreferrer">CHARTING BY TRADINGVIEW</a></span>
  </footer>

  <noscript><p class="vl-noscript">JavaScript is disabled. The ${fixture.steps.length}-step text outline remains visible; the interactive candlestick plot is unavailable.</p></noscript>
</body>
</html>`;
  sendBuffer(response, 200, "text/html; charset=utf-8", Buffer.from(html), headOnly);
}

function industrialShell(
  config: GraphRuntimeConfig,
  state: "initializing" | "unavailable" | "incompatible" = "initializing",
): {
  readonly header: string;
  readonly footer: string;
} {
  const graphId = escapeHtml(config.graphId);
  const branch = escapeHtml(config.branch);
  const degraded = state !== "initializing";
  const stateLabel = state === "unavailable" ? "ORIGIN UNAVAILABLE" : "VERSION DRIFT";
  return {
    header: `
<header class="neo-masthead" aria-label="TRACE system status">
  <div class="neo-classification"><span>DEFINITIONAL INTELLIGENCE</span><span>FIELD SYSTEM // ${degraded ? "DEGRADED" : "ACTIVE"}</span><span>TRACE KNOWLEDGE UNIT</span></div>
  <div class="neo-identity">
    <a class="neo-mark" href="/" aria-label="TRACE home"><span aria-hidden="true">T</span><b>TRACE</b></a>
    <div class="neo-title-block"><p>ICT KNOWLEDGE OPERATIONS</p><h1>Concept<br>Signal Atlas<sup>®</sup></h1></div>
    <dl class="neo-telemetry">
      <div><dt>SERVER</dt><dd id="neo-server-version">${degraded ? stateLabel : "CALIBRATING"}</dd></div>
      <div><dt>GRAPH</dt><dd>${graphId}</dd></div>
      <div><dt>BRANCH</dt><dd>${branch}</dd></div>
      <div><dt>ENTITIES</dt><dd id="neo-node-count">—</dd></div>
      <div><dt>RELATIONS</dt><dd id="neo-edge-count">—</dd></div>
      <div><dt>CATALOG</dt><dd id="neo-query-count">—</dd></div>
    </dl>
  </div>
  <div class="neo-system-line"><span><i id="neo-status-light" aria-hidden="true"></i><b id="neo-status-label">SYSTEM LINK / ${degraded ? stateLabel : "INITIALIZING"}</b></span><span><a href="/visual-lab">VISUAL LAB / GUIDED EXPLANATIONS</a></span><span>UNIT ID / ICT-2026-TRACE</span></div>
</header>`,
    footer: `
<footer class="neo-footer"><span>ALL TIMES // NEW YORK</span><span>CANONICAL SOURCE // MARKDOWN</span><span>OMNIGRAPH ${graphId.toUpperCase()}</span></footer>`,
  };
}

function neoIndustrialAsset(extension: "css" | "js"): string {
  return `/neo-industrial.${extension}?v=${NEO_INDUSTRIAL_ASSET_VERSION}`;
}

async function proxyOmnigraph(
  request: IncomingMessage,
  response: ServerResponse,
  config: GraphRuntimeConfig,
  fetchImpl: FetchLike,
  graphAvailability: GraphAvailabilityGate,
): Promise<void> {
  const downstreamController = new AbortController();
  const cleanupDownstreamListeners = (): void => {
    request.removeListener("aborted", abortForDisconnect);
    response.removeListener("close", closeForDisconnect);
    response.removeListener("finish", cleanupDownstreamListeners);
  };
  const abortForDisconnect = (): void => {
    downstreamController.abort(new Error("downstream client disconnected"));
  };
  const closeForDisconnect = (): void => {
    if (!response.writableEnded) abortForDisconnect();
    cleanupDownstreamListeners();
  };
  request.once("aborted", abortForDisconnect);
  response.once("close", closeForDisconnect);
  response.once("finish", cleanupDownstreamListeners);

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
      lower === "transfer-encoding" ||
      lower === "x-edge-auth"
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
  if (
    method === "POST" &&
    isPublicStoredQueryRequest(incoming.pathname, method, config.graphId)
  ) {
    target.search = "";
  }
  const body = normalizeOmnigraphProxyBody(
    upstreamPath,
    method,
    method === "GET" || method === "HEAD" ? undefined : await readBody(request),
    config.branch,
  );
  const init: RequestInit = {
    method,
    headers,
    redirect: "manual",
    signal: downstreamController.signal,
  };
  if (body && body.byteLength > 0) init.body = new Uint8Array(body);

  let upstream: Response;
  try {
    upstream = await fetchImpl(target, init);
  } catch {
    if (downstreamController.signal.aborted) return;
    graphAvailability.recordUnavailable();
    sendJson(response, 503, {
      error: "graph origin unavailable",
      graphId: config.graphId,
    });
    return;
  }
  if (upstream.status >= 500) graphAvailability.recordUnavailable();

  const isCatalog =
    incoming.pathname ===
    `/og/graphs/${encodeURIComponent(config.graphId)}/queries`;
  if (isCatalog && upstream.ok && method !== "HEAD") {
    try {
      sendJson(
        response,
        upstream.status,
        filterPublicQueryCatalog(
          JSON.parse(
            new TextDecoder().decode(
              await readBodyWithDeadline(
                upstream.body ?? new ReadableStream<Uint8Array>(),
                config.requestTimeoutMs,
                MAX_GRAPH_RESPONSE_BODY,
                downstreamController.signal,
              ),
            ),
          ),
        ),
      );
    } catch {
      if (downstreamController.signal.aborted) return;
      graphAvailability.recordUnavailable();
      sendJson(response, 502, {
        error: "invalid graph query catalog",
        graphId: config.graphId,
      });
    }
    return;
  }
  try {
    await pipeUpstreamResponse(
      response,
      upstream,
      method === "HEAD",
      config.requestTimeoutMs,
      downstreamController.signal,
    );
  } catch {
    if (downstreamController.signal.aborted) return;
    graphAvailability.recordUnavailable();
    sendJson(response, 502, {
      error: "graph origin response failed",
      graphId: config.graphId,
    });
  }
}

export function normalizeOmnigraphProxyBody(
  upstreamPath: string,
  method: string,
  body: Buffer | undefined,
  publicBranch = "main",
): Buffer | undefined {
  if (method !== "POST" || body === undefined || body.byteLength === 0) {
    return body;
  }

  try {
    const payload: unknown = JSON.parse(body.toString("utf8"));
    if (!isRecord(payload)) return body;
    delete payload["snapshot"];
    payload["branch"] = publicBranch;
    if (isRecord(payload["params"])) {
      if (upstreamPath.endsWith("/queries/search_concepts")) {
        const query = payload["params"]["q"];
        if (typeof query === "string") {
          payload["params"]["q"] = query.trim().toLocaleLowerCase("en-US");
        }
      } else if (upstreamPath.endsWith("/queries/resolve_alias")) {
        const normalized = payload["params"]["normalized"];
        if (typeof normalized === "string") {
          payload["params"]["normalized"] = normalizeAlias(normalized);
        }
      }
    }
    return Buffer.from(JSON.stringify(payload));
  } catch {
    return body;
  }
}

function normalizeAlias(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function proxyHealth(
  response: ServerResponse,
  config: GraphRuntimeConfig,
  fetchImpl: FetchLike,
  headOnly: boolean,
): Promise<void> {
  const target = new URL(config.baseUrl);
  target.pathname = `${target.pathname.replace(/\/+$/, "")}/healthz`;
  target.search = "";
  target.hash = "";
  const headers = new Headers();
  if (config.token) headers.set("authorization", `Bearer ${config.token}`);

  try {
    const upstream = await fetchImpl(target, { method: "GET", headers });
    if (!upstream.ok) {
      sendJson(response, 503, { status: "unavailable", graphId: config.graphId });
      return;
    }
    await pipeUpstreamResponse(
      response,
      upstream,
      headOnly,
      config.requestTimeoutMs,
    );
  } catch {
    sendJson(response, 503, { status: "unavailable", graphId: config.graphId });
  }
}

async function pipeUpstreamResponse(
  response: ServerResponse,
  upstream: Response,
  headOnly: boolean,
  timeoutMs: number,
  callerSignal?: AbortSignal,
): Promise<void> {
  const responseHeaders: Record<string, string> = {};
  for (const name of [
    "cache-control",
    "content-disposition",
    "content-type",
    "etag",
    "last-modified",
    "retry-after",
    "x-request-id",
  ]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders[name] = value;
  }
  if (headOnly || upstream.body === null) {
    response.writeHead(upstream.status, responseHeaders);
    response.end();
    return;
  }
  const body = await readBodyWithDeadline(
    upstream.body,
    timeoutMs,
    MAX_GRAPH_RESPONSE_BODY,
    callerSignal,
  );
  response.writeHead(upstream.status, responseHeaders);
  response.end(body);
}

function isAuthorizedEdgeRequest(
  request: IncomingMessage,
  expected: string | undefined,
): boolean {
  if (!expected) return true;
  const supplied = request.headers["x-edge-auth"];
  if (typeof supplied !== "string") return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return (
    expectedBytes.byteLength === suppliedBytes.byteLength &&
    timingSafeEqual(expectedBytes, suppliedBytes)
  );
}

function shouldRedirectPublicRoot(
  request: IncomingMessage,
  url: URL,
  method: string,
  config: GraphRuntimeConfig,
): boolean {
  if (
    !config.edgeSharedSecret ||
    !config.publicAppUrl ||
    !config.publicRedirectHosts ||
    request.headers["x-edge-auth"] !== undefined ||
    (method !== "GET" && method !== "HEAD") ||
    url.pathname !== "/" ||
    url.search !== ""
  ) {
    return false;
  }
  const suppliedHost = request.headers.host;
  if (typeof suppliedHost !== "string" || suppliedHost.includes(",")) {
    return false;
  }
  let hostname: string;
  try {
    hostname = new URL(`http://${suppliedHost}`).hostname.toLowerCase();
  } catch {
    return false;
  }
  return config.publicRedirectHosts.includes(hostname);
}

function sendPublicRedirect(
  response: ServerResponse,
  location: string,
  headOnly: boolean,
): void {
  response.writeHead(308, {
    "cache-control": "no-store",
    "content-length": "0",
    location,
  });
  response.end(headOnly ? undefined : "");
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

function escapeMultilineHtml(value: string): string {
  return escapeHtml(value).replaceAll("\n", "<br>");
}

function definitionLabel(path: string): string {
  const filename = path.split("/").at(-1) ?? path;
  return filename.replace(/\.md$/, "").replaceAll("-", " ").toUpperCase();
}

function formatNewYorkDateTime(epochSeconds: number): string {
  return NEW_YORK_DATE_TIME_FORMATTER.format(new Date(epochSeconds * 1_000));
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

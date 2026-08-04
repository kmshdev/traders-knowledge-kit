# Build the TRACE notebook interface and agent access layer

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds. This document follows `/Users/kmsh/.codex/agent/PLANS.md`.

## Purpose / Big Picture

After this work, a reader can open a browser-based operations console for the ICT knowledge graph, search and select concepts, inspect their definitions and provenance, browse taxonomy and confidence slices, and see live graph health. The same graph will also be available to agent hosts through a local Model Context Protocol (MCP) stdio process. The browser must never receive the Omnigraph bearer token: a small local backend-for-frontend (BFF), meaning a server dedicated to this UI, proxies notebook requests and injects the token only on the server side.

The interface is built on `@modernrelay/notebook`'s stable version-1 YAML contract and published web renderer. Repository-owned TypeScript adds the BFF, SDK diagnostics, MCP entrypoint, and a Neo-Industrial visual layer. The two Omnigraph packages are pinned exactly to `0.8.0`, matching their lockstep release, while the running `0.8.1` server remains compatible because the SDK supports the same `0.8` minor line.

## Progress

- [x] (2026-08-04 00:22Z) Refreshed the repository code index and inspected the current local graph, stored-query catalog, and runtime server.
- [x] (2026-08-04 00:22Z) Inspected `ModernRelay/notebook` at commit `29ffafe1ab62d96ea7641584aecc36f1bc8e682e`, its published `0.3.0` package, and the `0.8.0` SDK/MCP package declarations.
- [x] (2026-08-04 00:22Z) Selected the Industrial Brutalism and Tactical Telemetry UI guidance through `$ui-skills-root`.
- [x] (2026-08-04 00:31Z) Implemented the standalone TypeScript package, exact dependency pins, direct SDK diagnostics, token-safe BFF, MCP stdio entrypoint, and tests.
- [x] (2026-08-04 00:32Z) Authored and live-validated the 13-cell ICT notebook against the server-owned stored-query catalog.
- [x] (2026-08-04 00:33Z) Implemented the dark Tactical Telemetry shell and responsive Neo-Industrial theme.
- [x] (2026-08-04 00:41Z) Completed browser QA at 1440x1000 desktop, 402x681 mobile portrait, and 844x390 mobile landscape, including interaction, internal table overflow, console, and page-overflow checks.
- [x] (2026-08-04 00:45Z) Re-ran type safety, seven interface tests, build, audit, graph tests, GQ lint, cluster validation/plan, stored-query validation, notebook validation, and production-build smoke checks.
- [x] (2026-08-04 00:47Z) Reviewed and committed the complete milestone as one scoped interface change.

## Surprises & Discoveries

- Observation: The notebook renderer's internal packages are private workspace packages and are not independently published. The stable public surface is `@modernrelay/notebook@0.3.0`, which ships the CLI, schema, and prebuilt SPA.
  Evidence: npm returns 404 for `@modernrelay/notebook-core`, while the public package contains `web-dist/`, `notebook.schema.json`, and the `notebook` executable.

- Observation: Notebook already uses `@modernrelay/omnigraph` for graph data and keeps bearer tokens out of the browser through a same-origin `/og` proxy.
  Evidence: upstream `packages/client/src/http.ts` wraps `new Omnigraph(...)`, and `packages/cli/src/serve.ts` injects only `/og` into page configuration while attaching the token in the server-side proxy.

- Observation: The UI Skills registry advertised `mengto/industrial-brutalist-ui`, but fetching that entry returned 404.
  Evidence: `npx ui-skills get mengto/industrial-brutalist-ui` failed; the narrower available fallback `leonxlnx/brutalist-skill` loaded successfully and describes the required Swiss-grid and tactical-terminal visual system.

- Observation: The current graph server is `0.8.1`, while the latest SDK and MCP npm packages are both `0.8.0`.
  Evidence: the server health endpoint reports `0.8.1`; npm dist-tags report `0.8.0` for both packages. Official SDK documentation states compatibility across the same major/minor line.

- Observation: Notebook columns are keyed by the stored query's explicit output aliases, not by the source expressions used in GQ.
  Evidence: the first live browser pass returned populated `id` values but blank title/confidence/year cells because the server emitted keys such as `c.title`. Adding `as title` and the remaining stable aliases populated every field. `query-contract.test.ts` now guards the complete output contract.

- Observation: The initial install selected a vulnerable transitive `@hono/node-server` release through the MCP SDK dependency tree.
  Evidence: npm audit identified the advisory. Keeping the lockstep Omnigraph packages at `0.8.0` while pinning the compatible direct `@modelcontextprotocol/sdk@1.30.0` resolved the tree to `@hono/node-server@2.0.12`; the final audit reports zero vulnerabilities.

- Observation: A naïve `new URL(upstreamPath, baseUrl)` proxy join treats a double-slash path as a scheme-relative URL.
  Evidence: final review identified the origin-escape risk. The BFF now constructs the pathname and search components on a fixed upstream URL object, and the integration test proves `/og//attacker.invalid/...` remains on the configured graph origin.

## Decision Log

- Decision: Create `omnigraph/ict-knowledge/interface/` as a standalone TypeScript package instead of adding UI dependencies to the seed-generation package.
  Rationale: The graph projection tooling and the long-running UI/MCP processes have different deployment, dependency, and security concerns. A separate package is the smallest coherent boundary without imposing a root monorepo.
  Date/Author: 2026-08-04 / Codex

- Decision: Use the published notebook SPA and YAML contract, served by a repository-owned BFF, rather than copy the private notebook workspace packages.
  Rationale: This keeps the notebook boundary upgradeable and honors its intended public API. The BFF adds only the missing repository-specific concerns: theme injection, status telemetry, token-safe proxying, and local asset serving.
  Date/Author: 2026-08-04 / Codex

- Decision: Use the dark Tactical Telemetry archetype with one hazard-orange accent.
  Rationale: The interface is a dense operations console, and the supplied references include dark command surfaces. One substrate avoids mixing the light print and dark terminal archetypes inside one product, as required by the selected UI guidance.
  Date/Author: 2026-08-04 / Codex

- Decision: Keep notebook cells read-only and bind them only to server-owned stored queries.
  Rationale: The ICT repository is a definitional library, not a trading system. Catalog queries preserve policy enforcement and avoid sending raw GQ from the browser.
  Date/Author: 2026-08-04 / Codex

- Decision: Pin `@modernrelay/omnigraph` and `@modernrelay/omnigraph-mcp` to exact version `0.8.0`.
  Rationale: The packages are released in lockstep with each other and the Omnigraph server line. Exact pins and the committed npm lockfile prevent accidental drift.
  Date/Author: 2026-08-04 / Codex

- Decision: Treat the explicit GQ aliases as a versioned UI boundary and test their ordered column sets.
  Rationale: Notebook YAML refers to stable semantic names. Coupling it to compiler-rendered expression labels is brittle and failed in a real browser even though syntax/catalog validation passed.
  Date/Author: 2026-08-04 / Codex

## Outcomes & Retrospective

The interface is complete and runs at `http://127.0.0.1:4321` with the local graph at `http://127.0.0.1:8080`. The production build returned live status for server `0.8.1` and SDK target `0.8.0`, with 1,824 nodes, 4,655 edges, and ten stored queries. The bearer token was absent from delivered HTML and was injected only into same-origin upstream requests.

The final checks passed: strict TypeScript, seven interface tests including a real in-memory MCP initialize/list-tools exchange, ESM build, zero npm audit vulnerabilities, eight existing graph tests, ten-query GQ lint with zero findings, 13-resource cluster validation, a converged zero-change cluster plan, stored-query registry validation, and live notebook validation. Browser QA exercised search and concept selection plus Taxonomy and Provenance tabs with zero console errors or failed application requests. Desktop, portrait, and landscape all had page `scrollWidth` equal to viewport width; the portrait table had a 322px internal viewport over a 438px table, confirming cell-local horizontal scrolling.

The interface intentionally reuses the published Notebook SPA rather than forking its private React workspace. Consequently, component semantics and layout behavior remain owned by `@modernrelay/notebook@0.3.0`, while this repository owns the YAML lens composition, BFF security boundary, telemetry shell, and theme overrides. Deployment remains a separate milestone: the current BFF defaults to loopback and no Railway or Cloudflare resources were changed by this interface task.

## Context and Orientation

The governed ICT wiki is the Markdown corpus under `concepts/`. Its deterministic graph projection lives under `omnigraph/ict-knowledge/`. The local cluster declaration is `omnigraph/ict-knowledge/cluster.yaml`; it registers the schema, Cedar policy, and ten read-only stored queries from `omnigraph/ict-knowledge/queries/concepts.gq`. The graph server currently runs on `http://127.0.0.1:8080`, serves graph id `ict-knowledge`, and requires a bearer token.

The new package will live at `omnigraph/ict-knowledge/interface/`. `ict-knowledge.notebook.yaml` is the UI contract. It contains no query source and no credentials; each cell names a stored query such as `search_concepts` or `concept_context`. `src/client.ts` owns SDK construction and live status normalization. `src/server.ts` owns the local BFF and static interface. `src/mcp.ts` owns the stdio MCP process. `public/neo-industrial.css` and `public/neo-industrial.js` own the shell presentation and telemetry display. Tests live under `tests/`.

The BFF is intentionally loopback-only. It serves the published notebook assets, injects the notebook configuration and repository shell into the package's HTML, proxies `/og/*` to the graph server, and exposes a normalized read-only `/api/status` response. The bearer token is read from `OMNIGRAPH_TOKEN`, attached only to upstream requests, and must never appear in HTML, JavaScript, CSS, notebook YAML, logs, or committed files.

## Plan of Work

First, add the standalone npm package with exact Omnigraph dependency pins, Node 22 requirements, strict TypeScript configuration, and scripts for build, type checking, tests, the browser server, notebook validation, and MCP startup. Implement a configuration parser that defaults only non-secret local values and requires no token for unauthenticated deployments.

Second, implement the SDK module. It will instantiate `Omnigraph` with `baseUrl`, `graphId`, and an optional token, compare the server's major/minor version to the SDK's exported `SERVER_VERSION`, and normalize health, snapshot, and query-catalog results into the small status shape consumed by the shell. This is the direct proof that the requested SDK is part of the interface rather than merely an indirect notebook dependency.

Third, implement the BFF. It will bind to `127.0.0.1`, locate `@modernrelay/notebook/web-dist` through the installed package manifest, serve only safe files beneath that directory, inject `window.__DASHBOOK__` with `/og` and graph identifiers, add the Neo-Industrial shell and assets, and proxy bounded graph requests with server-side authorization. The proxy will strip hop-by-hop and caller-supplied authorization headers before setting its own bearer token.

Fourth, implement the MCP entrypoint with `createOmnigraphMcpServer` and `StdioServerTransport`. It will reuse the same environment contract and default branch as the browser BFF. The MCP surface is capable of writes, but actual permissions remain governed by the server's Cedar policy; the current policy grants this local actor only the intended operations.

Fifth, author the notebook YAML. The first tab will provide a state-bound text search, a selectable concept table, and a definition/context detail pair. Additional tabs will expose alias resolution, reference neighbors, category/confidence/year filters, source impact, and the ontology completeness query. Every query will use a catalog `ref`; no `rawGq` capability will be enabled.

Sixth, add the dark Neo-Industrial theme. It will use a rigid visible grid, square corners, high-density JetBrains Mono metadata, a single hazard-orange accent, semantic status output, mechanical markers, and restrained scanline/noise texture. It must remain usable at desktop, mobile portrait, and mobile landscape widths, honor reduced motion, preserve focus visibility, and avoid introducing a second light substrate.

Finally, install dependencies, commit the generated lockfile, run strict type checking, unit/integration tests, package build, live notebook validation, Omnigraph lint/cluster checks, and real browser QA. Fix all observed layout, console, network, and accessibility defects before recording evidence here and committing the milestone.

## Concrete Steps

Work from `/Users/kmsh/Work/traders-knowledge-kit` unless a command says otherwise.

Create and install the interface package:

    npm --prefix omnigraph/ict-knowledge/interface install

Run deterministic checks:

    npm --prefix omnigraph/ict-knowledge/interface run typecheck
    npm --prefix omnigraph/ict-knowledge/interface test
    npm --prefix omnigraph/ict-knowledge/interface run build

Validate the notebook against the live stored-query catalog. The token is supplied only in the process environment:

    OMNIGRAPH_TOKEN=... npm --prefix omnigraph/ict-knowledge/interface run notebook:validate

Start the interface in development:

    OMNIGRAPH_TOKEN=... npm --prefix omnigraph/ict-knowledge/interface run dev

The expected browser URL is `http://127.0.0.1:4321`. `GET /api/status` should report `compatible: true`, graph id `ict-knowledge`, server `0.8.1`, SDK target `0.8.0`, and the current node, edge, and query counts.

Start the MCP process through any stdio-capable host or directly for a smoke check:

    OMNIGRAPH_BASE_URL=http://127.0.0.1:8080 \
    OMNIGRAPH_GRAPH_ID=ict-knowledge \
    OMNIGRAPH_TOKEN=... \
    npm --prefix omnigraph/ict-knowledge/interface run mcp

## Validation and Acceptance

TypeScript passes with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and no implicit `any`. Unit tests prove version compatibility logic, SDK request routing, BFF token secrecy, proxy token injection, safe static serving, and normalized status counts. The package builds to runnable ESM under `dist/`.

`notebook validate` must return `{ "ok": true }` against the live graph catalog. The graph's existing offline lint, cluster validation, and converged plan must remain clean. No schema or wiki content change is required for this interface.

At desktop width, the browser shows an industrial masthead, live server/graph/count telemetry, notebook controls, and a multi-column canvas without horizontal page overflow. Searching for `fair value gap` returns concepts; selecting a row updates the detail and definition cells. At mobile portrait width, the masthead and notebook cards stack into one readable column. At mobile landscape width, controls remain reachable, the page does not clip, and internal tables scroll within their cells. Browser console errors and failed application requests are zero in all three targets.

Inspecting page HTML and JavaScript must not reveal the bearer token. An integration test must also prove that proxied upstream requests do receive the configured bearer token.

## Idempotence and Recovery

Dependency installation and all validation commands are safe to repeat. The BFF is read-only except for notebook layout persistence, which is not enabled in this custom shell, and the graph notebook contains no mutations. The MCP process exposes the package's standard tools, but the graph server remains the authorization boundary and current testing uses read-only calls.

If the interface fails to start because port 4321 is occupied, set `INTERFACE_PORT` to another loopback port. If the graph server is unavailable, the BFF still serves the shell and `/api/status` returns a structured 503 without exposing credentials. If a notebook upgrade changes its bundled asset layout, the startup check fails with a precise missing-`web-dist` error; restore `@modernrelay/notebook@0.3.0` from the lockfile before evaluating an upgrade.

Generated `node_modules/` and `dist/` are ignored. Removing them and rerunning `npm install` and `npm run build` restores the package. No graph branch, schema migration, or data mutation is needed to recover this work.

## Artifacts and Notes

Current authoritative package evidence:

    @modernrelay/omnigraph       latest 0.8.0
    @modernrelay/omnigraph-mcp   latest 0.8.0
    @modernrelay/notebook        latest 0.3.0
    omnigraph-server             running 0.8.1

Current graph evidence before implementation:

    resources: 13
    nodes: 1,824
    edges: 4,655
    stored queries: 10
    branches: main only

## Interfaces and Dependencies

`src/config.ts` will export a `GraphRuntimeConfig` interface and `loadRuntimeConfig(env)` function. The returned value contains `baseUrl`, `graphId`, `branch`, optional `token`, `host`, and `port`.

`src/client.ts` will export `createGraphClient(config, fetchImpl?)`, `sameReleaseLine(serverVersion, sdkVersion)`, and `readGraphStatus(client, config)`. `readGraphStatus` returns a credential-free `GraphStatus` with compatibility, versions, branch, manifest, table totals, and catalog size.

`src/server.ts` will export `createInterfaceServer(options)` and `startInterfaceServer(options)`. Tests may inject a temporary notebook path, public directory, and fetch implementation; production resolves the installed notebook package and repository assets.

`src/mcp.ts` will export `createMcpServer(config)` and, when executed as the package entrypoint, connect it to `StdioServerTransport`.

Runtime dependencies are exact `@modernrelay/omnigraph@0.8.0`, `@modernrelay/omnigraph-mcp@0.8.0`, `@modernrelay/notebook@0.3.0`, and `@modelcontextprotocol/sdk@1.30.0`. Development uses exact TypeScript, tsx, and Node type packages recorded by the lockfile.

Revision note: 2026-08-04 — created this ExecPlan after local, npm, and upstream notebook research so implementation can proceed from a self-contained architecture and validation contract.

Revision note: 2026-08-04 — recorded the completed SDK/MCP/BFF/notebook implementation, the live column-alias and proxy-origin discoveries, and final validation evidence.

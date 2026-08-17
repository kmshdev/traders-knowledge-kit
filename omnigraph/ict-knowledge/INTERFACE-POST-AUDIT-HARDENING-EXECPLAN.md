# Harden the public ICT knowledge interface after the layer-by-layer audit

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds. It is maintained in accordance with `/Users/kmsh/.codex/agent/PLANS.md`.

## Purpose / Big Picture

After this change, the Visual Lab remains a complete governed teaching document when JavaScript is unavailable, the public edge cannot mix teaching steps or serve a previously healthy Notebook shell through an origin outage, and every graph-dependent request finishes within a bounded time. Public users also receive truthful outage language, no production Notebook source map, a branch-pinned stored-query boundary, usable 44-pixel controls, and a compact short-landscape workbench whose essential teaching controls are visible without first traversing a desktop-height chart.

The result is observable through the existing Node test seams, Cloudflare Worker test seam, and a persistent browser session at desktop, portrait, and 844 by 390 landscape viewports. No graph mutation, deployment, secret change, or remote write is part of this plan.

## Progress

- [x] (2026-08-06 20:11Z) Re-read repository instructions, prior corrective plans, the current implementation, tests, and the post-audit findings; refreshed the code graph.
- [x] (2026-08-06 20:11Z) Retrieved the current Cloudflare Workers best-practices page, current Worker type definitions, and the installed Wrangler schema.
- [x] (2026-08-06 20:31Z) Added public-boundary tests for edge cache variants and Notebook outage admission, graph deadlines and stream failures, fixture/source-map/branch behavior, and static Visual Lab completeness.
- [x] (2026-08-06 20:34Z) Implemented edge and BFF reliability fixes; the narrow tests and typechecks passed.
- [x] (2026-08-06 20:39Z) Implemented static fallback, telemetry, provenance, touch-target, and short-landscape fixes; server and browser evidence passed.
- [x] (2026-08-06 20:45Z) Ran interface and Worker typechecks, targeted tests during each slice, both full suites, the production build, dependency audits, and Worker dry-run.
- [x] (2026-08-06 20:50Z) Ran persistent Playwright QA at desktop, portrait, and 844 by 390 landscape, plus JavaScript-disabled navigation, touch, rapid history, keyboard, reduced motion, console, and network checks.
- [x] (2026-08-06 20:52Z) Ran review-and-simplify and the four-role read-only review swarm, fixed the confirmed deadline, CSP, fixture-retry, edge-map, cache-canonicalization, and disconnect findings, and reran validation.
- [x] (2026-08-06 20:54Z) Prepared the exact task-only staged snapshot for the final conventional commit; unrelated repository changes remain unstaged.

## Surprises & Discoveries

- Observation: the interface files are tracked and clean even though the broader repository has extensive unrelated dirty and untracked work.
  Evidence: `git ls-files` includes `interface/src/server.ts`, `interface/public/visual-lab.css`, and `deploy/cloudflare/src/index.ts`, while `git status --short` reports no changes for those paths.

- Observation: the Worker deliberately erased all Visual Lab query parameters and the existing test asserted that behavior, so the wrong-step response is a tested contract rather than an incidental omission.
  Evidence: `buildCacheKey` clears `url.search` for every document and `edge.test.ts` expects both `story` and `step` to be absent.

- Observation: the first fallback implementation rendered correct GET forms but its inherited `form-action 'none'` CSP silently blocked native navigation.
  Evidence: WebKit with JavaScript disabled stayed on step 6 before the review fix and navigated to `?step=7` after the Visual Lab CSP changed to `form-action 'self'`.

- Observation: a fetch deadline bounds response headers, not response-body consumption; a separate bounded reader is required for fail-honest mid-stream behavior.
  Evidence: the review swarm reproduced the gap statically, and the final tests cover a stalled stream whose `cancel()` never settles, a body above the 8 MiB cap, a 502/circuit transition, and downstream cancellation without circuit poisoning.

- Observation: the requested interactive Playwright skill could not run because this Codex session did not expose `js_repl`.
  Evidence: verification continued through the skill-directed Playwright CLI fallback using persistent Firefox and WebKit sessions; the managed Chrome binary was unavailable on this host.

## Decision Log

- Decision: implement every high- and medium-priority issue from the completed audit; leave only the separately labeled asset-cache optimization optional.
  Rationale: the user requested the required fixes, and the audit already separated required release blockers from optional optimization.
  Date/Author: 2026-08-06 / Codex

- Decision: use the existing public seams for TDD: HTTP responses, Worker fetch/cache behavior, and browser-visible controls and layout.
  Rationale: these seams state user-visible behavior and survive internal refactors.
  Date/Author: 2026-08-06 / Codex

- Decision: stop caching the Notebook root at the Worker rather than add a second origin probe before every cache hit.
  Rationale: the BFF readiness gate must decide whether Notebook JavaScript can fan out. Revalidating a cached shell would cost an origin request anyway and duplicate the gate.
  Date/Author: 2026-08-06 / Codex

- Decision: preserve only the Visual Lab `step` query component in its edge cache key and remove unrelated query parameters.
  Rationale: server-rendered content varies by step, while `story` is currently client history metadata and does not select a different server document.
  Date/Author: 2026-08-06 / Codex

- Decision: bypass Worker document caching for non-canonical Visual Lab step tokens and browser-revalidate fixed-name Visual Lab assets.
  Rationale: this prevents unbounded duplicate cache entries and avoids new-document/old-bundle rollout skew while retaining deployment-versioned edge reuse.
  Date/Author: 2026-08-06 / Codex

- Decision: cache only a successfully admitted teaching fixture; retry load/validation after failure.
  Rationale: the governed 503 page's retry action must be able to recover from a transient filesystem or volume-read failure without restarting the process.
  Date/Author: 2026-08-06 / Codex

- Decision: treat downstream cancellation separately from origin failure.
  Rationale: an abandoned browser request should cancel pending body admission and release resources, but must not open the graph-availability circuit for other users.
  Date/Author: 2026-08-06 / Codex

## Outcomes & Retrospective

All required high- and medium-priority findings are implemented. The final interface suite passes 32 tests and the Worker suite passes 8; both typechecks pass, the production bundle compiles at 192020 bytes without a public source map, Wrangler dry-run succeeds, and both package audits report zero vulnerabilities.

Persistent-browser verification found no document-level horizontal overflow at 1600 by 900, 390 by 844, or 844 by 390. In short landscape, the workbench is 278 pixels high, the chart, step rail, and previous/next controls fit in the first viewport, and the data summary and definition links measure at least 44 CSS pixels. Touch navigation, rapid step changes, Back history, Home/End, reduced motion with zero running animations, and a clean JavaScript-enabled console/network pass succeeded. WebKit with JavaScript disabled navigated natively from step 6 to step 7 and retained the complete selected-step evidence, active candle rows, truthful chart fallback, and pinned upstream commit.

Evidence screenshots are under `output/playwright/interface-post-audit/`, including `desktop-step3-top-1600x900.png`, `portrait-step1-390x844.png`, `landscape-step3-844x390.png`, and `no-js-step6-1600x900.png`; the final no-JavaScript step-7 capture is `.playwright-cli/page-2026-08-06T20-50-01-181Z.png`. These are ignored local artifacts, not release inputs.

The healthy third-party Notebook renderer was not visually exercised because the local graph origin was unavailable; its BFF shell, recovery state, map denial, public query boundary, cache admission, and graph-failure behavior are covered by integration tests. No deployment, graph mutation, or remote write was performed.

The second read-only review-swarm pass reported no remaining findings from the behavioral, security/privacy, performance/reliability, or contracts/coverage reviewers after the confirmed corrections were applied.

## Context and Orientation

The implementation is under `omnigraph/ict-knowledge`. The Node 22 BFF in `interface/src/server.ts` serves the Notebook shell, Visual Lab document, public assets, status API, and a narrow stored-query proxy. `interface/src/client.ts` creates the pinned Omnigraph SDK client; `interface/src/graph-availability.ts` shares and caches graph readiness probes. `interface/src/visual-lab-presenter.ts` derives the selected teaching step from the validated fixture, while `interface/src/visual-lab.ts` progressively enhances the server document with Lightweight Charts and Motion. `interface/public/visual-lab.css` owns the responsive Visual Lab layout.

The public Cloudflare Worker is `deploy/cloudflare/src/index.ts`. It filters the public graph surface, injects the private edge credential, and uses the Worker Cache API. A cache key is the URL-shaped identifier used for `caches.default.match` and `put`. The Notebook root is graph-dependent because loading its cached HTML starts browser query fan-out; the Visual Lab is fixture-backed and remains usable without the graph.

A graph deadline is the maximum elapsed time allowed for a health, snapshot, catalog, or stored-query origin operation. It will be enforced by an `AbortSignal` passed through the fetch boundary. A mid-stream failure is an origin body that fails after response headers arrive. The BFF must validate the bounded body before sending success headers so a client does not receive a truncated response labeled HTTP 200.

## Plan of Work

First, add Worker tests proving Visual Lab steps produce distinct versioned keys and the Notebook root has no cache policy. Change the Worker policy so fixture-backed Visual Lab documents remain cached by step while graph-dependent root HTML always reaches the BFF gate.

Second, add configuration and client tests for a positive bounded graph timeout, then test a never-settling probe and direct health/query origin. Add one fetch-deadline helper in `interface/src/client.ts`, use it for the SDK and direct BFF fetches, and ensure the availability gate clears its shared in-flight promise after the timeout. Buffer only the already-governed, size-bounded proxy response before writing headers; on body failure, invalid catalog, or a server error, open the short degraded circuit and return an accurate non-success response.

Third, add server tests that a valid stored-query body cannot select a branch other than the configured public branch, generic Notebook `.map` assets return 404, and a missing or invalid teaching fixture returns a first-party 503 without an unhandled rejected promise. Replace the eager rejecting fixture promise with an eagerly handled result. Keep the stored-query allowlist unchanged.

Fourth, make the initial Visual Lab document honest and operable. Server-render active-step candle rows, put each step and previous/next button in a GET form so normal navigation works without JavaScript, render a stable text-only chart message, and expose the pinned upstream commit in the provenance strip. The enhancement script will continue to prevent normal button submission and update the same document in place. Update soft-status rendering to distinguish unavailable from incompatible, and render the recovery shell with an explicit degraded status instead of initialization copy.

Finally, enforce 44-pixel minimum targets for the data summary and canonical definition links. In the short-landscape media query, constrain the workbench to the remaining viewport, allow the chart row to shrink, and keep the step navigation and previous/next controls in the visible workbench. Validate visually rather than accepting document scroll metrics alone.

## Concrete Steps

Run commands from `/Users/kmsh/Work/traders-knowledge-kit` and prefix every shell command with `rtk`.

For narrow red-green cycles:

    rtk npm --prefix omnigraph/ict-knowledge/deploy/cloudflare test
    rtk npm --prefix omnigraph/ict-knowledge/deploy/cloudflare run typecheck
    rtk npm --prefix omnigraph/ict-knowledge/interface test
    rtk npm --prefix omnigraph/ict-knowledge/interface run typecheck

For final local validation:

    rtk npm --prefix omnigraph/ict-knowledge/interface run build
    rtk npm --prefix omnigraph/ict-knowledge/interface test
    rtk npm --prefix omnigraph/ict-knowledge/interface run typecheck
    rtk npm --prefix omnigraph/ict-knowledge/interface audit --audit-level=high
    rtk npm --prefix omnigraph/ict-knowledge/deploy/cloudflare test
    rtk npm --prefix omnigraph/ict-knowledge/deploy/cloudflare run typecheck
    rtk npm --prefix omnigraph/ict-knowledge/deploy/cloudflare run deploy:dry

Browser validation will use one persistent server and browser process on an unused loopback port. Exact commands, screenshots, and numeric bounds will be added after execution.

The executed loopback server used port 4323. Playwright CLI ran persistent Firefox and WebKit sessions because `js_repl` and the managed Chrome binary were unavailable. The browser checks and artifact paths are recorded in `Outcomes & Retrospective`.

## Validation and Acceptance

The edge cache is accepted when `?step=1` and `?step=6` generate different keys, unrelated query values do not, the Visual Lab still returns cache HIT on repetition, and `/` always reaches the origin so an origin 503 cannot be replaced by cached healthy HTML.

Graph resilience is accepted when a never-settling health or readiness fetch returns a first-party 503 within the configured test deadline, the shared gate is reusable afterward, a failed response body returns 502 rather than a truncated 200, and invalid catalogs open the degraded circuit. Stored query JSON that asks for a review branch must reach the origin with the configured public branch.

Static Visual Lab acceptance requires JavaScript-disabled `?step=6` to show step six as active, contain its full raw/governed comparison and active-range candle rows, provide working GET navigation for every step and previous/next, avoid permanent loading claims, and show the pinned upstream commit. Missing fixtures return a styled 503 document. Requests for both the Visual Lab map and the installed Notebook map return 404.

Responsive acceptance uses 1600 by 900, 390 by 844, and 844 by 390 viewports. There must be no horizontal document overflow. At 844 by 390, the step list and previous/next controls must intersect the initial viewport and the chart must not retain its desktop minimum height. The data summary and definition links must each measure at least 44 CSS pixels in both portrait and short landscape. Pointer, touch, Left/Right/Home/End, deep links, history, disabled end controls, reduced motion, and graph status states must still work.

## Idempotence and Recovery

Tests, typechecks, builds, dry deploys, and local browser runs are safe to repeat. Build output and screenshots are ignored artifacts. No deployment or graph write is authorized. If the browser session or server fails, close the owned handles and process, then restart on another unused loopback port. Do not reset or clean the dirty repository; stage only the files listed by the final task diff.

## Artifacts and Notes

Current external references were retrieved on 2026-08-06. The current Worker types define `ExecutionContext.waitUntil`, `CacheStorage.default`, and `Cache.match`/`put` with Request-shaped keys. Cloudflare guidance requires every background cache write to be passed to `ctx.waitUntil`, which the existing Worker already does.

Final local gates at 2026-08-06 20:52Z:

    interface tests: 32 passed, 0 failed
    interface typecheck: passed
    interface production build: passed; visual-lab.js = 192020 bytes; no production map
    interface npm audit --audit-level=high: 0 vulnerabilities
    Worker tests: 8 passed, 0 failed
    Worker typecheck: passed
    Worker deploy:dry: passed; 8.19 KiB upload / 2.54 KiB gzip
    Worker npm audit --audit-level=high: 0 vulnerabilities

## Interfaces and Dependencies

`interface/src/config.ts` will add a positive integer `requestTimeoutMs` sourced from `OMNIGRAPH_REQUEST_TIMEOUT_MS` with a safe default. `interface/src/client.ts` will export a small fetch-deadline helper and `createGraphClient` will use it so health, snapshot, and catalog requests share one policy. `interface/src/server.ts` will use the same helper for direct health and stored-query fetches.

`interface/src/server.ts` will keep `normalizeOmnigraphProxyBody` as the public test seam but add the configured branch argument. It will add a handled teaching-fixture result, bounded upstream body admission, and server-rendered active-step table/navigation markup without creating a second teaching story.

`deploy/cloudflare/src/index.ts` will keep `cachePolicy` and `buildCacheKey` as public test seams. Root `/` will return no policy; `/visual-lab` and `/visual-lab/` remain fixture-backed documents whose key retains the `step` parameter and deployment version.

Revision note (2026-08-06 20:11Z): created this plan from the completed layer-by-layer audit before implementation, with the required high and medium findings converted into public acceptance behavior.

Revision note (2026-08-06 20:52Z): recorded completed implementation, browser evidence, review-swarm corrections, final validation counts, and the remaining healthy-Notebook environmental limit.

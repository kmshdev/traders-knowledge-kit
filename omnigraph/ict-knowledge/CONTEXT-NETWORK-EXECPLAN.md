# Build an interactive horizontal context network

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds. It is maintained in accordance with `/Users/kmsh/.codex/agent/PLANS.md`.

## Purpose / Big Picture

The Context network tab currently presents graph relationships as a long table. After this change, a reader can see the selected ICT concept as the root of an actual node-and-edge network, move horizontally through its related concepts, reveal additional nodes as they enter the viewport, and select any node to re-center the notebook state. The exact table remains available as a list-view fallback.

## Progress

- [x] (2026-08-06 21:45Z) Inspected the live Context network, its stored-query contract, and the pinned Notebook renderer.
- [x] (2026-08-06 21:45Z) Confirmed that the pinned `Subgraph` lens renders a textual adjacency list rather than an interactive graph.
- [x] (2026-08-06 22:07Z) Implemented the graph enhancement, horizontal controls, roving keyboard behavior, relationship highlighting, and list fallback.
- [x] (2026-08-06 22:07Z) Added contract coverage for the enhancement hooks and synchronized the browser/edge asset identity.
- [x] (2026-08-06 22:09Z) Reran interface syntax, typecheck, 32 tests, and build plus Cloudflare type generation, typecheck, and 8 tests after review fixes.
- [x] (2026-08-06 22:09Z) Completed final desktop, 390px, reduced-motion, zero-row fallback, list, keyboard, scroll, highlight, and re-center checks; closed Playwright and moved task evidence to Trash.

## Surprises & Discoveries

- Observation: `@modernrelay/notebook` version 0.3.0 includes a `Subgraph` lens, but its web implementation renders bullets and text arrows only.
  Evidence: `interface/node_modules/@modernrelay/notebook/web-dist/assets/index-D5L0bhzZ.js.map`, source `../../src/components/Subgraph.tsx`.
- Observation: the existing `reference_neighbors` query already returns all fields needed for useful node labels and metadata, and clicking its table rows updates `/selected/concept`.
  Evidence: `queries/concepts.gq` returns `id`, `title`, `confidence`, and `yearIntroduced`; the live notebook exposes clickable rows.
- Observation: the Notebook `tall` card provides 450px of panel space; the initial five-lane prototype was 745px tall and visibly overlapped the neighboring alias card.
  Evidence: browser measurement reported a 450px card panel and the revised graph reports a 434px network that clears the next card.
- Observation: Notebook removes the selected-state chip's `title` attribute after a real selection, so the root lookup must use the stable child label instead.
  Evidence: after selecting `balanced-price-range`, the chip remained `<span><span>selected · concept</span><span>balanced-price-range</span>…</span>` without a parent `title`.

## Decision Log

- Decision: Enhance the existing table renderer instead of changing to the package's `Subgraph` lens or forking the Notebook dependency.
  Rationale: This preserves the governed stored-query contract and the Notebook's existing selection behavior while allowing a real graph and a reversible exact-data view.
  Date/Author: 2026-08-06 / Codex
- Decision: Lay related nodes out in a deterministic three-lane horizontal network.
  Rationale: Three lanes fit the Notebook's fixed card height, avoid overlap with neighboring cells, keep labels legible, and make horizontal reveal an intentional exploration mechanism.
  Date/Author: 2026-08-06 / Codex

## Outcomes & Retrospective

The Context network now renders the selected concept as a fixed root with a real SVG relationship field and horizontally revealed HTML node controls. Node hover/focus traces one relation, arrow keys use a single roving tab stop, scroll controls advance a progress meter, node selection re-centers the Notebook, and list view exposes the exact original rows. Empty or replaced tables no longer leave stale graphs or detached click targets. The final interface and edge gates pass, desktop and 390px browser checks show no document overflow or card overlap, reduced motion uses effectively zero-duration transitions and immediate scrolling, and all task evidence has been removed from the workspace.

## Context and Orientation

The notebook declaration lives at `omnigraph/ict-knowledge/interface/ict-knowledge.notebook.yaml`. Its `reference-network` cell calls the server-owned `reference_neighbors` query in `omnigraph/ict-knowledge/queries/concepts.gq` and currently uses the Notebook `Table` lens. The browser enhancement asset at `omnigraph/ict-knowledge/interface/public/neo-industrial.js` already annotates rendered Notebook cards after React mounts or updates them. The matching design system is in `omnigraph/ict-knowledge/interface/public/neo-industrial.css`.

The enhancement will read the already-rendered table rows, create safe DOM nodes with `textContent`, and forward node activation to the original row's click handler. It will not issue a new query, duplicate graph authority, or inject HTML from query data. A MutationObserver already schedules enhancement after Notebook rerenders; the new behavior must be idempotent under that observer.

## Plan of Work

Extend `neo-industrial.js` with small helpers that read the selected concept chip and the four table columns. Build one graph section per current row signature. The section contains an accessible toolbar, a horizontally scrollable stage, an SVG edge layer, HTML node buttons, progress feedback, and a list-view toggle. Node clicks call their source row's click handler. Focus, hover, arrow keys, Home, and End update the active relationship. An IntersectionObserver rooted at the horizontal scroller reveals nodes when they enter the visible region.

Extend `neo-industrial.css` using the existing paper, ink, research blue, signal orange, mono, and rule tokens. Keep transitions property-specific, preserve visible focus, make controls at least 40 pixels high, and disable meaningful motion under `prefers-reduced-motion`. The page itself must never gain unintended horizontal overflow; only the graph rail scrolls horizontally.

Update `interface/tests/query-contract.test.ts` to lock the enhancement's required browser hooks while leaving the stored-query columns unchanged. Increment the interface asset version in `interface/src/server.ts` and the matching Cloudflare asset version so caches share one release identity.

## Concrete Steps

From `/Users/kmsh/Work/traders-knowledge-kit`, edit the three interface files and the edge version configuration with `apply_patch`. Then run:

    rtk npm --prefix omnigraph/ict-knowledge/interface run typecheck
    rtk npm --prefix omnigraph/ict-knowledge/interface test
    rtk npm --prefix omnigraph/ict-knowledge/interface run build

Use the Playwright CLI wrapper with WebKit to inspect the live DOM contract and then preview the local assets against a routed notebook response. Validate both a desktop viewport and a realistic narrow viewport, select at least one graph node, operate the horizontal controls, and open and close list view.

## Validation and Acceptance

The Context network must initially show the selected concept as the root and visible linked nodes connected by SVG paths. Scrolling or using the next control must reveal later nodes and advance the progress indicator. Clicking a node must update the notebook's selected concept and rebuild the graph around the new root. Keyboard focus and arrow navigation must work without hiding focus. List view must expose the original exact table. Desktop and narrow layouts must have no document-level horizontal overflow, clipped controls, illegible labels, or animation when reduced motion is requested.

Typecheck, all interface tests, and the production build must pass. If local Omnigraph data is unavailable, browser signoff may route the production read-only notebook responses while injecting only the local CSS and JavaScript assets; this keeps the visual check representative without mutating production.

## Idempotence and Recovery

The enhancement keys itself by the selected concept and row data. Re-running it with the same signature performs no DOM work. When the Notebook rerenders, the old graph observer is disconnected before replacement. If the enhancement cannot find valid rows, it leaves the original table untouched. Removing the added JavaScript and CSS restores the previous presentation without data migration.

## Artifacts and Notes

Temporary screenshots and Playwright state belong under `output/playwright/` or `.playwright-cli/` and must be deleted before handoff. The scraped public design reference is stored only in `/tmp/omnigraph-design-reference.md` and is not a repository artifact.

## Interfaces and Dependencies

No new runtime dependency is introduced. The implementation uses browser-native `IntersectionObserver`, `requestAnimationFrame`, `scrollBy`, SVG, DOM events, and `matchMedia`. The authoritative row contract remains `reference_neighbors(id) -> { id, title, confidence, yearIntroduced }`.

Revision note (2026-08-06 21:45Z): Created the plan after confirming the live DOM and ruling out the pinned textual `Subgraph` lens.

Revision note (2026-08-06 22:07Z): Reconciled the plan with the three-lane implementation, recorded live-browser discoveries, and updated progress after the implementation and first validation pass.

Revision note (2026-08-06 22:09Z): Recorded review-driven lifecycle and observer hardening, the final validation matrix, and evidence cleanup at completion.

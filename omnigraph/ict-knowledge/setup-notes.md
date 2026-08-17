# Setup notes — ICT Knowledge Graph

- **Bootstrap path:** Custom domain
- **Project slug:** `ict-knowledge`
- **Cluster directory:** `omnigraph/ict-knowledge/`
- **Graph ID:** `ict-knowledge`
- **Derived graph root:** `omnigraph/ict-knowledge/graphs/ict-knowledge.omni`
- **Scope:** Global ICT and ICT-adjacent definitional knowledge already governed by this repository, 2016–2026
- **Geographic focus:** Global; all trading-session times remain anchored to New York time under the existing wiki rules

## Purpose

Create a local Omnigraph projection of the repository's 226-concept wiki so humans, TypeScript callers, and MCP-connected agents can resolve concepts and aliases, traverse related concepts, inspect formal criteria, query chronology and confidence lineage, and trace every catalog citation to its stable `SOURCES.md` ID.

The Markdown wiki remains the editorial source of truth. The graph is a deterministic, rebuildable projection. The initial setup does not turn definitions into trading code, infer performance claims, invent missing source metadata, or replace the repository's existing lint contract.

## Confirmed framework decision

The canonical graph uses **TRACE**, a custom source-governed definitional framework:

- **Taxonomy** — concept identity, category, aliases, and tags.
- **Relations** — imported directed references without invented semantic edge types.
- **Assertions** — definitions, formal criteria, timeframe applicability, and confidence, kept descriptive rather than executable.
- **Chronology** — year introduced, year refined, and timeline placement.
- **Evidence** — source IDs, document hashes, citations, actors, and claim-level provenance only where the repository supplies complete evidence.

TRACE names the five contracts the graph must preserve; it is not a parallel editorial schema. The repository's Markdown and JSON surfaces remain authoritative.

SPIKE models dated external `Signal` nodes accumulating into thematic `Pattern` nodes. This repository instead models stable concept definitions with formal criteria, confidence/lineage, chronology, related-concept references, and append-only source IDs. Forcing these records into SPIKE `Element` and `Pattern` nodes would discard material semantics.

SPIKE remains an optional, separate future overlay if the library later needs to track newly published videos, threads, or other dated observations before they are accepted into canonical concept definitions.

The user confirmed this custom-framework direction on 2026-07-31 and clarified that SPIKE was only the bootstrap skill's default example.

## Actors

The initial graph tracks actors only where the current repository provides evidence:

- ICT as the publisher/teacher attached to ICT source records.
- Romeo and TTrades for the community-attributed CRT lineage.
- The wiki/editorial process as the recorder of catalog metadata.
- Future source authors or publishers only after their identity is present in an authoritative source or retained artifact.

The graph will not create company, regulator, investor, or protocol actors merely to match the SPIKE bootstrap template.

## Horizon and cadence

- **Horizon:** Full historical coverage of the current 2016–2026 corpus.
- **Cadence:** Ad hoc, triggered by an approved wiki ingest or correction.
- **Primary consumers:** Mixed — human analysts/readers, TypeScript applications, and AI agents through MCP.
- **Authority direction:** Markdown and repository schema → deterministic seed projection → Omnigraph. No graph-to-Markdown authoring path in the initial version.

## Current corpus evidence

- 226 concept files across 32 populated concept categories.
- 564 machine-readable formal criteria.
- 1,508 valid directed `related[]` links; all 226 concepts form one connected component.
- 577 aliases, with existing normalized-label collisions.
- 207 `high`, 14 `medium`, 4 `community-attributed`, and 1 `demo-stage` concepts.
- 37 source IDs are currently cited by concept JSON blocks.
- Existing source records are registry descriptions, not claim-granular evidence with complete authors, URLs, timestamps, and locators.

The loader must read both Markdown metadata and JSON. A JSON-only loader would lose aliases and tags that are present only in the human-authored surface.

## Sources

### Primary reading list

| Name | Location | Type | Notes |
|---|---|---|---|
| Concept wiki | `concepts/**/*.md` | governed Markdown | Canonical definitions, formal criteria, formulas, examples, mistakes, related concepts, and citations |
| Concept index | `INDEX.md` | catalog | Canonical navigation and category summaries |
| Source registry | `SOURCES.md` | append-only registry | Stable source IDs and citation rules |
| Timeline | `TIMELINE.md` | chronology | Introduction/refinement narrative by year |
| Template | `TEMPLATE.md` | schema | Required authoring fields and sections |
| Contributing rules | `CONTRIBUTING.md` | governance | Confidence, source, naming, and validation rules |

### Priority teachers and explainers already represented

| Name | Role | Evidence surface |
|---|---|---|
| ICT | Primary methodology publisher | ICT source-ID sections in `SOURCES.md` |
| Romeo | CRT popularizer | `ROMEO-2024-CRT` |
| TTrades | CRT explainer | `TTRADES-CRT-EXPLAINER` |

### Regulatory or governmental sources

None are represented as first-class sources in the current corpus. Do not add placeholders.

### Academic or other primary sources

The current library primarily cites mentorship, public lectures, videos, and social/community material. No academic-source set is approved for the initial projection.

### Social and community sources

- ICT X/Twitter source IDs already registered in `SOURCES.md`.
- Romeo and TTrades CRT sources.
- `SMC-COMMUNITY-LEXICON` for community terminology.

## Proposed canonical graph boundary

The initial schema should model:

- `Concept` — stable concept identity and queryable catalog fields.
- `Category` — the existing directory taxonomy, without asserting that folder membership is an `is-a` relationship.
- `Alias` — concept-scoped aliases; normalized labels are intentionally not globally unique.
- `Criterion` — concept-scoped, opaque formal expressions; this is not an executable trading-rule language.
- `TimeframeApplicability` — distinguishes specific timeframes from `all` and `unknown`.
- `Source` — stable `SOURCES.md` identity and only the metadata actually present.
- `WikiDocument` — repository-relative path, content hash, and import timestamp for auditability.
- `Actor` and `Claim` — reserved for structurally complete provenance assertions. Incomplete historical evidence remains a catalog citation, not a fully attributed claim.

Initial edges:

- `DocumentsConcept`
- `CategorizedIn`
- `HasAlias`
- `HasCriterion`
- `AppliesAt`
- `CitesSource`
- `ReferencesConcept`
- `ClaimAboutConcept`
- `ClaimSupportedBySource`
- `ClaimAssertedByActor`
- `ClaimRecordedInDocument`

`ReferencesConcept` preserves the current directed `related[]` topology as unclassified documentation links. The initial loader must not infer stronger relations such as `Requires`, `Refines`, `ContrastsWith`, or `VariantOf` from prose. Those can be added only through an evidence-backed curation pass.

## Initial query and operation surface

Stored reads should include:

- concept lookup by slug;
- alias resolution returning every candidate;
- full-text concept search;
- concept context with category, criteria, timeframes, citations, and references;
- concepts by category, confidence, introduced year, or refined year;
- source impact and lineage explanation;
- undirected navigation over imported references without rewriting the stored direction;
- ontology-quality queries for ambiguous aliases, unknown timeframes, unclassified references, uncited concepts, and stale document hashes.

Writes should be narrowly exposed as deterministic projection refreshes. Repeated agent operations should use stored queries and operator aliases, not interpolated ad hoc query text.

## SDK and MCP layer

- Use `@modernrelay/omnigraph@0.8.0` and `@modernrelay/omnigraph-mcp@0.8.0`.
- Both npm packages are published together and currently target `omnigraph-server` 0.8.0.
- Their documented compatibility contract is major/minor lockstep: SDK `0.8.x` supports server `>=0.8.0, <0.9.0`. The installed local CLI is `0.8.1`, so it is compatible even though the npm patch version is `0.8.0`.
- Require Node.js 22 or newer.
- Pin the SDK client to graph ID `ict-knowledge`.
- Verify server/SDK major-minor compatibility from `health()` and the SDK's exported `SERVER_VERSION`.
- Use the MCP package over stdio for local agent access. Schema changes remain CLI/operator work through `cluster plan` and `cluster apply`; the MCP package intentionally has no schema-apply tool.

## Railway deployment preparation

- **Railway workspace:** `My Projects`
- **Railway project:** `ict-knowledge`
- **Project ID:** `978349c8-217b-4d0c-915d-568e509609aa`
- **Production environment ID:** `ac8f236d-b1ab-4ae1-bdab-e8416411dead`
- **Current state:** project created and this repository linked; no service, bucket, variables, domain, or deployment has been created.
- **Planned bucket region:** Singapore (`sin`), with the single service pinned to `asia-southeast1-eqsg3a`.
- **Runtime:** one `omnigraph-server` replica and one Railway Bucket. Do not use multi-replica or multi-region service deployment against the same cluster root.
- **Storage URI:** `s3://${{graph-storage.BUCKET}}/ict-knowledge`, supplied at runtime as `OMNIGRAPH_CLUSTER_URI`.

The cookbook's directory shape remains useful: root `railway.toml`, then `deploy/railway/Dockerfile`, `deploy/railway/scripts/init.sh`, and deployment policy/config files. Its current command contract is not safe to copy verbatim. At cookbook commit `7978b30199c8172b5fba612aef3c5b42f15f5e72`, `railway.toml` starts `omnigraph-server` with a positional graph URI and `--config`; the pinned v0.8.0 binary is cluster-only and accepts only `--cluster <dir|s3://...>`. The local deployment must therefore:

1. bake the reviewed cluster declaration, schema, stored queries, and policy into the image;
2. materialize a runtime `cluster.yaml` whose `storage:` value is `OMNIGRAPH_CLUSTER_URI`;
3. run `cluster validate`, first-run `cluster import`, read `cluster plan`, and then `cluster apply --as admin`;
4. start `omnigraph-server --cluster "$OMNIGRAPH_CLUSTER_URI"`;
5. keep the first deployment schema-only, then load the approved seed through the graph-scoped remote API.

The server image remains pinned to v0.8.0 so it is exact-version aligned with `@modernrelay/omnigraph@0.8.0` and `@modernrelay/omnigraph-mcp@0.8.0`. Local 0.8.1 tooling may lint the same internal-schema-v4 artifacts, but runtime acceptance must probe the deployed v0.8.0 server.

## Cloudflare product fit

### Adopt first

- **Proxied DNS, TLS, DDoS protection, WAF managed rules, and Rate Limiting** in front of a Railway custom domain. Mutations, loads, schema routes, and branch operations need stricter limits than stored reads.
- **Cloudflare Workers** as an optional edge gateway. It can add request IDs, enforce an allowlist of stored read queries, and cache POST responses by hashing the body into a synthetic GET cache key. Cache only read-only, snapshot- or commit-pinned responses; never cache mutations, loads, branch operations, schema operations, or unpinned mutable-branch reads.
- **Cloudflare Access service tokens** for machine-to-machine access when the SDK or MCP launcher uses a custom `fetch` wrapper to attach `CF-Access-Client-Id` and `CF-Access-Client-Secret` while retaining the Omnigraph bearer token.

### Measure before enabling

- **Argo Smart Routing** for geographically distant users and uncacheable requests. It is a paid add-on and should be accepted only after Railway-origin latency is measured with and without Argo.
- **Tiered Cache** only after the Worker gateway produces explicitly cacheable immutable reads. The Workers Cache API is data-center-local and does not automatically replicate cache entries globally.
- **API Shield** for endpoint inventory, schema validation, JWT or mTLS checks, and per-session abuse controls when plan entitlements and an OpenAPI contract justify it.

### Do not use for v1

- **R2 as Omnigraph's authoritative store.** Current R2 docs expose conditional `PutObject` operations compatible in principle with Omnigraph's S3 compare-and-swap needs, but neither the Omnigraph repository nor its cookbooks prove R2 end to end. A Railway Bucket in the same Singapore region is the supported v1 path; R2 remains an isolated compatibility and latency experiment.
- **Durable Objects, D1, KV, or Vectorize** as a second graph or coordination layer.
- **Cloudflare Load Balancing or multiple Railway replicas.** Omnigraph is a single-writer service over one cluster prefix in this deployment.
- **Cloudflare Tunnel.** Railway already supplies a public HTTPS origin, so a tunnel adds no useful path.

## Bootstrap and research gates

The custom-domain Phase 4 gate is complete:

1. TRACE instead of SPIKE as the canonical framework;
2. `ict-knowledge` as the project slug and graph ID;
3. full-history, ad-hoc refresh, mixed-consumer scope;
4. Markdown remaining authoritative, with SPIKE deferred to an optional future overlay.

Before the named `autoresearch` loop begins, its exact goal, metric command and extraction, editable scope, constraints, experiment budget, and simplicity policy still require user confirmation. The bootstrap seed review remains a later independent gate: generate and review `seed.md` before creating or loading `seed.jsonl`.

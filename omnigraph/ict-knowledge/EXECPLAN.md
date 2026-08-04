# Build a source-governed ICT knowledge graph with TypeScript and MCP access

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept current while implementation proceeds. This plan follows `/Users/kmsh/.codex/agent/PLANS.md`.

## Purpose / Big Picture

After this work, a developer can rebuild the repository's ICT wiki into a local Omnigraph graph, start `omnigraph-server`, query a concept by slug or alias, traverse its related concepts, inspect its formal criteria and source lineage, and call the same graph from TypeScript or an MCP host. The existing Markdown remains the canonical editorial record; the graph is a deterministic projection that can be deleted and rebuilt without losing authored knowledge.

The visible proof is an end-to-end local flow: generate a reviewed JSONL seed from the repository, converge the cluster after reading the plan, load the seed, start the server, resolve `FVG` to `fair-value-gap`, show CRT as community-attributed, show Zircon as demo-stage, and access the same results through the TypeScript SDK and the npm MCP server.

## Progress

- [x] (2026-07-30 20:14Z) Read the `omnigraph-intel-bootstrap` and `omnigraph` skills and their schema, query, cluster, stored-query, alias, and research references.
- [x] (2026-07-30 20:14Z) Verified local prerequisites: `omnigraph` 0.8.1, internal schema 4, `omnigraph-server`, Node 24.18.0, and npm 12.0.1.
- [x] (2026-07-30 20:14Z) Indexed and inspected the 226-concept repository, current Omnigraph source/docs, `omnigraph-ts`, and all five current cookbooks.
- [x] (2026-07-30 20:14Z) Recorded the custom-domain bootstrap summary in `omnigraph/ict-knowledge/setup-notes.md`.
- [x] (2026-07-31) Obtained Phase 4 confirmation: use a custom framework, keep SPIKE only as an optional future research-ingest overlay, and retain Markdown authority.
- [x] (2026-07-31) Defined TRACE—Taxonomy, Relations, Assertions, Chronology, Evidence—as the canonical source-governed framework.
- [x] (2026-07-31) Verified Railway CLI 5.30.1 authentication, created and linked the empty `ict-knowledge` project in the sole `My Projects` workspace, and confirmed that it has no services or buckets.
- [x] (2026-07-31) Inspected the current Railway cookbook at commit `7978b30199c8172b5fba612aef3c5b42f15f5e72` and identified its cluster-only server command mismatch before copying deployment files.
- [x] (2026-07-31) Researched current Cloudflare Workers cache, Access service-token, Argo Smart Routing, API Shield, and R2 contracts from official docs and recorded the product boundary in `setup-notes.md`.
- [x] (2026-07-31) Completed the first eight-experiment `autoresearch` batch from a 0 baseline to 1000/1000, retaining the source-faithful TRACE projection, schema, query surface, and cluster contract.
- [x] (2026-07-31) Authored and linted the custom `.pg` schema and ten stored `.gq` queries; `omnigraph cluster validate` reports no diagnostics.
- [x] (2026-07-31) Completed the second eight-experiment `autoresearch` batch from 10/1000 to 1000/1000, adding structured corpus validation, negative-fixture rejection, deterministic seed-review rendering, a CLI, and four Node tests.
- [x] (2026-07-31) Generated `seed.md` for the bootstrap review gate: 1,835 nodes, 4,666 edges, 15 normalized alias-collision groups, and no `seed.jsonl`.
- [x] (2026-08-04) Completed the approved alias-hygiene assessment on branch `omnigraph/trace-alias-hygiene-aug04`: Markdown `none`/`n/a` sentinels are excluded at the projection boundary, machine-readable aliases remain untouched, the regenerated review contains 1,824 nodes, 4,655 edges, 713 aliases, and 14 collision groups, and the focused gate scores 1000/1000.
- [x] (2026-08-04) After seed approval, generated deterministic `seed.jsonl` (6,479 records; SHA-256 `4ffeabaa9850d859207c55e4959318a2afb4b359c69ba75e14ab26b34a633a9c`), converged all 13 local cluster resources, loaded and verified the seed on `seed-review-20260804`, fast-forwarded it to `main`, deleted the review branch, materialized seven evidence-backed edge indexes with `optimize`, and started the policy-enforced local server on `127.0.0.1:8080`.
- [ ] Add the Node 22+ TypeScript SDK layer and MCP configuration using npm package version 0.8.0.
- [ ] Prepare and validate cluster-correct Railway artifacts using the cookbook directory shape, then provision a same-region Singapore bucket and single server service.
- [ ] Deploy only after the schema and stored queries pass local acceptance; observe a terminal Railway `SUCCESS` and then verify health and graph-scoped reads.
- [ ] Run offline lint, generator tests, cluster validation/plan, load validation, CLI/HTTP smoke tests, TypeScript tests, and MCP initialization tests.
- [ ] Update the README, operator-config example, this plan, and the outcome record with exact verified commands and observed output.

## Surprises & Discoveries

- Observation: SPIKE is a cookbook convention, not an Omnigraph requirement, and its dated Signal-to-Pattern loop does not match this repository's stable definitional unit.
  Evidence: `omnigraph-cookbooks/README.md` states that SPIKE is not required for every graph; the current repository requires concept definitions, formal criteria, confidence, years, related concepts, and citations.

- Observation: DeepWiki's indexed Omnigraph HTTP answer is stale relative to the current cluster-only server and stored-query registry.
  Evidence: DeepWiki described flat `/read` and `/change` routes, while the current 0.8.x skills, live cookbooks, and pinned TypeScript SDK use graph-scoped `/graphs/{id}/query`, `/mutate`, and `/queries/{name}` behavior.

- Observation: the npm packages are not patch-identical to the installed server, but this is compatible by the upstream contract.
  Evidence: npm latest is `@modernrelay/omnigraph@0.8.0` and `@modernrelay/omnigraph-mcp@0.8.0`; the local server/CLI is 0.8.1. `omnigraph-ts` documents major/minor compatibility with an exact generated-against version exposed as `SERVER_VERSION`.

- Observation: aliases cannot be globally unique and cannot be loaded from JSON alone.
  Evidence: the corpus has 577 aliases, 12 normalized-label collisions, and 116 pages with human-authored aliases absent from their machine-readable JSON aliases.

- Observation: the original deterministic union of Markdown and machine-readable aliases produced 724 concept-scoped Alias nodes and 15 normalized cross-concept collision groups; 11 records were extraction artifacts.
  Evidence: ten pages use the literal top-matter value `none (disambiguation page)`, while `mss-vs-choch.md` uses `none (this is a disambiguation page)`. The focused correction removes all 11 only from Markdown projection input, producing 713 aliases and 14 real collision groups.

- Observation: the current `related[]` data is navigational rather than a normalized semantic ontology.
  Evidence: 1,508 directed links contain only 436 reciprocal pairs and combine variants, prerequisites, contrasts, refinements, and thematic neighbors.

- Observation: existing citations are page-scoped source references, not claim-granular provenance.
  Evidence: `SOURCES.md` provides stable IDs and short descriptors, including placeholders, but many records lack complete authors, URLs, dates, and statement locators.

- Observation: the current Railway cookbook deployment command is inconsistent with its pinned v0.8.0 server.
  Evidence: cookbook `railway.toml` invokes `omnigraph-server "$OMNIGRAPH_TARGET_URI" --config ...`, while the v0.8.0 tag's CLI accepts only `--cluster <dir|s3://...>` and explicitly removed positional single-graph and `--config` boot.

- Observation: Cloudflare's default cache is not a transparent solution for Omnigraph stored-query POSTs.
  Evidence: the official Workers example hashes a POST body into a synthetic GET cache key, and the Cache API documentation states that entries are local to the originating data center rather than globally replicated.

- Observation: R2 implements the conditional S3 object writes Omnigraph requires in principle, but compatibility is not proved by either project.
  Evidence: current R2 S3 compatibility documents `If-Match` and `If-None-Match` on `PutObject`; Omnigraph uses `PutMode::Create` and ETag-conditioned `PutMode::Update`. No Omnigraph R2 fixture or cookbook deployment was found.

- Observation: offline schema/query validation in Omnigraph 0.8.1 does not reject a declared `id: String @key`, but graph creation injects its own physical `id` field and then fails with a duplicate-field Lance schema error.
  Evidence: the first local `cluster apply` failed before applying any resource. Replacing declared `id` keys with semantic keys (`slug`, `sourceId`, `aliasKey`, `criterionKey`, `code`, `actorId`, and `claimId`) linted cleanly and allowed all 13 resources to converge. The incomplete derived root was preserved at `/tmp/ict-omnigraph-recovery.Jml5rz/ict-knowledge.omni` before recovery.

- Observation: data-plane commands in the installed 0.8.1 CLI reject `--cluster` even though their help lists the option.
  Evidence: `branch list --cluster ... --graph ...` returned a plane-resolution error; explicitly addressing the derived graph with `--store file:///Users/kmsh/Work/traders-knowledge-kit/omnigraph/ict-knowledge/graphs/ict-knowledge.omni` succeeded for branch, load, snapshot, commit, and query operations.

- Observation: `@index` records logical index intent but neither schema apply nor load creates physical indexes inline.
  Evidence: live stored-query probes emitted full-edge-scan warnings after the index schema migration. Current upstream index and maintenance documentation identifies `omnigraph optimize` as the operator-facing reconciler; after `optimize`, the same probes opened BTREE indexes and emitted no fallback warnings. The installed 0.8.1 optimize run reported no pending indexes.

## Decision Log

- Decision: Use TRACE—Taxonomy, Relations, Assertions, Chronology, Evidence—as the custom source-governed concept framework.
  Rationale: `Concept`, formal criteria, confidence/lineage, chronology, and page-level citations are first-class repository contracts that SPIKE cannot represent without ceasing to be SPIKE.
  Date/Author: 2026-07-31 / Codex and user.

- Decision: Keep Markdown and the existing repository lint rules authoritative in the first release.
  Rationale: this avoids dual-write drift and preserves explanatory evidence that cannot be reduced honestly to graph properties.
  Date/Author: 2026-07-31 / Codex and user.

- Decision: Preserve imported `related[]` links as directed, unclassified `ReferencesConcept` edges and use Omnigraph 0.8.1 undirected traversal only at query time for neighbor navigation.
  Rationale: storing symmetric duplicates would invent reciprocity; automatically assigning typed relations would invent semantics.
  Date/Author: 2026-07-30 / Codex.

- Decision: Represent aliases as concept-scoped nodes rather than a globally unique scalar.
  Rationale: normalized alias collisions are real and a resolver must return all candidates instead of silently choosing one.
  Date/Author: 2026-07-30 / Codex.

- Decision: Treat `none`, `n/a`, and those values with a parenthetical editor note as absent only in human-authored Markdown alias top matter; do not apply this filter to machine-readable JSON aliases.
  Rationale: the Markdown values are editorial sentinels, not domain aliases, while filtering the machine-readable surface would silently discard explicit source data and blur the authority boundary.
  Date/Author: 2026-08-04 / Codex and user.

- Decision: Keep Omnigraph's injected `id` as the physical JSONL identifier and declare a separate semantic `@key` for every TRACE node type.
  Rationale: semantic keys satisfy Omnigraph's identity guidance and merge semantics while avoiding the runtime duplicate-`id` failure; stored queries alias semantic keys back to `id` at the API boundary for consumer stability.
  Date/Author: 2026-08-04 / Codex.

- Decision: Index only the edge directions exercised by current TRACE stored-query hot paths, then run `omnigraph optimize` after schema application and bulk loads.
  Rationale: runtime evidence identified seven missing BTREE indexes across `HasAlias`, `DocumentsConcept`, `CategorizedIn`, `CitesSource`, and `ReferencesConcept`; targeted indexes remove those fallback scans without imposing index cost on unused edge directions.
  Date/Author: 2026-08-04 / Codex.

- Decision: Treat `all` and `unknown` as applicability states, not ordinary timeframe codes.
  Rationale: `all` means universal applicability and `unknown` means absent knowledge; conflating either with a concrete timeframe creates false equivalence.
  Date/Author: 2026-07-30 / Codex.

- Decision: Use npm package versions `0.8.0` with the installed server 0.8.1 and verify major/minor compatibility at runtime.
  Rationale: both npm packages are currently 0.8.0 and pin server 0.8.0; upstream documents compatibility across the 0.8.x server line.
  Date/Author: 2026-07-30 / Codex.

- Decision: Pin the Railway runtime server to v0.8.0 and use cluster storage, not the cookbook's obsolete single-graph start command.
  Rationale: this gives exact runtime alignment with both npm packages and satisfies the v0.8.0 cluster-only server contract.
  Date/Author: 2026-07-31 / Codex.

- Decision: Use one Railway service and one Singapore Railway Bucket for v1.
  Rationale: the cookbook measured severe cross-region S3 amplification, the user is operating from Asia/Kolkata, and multiple server replicas would violate the single-writer boundary.
  Date/Author: 2026-07-31 / Codex.

- Decision: Put Cloudflare at the HTTP edge, not under Omnigraph storage or coordination.
  Rationale: proxied DNS, WAF, Rate Limiting, Access, Workers, and optional Argo improve reach and protection without creating a second source of truth. R2 remains unproved.
  Date/Author: 2026-07-31 / Codex.

## Outcomes & Retrospective

The local Omnigraph bootstrap is complete. TRACE is confirmed, both bounded `autoresearch` batches reached their fixed 1000-point ceilings, and the focused alias-hygiene gate also reached 1000/1000. The approved `seed.md` and deterministic `seed.jsonl` represent 1,824 nodes, 4,655 edges, 713 concept-scoped aliases, and 14 real collision groups. All 13 declared cluster resources are applied with matching schema digest, `main` contains the verified seed merge commit `01KZ50R49AE9FQ4SBPKET2T5JG`, its current post-maintenance lineage head is `01KZ51164Q2NS31XT1Z699HGQM`, only `main` remains, and the policy-enforced server is running on `127.0.0.1:8080`. HTTP checks returned FVG correctly, preserved CRT as `community-attributed` and Zircon as `demo-stage`, found zero ontology-quality gaps, and exercised BTREE indexes without traversal fallback warnings. The canonical wiki remains unchanged. The Railway project is still empty; no Railway service, bucket, deployment, or Cloudflare resource has been provisioned.

## Context and Orientation

The repository root is `/Users/kmsh/Work/traders-knowledge-kit`. `AGENTS.md`, `TEMPLATE.md`, and `CONTRIBUTING.md` define the authoring schema and governance. `INDEX.md` catalogs the concepts. `SOURCES.md` is the append-only source-ID registry. `TIMELINE.md` records introductions and refinements by year. The 226 canonical records are Markdown files under `concepts/<category>/<slug>.md`; each contains a machine-readable JSON block, but some human-authored fields such as tags and additional aliases exist only in Markdown.

The cluster project lives under `omnigraph/ict-knowledge/`. A cluster directory is a declarative Omnigraph deployment: `cluster.yaml` names graphs and points to `schema.pg` and `queries/*.gq`; `omnigraph cluster apply` creates the derived graph under `graphs/` and publishes stored queries. The `graphs/` and `__cluster/` directories are runtime state and must never be committed.

An Omnigraph schema is a `.pg` file that declares node and edge types. A stored query is a named `.gq` query published by the cluster and invoked by CLI, HTTP, SDK, or an operator alias. A seed is newline-delimited JSON containing one node or edge per line. `load --mode overwrite` replaces graph data and is destructive, so it may run only after the required seed review and after the exact target is verified.

The TypeScript packages are developed in `ModernRelay/omnigraph-ts`. `@modernrelay/omnigraph` is the HTTP SDK. `@modernrelay/omnigraph-mcp` wraps that SDK in a stdio MCP server exposing generic read/write tools and read resources. Both npm packages require Node 22+. The MCP layer has no schema-apply tool because cluster-managed schema evolution belongs to the operator-only cluster workflow.

The Railway project `ict-knowledge` has ID `978349c8-217b-4d0c-915d-568e509609aa` and production environment ID `ac8f236d-b1ab-4ae1-bdab-e8416411dead`. It is intentionally empty. The eventual build keeps the cookbook's root `railway.toml` plus `deploy/railway/` shape, but the pre-deploy script must converge a cluster into the Railway Bucket and the server must boot with `--cluster "$OMNIGRAPH_CLUSTER_URI"`.

## Plan of Work

Milestone 1 runs the bounded `autoresearch` study after the user confirms its setup contract. Establish the baseline acceptance metric before changing schema code, commit each alternative, keep only improvements, and never modify the canonical wiki. The study compares TRACE schema/query/generator choices; it does not reopen SPIKE as the canonical model.

Milestone 2 defines the ontology contract. Create `schema.pg` with stable keys and only evidence-supported constraints. Use `Concept`, `Category`, `Alias`, `Criterion`, `TimeframeApplicability`, `Source`, `WikiDocument`, `Actor`, and `Claim`. Keep substantive claim fields optional or omit seed claims when actor/time/evidence are incomplete. Define page-citation and imported-reference edges separately from claim provenance. Add `createdAt` and `updatedAt` only where they describe graph records; never mislabel import time as source publication time.

At the end of Milestone 2, run offline lint for every `.gq` file against the schema and run `omnigraph cluster validate --config omnigraph/ict-knowledge`. Acceptance is zero parse or type errors without creating a graph.

Milestone 3 implements the deterministic projection generator. Create a small Node/TypeScript tool under `omnigraph/ict-knowledge/tools/` that reads the repository root, parses both Markdown metadata and the JSON block, validates the existing cross-surface invariants, computes document hashes, expands the source registry, and emits a stable human-readable `seed.md` plus a machine JSONL file only after approval. Sort all records by type and stable key so repeated generation is byte-for-byte deterministic.

The generator must fail on a missing concept ID, filename mismatch, unknown related target, unknown source ID, duplicate node key, duplicate unique edge, invalid confidence, or unparseable year. It must preserve alias collisions, distinguish `all` and `unknown`, and never create full Claim nodes from incomplete source data.

At the end of the seed-draft portion of Milestone 3, present `seed.md` counts, collision inventory, and representative records to the user. Do not create or load `seed.jsonl` before that review.

Milestone 4 creates the stored query surface. Separate read queries by primary node type and keep mutations in `queries/mutations.gq`. Required read behavior is concept lookup, alias resolution, full-text search, category browsing, concept context, chronology, source impact, lineage, reference neighbors, and ontology-quality checks. Queries must be typed and parameterized. Ranking queries must end in a literal `limit`.

Mutations are optional in the first release because the graph is derived. If included, they may update only graph-maintenance records on a review branch; content edits continue through Markdown and projection regeneration.

Milestone 5 converges and loads the local graph after approval. Update `.gitignore` for `omnigraph/ict-knowledge/graphs/`, `omnigraph/ict-knowledge/__cluster/`, `*.omni/`, and `.env.omni`. Run `cluster import`, `cluster plan`, inspect the reported create/update steps, then `cluster apply --as <actor>`. Verify the exact local graph root before running the approved `load --mode overwrite`. Start the server on an available loopback port in unauthenticated development mode and verify health, graph-scoped stored query catalog, and representative query results.

Milestone 6 adds TypeScript and MCP access. Under `omnigraph/ict-knowledge/sdk/`, create a Node 22 ESM package with exact dependencies `@modernrelay/omnigraph@0.8.0` and `@modernrelay/omnigraph-mcp@0.8.0`. Add a small typed client factory pinned to graph `ict-knowledge`, a compatibility check comparing SDK/server major and minor versions, examples invoking stored queries, and tests using a custom fetch or the live development server.

Add an MCP host configuration example using `npx -y @modernrelay/omnigraph-mcp@0.8.0` with `OMNIGRAPH_BASE_URL`, `OMNIGRAPH_GRAPH_ID=ict-knowledge`, and `OMNIGRAPH_DEFAULT_BRANCH=main`. Do not commit tokens. Document that generic mutation tools are visible, while a secured deployment must rely on Cedar policy and a least-privilege token to deny unapproved writes.

Milestone 7 prepares and deploys Railway. Add root `railway.toml` and a `deploy/railway/` Dockerfile, cluster-bootstrap script, least-privilege policy, Docker ignore file, and runbook. Bake the reviewed cluster declaration into the image, inject `OMNIGRAPH_CLUSTER_URI` into a runtime config, and make pre-deploy run validate, first-run import, plan, then apply. Pin server v0.8.0, create `graph-storage` in `sin`, create one `omnigraph` service in `asia-southeast1-eqsg3a`, configure reference variables without printing resolved secrets, deploy, poll to terminal `SUCCESS`, and verify `/healthz` plus `/graphs/ict-knowledge/...`.

Milestone 8 adds an optional Cloudflare edge after the Railway origin is healthy. Put a custom hostname behind proxied DNS, apply WAF and rate limits first, then introduce a Worker only for allowlisted stored reads. Any cache key must bind graph ID, query name, parameters, branch or snapshot, schema/commit identity, and authorization scope. Access service tokens require the SDK or programmatic MCP launcher to inject Cloudflare headers through a custom fetch. Argo is enabled only if measurement shows a useful improvement.

Milestone 9 documents day-2 operation. Add a README explaining the authority direction, generator command, lint/validate/plan/apply loop, seed review/load procedure, server start, CLI aliases, SDK examples, MCP configuration, Railway deployment, Cloudflare boundary, write verification, and recovery from lost responses. Preserve the rule that every schema change is planned before apply and every remote write is verified through commit heads.

## Concrete Steps

All repository commands run from `/Users/kmsh/Work/traders-knowledge-kit` unless another working directory is named.

After the `autoresearch` setup confirmation and experiment loop, author the retained schema and queries, then run:

    for query_file in omnigraph/ict-knowledge/queries/*.gq; do
      omnigraph lint \
        --schema omnigraph/ict-knowledge/schema.pg \
        --query "$query_file"
    done

Expect each invocation to exit zero with no lint errors.

Validate the declarative cluster without applying it:

    omnigraph cluster validate --config omnigraph/ict-knowledge
    omnigraph cluster plan --config omnigraph/ict-knowledge

The first plan should show creation of graph `ict-knowledge`, its schema, and every stored query. Read the complete plan before applying.

Generate the human seed proposal:

    npm --prefix omnigraph/ict-knowledge run seed:review

The command must write only `seed.md` and a machine-readable validation report. Present those results for approval.

After explicit seed approval, generate JSONL and validate duplicate keys:

    npm --prefix omnigraph/ict-knowledge run seed
    npm --prefix omnigraph/ict-knowledge test

Only then converge and load through a review branch:

    omnigraph cluster import --config omnigraph/ict-knowledge
    omnigraph cluster plan --config omnigraph/ict-knowledge
    omnigraph cluster apply --config omnigraph/ict-knowledge --as <actor>
    omnigraph load \
      --store file:///absolute/path/to/omnigraph/ict-knowledge/graphs/ict-knowledge.omni \
      --data omnigraph/ict-knowledge/seed.jsonl \
      --from main \
      --branch seed-review-YYYYMMDD \
      --mode overwrite \
      --as act-admin
    omnigraph snapshot \
      --store file:///absolute/path/to/omnigraph/ict-knowledge/graphs/ict-knowledge.omni \
      --branch seed-review-YYYYMMDD \
      --json
    omnigraph branch merge seed-review-YYYYMMDD \
      --into main \
      --store file:///absolute/path/to/omnigraph/ict-knowledge/graphs/ict-knowledge.omni \
      --as act-admin
    omnigraph branch delete seed-review-YYYYMMDD \
      --store file:///absolute/path/to/omnigraph/ict-knowledge/graphs/ict-knowledge.omni \
      --as act-admin
    omnigraph optimize \
      --cluster omnigraph/ict-knowledge \
      --graph ict-knowledge \
      --as act-admin \
      --json

Start the server on a confirmed-free loopback port:

    OMNIGRAPH_SERVER_BEARER_TOKENS_JSON='{"act-admin":"<local-dev-token>"}' \
      omnigraph-server \
      --cluster omnigraph/ict-knowledge \
      --bind 127.0.0.1:8080

In another terminal, verify:

    curl -fsS http://127.0.0.1:8080/healthz
    curl -fsS \
      -H 'authorization: Bearer <local-dev-token>' \
      http://127.0.0.1:8080/graphs/ict-knowledge/queries

Invoke stored queries with parameter-only request bodies:

    curl -fsS \
      -X POST \
      http://127.0.0.1:8080/graphs/ict-knowledge/queries/get_concept \
      -H 'authorization: Bearer <local-dev-token>' \
      -H 'content-type: application/json' \
      -d '{"params":{"id":"fair-value-gap"}}'

Run the SDK gate:

    npm --prefix omnigraph/ict-knowledge/sdk install
    npm --prefix omnigraph/ict-knowledge/sdk test
    npm --prefix omnigraph/ict-knowledge/sdk run typecheck

Prepare Railway only after local runtime acceptance:

    railway bucket create graph-storage --region sin --json
    railway add --service omnigraph --json

Configure the service with Railway reference variables, pin it to service region `asia-southeast1-eqsg3a`, and keep one replica. Do not print or commit the generated admin, writer, or reader tokens. Validate the container locally before deployment:

    docker build -f deploy/railway/Dockerfile -t ict-omnigraph-railway:test .
    docker run --rm ict-omnigraph-railway:test omnigraph --version
    docker run --rm ict-omnigraph-railway:test omnigraph-server --help

Deploy with an auditable message, then poll the exact project, environment, and service until Railway reports terminal `SUCCESS`:

    railway up --service omnigraph --environment production --detach \
      -m "Deploy TRACE ICT Omnigraph cluster"
    railway deployment list --project 978349c8-217b-4d0c-915d-568e509609aa \
      --environment ac8f236d-b1ab-4ae1-bdab-e8416411dead \
      --service <service-id> --json

## Validation and Acceptance

Offline acceptance requires every concept source file and every generated record to pass deterministic validation, every query to lint against the schema, and cluster validation to pass before any graph is created.

Seed acceptance requires a reviewed `seed.md` whose counts reconcile to the source corpus. At minimum, it must show 226 Concept nodes, 564 Criterion nodes, every current related link, all registered source IDs, every concept citation, and all aliases from both Markdown and JSON. The exact Alias-node count may exceed the number of unique labels because identity is concept-scoped.

Runtime acceptance requires:

- `healthz` returns HTTP 200 and reports a server version in the 0.8 line;
- the stored-query catalog lists the committed query names;
- `get_concept("fair-value-gap")` returns high confidence, 2016 introduction, its category, criteria, timeframes, citations, and references;
- alias resolution for `FVG` includes `fair-value-gap`;
- ambiguous alias resolution returns all candidates without silently choosing;
- CRT remains `community-attributed`;
- Zircon remains `demo-stage` with unknown timeframe;
- a source-impact query for `ICT-2022-MENTORSHIP-OVERVIEW` returns its cited concepts;
- a reference-neighbor query can navigate either direction without modifying the stored directed reference data;
- ontology-quality reports alias collisions and incomplete provenance rather than suppressing them.

SDK acceptance requires a passing major/minor compatibility check, a successful stored-query invocation through `og.queries.invoke`, typed error handling, and cancellation coverage. MCP acceptance requires the stdio server to initialize with graph ID `ict-knowledge`, expose the documented tool/resource catalog, return the active schema resource, and successfully execute a read query.

Railway acceptance requires a same-region `sin` bucket and `asia-southeast1-eqsg3a` single-replica service, a terminal deployment status of `SUCCESS`, a v0.8.0 health response, the registered `ict-knowledge` graph, the stored-query catalog, and a successful read using the reader token. A queued build does not satisfy acceptance.

Cloudflare acceptance, if enabled, requires proof that mutations are never cached, WAF/rate limits preserve valid SDK and MCP calls, Access-protected calls work through the custom fetch path, and p95 latency is measured before and after Workers or Argo. Product enablement alone is not performance proof.

## Idempotence and Recovery

Projection generation must be deterministic and safe to rerun. It writes generated artifacts only under `omnigraph/ict-knowledge/`. A failure before JSONL emission must leave the prior approved seed untouched.

Cluster validation and planning are read-only. Cluster apply is idempotent, but always read the plan immediately before applying. If apply fails, rerun apply; the cluster ledger and recovery sidecars reconcile partial progress.

The initial load uses `overwrite` because the graph is a complete derived snapshot. This is destructive to the target branch, so verify the explicit local graph path, keep Markdown as the recoverable source, and never run it against an unresolved environment variable or remote URI. If load fails, fix the generator or seed and rerun only after confirming the target.

Do not retry a remote write blindly after a timeout. Compare `commit list --branch main` before and after; an advanced head means the write landed even if the response was lost.

The Railway project is recoverable because it is currently empty. Bucket deletion, service deletion, secret rotation, and `load --mode overwrite` remain destructive and require exact-target confirmation at execution time. A failed cluster pre-deploy is retried by reading the cluster plan and rerunning apply; it must never fall back to `omnigraph init` against a non-empty bucket.

## Artifacts and Notes

Primary research sources used for this plan:

- the repository's `AGENTS.md`, `INDEX.md`, `TEMPLATE.md`, `SOURCES.md`, `TIMELINE.md`, `CONTRIBUTING.md`, and representative concept pages;
- Omnigraph CLI/server 0.8.1 and the local `omnigraph` skill;
- current `ModernRelay/omnigraph-cookbooks`, especially `industry-intel`, `pharma-intel`, `second-brain`, `vc-os`, and `dev-graph`;
- current `ModernRelay/omnigraph-ts` plus npm metadata for both packages;
- DeepWiki queries over `ModernRelay/omnigraph`, treated cautiously where its index conflicted with current source.
- current Railway cookbook deployment files at commit `7978b30199c8172b5fba612aef3c5b42f15f5e72`, compared against the actual v0.8.0 server CLI;
- current official Cloudflare Workers Cache API and POST-cache example, Access service-token docs, Argo Smart Routing overview, API Shield docs, and R2 S3 compatibility matrix.

Research established:

    concepts: 226
    criteria: 564
    directed related links: 1508
    source IDs cited by concept JSON: 37
    confidence: high=207, medium=14, community-attributed=4, demo-stage=1
    weak graph components: 1

## Interfaces and Dependencies

`omnigraph/ict-knowledge/schema.pg` must expose stable keys and use inline enums supported by Omnigraph 0.8.1. No source publication date, actor, URL, or claim locator may be required when the current repository does not provide it.

`omnigraph/ict-knowledge/tools/` must provide two commands:

    seed:review  # validate and generate human review material only
    seed         # generate seed.jsonl after review

The generator input is the repository root. Its output is deterministic `seed.md`, `seed.jsonl`, and a concise validation report under the cluster directory.

`omnigraph/ict-knowledge/queries/` must contain stored `.gq` queries with typed parameters. Repeated caller operations must be addressed by stable stored-query names and documented operator aliases.

`omnigraph/ict-knowledge/sdk/` must be an ESM TypeScript package requiring Node 22 or newer. It must use:

    @modernrelay/omnigraph: 0.8.0
    @modernrelay/omnigraph-mcp: 0.8.0

The SDK client is constructed with:

    new Omnigraph({
      baseUrl,
      graphId: "ict-knowledge",
      token
    })

The MCP server uses the npm binary or `createOmnigraphMcpServer` with the same base URL, graph ID, optional token, and default branch. Schema mutation remains outside the SDK/MCP surface and goes through `omnigraph cluster plan` followed by `omnigraph cluster apply`.

Revision note (2026-07-30): created the initial self-contained plan after repository, cookbook, DeepWiki, npm, and TypeScript SDK research.

Revision note (2026-07-31): recorded the retained TRACE framework batch and seed-readiness batch, both at 1000/1000; generated the review-only `seed.md`; and kept JSONL generation paused at the bootstrap review gate.

Revision note (2026-07-31): recorded the confirmed TRACE framework, inserted the required `autoresearch` setup gate, created the empty Railway project, corrected the deployment design to the pinned server's cluster-only contract, and added the evidence-bounded Cloudflare edge plan.

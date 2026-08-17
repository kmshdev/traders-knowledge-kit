# Bounded Context

## Problem Framing

### Anomaly

The canonical public application at `https://ict-knowledge-edge.gateway-worker-ai.workers.dev/` works, but both Railway-hosted roots named in the incident return `404`:

- `https://ict-knowledge-interface-production.up.railway.app/`
- `https://ict-knowledge-web-production.up.railway.app/`

The first result is currently intentional for an unauthenticated direct request: the interface BFF checks `x-edge-auth` before serving application routes, and the deployment runbook explicitly expects a direct interface root to return `404`. The second hostname is recorded as the legacy combined Railway domain retained as rollback evidence, not as part of the split production topology. The incident is therefore a public-link reachability and deployment-routing conflict: the requested outcome is that both supplied public links lead to the working public application, while unauthenticated clients must not gain direct access to the protected Railway application/origin surface.

### Decision Type

Production bug investigation and implementation decision spanning public URL routing, Railway service/domain configuration, and the Cloudflare-to-Railway origin boundary.

### Stakeholder Concerns

- Readers need stable, non-404 entry links to the ICT Knowledge Notebook and Visual Lab.
- Operators need a repair that preserves Cloudflare as the public edge/cache and origin shield.
- Security reviewers need assurance that browser clients still receive neither the edge shared secret nor the Omnigraph reader bearer, and that direct Railway traffic cannot bypass edge controls.
- Maintainers need the legacy hostname's status to be explicit so rollback evidence is not accidentally represented as a supported public application endpoint.
- Release operators need a reversible, verifiable production change that does not mutate graph schema, data, private storage, or secrets.

## Vocabulary

- **Canonical public app**: The Cloudflare Worker at `ict-knowledge-edge.gateway-worker-ai.workers.dev`, documented as the supported reader-facing entry point.
- **Cloudflare edge**: The `ict-knowledge-edge` Worker that allowlists public requests, caches only safe GET/HEAD surfaces, strips caller-controlled forwarding/auth headers, and injects the edge credential before it contacts Railway.
- **Interface BFF**: The storage-free Node service `ict-knowledge-interface` on Railway. It serves the Notebook and Visual Lab and injects the Omnigraph reader bearer only for the reviewed stored-query allowlist.
- **Direct Railway interface root**: `https://ict-knowledge-interface-production.up.railway.app/` requested without the edge credential. Under the current contract, it returns `404`; `/livez` remains a public process-liveness endpoint.
- **Legacy combined Railway domain**: `https://ict-knowledge-web-production.up.railway.app`, retained in the deployment inventory as a legacy/rollback domain rather than a dependency of the live split topology.
- **Origin authentication boundary**: The requirement that application requests reaching the Railway interface carry the secret `x-edge-auth` value injected by Cloudflare; the BFF compares it in constant time and rejects missing or invalid values with `404`.
- **Edge shared secret**: The `EDGE_SHARED_SECRET` held by the Railway interface and Cloudflare Worker secret binding, never exposed to a browser, committed configuration, logs, or a caller-supplied header forwarded through the Worker.
- **Omnigraph reader bearer**: The `OMNIGRAPH_READER_TOKEN` available to the interface and origin only; the BFF injects it upstream for allowed stored reads, while browsers and Cloudflare never receive it.
- **Private graph data plane**: The Railway-only path from the interface to the single Omnigraph origin and then to private RustFS storage. It is not an alternate public application path.
- **Public link repair**: A change that makes the two incident URLs resolve readers to the canonical application without changing the authorization semantics of application requests at the Railway BFF.

## Invariants

1. Cloudflare remains the only supported public application entry point and origin shield; a direct unauthenticated Railway application request must not become a route around it.
2. Every Railway interface application route, except the narrowly defined health behavior needed by Railway, must continue to require a valid `x-edge-auth` value when `EDGE_SHARED_SECRET` is configured; invalid or absent values must remain non-revealing (`404`).
3. `EDGE_SHARED_SECRET`, `OMNIGRAPH_READER_TOKEN`, S3/RustFS credentials, and embedding credentials must not be exposed to browsers, committed files, command arguments, or release evidence.
4. The Cloudflare Worker must continue to strip caller-supplied authorization, forwarding, and `x-edge-auth` headers before injecting its own secret; the public stored-query allowlist and no-cache rule for `/og` POSTs remain intact.
5. The interface remains storage-free, the Omnigraph origin and RustFS remain private, and no repair creates a public origin/RustFS domain or direct graph/storage access.
6. The production topology retains one Singapore replica each for interface, origin, and RustFS; this incident must not be solved by adding a second graph/storage origin or bypass path.
7. The repair must preserve the canonical Cloudflare application's successful root, Visual Lab, and public status behavior, and must not require an Omnigraph schema/data migration, seed load, or branch mutation.
8. Existing legacy-domain/rollback evidence must not be silently deleted or repurposed without an explicitly authorized domain/service change and a documented rollback stance.

## Scope

### In Scope

- Determine the owned production routing/configuration surfaces for the two reported Railway hostnames and their relationship to the canonical Cloudflare Worker URL.
- Repair the supplied public links so a reader can reach the canonical public application rather than receiving a root `404`.
- Make the intended relationship among the canonical Worker, the active Railway interface domain, and the legacy Railway domain explicit in source, tests, deployment verification, and operator documentation as appropriate.
- Validate the repaired public-link behavior and verify that a direct attempt to reach protected Railway application functionality still cannot bypass the Cloudflare-origin authentication boundary.
- Use read-only Railway/Cloudflare inspection before any authorized production mutation to resolve current domain ownership, service attachment, active revisions, and secret-presence status without disclosing values.

### Out of Scope

- Disabling `EDGE_SHARED_SECRET`, accepting a browser-provided edge secret, making the Railway application root unauthenticated, or forwarding caller-supplied authentication headers.
- Exposing the Omnigraph origin, RustFS, S3 protocol endpoint, graph writer/admin capabilities, or storage credentials publicly.
- Changing the stored-query allowlist, graph schema/data, seed, embedding provider, migration approval envelope, or the single-writer private storage architecture.
- Replacing the Cloudflare Worker, introducing an unrequested custom DNS hostname, or treating an old Railway host as a second independent public application without explicit architectural approval.
- Deleting the legacy service/domain or altering its rollback role unless later investigation proves that action is necessary and separately authorized.

## Context Sources

- `omnigraph/ict-knowledge/deploy/README.md` — defines Cloudflare as the supported public entry point; records the active interface hostname, the legacy combined hostname, the split topology, and strict secret/service ownership.
- `omnigraph/ict-knowledge/DEPLOY-RUNBOOK.md` — marks direct interface-root `404` as the expected secure condition, while the Cloudflare root and soft status must be `200`; also confines a normal edge/interface release to reversible, non-graph changes.
- `omnigraph/ict-knowledge/deploy/cloudflare/src/index.ts` and `wrangler.jsonc` — show the Worker proxying to the interface Railway URL, stripping caller-controlled sensitive headers, injecting `x-edge-auth`, and keeping `/og` POST requests out of cache.
- `omnigraph/ict-knowledge/interface/src/server.ts` and `src/config.ts` — show that `EDGE_SHARED_SECRET` causes application-route authorization before root handling, with `/livez` and `/healthz` handled separately and a timing-safe secret comparison.
- `omnigraph/ict-knowledge/interface/tests/server.test.ts` — verifies that the configured secret produces `404` for unauthenticated/wrong-secret application requests while Railway health endpoints remain available.
- `omnigraph/ict-knowledge/deploy/cloudflare/tests/edge.test.ts` — verifies that the Worker removes caller credentials and injects only the Worker-held origin credential.
- `omnigraph/ict-knowledge/README.md` and `interface/README.md` — establish the BFF's limited browser-facing stored-query contract and the separation of public edge, interface, private Omnigraph origin, and private RustFS storage.

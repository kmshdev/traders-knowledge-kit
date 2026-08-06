---
id: DRR-2026-08-06-dedicated-railway-link-redirector
decision_context: railway-public-root-navigation-repair
recommended: dedicated-railway-link-redirector
candidates:
  - dedicated-railway-link-redirector
created: 2026-08-06T19:30:01+05:30
status: pending_approval
---

# Decision Readiness Report: Repair Railway Public Roots Without Relaxing the Origin Boundary

## Context

The canonical public ICT Knowledge Notebook and Visual Lab are served by the Cloudflare Worker at `https://ict-knowledge-edge.gateway-worker-ai.workers.dev/`. Both reported Railway roots returned `404`: the active interface root intentionally rejected unauthenticated application traffic before route handling, while the legacy combined Railway domain was retained as rollback evidence rather than as a live public entry point.

The decision must make both exact Railway roots navigate readers to the canonical Worker while preserving Cloudflare as the sole public application entry point and origin shield. In particular, no browser may receive or supply `EDGE_SHARED_SECRET` or the Omnigraph reader bearer; invalid or absent credentials must continue to be non-revealing for protected Railway application routes; and the private Omnigraph/RustFS topology, Railway domain ownership, and legacy rollback evidence must remain intact unless separately authorized.

## Candidates Evaluated

| Rank | Hypothesis | R_eff | Weakest Link | Status |
|------|------------|-------|--------------|--------|
| 1 | `dedicated-railway-link-redirector` — Redirect the Railway Roots Through a Guarded Interface and Legacy-Service Revision | 1.00 | `ev-internal-test-dedicated-railway-link-redirector-2026-08-06` (1.00) | Recommended |

The audit-calculated `R_eff` is used above. The hypothesis's earlier validation metadata records `R: 0.95`, but the audit applies the specified fresh CL3 evidence calculation and yields `R_eff: 1.00`; it has no dependencies.

## Recommendation

**Recommended Hypothesis**: Redirect the Railway Roots Through a Guarded Interface and Legacy-Service Revision (`dedicated-railway-link-redirector`)

**R_eff Score**: 1.00 (audit confidence interval: [0.90, 1.00])

### Rationale

1. It repairs the supplied links with an intentionally narrow public-navigation capability: absent-auth, exact `GET /` and `HEAD /` requests redirect with `308` to the fixed canonical Worker URL, while valid Cloudflare-to-interface traffic preserves the BFF application path and invalid-present credentials remain `404`.
2. The legacy generated domain is repaired by a capability-poor redirect-only revision on its existing service, avoiding generated-domain reassignment and keeping the prior combined deployment available in Railway history as rollback evidence.
3. The sole audited CL3 target-context evidence includes focused local contracts and a bounded live HTTPS probe: both roots returned the canonical `308`, followed redirects returned Worker `200`, protected direct-interface probes and legacy non-root probes returned `404`, and liveness plus canonical status surfaces remained available.

### Why Alternatives Were Not Recommended

There are no other audited L2 candidates. The following earlier alternatives were considered but are not ranked L2 decision candidates:

- **Use Railway Domain-Level Root Redirects** (`railway-domain-native-root-redirect`, invalid): rejected because Railway's available domain controls do not provide a native HTTP redirect operation. Its desired security posture is compatible with the constraints, but the required platform capability is unavailable, so it cannot implement the repair.
- **Add an Allowlisted Root Navigation Redirect in the Interface BFF** (`allowlisted-bff-root-navigation-redirect`, L0, REFINE): it correctly identified authenticated-first, allowlisted root handling, but was not sufficient alone because promotion required implementation and deployment ownership evidence for both Railway hostnames. The recommended L2 hypothesis refines it by pairing the guarded interface behavior with the service-owned legacy redirector and then validating both domains.
- **Retire Railway Public Roots into an Independently Governed Alias Tier** (`retire-legacy-hosts-into-public-alias-tier`, L0, REFINE): not recommended for this incident because it changes domain/service lifecycle and the documented legacy rollback stance, requiring separate architectural and production-change authorization. It remains a possible future hardening direction, not an authorized repair.

## Consequences

### Positive

- Readers using either reported Railway root receive a canonical Worker navigation response instead of a `404`.
- Cloudflare remains the only supported public application entry point; protected Railway routes still require the Worker-injected edge credential.
- The legacy domain's repair is isolated to a redirect-only service revision with no application, proxy, credential, graph, or storage capability.
- Generated-domain ownership, the interface's normal origin URL, health behavior, and the private single-origin graph/storage topology remain unchanged.
- The prior legacy combined revision remains recoverable from Railway deployment history.

### Negative

- The active interface now has a deliberately narrow unauthenticated root-navigation exception, which must stay ordered after credential classification and constrained by method, exact path, empty query, and hostname checks.
- The legacy generated domain stays operational as a maintained redirect surface, rather than being retired outright.
- The audit rests on one fresh point-in-time evidence item; it demonstrates the observed deployment state but does not establish continuous availability.

### Trade-offs Accepted

- We accept maintaining two historical Railway root aliases and a small redirect-only legacy revision instead of immediately consolidating aliases into a new independent domain tier.
- We accept a narrowly scoped direct-Railway root redirect rather than preserving a universal direct-interface `404`, because it does not grant access to the protected application or its credentials.
- We defer a broader domain/service lifecycle migration and any change to the legacy rollback designation until separately authorized.

## Dissenting Evidence

- `audit-dedicated-railway-link-redirector-2026-08-06`: although the calculated `R_eff` is 1.00, the audit's [0.90, 1.00] interval and bias assessment state that a single fresh probe pass is not continuous assurance and lacks independently timed production evidence.
- `ev-internal-test-dedicated-railway-link-redirector-2026-08-06`: live probes corroborate only the deployment state observed on 2026-08-06; they do not prove future Railway or Cloudflare availability.
- `retire-legacy-hosts-into-public-alias-tier`: the future alias-tier proposal offers a more structurally separated navigation boundary, but its authorization and lifecycle cost exceeds this incident's permitted scope.

## Validity

This decision should be revisited if:

- the canonical Cloudflare Worker URL, Railway hostname-to-service ownership, or Cloudflare-to-interface origin configuration changes;
- `EDGE_SHARED_SECRET` enforcement, edge header stripping/injection, or the scope of public Railway health behavior changes;
- the legacy service/domain is retired, reassigned, or can no longer retain the documented rollback revision;
- independently timed production probes reveal redirect, protected-route, or canonical Worker behavior that differs from the validated contract.

**Review Date**: 2027-02-06

## Next Steps

1. Present this report for human approval; do not implement or mutate production configuration before approval.
2. After approval, perform read-only Railway and Cloudflare inspection to reconfirm hostname ownership, active revisions, canonical destination, and secret presence without exposing values.
3. Apply the guarded interface exact-root behavior and the redirect-only legacy-service revision through the normal reversible release process, retaining the legacy rollback revision.
4. Validate both `GET /` and `HEAD /` redirects, followed canonical Worker responses, legacy non-root `404`, direct interface negative paths, invalid-present edge authentication, valid edge-authenticated interface traffic, liveness endpoints, and canonical public status behavior; add an independently timed probe pass for stronger temporal confidence.

## References

- Context: `.fpf/context.md`
- L2 hypothesis: `.fpf/knowledge/L2/dedicated-railway-link-redirector.md`
- Evidence: `.fpf/evidence/ev-internal-test-dedicated-railway-link-redirector-2026-08-06.md`
- Audit: `.fpf/evidence/audit-dedicated-railway-link-redirector-2026-08-06.md`
- Refined alternative: `.fpf/knowledge/L0/allowlisted-bff-root-navigation-redirect.md`
- Refined alternative: `.fpf/knowledge/L0/retire-legacy-hosts-into-public-alias-tier.md`
- Invalid alternative: `.fpf/knowledge/invalid/railway-domain-native-root-redirect.md`

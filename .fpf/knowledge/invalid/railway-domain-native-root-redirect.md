---
id: railway-domain-native-root-redirect
title: Use Railway Domain-Level Root Redirects
kind: system
scope: "Both reported Railway public roots only; redirect GET and HEAD navigation to the canonical Cloudflare Worker while keeping Railway interface application routes origin-authenticated. Requires read-only confirmation that Railway controls and can redirect each hostname without attaching it to a public application surface."
decision_context: railway-public-root-navigation-repair
depends_on: []
created: 2026-08-06T19:11:28+05:30
layer: invalid
verified_at: 2026-08-06T19:13:38+05:30
verification:
  verdict: FAIL
  failed_check: type-compatibility
  reason: "Railway's available domain controls do not include a native HTTP redirect operation, so the proposed domain-level redirect cannot be configured."
---

# Use Railway Domain-Level Root Redirects

## Method (The Recipe)

1. Inspect Railway's current domain ownership, service attachment, and supported redirect capability for `ict-knowledge-interface-production.up.railway.app` and `ict-knowledge-web-production.up.railway.app`; do not change either service or domain during this inspection.
2. If Railway provides a domain-level redirect that can be constrained to the root navigation request, configure each supplied hostname to issue an HTTPS `308` redirect to `https://ict-knowledge-edge.gateway-worker-ai.workers.dev/`.
3. Ensure the redirect mechanism runs before any Railway application handler only for `GET /` and `HEAD /`; it must not proxy a reader into the BFF or introduce a general path catch-all.
4. Re-run the deployment checks: each reported root follows to the canonical Worker and returns the known public application response, while direct Railway application paths without `x-edge-auth` still return `404` and `/livez` retains its defined health behavior.
5. Record the two hostname roles, the redirect configuration, rollback action, and negative-origin tests in deployment documentation and release evidence without recording secret values.

## Expected Outcome

- Both incident URLs become durable navigation aliases for the canonical public Worker rather than root `404` pages.
- No browser request reaches the protected Railway BFF application routes as an authenticated request.
- Direct unauthenticated Railway application paths remain non-revealing (`404`), preserving Cloudflare as the origin shield.
- The repair is configuration-led and can be rolled back by removing the redirect configuration after the original routing state is captured.

## Rationale

- **Anomaly**: Readers follow two Railway URLs and receive root `404`, although the canonical Cloudflare application is healthy.
- **Approach**: A platform-level redirect is the smallest possible navigation repair because it does not change BFF authorization logic or turn Railway into a public application endpoint.
- **Assumptions**: Railway owns both hostnames and supports a root-scoped redirect that does not implicitly proxy non-root paths or require exposing the protected service.
- **Risk Level**: Conservative.

## Verification

**Verdict**: FAIL
**Verified**: 2026-08-06T19:13:38+05:30

### Checks Performed

| Check | Result | Notes |
|-------|--------|-------|
| Internal Consistency | FAIL | The method requires a Railway domain-level redirect operation that the available tooling does not expose. |
| Constraint Compliance | PASS | If such a redirect existed, the described root-only redirect would preserve the Cloudflare origin-authentication boundary and avoid exposing secrets or private origins. |
| Type Compatibility | FAIL | Railway's available domain controls support listing domains, target-port updates, and generated-domain renames, but not configuring HTTP redirects. |
| First-Principles Soundness | FAIL | A root navigation cannot produce the specified HTTPS 308 response without a platform or application routing mechanism that implements the redirect. |

### Verification Notes

The hypothesis depends on a native Railway capability that is not available, so its method cannot lead to the expected public-link repair. Its intended security posture is compatible with the bounded-context invariants, but that does not make the unavailable redirect operation implementable; a different, separately hypothesized routing mechanism is required.

---
id: dedicated-railway-link-redirector
title: Redirect the Railway Roots Through a Guarded Interface and Legacy-Service Revision
kind: system
scope: "The active interface BFF's unauthenticated exact-root navigation behavior and a minimal redirect-only revision of the existing legacy web Railway service. The interface's valid edge-auth application contract, Omnigraph origin, RustFS, generated-domain ownership, and all non-root/protected route behavior remain unchanged; no domain reassignment is required."
decision_context: railway-public-root-navigation-repair
depends_on: []
created: 2026-08-06T19:11:28+05:30
layer: L2
verified_at: 2026-08-06T19:17:33+05:30
verification:
  verdict: PASS
  checks_passed:
    - internal-consistency
    - constraint-compliance
    - type-compatibility
    - first-principles
  notes: "The authenticated-first exact-root redirect preserves the BFF authorization boundary, while the legacy service redirect revision repairs its own generated domain without domain reassignment."
validated_at: 2026-08-06T19:26:03+05:30
validation:
  verdict: PASS
  evidence_count: 1
  R_eff: 0.95
  weakest_link: "One bounded live HTTPS probe pass captures production behavior at validation time; the result is not a substitute for continuous availability monitoring."
evidence:
  - id: ev-internal-test-dedicated-railway-link-redirector-2026-08-06
    source: internal-test
    CL: 3
    R: 0.95
---

# Redirect the Railway Roots Through a Guarded Interface and Legacy-Service Revision

## Method (The Recipe)

1. Configure the active interface service with the canonical Cloudflare Worker URL as an explicit redirect target, validated as the known public HTTPS URL rather than derived from caller-controlled request headers.
2. On the interface, check `x-edge-auth` before any root navigation behavior. A valid configured secret retains the existing BFF application handling; an invalid-but-present secret returns the existing non-revealing `404`; and every protected or non-root application route with an absent secret remains `404`.
3. Only when `x-edge-auth` is absent, make the exact `GET /` and `HEAD /` interface requests return a `308` to the configured canonical Cloudflare URL. Do not redirect query variants, non-root paths, or requests carrying an invalid authentication attempt.
4. Deploy a minimal redirect-only revision to the existing legacy web Railway service that already owns the legacy generated domain. Its only successful behavior is exact `GET /` and `HEAD /` returning a `308` to the canonical Cloudflare URL; every other request returns `404`, with no proxying, authentication material, storage access, or application dependencies.
5. Preserve the prior legacy combined deployment in Railway deployment history as the documented rollback revision. Do not reassign either Railway-generated domain, change the interface's Cloudflare origin URL, or alter its `EDGE_SHARED_SECRET`, health behavior, BFF routes, Omnigraph origin, or RustFS.
6. Verify both root redirects, legacy-service non-root `404` behavior, direct interface missing-auth behavior outside exact root, invalid-present-auth rejection, valid edge-auth interface functionality, canonical Worker functionality, and rollback to the retained legacy deployment revision.

## Expected Outcome

- An unauthenticated reader requesting exact `GET /` or `HEAD /` on either reported Railway hostname receives a `308` to the canonical Cloudflare Worker.
- The interface still serves application requests only after valid Worker-injected edge authentication; invalid-present authentication and all non-root/protected unauthenticated requests remain non-revealing `404`s.
- The legacy generated domain is repaired by a new redirect-only revision on its existing Railway service, so no generated-domain reassignment is needed and the old combined deployment remains recoverable from Railway history.
- Neither redirect behavior contains an Omnigraph bearer, edge secret, browser application handler, proxy, storage connectivity, or alternate public origin.

## Rationale

- **Anomaly**: Both incident hostnames return root `404`, but their live roles differ: the interface domain is deliberately protected by edge authentication, while the legacy web service owns its generated domain and is retained as rollback evidence.
- **Approach**: Add the narrow unauthenticated exact-root redirect after the interface's authentication decision, and replace only the active legacy web revision with a capability-poor root redirector. This repairs both navigation links without making the BFF generally public or reassigning generated domains.
- **Assumptions**: The canonical Cloudflare URL is configured and stable; Railway preserves prior deployments for rollback when a new legacy-service revision is deployed; and operators explicitly document and authorize the rollback of the legacy web service to its previous combined deployment.
- **Risk Level**: Moderate.

## Verification

**Verdict**: PASS
**Verified**: 2026-08-06T19:17:33+05:30

### Checks Performed

| Check | Result | Notes |
|-------|--------|-------|
| Internal Consistency | PASS | The interface authenticates first, then redirects only absent-auth exact-root navigation; valid edge traffic retains BFF handling. |
| Constraint Compliance | PASS | The repair redirects to the canonical edge without exposing a Railway application route, changing domains, secrets, storage, origin topology, or rollback evidence. |
| Type Compatibility | PASS | Exact GET/HEAD root requests produce a standard HTTPS 308 location response; edge-authenticated application requests remain on the existing BFF contract. |
| First-Principles Soundness | PASS | A capability-poor redirector can repair a public navigation URL while the canonical edge remains the sole application entry point and origin shield. |

### Verification Notes

The active interface domain and the legacy web domain each remain attached to their own Railway service, so the two redirect paths are independently addressable without generated-domain reassignment. With Cloudflare holding a valid shared secret and routing to the active interface, the redirect terminates at the existing authenticated edge path; Railway's lack of a native redirect control makes the minimal legacy-service revision the coherent service-owned implementation. The explicitly retained prior legacy revision satisfies the documented rollback stance.

## Validation

**Verdict**: PASS
**Validated**: 2026-08-06T19:26:03+05:30
**Evidence**: `ev-internal-test-dedicated-railway-link-redirector-2026-08-06`

### Summary

Focused local contracts and one bounded production probe pass corroborate the deployed exact-root `308` redirects for both Railway hosts, their successful canonical Worker destinations, the preserved direct-interface `404` boundary, the legacy non-root `404`, and the public liveness and Worker status surfaces. The evidence is CL3 direct target-context evidence with an effective reliability score of 0.95.

## Audit

**R_eff**: 1.00
**Confidence Interval**: [0.90, 1.00]
**Audited**: 2026-08-06T19:28:12+05:30
**Report**: audit-dedicated-railway-link-redirector-2026-08-06
**Weakest Link**: ev-internal-test-dedicated-railway-link-redirector-2026-08-06 (1.00)

### Summary

The FPF trust calculus yields 1.00 because the sole associated evidence is fresh CL3 target-context evidence, and WLNK selects that minimum. This does not turn the bounded production probe into continuous assurance: the one-item confidence interval is [0.90, 1.00], so independently timed production evidence would improve diversity and temporal confidence.

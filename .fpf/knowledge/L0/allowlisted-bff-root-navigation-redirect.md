---
id: allowlisted-bff-root-navigation-redirect
title: Add an Allowlisted Root Navigation Redirect in the Interface BFF
kind: system
scope: "The active interface BFF and the two reported Railway hostnames only. An unauthenticated redirect is permitted solely for GET/HEAD at the exact root with an allowlisted Host; all other application routes retain EDGE_SHARED_SECRET enforcement and non-revealing 404 behavior."
decision_context: railway-public-root-navigation-repair
depends_on: []
created: 2026-08-06T19:11:28+05:30
layer: L0
verified_at: 2026-08-06T19:15:37+05:30
verification:
  verdict: REFINE
  notes: "Classify edge authorization before the root-navigation exception: valid edge traffic continues to the application, only a missing credential can redirect from an allowlisted root, and an invalid-present credential remains a 404. Promotion requires implementation and deployment ownership evidence for both Railway hostnames."
---

# Add an Allowlisted Root Navigation Redirect in the Interface BFF

## Method (The Recipe)

1. Establish the exact hostnames currently served by the deployed interface and legacy Railway revisions, plus the canonical Worker URL, through read-only deployment inspection.
2. After the unchanged `/livez` and `/healthz` handling, classify `x-edge-auth` before deciding on navigation: a valid value, compared in constant time, continues into the existing application routing; a missing header is the only unauthenticated state eligible for the redirect; and any present but invalid, duplicated, or malformed credential returns the existing non-revealing `404`.
3. Only for the missing-credential state, allow `GET` or `HEAD`, `pathname === "/"`, no query string, and a normalized hostname that exactly matches the maintained Railway alias allowlist to return a `308` Location pointing to the canonical Worker root. All other requests remain `404` until they supply a valid edge credential.
4. Preserve the existing timing-safe validation and every protected application route. Do not add a wildcard redirect, proxy, credential exception, or forwarding of caller-controlled headers.
5. Add unit and edge-facing integration tests covering each allowlisted root redirect; non-allowlisted Host; non-root path; query and header attempts; valid edge-origin root and application traffic; missing-credential direct Railway traffic; and invalid-present `x-edge-auth` traffic.
6. Deploy through the normal reversible interface release path only after read-only inspection establishes that each listed hostname reaches the controlled release surface. Retain the legacy hostname's rollback designation in inventory and release notes.

## Expected Outcome

- A browser visiting either explicit Railway root receives a simple navigation redirect to the Cloudflare Worker.
- A valid Worker-injected `x-edge-auth` request to the active interface root continues to receive the application response rather than a redirect.
- A missing credential is the only state eligible for the root redirect; a present but invalid credential remains a `404` even at an allowlisted root.
- The redirect cannot be used to access `/api`, stored-query, Visual Lab, or any other protected Railway application path without the edge credential.
- Existing Worker-to-BFF credential injection and private Omnigraph/RustFS boundaries remain unchanged.
- Tests make the intended public-link exception auditable and prevent it expanding into an accidental Railway public surface.

## Rationale

- **Anomaly**: The secure BFF deliberately returns `404` before root handling, which also prevents an otherwise harmless public navigation redirect.
- **Approach**: Authorization classification precedes a host, method, path, and query allowlist. This makes the redirect an explicit missing-credential navigation exception without intercepting valid Worker-originated traffic or relaxing origin authentication.
- **Assumptions**: Both names route to code that can receive a controlled release, and the Host header is normalized/validated before matching so alternate host spellings cannot enter the exception. That deployment ownership must be established before promotion.
- **Risk Level**: Moderate.

## Verification

**Verdict**: REFINE
**Verified**: 2026-08-06T19:15:37+05:30

### Checks Performed

| Check | Result | Notes |
|-------|--------|-------|
| Internal Consistency | PASS | Classifying a valid, missing, or invalid-present `x-edge-auth` value before the exception prevents the valid Worker root request from being redirected. |
| Constraint Compliance | PASS | Valid edge traffic remains on the application path, while only a missing credential at an exact allowlisted root can navigate to the canonical Worker; protected paths and invalid credentials remain `404`. |
| Type Compatibility | PASS | The existing Node request method, parsed URL, Host header, and timing-safe secret comparison can express the three authorization states and the narrowly scoped redirect predicate. |
| First-Principles Soundness | PASS | The Worker injects a valid secret after stripping caller headers, so authorization state provides the provenance distinction that a host/path-only rule lacked. |

### Verification Notes

The active Worker proxies its canonical root request to `https://ict-knowledge-interface-production.up.railway.app/`, strips caller-controlled credentials, and injects a valid `x-edge-auth` value. The refined method computes that valid state first and continues it into the existing application routing, so the prior redirect loop is removed; only an absent credential can take the root-navigation exception, while a present but invalid value remains non-revealing. Keep this hypothesis at L0 until the exact ordering and adversarial tests are implemented and read-only deployment inspection proves that both listed Railway hostnames reach a controlled release surface.

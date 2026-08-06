---
id: retire-legacy-hosts-into-public-alias-tier
title: Retire Railway Public Roots into an Independently Governed Alias Tier
kind: system
scope: "A future architectural migration of all historical Railway public roots into a dedicated, policy-governed alias tier that redirects only to the canonical Cloudflare Worker. It requires separate authorization because it changes domain/service lifecycle and the documented legacy rollback stance."
decision_context: railway-public-root-navigation-repair
depends_on: []
created: 2026-08-06T19:11:28+05:30
layer: L0
verified_at: 2026-08-06T19:14:29+05:30
verification:
  verdict: REFINE
  blocked_by: explicit-authorization
  reason: "The proposed alias-tier migration changes domain and service lifecycle plus the legacy rollback stance, which the bounded context reserves for separately authorized architectural work."
---

# Retire Railway Public Roots into an Independently Governed Alias Tier

## Method (The Recipe)

1. Inventory every publicly discoverable historical Railway hostname, its owner, traffic, rollback dependency, and whether it can be retired or must remain a supported reader link.
2. Define an alias-tier contract: aliases may perform only fixed root navigation redirects to the canonical Worker; no alias can proxy paths, inject credentials, host application assets, or point to private services.
3. Provision the tier with source-controlled redirect policies, immutable destination allowlists, monitoring for unexpected path traffic, expiration/review dates, and an emergency disable/rollback procedure.
4. Migrate the two incident hostnames through an explicitly authorized domain/service lifecycle change, preserving prior deployment metadata as rollback evidence rather than pretending it remains a live public app.
5. Add periodic verification that aliases still redirect only to the Worker, the Worker remains the sole supported public app entry point, and direct Railway application/origin/storage routes remain inaccessible without the edge boundary.

## Expected Outcome

- Historical public URLs have one governed, observable responsibility: reader navigation to the canonical Cloudflare application.
- Public-link maintenance is separated permanently from Railway application and private-data-plane operations.
- Legacy rollback evidence is cataloged with retention and restoration rules rather than silently becoming production routing.
- Future hostname incidents can be handled by alias policy without weakening application authentication.

## Rationale

- **Anomaly**: The incident reveals that historical platform hostnames serve two conflicting purposes: rollback provenance and reader-facing links.
- **Approach**: A distinct alias tier challenges the assumption that application deployments should also own historical public navigation, making the least-privilege boundary structural.
- **Assumptions**: Stakeholders will authorize a broader domain-lifecycle change, accept the operational cost of an additional governed tier, and decide how legacy rollback evidence is retained outside active routing.
- **Risk Level**: Radical.

## Verification

**Verdict**: REFINE
**Verified**: 2026-08-06T19:14:29+05:30

### Checks Performed

| Check | Result | Notes |
|-------|--------|-------|
| Internal Consistency | PASS | A fixed, Worker-only redirect contract can deliver reader navigation without making aliases application proxies. |
| Constraint Compliance | PASS | The stated credential, proxying, and private-origin prohibitions preserve the origin-authentication boundary if the migration is separately authorized. |
| Type Compatibility | N/A | This is a future domain/service lifecycle proposal, not a change against an implemented code or schema type contract. |
| First-Principles Soundness | PASS | Separating navigation aliases from the protected BFF reduces the chance that a historical link becomes a public origin bypass. |

### Verification Notes

The proposal is internally coherent and can preserve the bounded-context security invariants, but it is not an authorized remedy for the current public-link incident. It would alter historical Railway domain/service lifecycle and the documented rollback stance, so it remains at L0 pending explicit architectural and production-change authority plus confirmation of the owned alias mechanism.

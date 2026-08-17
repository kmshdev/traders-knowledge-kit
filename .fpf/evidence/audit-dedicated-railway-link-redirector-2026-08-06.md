---
id: audit-dedicated-railway-link-redirector-2026-08-06
hypothesis_id: dedicated-railway-link-redirector
r_eff: 1.00
confidence_interval:
  lower: 0.90
  upper: 1.00
weakest_link: ev-internal-test-dedicated-railway-link-redirector-2026-08-06
created: 2026-08-06T19:28:12+05:30
---

# Audit Report: Redirect the Railway Roots Through a Guarded Interface and Legacy-Service Revision

## R_eff Calculation

**Final R_eff: 1.00**
**Confidence Interval: [0.90, 1.00]**

### Evidence Analysis

| Evidence ID | Type | CL | Base | Age | Decay | Final Score |
|-------------|------|----|------|-----|-------|-------------|
| ev-internal-test-dedicated-railway-link-redirector-2026-08-06 | internal-test | CL3 | 1.00 | 0d | 0% | 1.00 |

The evidence was created on 2026-08-06, the audit date, so it is fresh (<30 days) and receives the 1.00 freshness multiplier. The task calculus derives the score from CL and freshness only; the evidence record's separately stated `R: 0.95` is not an additional calculation input.

### Weakest Link Analysis

- **Weakest Evidence**: ev-internal-test-dedicated-railway-link-redirector-2026-08-06
- **Score**: 1.00
- **Reason**: It is the only associated evidence item, therefore the WLNK minimum is its fresh CL3 score of 1.00.
- **Mitigation**: Add independently timed production probes or a separate target-context evidence item after a later deployment or operational interval to increase evidence diversity and reduce the single-observation limitation.

### Dependency Tree

```
[dedicated-railway-link-redirector R:1.00]
  └── No dependencies
```

### Bias Assessment

- [x] Pet Idea bias: No unsupported preference is evidenced; the hypothesis is bounded by explicit security and routing constraints and is corroborated by local contracts plus live probes.
- [/] NIH bias: The audit evidence does not independently compare external redirect or hosting alternatives. This is limited by the stated scope, which preserves the existing Railway and Cloudflare ownership model rather than selecting a platform preference.
- [/] Confirmation bias: The evidence includes negative-path probes and rejected redirect cases, which provides counterevidence coverage; however, it is one bounded probe pass and does not include a later independent failure or availability observation.

### Risk Summary

The trust calculation is 1.00 because the only evidence is fresh, direct CL3 target-context evidence, and WLNK therefore selects 1.00. Its confidence lower bound remains 0.90 because there is only one evidence item, and the evidence is a point-in-time deployment and probe observation rather than continuous operational assurance. Retain the focused negative-path coverage and add independently timed production evidence if stronger temporal confidence is needed.

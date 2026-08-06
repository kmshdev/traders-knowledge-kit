---
id: ev-internal-test-dedicated-railway-link-redirector-2026-08-06
hypothesis_id: dedicated-railway-link-redirector
source: internal-test
CL: 3
R: 0.95
created: 2026-08-06T19:26:03+05:30
expires: 2027-02-06T19:26:03+05:30
---

# Evidence: Production Railway Root Redirects Preserve the Edge Boundary

## Methodology

1. Inspected the current interface and redirect-only service implementations, plus their focused contract tests, to verify exact-root and edge-auth gating behavior.
2. Ran the focused local interface tests from `omnigraph/ict-knowledge/interface` and the legacy redirector tests from `omnigraph/ict-knowledge`.
3. Performed one bounded, unauthenticated HTTPS probe pass at 2026-08-06 13:55 UTC against both Railway domains and the canonical Worker. Redirects were inspected without following and then followed; no credential was transmitted.

## Results

- `https://ict-knowledge-interface-production.up.railway.app/` returned `308` with `Location: https://ict-knowledge-edge.gateway-worker-ai.workers.dev/`; following it returned `200` from the canonical Worker.
- `https://ict-knowledge-web-production.up.railway.app/` returned the same `308` and canonical location; following it returned `200` from the canonical Worker.
- The direct interface negative probes returned `404`: `/?probe=1`, `/visual-lab`, and `/api/status?soft=1`. The legacy `/visual-lab` probe also returned `404`.
- Both Railway `/livez` probes returned `200`. The canonical Worker root and `/api/status?soft=1` both returned `200`.
- Local contracts passed: the focused guarded-interface test, redirect configuration safety test, and two legacy redirector tests. The implementation checks authorization before the root exception and refuses a redirect when an edge-auth header is present, the request is not GET/HEAD, the path is not exact `/`, the query is nonempty, or the host is not allowlisted.
- The task supplied terminal-success deployment identifiers: interface `5de312a0-c910-41bc-a00f-863b34c8ffc7` and legacy redirector `9e0aa264-e9a8-4177-8571-d3b95c43bc4b`. The HTTPS results above are direct post-deployment behavior evidence; no Railway mutation or additional deployment monitoring was performed.

## Interpretation

The live behavior corroborates the hypothesis in the target production context: both historical Railway links now delegate exact-root navigation to the single canonical public Worker, and direct Railway requests still do not expose the interface application or API. The independently deployed legacy service is capability-poor in the source and remains constrained in production to its liveness and root-navigation roles.

## Source References

- Current interface guard and root redirect: `omnigraph/ict-knowledge/interface/src/server.ts:165-200`, `omnigraph/ict-knowledge/interface/src/server.ts:754-805`
- Redirect configuration validation: `omnigraph/ict-knowledge/interface/src/config.ts:45-112`
- Legacy redirect-only server: `omnigraph/ict-knowledge/deploy/railway/redirect/server.mjs:4-81`
- Focused interface contract: `omnigraph/ict-knowledge/interface/tests/server.test.ts:334-400`
- Focused legacy redirector contract: `omnigraph/ict-knowledge/deploy/railway/redirect/server.test.mjs:7-41`
- Local commands: `rtk npm --prefix omnigraph/ict-knowledge/interface run typecheck`; `rtk npm --prefix omnigraph/ict-knowledge/interface test`; `rtk npm --prefix omnigraph/ict-knowledge/interface run build`; `node --test omnigraph/ict-knowledge/deploy/railway/redirect/server.test.mjs`
- Live probes: `curl --silent --show-error --max-time 20 --connect-timeout 10 --dump-header - --output /dev/null` against the URLs listed above, with and without `--location`.

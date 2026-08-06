# ICT Knowledge — production deployment runbook

## Metadata

- **Status:** Draft — generated from the deployed split topology and verified
  release commands on 2026-08-06.
- **Owner:** ICT Knowledge maintainers.
- **Operator:** An authorized Railway and Cloudflare operator.
- **Last verified:** 2026-08-06.
- **Environment:** Railway production and Cloudflare Workers production.
- **Expected duration:** 10–20 minutes for an edge/interface release; longer
  only when the approved origin migration gate is used.
- **Change/incident ID:** Record the Git commit and Railway/Worker deployment
  identifiers for the release.

## Objective

Publish a reviewed ICT Knowledge release without exposing graph or storage
credentials and without bypassing Omnigraph's plan-and-approval safeguards.
The quick path deploys the Cloudflare edge and Railway interface; it never
changes graph schema or data.

## Scope

**Included**

- Cloudflare Worker `ict-knowledge-edge`.
- Railway interface service `ict-knowledge-interface`.
- The redirect-only revision of the legacy Railway web service.
- A routine Railway origin release only when its remote Omnigraph plan is empty.
- A separately approved Omnigraph origin migration when schema, stored-query,
  provider, seed, or projection changes are required.

**Excluded**

- Creating Railway services, domains, volumes, or public RustFS access.
- RustFS bucket bootstrap, credential rotation, direct S3 operations, and any
  manual Omnigraph schema or data write.
- Deleting graph branches unless the approved migration verifier proves that a
  maintenance branch is already merged.

**Must remain unchanged**

- One Singapore replica each for `ict-knowledge-rustfs`,
  `ict-knowledge-origin`, and `ict-knowledge-interface`.
- RustFS and Omnigraph remain private; the Cloudflare Worker is the only public
  application entry point.
- Browser clients receive neither an Omnigraph token nor an edge shared secret.
- Routine releases do not call `omnigraph cluster apply`, load a seed, or
  delete a branch.

## Preconditions

- [ ] The operator has authorized Cloudflare Worker and Railway production
  releases for this change.
- [ ] `railway whoami --json` and `npx wrangler whoami` identify the intended
  accounts without printing any credential value.
- [ ] The release source is committed and pushed; use a clean worktree or an
  isolated release worktree. Stop rather than uploading unrelated local edits.
- [ ] The latest Railway service list shows one healthy replica for each split
  topology service and the RustFS volume is `READY`.
- [ ] For an origin migration, a human approver is available to review the
  exact plan, seed, and `main` head immediately before the apply step.

## Risk and stop conditions

- **Risk:** A public edge release can make the Notebook unavailable or permit
  stale/incorrect cache behavior. Contain it by rolling the Worker back to a
  previously verified Worker version.
- **Risk:** An interface release can break the BFF-to-origin gate. Contain it
  by redeploying a known-good committed interface revision.
- **Risk:** An origin migration can alter schema, stored queries, projection,
  or graph state. The approved migration verifier refuses a changed plan, seed,
  or `main` head; do not work around that refusal.
- **Stop immediately if:** a command targets a different project, environment,
  service, Worker, region, or URL; a secret appears in terminal output; any
  service has zero running replicas; either Railway root fails to redirect to
  the canonical Worker; a direct protected Railway path returns anything other
  than 404; the public root/status check fails; the cluster plan is not empty
  on a routine origin release; or migration evidence is contradictory.

## Evidence plan

- Record: Git commit, UTC timestamps, Worker version, Railway deployment IDs,
  terminal status summaries, release command outcome, and public HTTP status
  codes/body sizes.
- Store in: the deployment record or approved release channel, then summarize
  in the change record.
- Never record: secret values, bearer tokens, Railway variable values, S3
  credentials, full graph exports, or user-supplied query bodies.

## Procedure

### Phase 1 — resolve the production target (`read-only`)

1. **Action:** Set stable, non-secret release identifiers and inspect the
   current target from the repository root.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit
   export RTK_RAILWAY_PROJECT_ID=978349c8-217b-4d0c-915d-568e509609aa
   export RTK_RAILWAY_ENVIRONMENT_ID=ac8f236d-b1ab-4ae1-bdab-e8416411dead
   export RTK_INTERFACE_SERVICE_ID=576a454f-04ff-421a-a509-9ace768ad003
   export RTK_LEGACY_WEB_SERVICE_ID=3b5e78ae-039f-45ab-a071-a9b265c85064
   export RTK_ORIGIN_SERVICE_ID=0200455e-c0b2-4dc3-b1d5-11f8433ec9cf
   export RTK_RUSTFS_SERVICE_ID=20193c91-4ec1-4bf9-a664-a4753b40091e

   rtk git fetch origin
   rtk git status --short
   rtk railway whoami --json
   rtk railway service list --project "$RTK_RAILWAY_PROJECT_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" --json
   rtk npx --prefix omnigraph/ict-knowledge/deploy/cloudflare wrangler whoami
   ```

   - **Expected result:** The branch is pushed, release scope is clean, the
     Railway project/environment/service IDs match this runbook, and all three
     split-topology services are healthy with one running replica.
   - **Verify:** Confirm the interface service is public, while origin and
     RustFS have no public URL; confirm the RustFS volume is `READY`.
   - **If verification fails:** Stop. Do not relink the local checkout or
     create resources from this runbook.
   - **Approval required:** None beyond the release authorization.

### Phase 2 — validate the release artifact (`read-only`)

1. **Action:** Run the local gates from the same committed checkout.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit
   rtk npm --prefix omnigraph/ict-knowledge test
   rtk npm --prefix omnigraph/ict-knowledge/interface run typecheck
   rtk npm --prefix omnigraph/ict-knowledge/interface test
   rtk npm --prefix omnigraph/ict-knowledge/interface run build
   rtk node --test \
     omnigraph/ict-knowledge/deploy/railway/redirect/server.test.mjs
   rtk npm --prefix omnigraph/ict-knowledge/deploy/cloudflare run typecheck
   rtk npm --prefix omnigraph/ict-knowledge/deploy/cloudflare test
   (cd omnigraph/ict-knowledge/deploy/cloudflare && rtk npm run deploy:dry)
   rtk omnigraph lint --schema omnigraph/ict-knowledge/schema.pg \
     --query omnigraph/ict-knowledge/queries/concepts.gq
   rtk omnigraph policy validate --cluster omnigraph/ict-knowledge \
     --graph ict-knowledge
   rtk omnigraph policy test --cluster omnigraph/ict-knowledge \
     --graph ict-knowledge --tests omnigraph/ict-knowledge/policy.tests.yaml
   rtk omnigraph cluster validate --config omnigraph/ict-knowledge
   rtk omnigraph cluster plan --config omnigraph/ict-knowledge --json
   ```

   - **Expected result:** All tests, lints, policy checks, Worker dry upload,
     and cluster validation pass. Inspect the plan instead of treating a zero
     exit code as permission to apply it.
   - **Verify:** Save only the sanitized plan summary. A routine origin release
     requires zero changes; any change routes to Phase 5.
   - **If verification fails:** Stop and repair the release artifact. Never
     deploy a local workaround that is absent from the committed source.
   - **Approval required:** None for validation; approval is required before
     Phase 5 performs a migration.

### Phase 3 — quick public release: edge, interface, and aliases (`reversible`)

1. **Action:** Deploy the versioned Cloudflare Worker while retaining existing
   dashboard-set variables such as the edge secret.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit/omnigraph/ict-knowledge/deploy/cloudflare
   rtk npx wrangler deploy --keep-vars
   ```

   - **Expected result:** Wrangler prints `Deployed ict-knowledge-edge triggers`
     and a new Worker version ID.
   - **Verify:** Record the Worker version ID, then continue to step 2.
   - **If verification fails:** Stop. Do not replace or re-enter secret values.
   - **Approval required:** Gate 2 production release authorization.

2. **Action:** Deploy only the storage-free BFF from its self-contained
   directory and wait for Railway's terminal result.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit
   rtk railway up omnigraph/ict-knowledge/interface --path-as-root \
     --project "$RTK_RAILWAY_PROJECT_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" \
     --service "$RTK_INTERFACE_SERVICE_ID" --ci \
     -m "release ICT Knowledge interface"
   ```

   - **Expected result:** The command exits 0 and the newest interface
     deployment reports `SUCCESS`.
   - **Verify:** If the command is interrupted, resolve the exact status before
     proceeding:

     ```sh
     rtk railway deployment list --project "$RTK_RAILWAY_PROJECT_ID" \
       --environment "$RTK_RAILWAY_ENVIRONMENT_ID" \
       --service "$RTK_INTERFACE_SERVICE_ID" --limit 1 --json
     ```

   - **If verification fails:** Retrieve bounded build/runtime logs for this
     service only, then rollback using the known-good source procedure below.
   - **Approval required:** Gate 2 production release authorization.

3. **Action:** Deploy the capability-poor redirector to the existing legacy web
   service. This preserves the previous combined deployment in Railway history
   and does not reassign its generated domain.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit
   rtk railway up omnigraph/ict-knowledge/deploy/railway/redirect --path-as-root \
     --project "$RTK_RAILWAY_PROJECT_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" \
     --service "$RTK_LEGACY_WEB_SERVICE_ID" --ci \
     -m "release ICT Knowledge legacy link redirector"
   ```

   - **Expected result:** The command exits 0 and the newest legacy web
     deployment reports `SUCCESS`.
   - **Verify:** Record the new deployment ID and the immediately previous
     combined deployment ID as rollback evidence.
   - **If verification fails:** Keep the previous combined deployment active or
     redeploy it; do not reassign the generated Railway domain.
   - **Approval required:** Gate 2 production release authorization.

4. **Action:** Prove the public boundary and cache behavior without sending a
   query body or credential.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit
   rtk curl --fail --silent --show-error --max-time 20 \
     --output /tmp/ict-knowledge-public.html \
     --write-out 'edge-root bytes=%{size_download} code=%{http_code}\n' \
     https://ict-knowledge-edge.gateway-worker-ai.workers.dev/
   rtk curl --fail --silent --show-error --max-time 20 \
     --output /tmp/ict-knowledge-status.json \
     --write-out 'edge-status bytes=%{size_download} code=%{http_code}\n' \
     'https://ict-knowledge-edge.gateway-worker-ai.workers.dev/api/status?soft=1'
   rtk curl --fail --silent --show-error --max-time 20 --output /dev/null \
     --write-out 'interface-livez code=%{http_code}\n' \
     https://ict-knowledge-interface-production.up.railway.app/livez
   rtk curl --silent --show-error --max-time 20 --output /dev/null \
     --max-redirs 0 --dump-header /tmp/ict-interface-root.headers \
     --write-out 'interface-root code=%{http_code} redirect=%{redirect_url}\n' \
     https://ict-knowledge-interface-production.up.railway.app/
   rtk curl --silent --show-error --max-time 20 --output /dev/null \
     --max-redirs 0 --dump-header /tmp/ict-legacy-root.headers \
     --write-out 'legacy-root code=%{http_code} redirect=%{redirect_url}\n' \
     https://ict-knowledge-web-production.up.railway.app/
   rtk curl --silent --show-error --max-time 20 --output /dev/null \
     --write-out 'interface-protected code=%{http_code}\n' \
     https://ict-knowledge-interface-production.up.railway.app/api/status
   rtk curl --silent --show-error --max-time 20 --output /dev/null \
     --write-out 'legacy-nonroot code=%{http_code}\n' \
     https://ict-knowledge-web-production.up.railway.app/visual-lab
   rtk wc -c /tmp/ict-knowledge-public.html /tmp/ict-knowledge-status.json
   ```

   - **Expected result:** Public root and soft status return 200 with nonzero
     bodies; interface `/livez` returns 200; both Railway roots return 308 with
     `location: https://ict-knowledge-edge.gateway-worker-ai.workers.dev/`;
     direct interface `/api/status` and legacy `/visual-lab` return 404.
   - **Verify:** Issue a second public GET and confirm a nonzero response body.
     A HEAD before a cold GET must return `cache-control: no-store`; a HEAD that
     is served from a populated GET cache may retain the GET cache headers but
     must not change subsequent GET content.
   - **If verification fails:** Stop public rollout. Follow the edge or
     interface rollback procedure; do not expose the origin to troubleshoot.
   - **Approval required:** None beyond the already-approved release.

### Phase 4 — routine origin release with no graph change (`reversible`)

1. **Action:** Use this phase only after Phase 2's remote plan is empty. Deploy
   the origin image; its predeploy verifier performs read-only cluster, policy,
   projection, embedding, and readiness checks before server startup.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit
   rtk railway up omnigraph/ict-knowledge --path-as-root \
     --project "$RTK_RAILWAY_PROJECT_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" \
     --service "$RTK_ORIGIN_SERVICE_ID" --ci \
     -m "routine ICT Knowledge origin release"
   ```

   - **Expected result:** The deployment reaches `SUCCESS`; its predeploy logs
     report an empty plan and read-only verification passed.
   - **Verify:** Read the bounded deployment logs and confirm the service list
     still shows exactly one running private origin replica.

     ```sh
     rtk railway deployment list --project "$RTK_RAILWAY_PROJECT_ID" \
       --environment "$RTK_RAILWAY_ENVIRONMENT_ID" \
       --service "$RTK_ORIGIN_SERVICE_ID" --limit 1 --json
     ```

   - **If verification fails:** Stop. A nonempty plan is a valid migration
     safeguard, not a routine deployment failure to bypass.
   - **Approval required:** Gate 2 production release authorization.

### Phase 5 — approved origin migration (`destructive and external`)

1. **Action:** Stop here unless the intended release changes the schema,
   provider, stored-query catalog, deterministic seed, or graph projection. The
   target graph must have only `main`; resolve any unmerged review branch before
   requesting approval.
   - **Expected result:** The operator classifies the release as a migration
     and names the responsible human approver.
   - **Verify:** The latest remote branch list and `main` head are captured by
     the read-only migration-plan deployment.
   - **If verification fails:** Stop. Do not delete an unmerged branch or apply
     a plan manually.
   - **Approval required:** Gate 3, immediately before the apply step.

2. **Action:** Request the bounded remote plan. This changes only the selected
   deployment action; the deployed predeploy action is read-only.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit
   rtk railway variable set --service "$RTK_ORIGIN_SERVICE_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" --skip-deploys \
     OMNIGRAPH_DEPLOY_ACTION=migration-plan
   rtk railway up omnigraph/ict-knowledge --path-as-root \
     --project "$RTK_RAILWAY_PROJECT_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" \
     --service "$RTK_ORIGIN_SERVICE_ID" --ci \
     -m "plan ICT Knowledge origin migration"
   ```

   - **Expected result:** Logs emit `canonical_plan_sha256`, `seed_sha256`, and
     `current_main_head` without credential values.
   - **Verify:** Compare the values to the intended committed artifact and
     review the plan's exact resource changes and blast radius.
   - **If verification fails:** Restore
     `OMNIGRAPH_DEPLOY_ACTION=routine` with `--skip-deploys`, then stop.
   - **Approval required:** Approval is still pending; do not set the apply
     variables in this step.

3. **Action:** After a human approves those exact three values, activate the
   digest-bound migration and deploy the same committed origin context. Replace
   only the three angle-bracket values after the approval record exists.

   ```sh
   cd /Users/kmsh/Work/traders-knowledge-kit
   rtk railway variable set --service "$RTK_ORIGIN_SERVICE_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" --skip-deploys \
     OMNIGRAPH_DEPLOY_ACTION=migration-apply \
     OMNIGRAPH_APPROVED_MIGRATION=1 \
     OMNIGRAPH_APPROVED_PLAN_SHA256=<approved-plan-sha256> \
     OMNIGRAPH_APPROVED_SEED_SHA256=<approved-seed-sha256> \
     OMNIGRAPH_EXPECTED_MAIN_HEAD=<approved-main-head>
   rtk railway up omnigraph/ict-knowledge --path-as-root \
     --project "$RTK_RAILWAY_PROJECT_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" \
     --service "$RTK_ORIGIN_SERVICE_ID" --ci \
     -m "apply approved ICT Knowledge origin migration"
   rtk railway variable set --service "$RTK_ORIGIN_SERVICE_ID" \
     --environment "$RTK_RAILWAY_ENVIRONMENT_ID" --skip-deploys \
     OMNIGRAPH_DEPLOY_ACTION=routine \
     OMNIGRAPH_APPROVED_MIGRATION=0
   ```

   - **Expected result:** The deployment reaches `SUCCESS`, the applied stored
     query and policy checks pass, projection/export parity passes, and the
     post-apply plan is empty.
   - **Verify:** Capture the newest origin deployment state and sanitized logs.
     Confirm public Phase 3 checks again after the origin is healthy.
   - **If verification fails:** Stop. Do not rerun the apply blindly: compare
     the graph `main` commit head before deciding whether the operation landed.
     Use the deployment's recovery procedure only with a new approval envelope.
   - **Approval required:** Gate 3 approval for the exact plan digest, seed
     digest, and `main` head, immediately before this action.

## Rollback

- **Trigger:** Public edge checks fail, a BFF deployment is `FAILED` or
  `CRASHED`, a newly released route violates the origin gate, or an origin
  deployment leaves contradictory verification evidence.
- **Decision owner:** The release owner; a graph migration rollback requires
  the same approval level as the migration.
- **Actions:**

  1. **Cloudflare edge:** identify a known-good Worker version, then roll back
     only that Worker.

     ```sh
     cd /Users/kmsh/Work/traders-knowledge-kit/omnigraph/ict-knowledge/deploy/cloudflare
     rtk npx wrangler versions list
     rtk npx wrangler rollback <known-good-worker-version-id> \
       --message "rollback ICT Knowledge edge" --yes
     ```

  2. **Railway interface/origin:** create a separate detached worktree at a
     known-good committed revision, redeploy only the affected service with the
     matching Phase 3 or Phase 4 command, and wait for `SUCCESS`. Do not use
     `railway down` as rollback: it removes a deployment rather than restoring
     a verified application release.

  3. **Legacy link redirector:** redeploy the recorded previous combined
     deployment only when its rollback role is explicitly required. Otherwise,
     redeploy the known-good redirector source and wait for `SUCCESS`.

  4. **Origin migration:** do not try to reverse graph data or schema by
     removing a deployment. Contain public impact with the edge/interface
     rollback, preserve logs and commit-head evidence, then prepare a new,
     explicitly approved forward recovery plan.

- **Verification:** Repeat Phase 3 public checks after an edge or interface
  rollback. For origin containment, verify the interface remains shielded and
  the service has one running replica before approving recovery.
- **Limitations:** Worker rollback is versioned and reversible. Interface and
  origin rollback require a known-good committed source. Graph migrations are
  not treated as reversible deployment swaps.

## Completion criteria

- [ ] The intended Git commit is pushed and the targeted deployment reached
  `SUCCESS`.
- [ ] Worker release version and Railway deployment IDs are recorded.
- [ ] Public root and soft status return HTTP 200 with nonzero bodies.
- [ ] Direct interface `/livez` returns 200; both Railway roots return 308 to
  the canonical Worker; protected interface and legacy non-root checks return
  404.
- [ ] All three split-topology services remain in Singapore with exactly one
  running replica; the RustFS volume remains `READY`.
- [ ] A routine origin release has an empty plan, or an origin migration has a
  recorded exact approval and empty post-apply plan.

## Communications

- **Start:** Announce the release commit, target services, and whether the run
  is quick public release, routine origin release, or approved migration.
- **Failure:** Report the affected service/Worker, terminal status, sanitized
  evidence, containment action, and whether an approval gate is now required.
- **Completion:** Report Worker version, Railway deployment IDs, completion
  checks, and any deferred origin migration.

## Record

- **Started:** UTC timestamp.
- **Completed:** UTC timestamp.
- **Operator:** Authorized operator identity.
- **Approvals:** Release authorization; for migrations, the approver and three
  approved identifiers.
- **Outcome:** Success, rollback, contained failure, or stopped at gate.
- **Deviations:** Any skipped optional phase and the reason.
- **Follow-up:** Deferred migration, cache observation, or recovery work.
- **Next verification:** Re-run Phase 1 and the relevant public checks before
  the next release.

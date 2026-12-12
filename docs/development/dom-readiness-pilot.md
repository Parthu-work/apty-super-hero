# DOM Readiness pilot runbook (DR1, K4)

The DR1 score ([`dom-readiness-design.md`](dom-readiness-design.md)) and
DOM Config v2 sit behind the org-policy flag `domReadinessV2`, which is off by
default. This runbook decides when the flag can be turned on by default. The
decision it feeds is **D-DR11** in [`DECISIONS.md`](../../DECISIONS.md).

Until this pilot passes, the weights and thresholds in
`packages/browser-runtime/src/apty/dom-readiness/thresholds.ts` carry
`source: "synthetic"` (fitted on the fixture corpus) or are unverified, and
the DOM Health page labels every DR1 grade "provisional".

## Scope

- **At least 3 applications** from **at least 2 framework families**. A
  family is one row of the corpus in
  [`dom-readiness-calibration.md`](dom-readiness-calibration.md): React +
  MUI, Angular Material, jQuery UI, JSF-style ids, ExtJS-style ids, LWC-like
  closed shadow DOM, UI5-style ids, or a legacy frameset.
- Each application has a 5.x tenant with live guides, so broken steps can be
  counted after a release.
- Use a test tenant or non-PHI data only, as in
  [`real-tenant-validation.md`](real-tenant-validation.md).

## Before you start

1. Load the extension build under test.
2. In the org policy, set `domReadinessV2: true` for the pilot org only.
3. In Settings → Troubleshooting, leave the page script on. Without it,
   routing and click listeners cannot be measured, and D5 reports "not
   measured".
4. If the application already has a DOM config in 5.x, paste it in
   DOM Config → Settings → "Import tenant DOM config". It becomes the
   Baseline. Otherwise the Baseline is the 5.x defaults plus the preset.

## Per application

1. **Crawl and verify.** On the DOM Config page, run an application crawl.
   Let verification run (two fresh-document visits per state). Do not skip
   it: without it there is no Configured score.
2. **Score.** On the DOM Health page, choose "Use DOM Config's proposal".
   Record:
   - Baseline and Configured scores, the grade, and `scoreModel` (`dr1`);
   - the gates shown (G1–G5) and, for each, whether it is true on the
     application (check by hand);
   - the run types measured per state;
   - the effort estimate.
3. **Export.** Export DOM Config v2. Import only `accepted` rules plus the
   `review` rules you ticked into the 5.x tenant.
4. **Drift.** After the application's next release, open DOM Config and run
   "Check for drift". Record, per state, the elements that would break.
5. **Outcomes.** From the 5.x analytics (the K3 data contract in
   [`dom-readiness-calibration.md`](dom-readiness-calibration.md)), record
   the `STEP_BROKEN` and element-not-found counts per step for the release
   before and after the import.
6. **Bundle.** Download the validation bundle. It carries the dimensions,
   gates, run types and the thresholds in effect.

## Exit criteria

The flag may be turned on by default only when all three hold on every pilot
application:

1. **No gate false positives.** Every gate shown is true on the application.
2. **No harmful default-on rule.** No `accepted` rule appears in the drift
   check as the cause of a broken element.
3. **Configured ≥ 80 means stable.** Applications with a Configured score of
   80 or more have at most 5% broken steps in the release after the import.

When a criterion fails, record the application, the evidence and the bundle
in the D-DR11 entry, and keep the flag off by default.

## What the pilot does not decide

- Turning the flag on by default is an owner decision recorded in D-DR11; the
  pilot provides its evidence.
- Deleting the legacy kernels (`dom-health-scoring.ts`,
  `application-scoring.ts`) waits until the flag is on by default.
- Tenant-fitted weights (`source: "tenant"`) wait for the K3 data contract.

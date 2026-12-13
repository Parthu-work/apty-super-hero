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

Each application gets one **pilot record**, `<label>.json`, in a records
folder kept with the D-DR11 evidence, never in this repository. `<label>` is
a pseudonym such as `app-a`, never the client's or the application's name.
`tooling/scripts/dom-readiness-pilot-record.mjs` builds the record from the
files the extension downloads and keeps what you add by hand; it refuses a
record that holds a URL, an email, a phone number, a state name or a
selector value that is not identifier-shaped.

1. **Crawl and verify.** On the DOM Config page, run an application crawl.
   Let verification run (two fresh-document visits per state). Do not skip
   it: without it there is no Configured score.
2. **Score.** On the DOM Health page, choose "Use DOM Config's proposal" and
   run the audit with the reload (not a Quick scan). Then "Export validation
   bundle" and save it as `<label>-bundle.json`. It carries the `dr1`
   Baseline and Configured scores, the grade, the gates, the run types per
   state, the effort estimate and the thresholds in effect.
3. **Export.** Export DOM Config v2 ("Apty DOM config (JSON)"). Import only
   the `accepted` rules plus the `review` rules you ticked into the 5.x
   tenant. Without changing a tick, open "Verify rules" and choose "Download
   pilot evidence"; save it as `<label>-evidence-verify.json`. Create the
   record:

   ```bash
   node tooling/scripts/dom-readiness-pilot-record.mjs records/<label>.json \
     --label <label> --family <family> \
     --bundle <label>-bundle.json --evidence <label>-evidence-verify.json
   ```

   `<family>` is one corpus row: `react-mui`, `angular-material`,
   `jquery-ui`, `jsf`, `extjs`, `lwc-closed-shadow`, `ui5` or
   `legacy-frameset`. The script lists what the record still lacks.
4. **Gates.** For every gate the record lists in `gateConfirmations`
   (each gate DOM Health shows as triggered), check by hand whether it is
   true on the application and set `verdict` to `"true-positive"` or
   `"false-positive"`, with a `note` saying what you checked. A false
   positive needs a note. Notes hold no URL, name, email or record number.
5. **Drift.** After the application's next release, resume the kept capture
   on the DOM Config page, run "Check for drift", choose "Download pilot
   evidence" and save it as `<label>-evidence-drift.json`. Add it:

   ```bash
   node tooling/scripts/dom-readiness-pilot-record.mjs records/<label>.json \
     --evidence <label>-evidence-drift.json
   ```

   The record keeps the rules from step 3; the drift file adds, per state,
   the elements that would break.
6. **Outcomes.** From the 5.x analytics (the K3 data contract in
   [`dom-readiness-calibration.md`](dom-readiness-calibration.md)), fill in
   `outcomes.before` and `outcomes.after` for the release before the import
   and the release after it: `releaseId` (the release name or the date it was
   first seen), `stepsPlayed` (guide steps played at least once) and
   `stepsBroken` (of those, steps with at least one `STEP_BROKEN` or
   element-not-found event). Counts only.

Re-running the record script with a newer bundle replaces `readiness` and
keeps your verdicts, notes and outcomes; a gate that no longer triggers loses
its entry, and the script says so.

### Where each field comes from

| Record field | Source |
|---|---|
| `application.label`, `application.frameworkFamily` | `--label`, `--family` |
| `readiness` | the validation bundle's `application.readiness` (or `page.readiness`), as exported |
| `gateConfirmations` | one entry per triggered gate, added by the script; `verdict` and `note` by the SE |
| `domConfig` | "Download pilot evidence" after the verify sweep: each verified rule's id, status, whether the export includes it, rescued and harmed counts, and the hashes of the states it changed a selection in |
| `drift` | "Download pilot evidence" after "Check for drift": per state hash, the checked, absent and not-checkable counts and each break's tag, role, minimised selector and verdict |
| `outcomes` | the SE, from 5.x analytics under the K3 contract |

The evidence file is built by `pilotEvidence`
(`packages/browser-runtime/src/apty/dom-verify/pilot-evidence.ts`) and is
offered only with `domReadinessV2` on.

## Exit criteria

The flag may be turned on by default only when all three hold on every pilot
application:

1. **No gate false positives.** Every gate shown is true on the application.
2. **No harmful default-on rule.** No `accepted` rule appears in the drift
   check as the cause of a broken element.
3. **Configured ≥ 80 means stable.** Applications with a Configured score of
   80 or more have at most 5% broken steps in the release after the import.

### Deciding

```bash
npm run report:dom-readiness-pilot -- records/          # Markdown
npm run report:dom-readiness-pilot -- records/ --json   # the same result as JSON
```

`tooling/scripts/dom-readiness-pilot-report.mjs` validates every record in
the folder (each invalid one is listed with its errors) and evaluates D-DR11
with the values in its `D_DR11` constant:

- **Coverage:** at least 3 valid records from at least 2 framework families.
- **Criterion 1** fails on any gate marked `false-positive`, naming the
  application and the gate; a gate with no verdict yet is pending.
- **Criterion 2** fails when a break was found in a state where an
  `accepted` rule that the export included changed a selection, naming the
  application, the rule and the state hash. The verify sweep does not keep
  which rule shaped which element, so a break is attributed to every such
  rule in its state: the check can fail on a break a rule did not cause, and
  never passes one it did. A record with no drift check yet is pending.
- **Criterion 3** applies when the Configured score is 80 or more: it fails
  when `stepsBroken / stepsPlayed` in `outcomes.after` is above 5%, showing
  the rate; with no outcomes yet it is pending, not passed.

Exit code 0 means coverage and every criterion pass; 1 means a criterion
failed; 2 means the evidence is not yet enough (too few applications or
families, an invalid record, or a criterion pending).

When a criterion fails, record the application, the evidence and the bundle
in the D-DR11 entry, and keep the flag off by default.

## What the pilot does not decide

- Turning the flag on by default is an owner decision recorded in D-DR11; the
  pilot provides its evidence.
- Deleting the legacy kernels (`dom-health-scoring.ts`,
  `application-scoring.ts`) waits until the flag is on by default.
- Tenant-fitted weights (`source: "tenant"`) wait for the K3 data contract.

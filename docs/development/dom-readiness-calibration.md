# DOM Readiness calibration (DR1, Part K)

The DR1 score ([`dom-readiness-design.md`](dom-readiness-design.md),
section 4) starts from designed weights and thresholds. This report records
how they are checked against outcomes: first on a synthetic fixture corpus
(K1, K2), later on tenant outcomes (K3). Values fitted on the corpus carry
`source: "synthetic"` in the registry, and the DOM Health page labels a DR1
grade "provisional" until `source: "tenant"` values exist.

## K1. Corpus

`tooling/e2e/fixtures/dom-readiness/` holds eight small synthetic
applications, one per framework shape, each in a release A and a release B:

| Framework shape | What it reproduces |
|---|---|
| React + MUI | `useId` ids per load, emotion `css-<hash>` classes per build |
| Angular Material | `mat-input-N` ids per load, `_ngcontent-ng-cN` per build |
| jQuery UI | `ui-id-N` ids per load |
| JSF-style ids | `j_idtN` ids per build |
| ExtJS-style ids | `ext-gen`, `x-auto`, `ext-comp` ids per load |
| LWC-like closed shadow DOM | controls inside closed shadow roots |
| UI5-style ids | `__xmlview0--` and `__buttonN` ids |
| Legacy frameset | same-origin frames and row tables |

Release B makes the changes real releases make: reordered menu items, an
added field, regenerated build-scoped ids, rebuilt CSS-in-JS hashes, an
inserted wrapper div, and a translated label. Every interactive element
carries a test-only `data-dr-gt` label in both releases, which the
calibration ignores as a selector anchor and uses only as ground truth.
`dom-readiness-corpus.e2e.test.mjs` checks that the corpus is what its
manifests claim.

## K2. Ground truth and fit

`tooling/scripts/dom-readiness-calibrate.mjs`:

1. captures release A in Chromium and stores the 5.x selection of every
   interactive element under the Baseline config;
2. replays each selection on release B and labels the element `broke` or
   `survived` by its `data-dr-gt` label;
3. computes the per-element features behind D1–D6 and fits a logistic model,
   evaluated leave-one-framework-out;
4. writes the results section below.

The fit decides whether the designed weights rank elements correctly. It
does not move a weight on its own: fitted values go into the registry with
`source: "synthetic"`, and the designed defaults stay until the owner
accepts them (D-DR3).

<!-- calibrate:results:start -->
Not run yet. Run `node tooling/scripts/dom-readiness-calibrate.mjs` after
`pnpm build`.
<!-- calibrate:results:end -->

## K3. Tenant data contract (Proposed)

The tenant fit repeats K2 on real outcomes. It waits for the 5.x analytics
owners to agree to provide the following, per application and per release:

| Field | Type | Meaning |
|---|---|---|
| `applicationId` | string | the 5.x application id |
| `releaseId` | string | the client release, or the date the release was first seen |
| `stepId` | string | the guide step id |
| `storedSelector` | string | the selector Studio stored for the step |
| `domConfigVersion` | string | the DOM config in effect (a hash is enough) |
| `stepPlays` | integer | times the step was played |
| `stepBroken` | integer | `STEP_BROKEN` events for the step |
| `elementNotFound` | integer | element-not-found events for the step |

Rules:

- **No user data.** No user ids, session ids, page URLs with record ids, or
  page text. Counts only, aggregated per release.
- The data stays with Apty engineering, for calibration only.
- Until the data arrives, the score reads "calibrated on fixtures" and the
  registry keeps `source: "synthetic"` or `"design"`.

Status: **Proposed**. Owner: the 5.x analytics team, to confirm.

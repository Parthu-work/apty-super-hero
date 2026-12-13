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
Corpus `dr1-corpus-1`. Config: Baseline: 5.x defaults, no application-type preset.
Machine-readable copy: [`dom-readiness-calibration.json`](../../tooling/scripts/dom-readiness-calibration.json).

### Outcomes per framework

An element is counted once, on the first screen it appears on. `Unreachable` elements sit in
closed shadow roots: page code cannot read them and 5.x playback cannot open them, so they
count as broke. `Fresh-doc broken` is the number whose A→A′ replay was not a stable verdict.

| Framework | n | Broke | Break rate | Unreachable | Fresh-doc broken | AUC designed | AUC fitted (held out) |
|---|---|---|---|---|---|---|---|
| react-mui | 33 | 33 | 100% | 0 | 10 | n/a | n/a |
| angular-material | 29 | 7 | 24% | 0 | 0 | 0.79 | 0.21 |
| jquery-ui | 29 | 4 | 14% | 0 | 0 | 0.16 | 0.84 |
| jsf | 26 | 9 | 35% | 0 | 0 | 0.53 | 0.47 |
| extjs | 27 | 0 | 0% | 0 | 0 | n/a | n/a |
| lwc-closed-shadow | 27 | 24 | 89% | 18 | 18 | 0.82 | 0.18 |
| ui5 | 24 | 10 | 42% | 0 | 0 | 0.39 | 0.61 |
| legacy-frameset | 29 | 1 | 3% | 0 | 0 | 0.04 | 0.96 |
| **All** | 224 | 88 | 39% | 18 | 28 | 0.56 | 0.31 |

`n/a`: the held-out framework has only one outcome class, so AUC is undefined for it.

### Ranking and calibration

| Measure | Designed score | Fitted model |
|---|---|---|
| AUC, all elements | 0.56 | 0.31 (out of fold) |
| ECE, 10 bins | 0.29 (score read as a probability) | 0.26 (out of fold) |

The designed score is `Σ weight_d × D_d / Σ weight_d` over the dimensions with a per-element
value: D1 the fresh-document credit, D2 `q(e)`, D3 `reach(e)`, D6 `0.4·n + 0.4·k + 0.2·(1 − λ)`.
D4 (per state) and D5 (hit tests and timing) have no per-element value in this corpus.

### Weights

| Dimension | Designed | Designed, restricted to D1–D3, D6 | Fitted (synthetic) | Coefficient |
|---|---|---|---|---|
| D1 Persistence | 30 | 37.5 | 49 | 2.1582 |
| D2 Anchor quality | 25 | 31.25 | 0 | -1.9555 |
| D3 Reachability | 15 | 18.75 | 51 | 2.257 |
| D6 Semantics and locale | 10 | 12.5 | 0 | -0.1476 |

Fitted weights are the full-corpus coefficients (L2 1, intercept -1.9424), negative ones set to 0, normalised to sum
to 100. They are recorded in `calibration.ts` as `SYNTHETIC_CALIBRATION` with
`source: "synthetic"`; `thresholds.ts` keeps the designed defaults until the owner accepts
fitted values (D-DR3).

Correlation-key replay (the product path) agreed with the ground-truth fresh-document verdict for 199 of 199 recorded elements.

### Reading the numbers

- The fitted D2 coefficient is negative: here, higher-`q` selectors broke more often. D2 is
  structural only, so a single-level selector anchored on a build-hashed class (`css-<hash>`,
  an `lwc-` scoping class) scores `q` 0.85, and only a next-build run (D1, not measured by a
  fresh-document reload) sees the class change.
- The model fitted on the other seven frameworks ranks angular-material, jsf, lwc-closed-shadow backwards (held-out
  AUC below 0.5): the frameworks differ in which dimension varies, so a fit on seven does
  not transfer to the eighth.

### Limits

- The corpus is synthetic: eight small hand-written applications, not tenant pages. The
  release B changes are the ones the corpus chose, so break rates say what those changes do,
  not how often real releases break selectors.
- n is small (224 elements, 8 held-out folds of about 20–35), so AUC and ECE move by
  several points with a handful of elements; per-framework values more so.
- Closed-shadow controls are broke by construction and have reach 0, which makes D3 a
  near-perfect separator here; its fitted weight reflects the corpus mix.
- One capture per screen, one fresh-document replay, Baseline config only (no verified
  proposal), elements equally weighted (no `w(e)`).
- The fit ranks dimensions; it does not move a weight on its own (D-DR3).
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

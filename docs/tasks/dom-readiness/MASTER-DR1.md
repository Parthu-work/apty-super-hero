# MASTER PROMPT: DOM Readiness DR1 (DOM Config + DOM Health), revision 2

12 Dec 2026 · Apty Customer Success

This prompt decides how the work runs, in what order, to what standard, and
how it is handed over:

- [`FIXES-DR1.md`](FIXES-DR1.md) holds the per-package detail.
- [`dom-readiness-design.md`](../../development/dom-readiness-design.md)
  holds the target design.
- The Confluence pages "DOM Readiness: DOM Config and DOM Health —
  architecture and design" in the `aptysuperh` space describe the same
  design for readers outside the repository.

Revision 2 folds in a review against `main` at `b4f40b9` and apty-dap at
`1461e102`. Amendments are marked **[rev]**. Where FIXES-DR1.md or the
design disagrees with a [rev] amendment, the amendment wins. Fix the losing
file in the same commit.

## 0. Role and mission

You are the senior engineer who owns DOM Readiness in `apty-super-hero`.
Solution Engineers (SEs) use two features before they build Apty guides on a
client's application:

- **DOM Config** (automatic DOM analysis) crawls the application, finds
  dynamic attribute values, and exports a 5.x `DOMConfigSchema`: ignore
  rules, partial selectors, attribute priority and settings.
- **DOM Health** scores how reliably the Apty 5.x player will find elements
  on that application.

A review on 5 Dec 2026 found three problems:

1. The score is not measured across reloads.
2. Generated rules are never checked with the engine that runs them, and
   some do nothing in 5.x.
3. There are 19 correctness bugs (B1–B19).

Deliver:

- every bug fixed, each with a regression test that fails before the fix and
  passes after it;
- one shared evidence capture, with proven fresh-document runs;
- a verifier that keeps only the DOM Config rules that measurably help and
  never harm;
- the DOM Readiness score: six dimensions, five gates, Baseline →
  Configured, confidence and SE effort;
- a calibration corpus that turns the provisional weights into fitted ones;
- **[rev]** all of it shipped behind a flag, with a versioned score model
  and a speed check, ready for an owner-run real-tenant pilot.

Do the work; do not stop at a plan.

## 1. Repositories and access

| Repository | Access | Use |
|---|---|---|
| `Parthu-work/apty-super-hero` | read/write, on the session's branch only | all changes |
| `aptyInc/apty-dap` (5.x) | read-only | the engine, config compiler and merge you must simulate exactly |
| `aptyInc/apty-assist` (4.x) | read-only | historical context only |

Never edit, commit, push or open a PR on apty-dap or apty-assist. Upstream
issues go into `docs/development/dom-config.md` → "Open questions".

The apty-dap files you will read most, with lines verified at `1461e102`:

- `packages/libs/client/element-identification/src/`:
  - `selector.ts` `createSelector`;
  - `element-identification.ts` `getIdentifiedElement`;
  - `strategies.ts:123-139` `isValueDynamic`;
  - `options.ts:58-77` default ignores;
  - `options.ts:121` default priority `['id','class','href','src']`;
  - `containers.ts:15` shadow-host fallback to `root`;
  - `pattern.ts`: partials run before ignores; the class rule tests the whole
    class string.
- `packages/libs/client/tool-items-schema/src/helpers/`:
  - `rule-node-to-snippet.helpers.ts` (+ spec): `name` and `selection` test
    the attribute name; `className` means `class`.
  - `rule-node-to-dom-ignore.helpers.ts`: Ignore DOM events. `className` is
    not mapped to `class` (`:81`).
- `packages/libs/shared/contracts/src/accounts/application-config/`:
  - `dom-config.merge.ts` (+ spec);
  - `application-config.schema.ts`;
  - `partial-selector-conditions.ts`.
- `packages/libs/client/utilities/src/dom/dom-change.service.ts:25`: the
  debounce default is 100 ms.

## 2. Read first (and again after any context compaction)

1. `CLAUDE.md`, then `CONTRIBUTING.md`.
2. The DOM Readiness DR1 row in `docs/STATUS.md`.
3. The design, then FIXES-DR1.md.
4. `docs/development/dom-config.md` and
   `docs/development/dom-health-architecture.md`, by section, as needed.

## 3. Environment

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm -r --filter "./packages/*" build
```

- browser-runtime tests resolve `@apty/dom-snapshot`, `@apty/agent-core` and
  `@apty/debug-contract` from `dist/`. Rebuild dom-snapshot after every
  change to it; `pnpm preflight` does not build them.
- Use the pre-installed Chromium; never run `playwright install`.
- Keep the pre-push hook; never use `--no-verify`.

## 4. The loop for every work package

1. Re-read its section; open the cited lines; if the code moved, follow the
   code.
2. Write the regression test first, co-located, in Vitest.
3. Prove it fails on the base. A test that passes before the fix proves
   nothing; strengthen it. New modules count as "before" by not existing.
4. Make the smallest fix that matches the design.
5. Run the package suite, then the affected suites, `pnpm typecheck` and
   `pnpm lint`.
6. Update the docs that describe the changed behaviour, in the same commit.
7. Commit once per package: `DR1 <id>: <summary>`, then what was wrong
   (file:line on the base), what changed, and
   `Test: <file> › <name> (failed on base, passes now)`.

Never weaken, skip or delete a failing test.

## 5. Order and pull requests

| Part | Packages | Depends on |
|---|---|---|
| B: bugs and doc drift | B1–B19 | `main` |
| F: foundations | F1–F5 | B |
| V: verifier + DOM Config v2 | V1–V4 | F |
| S: DOM Readiness score | S1–S7 | F, V |
| K: calibration | K1–K4 | S |

- **[rev]** Order inside Part B:
  1. B11 before B9 (B9 uses B11's key).
  2. B10 early, because it changes every DOM Health fixture score.
  3. Otherwise numeric.
- Where the session can push only one branch, all parts go on it, one commit
  per package, in the order above. The PR body has one section per part.
- PR title: `DOM Readiness DR1: <summary>`.
- PR body, per part:
  - the work-package table (id, change, commit, test);
  - the acceptance checks, ticked or marked partial with the reason;
  - the commands run, with their result lines;
  - the score change on the fixtures (before → after), always for B10 and
    whenever scoring or rules change;
  - the owner decisions recorded as Proposed;
  - "Observed, not changed".
- Never merge, approve or push to `main`.

## 6. Hard rules

- **Package boundaries.**
  - `@apty/dom-snapshot` is a leaf: DOM-only code, no `chrome.*`.
  - `chrome.*` stays in `@apty/browser-runtime` or the app.
  - `@apty/ui` never imports `@apty/browser-runtime`.
- **Style.** Plain objects and types, not classes, for new code. Comments
  only for a non-obvious why.
- **No generated code.** No `eval`, no `new Function`, no string-built code.
  5.x builds a function string and runs it in Sval; port the semantics, not
  the mechanism.
- **Determinism.** Pure modules take no clock and no randomness; salts, ids
  and times are inputs.
- **Privacy.**
  - Nothing new leaves a frame that `redactDomHealthOutput` would not allow.
  - Text in keys is salted-hashed.
  - Raw text is used in the frame only.
  - **[rev]** A destructive verdict on masked content reveals that it holds
    a keyword. Return the verdict only, never the keyword; record this in
    `DECISIONS.md`.
  - Logs carry no page content; fixtures are synthetic.
- **Clicking.**
  - Only `application-deep` clicks.
  - Nothing submits or types.
  - Every click is re-checked on the exact element: one match, safety
    recomputed on it, and an equal `targetId`.
- **Thresholds.** Every coefficient goes in a registry with `default`,
  `min`, `max`, `verified` and `source`.
- **Faithful simulation.** Anything predicting 5.x is a port checked against
  apty-dap source or parity vectors. Cite apty-dap file:line in test names.
- **[rev] i18n.** The UI is English-only. New strings go only in
  `packages/ui/src/i18n/locales/en.json`; `locales.test.ts:61` asserts `zh`
  is not a language.
- **Docs move with code:**
  - `dom-config.md`, `dom-health-architecture.md`, `ARCHITECTURE.md`,
    `CHANGELOG.md` (Unreleased) and `DECISIONS.md`;
  - D-DR1 to D-DR11, recorded as Proposed.

## 7. Amendments to FIXES-DR1.md [rev]

### Part B

- **B1.**
  - Drop candidates that wrap, or are wrapped by, an already-discovered
    `href`.
  - Add the text hash to the existing `${state}:${frame}:${domPath}` dedupe.
  - Not-discovered rows are capped for the whole crawl
    (`DEFAULT_LIMITS.maxSkipRows`), and `audited < 2`
    (`application-scoring.ts:327`) can also trip the gate; cover both.
  - A 2-page site with a nav also scores.
- **B2.**
  - Do not rely on `:scope >` on a Document or ShadowRoot; anchor
    explicitly.
  - Test: "Delete" sits outside the nav container (so it is not a
    candidate); "Open", with the same 6-level path, is never misdirected.
- **B3.** At least 85 `not-explored` rows, coverage at most 15%, confidence
  capped.
- **B4.**
  - Cover both the click branch and the url-navigation branch
    (`application-crawl.ts:310-319`).
  - Two frames with one key give `frame-ambiguous`; no frame gives
    `frame-not-found`.
  - Count both in `replayErrors`.
- **B6.** The fixture must reach `inaccessibleReason`
  (`health-selector-engine.ts:240`).
- **B7.** Carry page caps up as `ConfidenceCap[]`, not reason strings, so the
  level survives.
- **B8.** First add per-`frameKey` counts to the merged snapshot
  (`frame-audit.ts`), then compute the delta per frame present in both
  rounds.
- **B9.**
  - Fingerprinting runs under the collector budget.
  - Re-ranking respects the merged sample cap in `frame-audit.ts`.
- **B10.**
  - Pass the profile through every use: `health-collector.ts`,
    `health-selector-engine.ts` and `element-ref.ts`.
  - Test that capture and replay use the same profile.
  - CHANGELOG: "all scores shift", with the fixture before → after.
  - **[rev] Versioning starts here:** results carry
    `scoreModel: "legacy-b10"` (missing = `legacy`), and no result is
    compared with one of another model.
- **B12.** The test uses samples that carry a real `name` attribute.
- **B13.** Framework-counter shapes (`j_idt`, `mat-…-N`, `ui-id-`,
  `gwt-uid-`, `x-auto-`, `ember`, `ext-gen`, `radix-:r`, `:R…:`) verified in
  two same-build runs stay in review, with both runs shown.
- **B14.** Remove `maxZIndex` from the export and the `AptyDomConfig` type
  (`apty-export.ts:65, 130`). The `complete-view.tsx` tile stays as
  information.
- **B15.**
  - The probe gives each mutation source an index in a per-capture table, and
    records each burst's source indices.
  - Sources beyond the cap count as unattributed and are kept.
- **B16.**
  - Compute classification features in the frame and store them next to the
    hash.
  - Also minimise the z-index source `id`/`class` and the frame `src`.
  - Sweep expired captures when the store opens and on every write.
- **B17.**
  - Cover both callers (`dom-profile-collector.ts`, `health-collector.ts`).
  - The main walk yields too.
  - Tolerate DOM changes during the walk.
- **B18.**
  - Inputs: the chosen preset id; multi-locale (an SE tick, or
    `document.lang` differing across captures); per-tag attribute counts.
- **B19.**
  - History-API screens: **change the doc to match the code**.
    `application-crawl.ts:969-972` deliberately never makes a new state from
    an unchanged identity. Add a test that pins it.

### Part F

- **F2.** Each shape entry is tagged `counter` (the same within a build) or
  `build-hash` (changes per deploy).
- **F3.**
  - Regexes have no flags, and only `/` is escaped.
  - OR groups at any depth flatten into ordered if/else-if branches; AND
    groups join with `&&`.
  - A non-array or empty In/Not in list is `false`.
  - Merge collapses identical trees, and uses `??` for scalars.
- **F4.**
  - Bundle apty-dap's element-identification sources with esbuild, importing
    module files directly. Do not import the utilities barrel: it pulls in
    socket.io and Sval, and binds `fetch`.
  - Run in the pre-installed Chromium through Playwright, not jsdom, because
    5.x visibility checks need real layout.

### Part V

- **Bucket 5.** For a `counter` shape, one of the runs must be `new-session`
  or `next-build`.
- **Ignore DOM events.**
  - Only positive Equals and Regex on `id` and tag.
  - Never class (`className` is not mapped).
  - Never negations, never AND groups.

### Part S

- **S7: rollout, versioning and speed.**
  - **Flag `domReadinessV2`** in org policy, default off. Off: the legacy
    score with the Part B fixes. On: the DR1 score **and** DOM Config v2
    (verification, export v2, drift). D-DR5's "skip verification" toggle
    stays separate. **The legacy kernels are kept until the flag is on by
    default.**
  - **Versioning.** `scoreModel` is one of `legacy`, `legacy-b10` or `dr1`.
    Never compare across models, and never show an uplift across models.
  - **Speed.** A 5,000-element, 5-state fixture. **Deterministic counters**
    gate CI: elements walked, selector computations, and configs checked per
    state, failing on a rise of more than 25%. Wall-clock times are reported,
    not gated.
- **E2E.** The three existing `dom-health-apps-*.e2e.test.mjs` files
  (`shapes`, `bundle-shapes`, `bundle-ask`), plus a new
  `dom-health-apps-readiness.e2e.test.mjs`.

### Part K

- Fitted values are `source: "synthetic"`. The UI shows "provisional" until
  `source: "tenant"` values exist.
- **K4.** Write the pilot runbook `docs/development/dom-readiness-pilot.md`:
  - at least 3 applications from at least 2 framework families;
  - exit criteria: no gate false positives; no default-on rule harmed
    anything in drift checks; "Configured ≥ 80" apps have at most 5% broken
    steps;
  - record this as D-DR11.

## 8. Verification

```bash
pnpm -r --filter "./packages/*" build
```

```bash
pnpm --filter @apty/dom-snapshot test
```

```bash
pnpm --filter @apty/browser-runtime test
```

```bash
pnpm preflight
```

```bash
pnpm build && node --test --test-timeout=180000 --test-concurrency=1 tooling/e2e/dom-health-*.e2e.test.mjs tooling/e2e/dom-config-*.e2e.test.mjs
```

```bash
node tooling/scripts/check-docs-links.mjs
```

"Green" means you ran it and saw it pass.

## 9. When to stop and ask

- a fix would need a change in apty-dap or apty-assist;
- the design and the code contradict each other in a way that changes a
  score or an exported rule, and no amendment settles it;
- a privacy rule cannot be met;
- a bug cannot be reproduced on the base: report the evidence, mark it "not
  reproduced", and continue.

## 10. Out of scope

- Any change to apty-dap or apty-assist.
- A scored fallback in the 5.x player.
- Tenant calibration before the K3 contract.
- Narrowing `<all_urls>`.
- Merging PRs, publishing, turning `domReadinessV2` on by default, deleting
  the legacy kernels, or tagging releases.

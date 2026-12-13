# DOM Readiness DR1: fix DOM Config and DOM Health, then close the loop

5 Dec 2026 · Apty Customer Success

## How to run this prompt

This is a complete, self-contained implementation prompt for a coding agent.
To run all five parts in one session, paste [`MASTER-DR1.md`](MASTER-DR1.md),
which drives this file.
Do every work package below, in order, until every acceptance check passes.
Do not stop at a plan, and do not skip a package. Where a step cannot be done
in your environment (no apty-dap checkout, no real tenant, no Chromium for
E2E), do everything else, mark that step partial in [Status](#status), and
say exactly what is left and the command that finishes it.

- **Design.** [`docs/development/dom-readiness-design.md`](../../development/dom-readiness-design.md)
  is the target. This prompt is how to get there. When they disagree, the
  design wins; fix this file in the same commit.
- **Base:** `origin/main` at or after `b4f40b9` (the review cited
  `7d6e9ef`; line numbers below were re-checked on `9956adf`).
- **Five parts, five branches, five PRs**, in this order. Each PR is opened
  against `main` and must be green on its own; a part starts from `main`
  after the previous part's PR is merged:
  1. Part B, `claude/dom-dr1-bugfixes`: the 17 confirmed bugs and the doc
     drift.
  2. Part F, `claude/dom-dr1-foundations`: correlation keys, one dynamic-value
     module, the 5.x config compiler, engine parity, run types.
  3. Part V, `claude/dom-dr1-verifier`: the verify sweep, DOM Config
     generation v2, export v2, drift.
  4. Part S, `claude/dom-dr1-score-v2`: the DOM Readiness score, gates,
     confidence, effort, UI and tools.
  5. Part K, `claude/dom-dr1-calibration`: the fixture corpus, the fit,
     verified thresholds.

  If your session must use another branch name, use it and give the part
  letter in the PR title. A session limited to one push branch puts every
  part on it, one commit per package, and opens one PR (MASTER, section 5).
- **Raise a PR for every part.** When a part's acceptance checks pass, push
  the branch and open a pull request against `main`:
  - **Title:** `DOM Readiness DR1 Part <letter>: <summary>`.
  - **Body:**
    - the work packages done, each with its commit;
    - the acceptance checks for that part, each ticked or marked partial with
      the reason;
    - the commands you ran and their results (`pnpm preflight`, and the E2E
      files named in [How to test](#how-to-test));
    - any score change against the fixtures (before → after) when a part
      changes scoring;
    - a link to this file.

  Do not merge your own PR. Update [Status](#status) in the last commit of
  each part, with the PR link.
- One commit per work package (B1, B2, …), each green on its own. Never
  commit to `main`, never push to someone else's branch, never weaken or skip
  a test to get green.
- Re-read this file and the design after any context compaction; never guess
  scope.
- **Read-only references.** apty-dap at `1461e102` or later, for the 5.x
  engine, the config compiler and the merge (`packages/libs/client/element-identification/`,
  `packages/libs/client/tool-items-schema/src/helpers/rule-node-to-snippet.helpers.ts`,
  `packages/libs/shared/contracts/src/accounts/application-config/`).
  apty-assist, for 4.x context only. If either is not checked out next to
  this repository, clone it read-only (`aptyInc/apty-dap`,
  `aptyInc/apty-assist`). Never change, commit or push either. If you cannot
  get apty-dap, do everything that does not need it, mark F4 partial, and do
  not invent a file shape.

## Why: what exists today and what this closes

A review on 5 Dec 2026 (super-hero `7d6e9ef`, apty-dap `1461e102`) found:

| Area | What exists | What is wrong or missing |
|---|---|---|
| DOM Config | Crawl with `initial`, `after-reload` and `repeat` runs; value-set diffs; 9 buckets; Apty-shaped rules, partial selectors and settings; export; side panel; kept capture | Never verifies a proposal with Apty's engine. Stability comes from two loads seconds apart in one session, on one record and one build. Seven bugs (C1–C7), including rules that do nothing in 5.x and stable classes ignored by shape. |
| DOM Health | Frame-aware capture, evidence gating, a faithful port of 5.x capture and playback, a weighted score with a confidence | Scores with an idealised profile, not 5.x defaults or the tenant's config. "Stability" compares reads 2 s apart in one load. Cross-state replay counts absent elements as broken. Ten bugs (H1–H10), including no score on ordinary `<nav>` sites and click replay that breaks on menu-frame applications. |
| Both | One shared crawl | Three definitions of "dynamic". Fingerprints use `nth-child`. The two features never exchange evidence. Thresholds are calibrated on two exported DOMs only. |

The target is one evidence capture, a verifier that runs the 5.x engine under
the baseline and proposed configs, and a score that measures persistence
across independent runs (design, sections 2–5).

## Owner decisions this prompt proposes

Record each as **Proposed** in `DECISIONS.md` (one row each, with a section
in `docs/archive/DECISIONS.md` if that is where the table links) in the first
commit of the part that implements it. The owner confirms or changes them.

| Id | Decision | Part |
|---|---|---|
| D-DR1 | No readiness grade without fresh-document persistence; a single-load check is a Quick scan | S |
| D-DR2 | Baseline = 5.x defaults + preset (or the tenant's config); `AUDIT_DES_CONFIG` only as a labelled "assumed configured" variant | B (B10), S |
| D-DR3 | Weights D1 30 · D2 25 · D3 15 · D4 10 · D5 10 · D6 10, flagged unverified until Part K | S |
| D-DR4 | Gates G1–G5 cap the grade at Blocked | S |
| D-DR5 | Verification costs two extra fresh visits per state; on by default, the SE can skip it | V |
| D-DR6 | `maxZIndex` is never exported (5.x does not read it) | B (C3) |
| D-DR7 | Attribute Value rules on `name` go to manual review | B (C1) |
| D-DR8 | The kept capture is minimised to identifier-shaped values and shape tokens | B (C5) |
| D-DR9 | DOM Config and DOM Health share one capture | V, S |

## Hard rules

- Package boundaries stay as `CONTRIBUTING.md` says. `@apty/dom-snapshot`
  stays a leaf with DOM-only code; `chrome.*` stays in `browser-runtime` or
  the app; `@apty/ui` never imports `browser-runtime`.
- Plain objects and types over classes for new code (`CLAUDE.md`). Existing
  classes (`StateGraph`) may stay.
- **No `eval`, no `new Function`.** The 5.x config is interpreted, never
  compiled to source.
- Determinism (D9 in `dom-config.md`): no clock or randomness in pure
  modules. Salts and ids are inputs.
- **Privacy.**
  - Nothing new leaves a frame that `redactDomHealthOutput` would not allow.
  - Accessible names in correlation keys are salted hashes.
  - Logs never carry page content (`CONTRIBUTING.md`, "Logging").
- **Clicking.** Nothing clicks outside `application-deep`. Nothing submits a
  form or types. Every click target is re-verified on the exact element it
  will click.
- Every new threshold goes in a registry (`dom-health-thresholds.ts`, or the
  new `dom-readiness/thresholds.ts`) with `default`, `min`, `max`, `verified`
  and a source comment.
- Tests are co-located Vitest files. Fixtures are redacted
  (`packages/dom-snapshot/src/__tests__/fixtures/erp/README.md`). No customer
  data in the repository.
- Docs move with the code. Every part updates
  [`dom-config.md`](../../development/dom-config.md),
  [`dom-health-architecture.md`](../../development/dom-health-architecture.md),
  `ARCHITECTURE.md` and `CHANGELOG.md` where behaviour changes.

## Part B: confirmed bugs and doc drift

Each package names the defect, where it is (at `7d6e9ef`), the fix, and the
test that must fail before the fix and pass after. **H** is DOM Health and
**C** is DOM Config.

### B1 (H1). Safe mode returns no score on ordinary `<nav>` sites

- **Where:**
  - `packages/dom-snapshot/src/health-links.ts:193-199`:
    `SAFE_NAV_ITEM_SELECTOR` includes `a` and `li`.
  - `packages/browser-runtime/src/apty/application-crawl.ts:677`:
    `skipLinkClicks` is set only by DOM Config (`dom-config/crawl.ts:273`).
  - `application-crawl.ts:697-709`: each candidate becomes `not-discovered`
    in safe mode.
  - `application-scoring.ts:317-328`: more than 50% unexplored gives
    `INCOMPLETE_EVIDENCE`.
- **Failure:** a nav of 10 `<li><a href>` items yields 20 `not-discovered`
  rows per state. After 15 audited pages the share passes 50%, and the default
  audit has no score.
- **Fix:**
  1. In `collectSafeNavigationCandidates`, drop a candidate that is, or wraps,
     an anchor whose `href` `collectDiscoverableLinks` already returns. The
     link is visited by URL. Keep `li` only when it has a navigation role or
     a recorded click listener and no such anchor.
  2. Make `skipLinkClicks` the crawl default for both callers.
  3. Deduplicate candidates per state by `domPath` and text hash.
  4. Split the inventory status: `not-explored-by-mode` (safe mode never
     clicks) is reported but does **not** count toward the INCOMPLETE gate;
     only in-scope items do.
- **Tests:**
  - `health-links.test.ts`: `nav > ul > li > a[href]` × 10 gives 0
    candidates and 10 links.
  - `application-audit.test.ts`: a 15-page link site in safe mode has a
    numeric score.

### B2 (H2). Clicks can land on another element with the same short path

- **Where:**
  - `health-links.ts:215-232`: `buildDomPath` keeps 6 levels, with no root
    anchor.
  - `health-links.ts:247-263`: `resolveDomPath` takes the first
    `querySelector` match.
  - `apps/browser-extension/src/entrypoints/content/frame-responder.ts:492-533`:
    the re-check asks whether *some* safe candidate has the same path string.
- **Fix:**
  1. Build full, root-anchored paths: `:scope > …` from the document or
     shadow root, with no depth cap, and one hop per shadow host.
  2. Carry a `targetId`, the hash of tag, role, text, `href` and
     `aria-label`, computed from the raw in-frame text.
  3. `resolveDomPath` uses `querySelectorAll` and requires exactly one match.
  4. Both click functions check safety **on the resolved element itself**
     (recompute its candidate record), then compare `targetId`, and refuse
     on any mismatch with a reason.
- **Tests:**
  - Two toolbars with identical 6-level structure, where the earlier one
    holds "Delete": the click on the later "Open" never clicks "Delete".
  - A path that matches two elements is refused.

### B3 (H3). Crawl limits are invisible in application coverage

- **Where:** `packages/browser-runtime/src/apty/application-audit.ts:298-319`
  never reads `crawl.result.unexplored` or `limitsReached` (DOM Config does,
  `dom-config/crawl.ts:370-400`).
- **Fix:**
  - Map `unexplored` to inventory rows `not-explored` with the limit as the
    reason, and add them to coverage.
  - If a limit was reached with work still queued, cap confidence at MEDIUM
    and add a risk naming the limit.
  - If unexplored is more than 50% of known items (at least 5), the result is
    `INCOMPLETE_EVIDENCE`, as today's rule says.
- **Test:** 100 links with `maxPages: 15` gives 85 `not-explored` rows,
  coverage of 15%, and no HIGH confidence.

### B4 (H4). Click replay and cross-state replay use stale `frameId`s

- **Where:**
  - `application-crawl.ts:998-1003`: click edges store `frameId`.
  - `application-crawl.ts:290, 310-314`: replay after reloading the seed.
  - `application-audit.ts:224-235`: samples grouped by the seed's
    `frameId`; errors swallowed by `.catch(() => [])`.
- **Fix:**
  - Store `frameKey` (`frame-identity.ts`) on edges and samples.
  - After every navigation, resolve `frameKey` → `frameId` with
    `getFrameTree` + `collectFrameOwnersByFrameId`.
  - A key that resolves to no frame fails the hop with reason
    `frame-not-found`.
  - Replace the swallowed error with a counted `replayErrors` entry in
    `crossStateEvidence`.
- **Tests:**
  - A frameset stand-in where the menu frame gets a new `frameId` after
    reload: restoration succeeds.
  - A missing frame gives `frame-not-found`, not a silent success.

### B5 (H5). Destructive-keyword safety is blind inside privacy-masked containers

- **Where:**
  - `health-links.ts:302-314` matches keywords against `capturedText`.
  - `packages/dom-snapshot/src/health-privacy.ts:235-238` returns
    `<redacted-text>` inside `.fs-mask` and similar containers.
- **Fix:** decide safety on `composedText` (raw, read in the frame, never
  returned). Report `capturedText` as today. Apply the same change in
  `collectDiscoverableLinks`.
- **Test:** `<div class="fs-mask"><nav><a role="menuitem">Delete record</a></nav></div>`
  is `looksDestructive: true`, and its reported text is redacted.

### B6 (H6). `inaccessibleElements` is always 0

- **Where:** `packages/dom-snapshot/src/health-collector.ts:286` declares
  `universe.inaccessible`, `:383/404/426` initialise it, and `:990` reads it.
  Nothing increments it; the `INACCESSIBLE` outcome is handled at `:481`.
- **Fix:** increment `universe.inaccessible` where an element's composed
  resolution is `INACCESSIBLE` (closed root, host unreachable).
  `dom-health-scoring.ts:782-793` then gates HIGH confidence for real.
- **Test:** a closed-root fixture with 30% of controls inside gives
  `inaccessibleElements > 0` and confidence below HIGH.

### B7 (H7). Application confidence ignores page-level caps

- **Where:** `packages/browser-runtime/src/apty/application-scoring.ts:708-711`
  calls `frameConfidenceCaps(applicationFrameAccessibility, [])`.
- **Fix:**
  - Pass each page's application-frame inspection flags.
  - Carry each completed page's `confidenceCaps` (virtualization, no
    application frame readable) up to the application, deduplicated by
    reason.
- **Test:** one of three pages has no readable application frame, so the
  application confidence is capped and the cap is listed.

### B8 (H8). A frame missing from one round reads as volatility

- **Where:**
  - `dom-health-scoring.ts:737-754` compares `counts.totalElements` across
    rounds.
  - `frame-audit.ts:573` sums only the frames that answered in that round.
- **Fix:** compute the element-count delta per `frameKey` present in both
  rounds. Report missing frames as `framesMissingInRound` and keep them out
  of the delta.
- **Test:** frame 2 fails in round 2 only; volatility stays 100 and the
  missing frame is reported.

### B9 (H9). Cross-state replay counts absent elements as broken

- **Where:**
  - `application-audit.ts:220-281`, with `NOT_RESOLVED` counted as failure.
  - The sample selection, first 50 in document order:
    `health-collector.ts:112-113, 695-714`.
  - `verifyStoredSelection` (`health-selector-engine.ts:567-599`).
- **Fix (interim; Part S replaces it):**
  1. Before replaying in a frame, compute the presence fingerprint (B11's
     key without position) of every element in that frame.
  2. A sample whose key is absent gets the verdict `ABSENT`. It is excluded
     from the stability numerator and denominator, and counted in
     `crossStateEvidence.absent`.
  3. Sample by importance (controls in the main region first, then chrome),
     not document order.
- **Test:** seed page form controls replayed on a list page give `ABSENT`, not
  `NOT_RESOLVED`. The header search box, present on both, gives
  `DIRECT_STABLE`.

### B10 (H10). The score assumes an idealised configuration

- **Where:**
  - `packages/dom-snapshot/src/health-audit-profile.ts` (`AUDIT_DES_CONFIG`)
    is always used (`health-collector.ts:66, 858`).
  - `selectorConfiguration.source` is always `"default"`
    (`dom-health-scoring.ts:250`).
- **Fix (D-DR2):**
  - Add `selectionProfile: "apty-default" | "assumed-configured"` to the
    collector options and messages, defaulting to `"apty-default"` (5.x
    `DEFAULT_IGNORE` + `DEFAULT_PRIORITY`, `health-attribute-classification.ts`).
  - Keep `AUDIT_DES_CONFIG` as `"assumed-configured"`.
  - Record the profile in the result, show it in the breakdown, and include
    it in the validation bundle.
  - Part F adds `"tenant"` and `"proposed"`.
- **Test:** a page whose controls have ids `mat-input-0` … `mat-input-3` and a
  reload that renumbers them: with `apty-default` the selectors use those ids.
  Part S uses this fixture for D1.

### B11. Element fingerprint uses `nth-child`

This is not one of the 17 bugs, but B9 and B12 depend on it.

- **Where:** `health-selector-engine.ts:310-335` (`computeElementFingerprint`).
- **Fix:**
  - Drop `nth-child` from the fingerprint.
  - Add the accessible-name hash and the nearest-landmark hash (the B9
    presence key).
  - Where several rendered elements share a fingerprint, keep them as a group
    with an ordinal tie-break, and do not exclude them from the denominator
    (`health-collector.ts:515-521`).
  - Swapping two siblings now gives `POSITIONAL_STABLE` or `WRONG_TARGET`,
    not new + detached.
- **Test:** two siblings swapped between rounds; the swapped element's
  stored `nth-of-type` selector reports a positional or wrong-target verdict.

### B12 (C1). `name`-value rules do nothing in 5.x

- **Where:**
  - `packages/browser-runtime/src/apty/dom-config/apty-export.ts:72-83`
    writes key `name`.
  - apty-dap `rule-node-to-snippet.helpers.ts:76, 115` treats key `name` as
    an attribute-name test.
- **Fix (D-DR7):**
  - In `generate-rules.ts`, an Attribute Value condition whose attribute is
    `name` or `selection` is not written. The attribute goes to **Needs manual
    review** with the reason ("5.x reads key `name` as an attribute-name
    test") and the alternative: a Partial Selector row for `name` when a
    pattern exists.
  - `toAptyCondition` asserts that it never receives one.
  - Add a note for the 5.x owners in `dom-config.md`, "Open questions".
- **Test:** `name Regex ^j_idt\d+$` is not in `rules`; it is in manual review
  with the reason. The export evaluator in `apty-export.test.ts:28` gets a
  sample with a real `name` attribute, which fails before the fix.

### B13 (C2). Verified-stable values are ignored on shape alone

- **Where:**
  - `dom-config/classify.ts:296-303`: a pattern match wins over
    verification.
  - `generate-rules.ts:265`: the over-breadth guard reads only the `stable`
    bucket.
- **Fix:** in `classify.ts`, a value present unchanged in every eligible run,
  with at least two runs compared (`verified`), is `stable` with
  `patternShape: true`, never `pattern`. Pattern applies only to unverified
  values, and the over-breadth guard also reads verified values from every
  bucket.
- **Test:** `col-md-6` and `col-md-4`, plus `step1` and `step2`, identical in
  two runs, produce no main rule. In one run only, the pattern rule stays in
  review.

### B14 (C3). `maxZIndex` exported as a default

- **Where:** `apty-export.ts:130`.
- **Fix (D-DR6):** omit `maxZIndex` from the export. Keep it in the report
  as information with the note "5.x stores but does not read `maxZIndex`".
  Confirm the claim in apty-dap: grep for readers of `maxZIndex` outside
  schema, mapper and admin. Record file:line in `dom-config.md` and close
  that open question in `docs/STATUS.md`.
- **Test:** the export has no `maxZIndex` key.

### B15 (C4). Debounce counts the bursts of elements proposed for ignoring

- **Where:**
  - `dom-config/derive-settings.ts:405-440` (`deriveDebounce`) uses every
    burst.
  - `MutationBurst` (`packages/dom-snapshot/src/dom-profile-types.ts:65-68`)
    has no sources.
- **Fix:**
  1. The probe (`dom-snapshot/src/dom-config-probe.ts`) records, per burst,
     the ids of the `mutationSources` that took part (`sourceIds: number[]`,
     capped at 20).
  2. `deriveDebounce` takes the proposed Ignore DOM events and recomputes each
     burst's duration from the callbacks of non-ignored sources. A burst left
     empty is dropped.
  3. Old probes without `sourceIds` keep today's behaviour, with a warning.
- **Test:** a 60 Hz spinner plus one 300 ms form re-render gives a debounce of
  360 ms, not 1500.

### B16 (C5). The kept capture holds raw page data

- **Where:** `apps/browser-extension/src/components/investigation/dom-config/capture-keeper.ts:4-5`
  claims redaction. The capture holds raw attribute values, kept 30 days in
  `apty-dom-config-db`.
- **Fix (D-DR8):**
  - Before writing, minimise the capture. Values that pass the D3 identifier
    check (`value-shapes.ts`) stay. Others become
    `#h:<fnv1a(salt+value)>:<shapeClass>`, where the salt is generated per
    capture and stored with it, and the shape class is one of `digits`,
    `hex`, `guid`, `url`, `text`, `pii`.
  - Distinctness, counts and diffs are preserved, so a re-run analysis gives
    the same rules (rules only ever use identifier-shaped literals).
  - Fix the comment.
- **Tests:**
  - A capture with an email in `title` and a name in `aria-label` stores
    neither.
  - `buildReportFromCapture` on the minimised capture gives byte-identical
    rules.

### B17 (C6). Ignored-root walk is synchronous and uncapped

- **Where:** `packages/dom-snapshot/src/dom-profile-collector.ts:183`
  (`findIgnoredRoots` before the budgeted walk). `walkComposedTree`
  materialises `querySelectorAll("*")` (`composed-tree.ts:58-61`).
- **Fix:**
  - Detect ignored roots during the single budgeted walk: on entering an
    element that matches, record it and skip the subtree.
  - Make `walkComposedTree` a generator over a `TreeWalker` per root.
  - Apply the same change to the probe's `countUpTo`, so it stops at the cap.
- **Test:** a 200,000-element page with `maxTotalElements: 50_000` yields
  under the slice budget, and the ignored roots are still found.

### B18 (C7). Attribute priority admits non-target attributes and drops the preset

- **Where:** `dom-config/derive-settings.ts:123-165`. `isStateAttribute`
  (`classify.ts:108-110`) excludes every `aria-*`, so `aria-label` is
  excluded too. A non-empty list replaces the preset (apty-dap
  `dom-config.merge.ts:35`).
- **Fix:**
  - Count only attributes on elements other than `head` and its children,
    `script`, `style` and SVG geometry. Add a `NON_TARGET_ATTRIBUTES` set:
    `d`, `points`, `viewBox`, `transform`, `fill`, `stroke`, `integrity`,
    `crossorigin`, `rel`, `charset`, `content`, `xmlns`.
  - Narrow `isStateAttribute` to state `aria-*` names (design, section 5.1,
    row 9).
  - Allow `aria-label` when verified stable and the capture is single-locale.
  - When the application type's preset priority is known, export
    `proposed ∪ preset` (at most 8) and show which items came from the
    preset.
- **Test:** a page with SVG icons and an SRI script: `d` and `integrity` are
  not in priority. A stable `aria-label` on buttons is.

### B19. Doc and prompt drift

- `DECISIONS.md` row and `docs/archive/DECISIONS.md:388`: "two snapshots"
  becomes three (`dom-health.ts:48`), until Part S replaces the rounds.
- `dom-health-architecture.md` lines 418–425 say history-API evidence
  promotes a "same" click to a new state. Make the code do it
  (`application-crawl.ts:973-993`: a `same` comparison with a non-zero
  history delta becomes `different`, with `transitionReason: "history-api"`),
  or change the doc; the doc's version is the owner's earlier decision, so
  implement it and add a test.
- `packages/browser-runtime/src/tools/dom-health.ts:106` and the comment at
  `dom-health-scoring.ts:206-209` say `INCOMPLETE_EVIDENCE` can carry a
  score. It never does (`application-scoring.ts:646`). Fix both texts.
- The collector header (`health-collector.ts:12-14`) claims the fingerprint
  has an accessible-name sample. After B11 it is true; check the wording.

**Part B is done when** every test above fails on `7d6e9ef` and passes on the
branch, `pnpm preflight` is green, and the DOM Health and DOM Config E2E files
pass. Then open the Part B PR.

## Part F: foundations

### F1. Element evidence and correlation keys

- New: `packages/dom-snapshot/src/element-evidence.ts`, with
  `collectElementRecords(root, options)` as in the design, section 3.
  - Interactive detection as in the design. Add the click-listener flag via
    the MAIN-world page hooks (`page-hooks.ts`): wrap
    `EventTarget.prototype.addEventListener` for `click`, `mousedown` and
    `pointerdown`, and mark the element with a `WeakSet` that the isolated
    world queries through a DOM event, as the `pushState` counter does.
  - `CorrelationKey`: the parts in the design, hashed with a per-capture salt
    passed in by the caller.
  - Groups and ordinals for colliding keys.
- `health-collector.ts` and `dom-profile-collector.ts` call it once per frame;
  the B11 fingerprint becomes a view of the key.
- Tests: key stable across reload with renumbered ids; key differs for two
  "Edit" buttons in different landmarks; rows form one group.

### F2. One dynamic-value module

- New: `packages/dom-snapshot/src/value-dynamics.ts`. It exports:
  - `shapeOf(value)`;
  - `predictedDynamicKind(name, value)`, returning `framework-counter`,
    `build-hash`, `record`, `session`, `version` or `null`;
  - `aptyIsValueDynamic`, kept verbatim from 5.x for faithful simulation;
  - the shape table from the design, section 5.1, row 6. Each entry carries
    `source` and `evidence` (`measured` / `repository` / `unverified`), as
    `ignored-roots.ts` does.
- Replace `looksDynamic` (`health-dynamic.ts`), the record regexes in
  `classify.ts:132-144`, and `isValueDynamic` uses that are not
  simulation. Keep the old names as thin re-exports for one release.
- Tests: a table test of 40+ values, at least
  `j_idt42 mat-input-0 ui-id-7 gwt-uid-12 x-auto-45 radix-:r5: :R2a6:
  headlessui-menu-button-:r3: ember123 :r1: ext-gen1234 css-1x2y3z sc-bdVaJa
  jss12 makeStyles-root-12 svelte-1abc2de data-v-1a2b3c4d _ngcontent-ng-c1137`,
  plus the negatives `btn-primary save-btn order-2024 col-md-6 MuiButton-root`.

### F3. The 5.x config compiler and merge, interpreted

- New: `packages/dom-snapshot/src/apty-engine/config-compiler.ts`. It turns a
  `DOMConfigSchema`-shaped object into a `DesConfig`:
  - Ignore `RuleNode` trees are interpreted per `(name, value)`, with 5.x
    semantics: key `name`/`selection` tests the name; `className` means
    `class`; Contains, Does not contain and Regex are unescaped regexes with
    no flags; In and Not in are lists; OR at the root; a class rule tests the
    whole class string.
  - Partial rows group by attribute, try regexes in order, return capture
    group 1 or the whole match, and run before the ignores.
  - The priority list, plus the overridable defaults.
  - Scope roots.
- New: `apty-engine/merge.ts`, a port of `mergeDomConfig` (OR rule trees;
  first non-empty priority, partial and scope; OR `frameSelectorTagOnly`).
- Move `apty-selector.ts` and `des-engine.ts` under `apty-engine/`, with
  re-exports at the old paths.
- Tests: the semantics table from apty-dap
  `rule-node-to-snippet.helpers.spec.ts`, ported case by case (read-only
  source; cite file:line in each test name).

### F4. Engine parity vectors

- New: `tooling/scripts/apty-engine-vectors.mjs <path-to-apty-dap>`. It runs
  apty-dap's `createSelector` and `getIdentifiedElement` (built from its
  `packages/libs/client/element-identification`) in jsdom on every fixture in
  `packages/dom-snapshot/src/__tests__/fixtures/apty-engine/*.html`, under
  each config in `configs.json`. It writes `apty-engine-vectors.json` with the
  apty-dap commit.
- New fixtures: plain ids, digit ids, partial selectors, shadow chains (open
  and closed), frames, `:has()` cases, tables of identical rows, and one page
  past 1,000 elements.
- Test: the port reproduces every vector's selector string and lookup result.
- If apty-dap is not available, commit the script, the fixtures and the test
  marked `it.todo`, and mark F4 partial.

### F5. Run types and fresh-document proof

- New: `packages/browser-runtime/src/apty/dom-evidence/`. Move
  `dom-config/crawl.ts` and `dom-config/collect-state-profile.ts` here (the
  `chrome.*` parts), with re-exports.
- Run types `initial`, `fresh-document`, `sibling-record`, `new-session`,
  `next-build`, `second-locale`, and `repeat`:
  - Each run records the frame's `performance.timeOrigin` and
    `navigation.type`.
  - `fresh-document` requires a changed `timeOrigin`; otherwise the run is
    `repeat` with reason `same-document`. This fixes hash routes, where
    `tabs.update` does not reload.
- `sibling-record`: for a state reached by URL whose `urlTemplate` has `:id`
  or `:tenant` segments, pick a second discovered URL with the same template
  (deterministic: the lowest in code-unit order). For a click state, the UI
  asks the SE.
- `new-session` and `next-build`: imported capture files (schema-versioned;
  `import-profile.ts` validates them), matched to states by RouteKey.
- Tests: hash-route fixture gives `repeat`, not `fresh-document`; the
  sibling-record pick is deterministic.

**Part F is done when** F1–F5 pass, DOM Config and DOM Health give the same
results as Part B on the existing fixtures (except for documented key
changes), and `pnpm preflight` is green. Then open the Part F PR.

## Part V: verifier and DOM Config generation v2

### V1. In-frame verify capture and replay

- New: `packages/dom-snapshot/src/verify-in-frame.ts`.
  - `captureSelections(doc, configs: CompiledConfig[], records)`: for each
    element record, the stored selection per config. Only configs that can
    affect the element are computed (design, section 5.3, step 1).
  - `replaySelections(doc, stored, records)`: verdicts with the presence check
    (`ABSENT`).
- New frame-responder messages: `dom-verify-capture` and `dom-verify-replay`,
  addressed by `frameId` and resolved from `frameKey`.
- Budget: 4,000 elements and 64 configs per call. Partial results are
  labelled.

### V2. Classification v2 and rule selection

- `classify.ts`: the buckets and precedence of the design, section 5.1,
  using F1's element diffs (`element-diff` is now reachable) and F2's shapes.
- New: `packages/browser-runtime/src/apty/dom-verify/`:
  - `plan.ts` (pure): which candidates to test where.
  - `select-rules.ts` (pure): accept, review or reject by rescued and harmed,
    with the combined pass and the at-most-2-pass removal.
  - `sweep.ts`: two fresh-document visits per state; V1 calls.
- The report adds, per rule, `verification: { rescued, harmed, status,
  states }`. The UI shows it next to each rule.

### V3. Export v2 and merge preview

- `toAptyDomConfig` exports accepted rules, plus ticked review rules. It
  checks expressibility (B12), writes `null` for unmeasured values, and
  omits `maxZIndex`.
- The report adds `effectiveConfig`: the F3 merge of the selected preset (or
  an imported tenant config) with the overrides. The UI shows it beside the
  overrides, and warns when a partial row replaces a preset function.
- A setting can import the tenant's current DOM config JSON (pasted). It
  becomes the Baseline.

### V4. Drift run

- "Check for drift" on the DOM Config page, with a kept capture and a
  verified proposal: captures the current states as `next-build` runs,
  replays the stored Configured selections, and lists the elements that would
  break, per state.
- Tests: fixture release A → B with rebuilt CSS-in-JS classes; drift lists
  the class-anchored selectors.

**Part V is done when** V1–V4 pass and the E2E `dom-config-*.e2e.test.mjs`
files cover a crawl, a verify sweep and an export whose rules are all
`accepted` or `review`. Then open the Part V PR.

## Part S: the DOM Readiness score

### S1. Metrics

- New: `packages/browser-runtime/src/apty/dom-readiness/metrics.ts` (pure):
  D1–D6 exactly as in the design, sections 4.3–4.8, each returning
  `{ value, numerator, denominator, exclusions, notMeasured? }`.
- New: `thresholds.ts`, a registry with every coefficient in the design
  (weights, credit table, q table, α, τ bounds, ν divisor, `n` and `k` rules),
  each `verified: false`.

### S2. Gates

- `gates.ts`: G1–G5.
- CSP: from the network capture when it is on (`peekTabRequests`), else
  `meta[http-equiv=Content-Security-Policy]`; `unverified` otherwise. The
  Apty script host comes from settings (default: Apty's CDN host already in
  `apty-cdn-source.ts`).

### S3. Confidence, evidence and effort

- `confidence.ts`: the design, section 4.10, reusing `determineEvidenceState`
  and `isScoreMeaningful`.
- `effort.ts`: section 4.11.

### S4. Baseline and Configured

- `score.ts` runs the metrics under the Baseline config and, when Part V
  verified a proposal, under Configured.
- The result:
  - keeps `score` and `grade` for compatibility (Configured when present,
    else Baseline);
  - adds `baseline`, `configured`, `uplift`, `gates`, `effort`, `dimensions`
    and `runTypesMeasured`.
- The single-page check becomes the Quick scan (D-DR1). It takes R0 and, when
  the SE allows the tab to reload, R1, which gives D1.
- Remove the 0/800/2000 ms rounds from scoring. Keep one settle read, used
  only to report volatility.
- **[rev]** Keep the legacy kernels in `dom-health-scoring.ts` and
  `application-scoring.ts` until `domReadinessV2` is on by default (S7,
  D-DR10). Keep evidence-state gating, frame roles, inventories and
  redaction.

### S5. UI

- DOM Health page:
  - "Baseline → Configured" headline with the grade, gates first when
    present;
  - the six dimensions with numerator and denominator;
  - run types measured (a small matrix of states × run types);
  - effort with editable minutes;
  - "Quick scan" labelled as such.
- "Use DOM Config's proposal" when one is held (D-DR9).
- The DOM Config page offers "Score this proposal".
- Every string through i18n (`en.json` only; the UI is English-only); accessibility checks as
  in `docs/development/accessibility.md`.

### S6. Tools and bundle

- `run_dom_health_audit` and `run_application_dom_health_audit`: new fields,
  and a description that matches the code (B19).
- Add `deploymentMode` (`extension` / `injected`) to both tools.
- The validation bundle carries dimensions, gates, run types and the
  thresholds in effect.

**Part S is done when** S1–S6 pass, the six application-shape E2E files
(`dom-health-apps-*.e2e.test.mjs`) assert a Baseline and a Configured score
and the gates, and the Quick scan never shows a grade without R1. Then open
the Part S PR.

## Part K: calibration

### K1. Corpus

- `tooling/e2e/fixtures/dom-readiness/<framework>/{a,b}/`: the eight shapes in
  the design, section 6, each a small static app with a release A and a
  release B.
- Each includes the listed release changes. Redacted, synthetic content only.

### K2. Ground truth and fit

- `tooling/scripts/dom-readiness-calibrate.mjs`:
  1. Run the capture on A, store the 5.x selections under Baseline and under
     the verified proposal.
  2. Replay them on B, and label each element broke or survived.
  3. Fit a logistic model on the per-element features behind D1–D6, with
     leave-one-framework-out evaluation.
  4. Write `docs/development/dom-readiness-calibration.md` with AUC, expected
     calibration error, the fitted weights and the corpus version.
- Update `thresholds.ts`: fitted values with `verified: true` and the corpus
  version. Unchanged values stay `verified: false`.

### K3. Tenant data contract

- Draft, in `docs/development/dom-readiness-calibration.md`, the data
  contract to request from the 5.x analytics owners: per step, per release,
  the counts of `STEP_BROKEN` and element-not-found, the stored selector, and
  the application id. No user data.
- Mark it **Proposed**. The tenant fit waits for that data.

**Part K is done when** the corpus runs in CI as an E2E file, the
calibration report is committed, and the registry reflects it. Then open the
Part K PR.

## Acceptance checks

- [ ] B1–B19: each regression test fails on the base and passes after.
- [ ] A 15-page link-only site in `application-safe` mode has a numeric score (B1).
- [ ] No click resolves to more than one element, and safety is checked on the clicked element (B2).
- [ ] Coverage counts crawl-limit leftovers (B3).
- [ ] Restoration succeeds on the frameset stand-in after reload (B4).
- [ ] The DOM Config export contains no `name`-value rule and no `maxZIndex` (B12, B14).
- [ ] `col-md-6`, stable in two runs, produces no main rule (B13).
- [ ] The kept capture in IndexedDB contains no email or name from the fixture (B16).
- [ ] The engine port matches every apty-dap vector (F4), or F4 is marked partial with the command to finish it.
- [ ] Hash-route reloads are labelled `repeat`, never `fresh-document` (F5).
- [ ] Every exported rule carries a verification status; no default-on rule has `harmed > 0` (V2).
- [ ] DOM Health shows Baseline and Configured, gates first, and no grade without fresh-document evidence (S4, S5).
- [ ] Weights and thresholds live in a registry; fitted ones say `verified: true` with the corpus version (K2).
- [ ] `pnpm preflight` is green on every PR; the E2E files named below pass.
- [ ] Docs updated: `dom-config.md`, `dom-health-architecture.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `DECISIONS.md`, `docs/STATUS.md`.
- [ ] A PR is open for every completed part, with the body this file asks for.

## How to test

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm preflight
```

```bash
pnpm --filter @apty/dom-snapshot test
```

```bash
pnpm --filter @apty/browser-runtime test -- src/apty/dom-config src/apty/dom-health src/apty/application src/apty/dom-verify src/apty/dom-readiness
```

```bash
pnpm build && node --test --test-timeout=180000 --test-concurrency=1 tooling/e2e/dom-health-*.e2e.test.mjs tooling/e2e/dom-config-*.e2e.test.mjs
```

The browser-runtime suites resolve `@apty/dom-snapshot`,
`@apty/agent-core` and `@apty/debug-contract` from their `dist/`. Build those
packages first (`pnpm -r --filter "./packages/*" build`); `pnpm preflight`
does not build them.

## Out of scope

- Any change to apty-dap or apty-assist. Upstream issues found while reading
  go in `dom-config.md`, "Open questions", for the 5.x owners. They are:
  - the `name` key ambiguity;
  - `maxZIndex` unused;
  - the shadow-host fallback to `document`;
  - Ignore DOM events treating negations as positive.
- A scored fallback in the 5.x player. This recommendation is for the 5.x
  owners, not this repository.
- Tenant calibration before the K3 data contract is agreed.
- Narrowing `<all_urls>`.

## Status

Started 5 Dec 2026; implemented 13 Dec 2026 on one branch,
`claude/sleepy-bell-2htm7c`, in one PR
([#137](https://github.com/Parthu-work/apty-super-hero/pull/137)), as
[`MASTER-DR1.md`](MASTER-DR1.md) asks. Everything new is behind the org
policy flag `domReadinessV2`, off by default. Decisions D-DR1 to D-DR12
([`decisions.md`](decisions.md)) are proposed, not confirmed.

| Part | State | Notes |
|---|---|---|
| B | done | B1–B19, each with a regression test. B10 keeps the legacy kernel and labels the assumed profile (`legacy-b10`). |
| F | done | F4 engine parity: 1188 of 1188 vectors in Chromium. |
| V | done | Frame messages for the sweep are `dom-config-verify-capture` and `dom-config-verify-replay`; DOM Readiness uses `dom-verify-capture` and `dom-verify-replay`. Rescue and harm follow D-DR12. Click-only states are verified by loading their nearest URL-addressable ancestor fresh and replaying the crawl's recorded click path with its safety checks (B2, B4, B5), confirmed by state fingerprint; hand-added pages are verified when their kept URL, loaded fresh, shows the captured fingerprint. Otherwise the state is not verified with a reason (`click-path-failed`, `state-not-confirmed`, `needs-se-steps`, `no-path`); drift replays the same paths. Hand-added states no URL reopens are reached by the SE's recorded clicks (recorded paths, with `path-needs-typing`, `path-unsafe-step` and `path-start-unknown` when one is not replayed). |
| S | done | The Baseline is the application type's 5.x preset (generated from apty-dap by `tooling/scripts/apty-application-presets.mjs`) with the imported tenant config merged over it, chosen once and shared by DOM Config and DOM Health's readiness section. axe runs on the new screens in both themes (`a11y-dom-readiness-*`). |
| K | partial | K1–K4 done on the synthetic corpus. Weights are synthetic and provisional (designed AUC 0.56, fitted 0.31 out of fold); `thresholds.ts` is unchanged until real tenant data exists under the K3 contract. The real-tenant pilot (K4, D-DR11) has not run; its record format and report script are ready ([`dom-readiness-pilot.md`](../../development/dom-readiness-pilot.md)). |

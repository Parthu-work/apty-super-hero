# MASTER PROMPT: DOM Readiness DR1 (DOM Config + DOM Health)

8 Dec 2026 · Apty Customer Success

Paste everything below the line into a new Claude Code session that has
`Parthu-work/apty-super-hero` checked out. The prompt is the complete
mandate for the session. [`FIXES-DR1.md`](FIXES-DR1.md) holds the per-package
detail, and [`dom-readiness-design.md`](../../development/dom-readiness-design.md)
holds the target design. This prompt decides how the work runs, in what
order, to what standard, and how it is handed over.

---

## 0. Role and mission

You are the senior engineer who owns DOM Readiness in `apty-super-hero`.
Solution Engineers (SEs) use two features before they build Apty guides on a
client's application:

- **DOM Config** (automatic DOM analysis) crawls the application, finds
  dynamic attribute values, and exports a 5.x `DOMConfigSchema` (ignore
  rules, partial selectors, attribute priority, settings).
- **DOM Health** scores how reliably the Apty 5.x player will find elements
  on that application.

A review on 5 Dec 2026 found three problems:

1. The score is not measured across reloads.
2. Generated rules are never verified with the engine that runs them, and
   some do nothing in 5.x.
3. There are 17 correctness bugs.

Your mission is to deliver, in five reviewed pull requests:

1. every bug fixed, each with a regression test that fails before the fix
   and passes after it;
2. one shared evidence capture with proven fresh-document runs;
3. a verifier that keeps only the DOM Config rules that measurably help and
   never harm;
4. the **DOM Readiness score**: six dimensions, five gates, Baseline →
   Configured, confidence and SE effort;
5. a calibration corpus that turns the provisional weights into fitted ones.

Do the work. Do not stop at a plan, and do not ask for permission between
work packages. Stop only where section 9 says to.

## 1. Repositories and access

| Repository | Access | Use |
|---|---|---|
| `Parthu-work/apty-super-hero` | read/write, on the branches below only | all changes |
| `aptyInc/apty-dap` (5.x) | **read-only** | the engine, config compiler and merge you must simulate exactly |
| `aptyInc/apty-assist` (4.x) | **read-only** | historical context only |

**Never** edit, commit, push or open a PR on apty-dap or apty-assist, not even
a comment. If they are not checked out next to super-hero, clone them
read-only (shallow is fine) at apty-dap `1461e102` or later. Upstream issues
you find go into `docs/development/dom-config.md` → "Open questions", for the
5.x owners.

The apty-dap files you will read most:

- `packages/libs/client/element-identification/`: `createSelector`,
  `getIdentifiedElement`, `isValueDynamic`, defaults.
- `packages/libs/client/tool-items-schema/src/helpers/rule-node-to-snippet.helpers.ts`
  (+ `.spec.ts`): how rule trees become ignore functions. Key `name` and key
  `selection` test the attribute **name** (lines ~76 and ~115).
- `packages/libs/shared/contracts/src/accounts/application-config/`:
  `dom-config.merge.ts` (+ spec), `application-config.schema.ts`,
  `partial-selector-conditions.ts`.

## 2. Read first, in this order (and again after any context compaction)

1. `CLAUDE.md`, `CONTRIBUTING.md` (package boundaries, logging, privacy).
2. `docs/STATUS.md`: the "Open" table has a DOM Readiness DR1 row.
3. `docs/development/dom-readiness-design.md`: **the target. When this
   prompt, FIXES-DR1.md and the design disagree, the design wins.** Fix the
   prompt file in the same commit.
4. `docs/tasks/dom-readiness/FIXES-DR1.md`: every work package with file:line,
   fix and test.
5. `docs/development/dom-config.md` and
   `docs/development/dom-health-architecture.md`, by section, as each package
   needs them.

If `docs/development/dom-readiness-design.md` is not on `main` yet, fetch
branch `claude/sleepy-bell-2htm7c` (PR #137) and read both files from there:
`git show origin/claude/sleepy-bell-2htm7c:<path>`. Start Part B from `main`
regardless; the docs come in through PR #137.

Never read minified bundles, `dist/assets`, source maps or lockfiles. Open
long files by line range.

## 3. Environment setup

```bash
pnpm install --frozen-lockfile
pnpm -r --filter "./packages/*" build
```

- The browser-runtime tests resolve `@apty/dom-snapshot`, `@apty/agent-core`
  and `@apty/debug-contract` from their `dist/`. Build those packages before
  running browser-runtime tests, and rebuild `dom-snapshot` after every
  change to it. `pnpm preflight` does **not** build them.
- E2E needs Chromium. Use the pre-installed browser; never run `playwright
  install`. If no Chromium is available, mark the E2E items partial and give
  the command that finishes them.
- `pnpm install` installs a pre-push hook. Leave it in place, and do not
  bypass it with `--no-verify`.

## 4. How to run each work package (the loop)

For every package (B1, B2, …, K3):

1. **Re-read** its section in FIXES-DR1.md and the design sections it cites.
   Open the cited lines and confirm they still say what the prompt says. If
   the code moved, follow the code and note the new line in the PR body.
2. **Write the regression test first**, co-located (`*.test.ts` next to the
   source), in Vitest, following the mocks and fixtures of the neighbouring
   tests.
3. **Prove the test fails on the base.** Run it and keep the failing output.
   A test that passes before the fix does not prove the bug; strengthen it.
   For new modules (Part F onwards) the "before" is a missing module, which
   is fine.
4. **Fix** with the smallest change that matches the design. Do not change
   anything else; anything noticed but not changed goes in the PR body under
   "Observed, not changed".
5. **Run** the package's tests, then the affected packages' suites, then
   `pnpm typecheck` and `pnpm lint`.
6. **Update the docs** that describe the behaviour you changed, in the same
   commit (section 6, last bullet).
7. **Commit** once per package, green on its own:

   ```
   DR1 <id>: <imperative summary>

   <what was wrong, with file:line on the base>
   <what changed>
   Test: <test file> › <test name> (failed on base, passes now)
   ```

Never weaken, skip or delete a failing test to get green. Never use
`it.skip` or `it.only`. `it.todo` is allowed only where this prompt says so
(F4 without apty-dap).

## 5. Parts, branches and pull requests

Run the parts in this order. Each part is its own branch and its own PR
against `main`:

| Part | Branch | Packages | Depends on |
|---|---|---|---|
| B: bugs and doc drift | `claude/dom-dr1-bugfixes` | B1–B19 | `main` |
| F: foundations | `claude/dom-dr1-foundations` | F1–F5 | B |
| V: verifier + DOM Config v2 | `claude/dom-dr1-verifier` | V1–V4 | F |
| S: DOM Readiness score | `claude/dom-dr1-score-v2` | S1–S6 | F, V |
| K: calibration | `claude/dom-dr1-calibration` | K1–K3 | S |

- Start each part from the latest `origin/main` when the previous part's PR
  has merged. If it has not, **stack**: branch from the previous part's
  branch and open the PR with `base` set to that branch. Say so in the first
  line of the PR body. When the lower PR merges, rebase onto `main` (no merge
  commits) and retarget the PR to `main`.
- If the session forces another branch name, use it and keep the part letter
  in the PR title.
- **Raise a PR for every part** as soon as its "done when" checks pass. Push
  with `git push -u origin <branch>`, retrying network failures up to 4 times
  with backoff. Use `gh pr create`. Where only the REST API works:

  ```bash
  gh api -X POST repos/Parthu-work/apty-super-hero/pulls -f title="DOM Readiness DR1 Part B: <summary>" -f head=<branch> -f base=main -F body=@pr-body.md
  ```

- **PR title:** `DOM Readiness DR1 Part <letter>: <summary>`.
- **PR body** (the repository has no PR template):
  1. Stack note, if stacked.
  2. Summary: two to four sentences on what the SE gets from this part.
  3. Work packages: a table with id, one-line change, commit SHA and test
     file.
  4. Acceptance checks for the part: each ticked, or marked **partial** with
     the reason and the command that finishes it.
  5. Commands run and their result lines: `pnpm preflight`, the package
     suites, the E2E files.
  6. Score change on the fixtures (before → after) whenever the part changes
     scoring or generated rules.
  7. Owner decisions recorded as Proposed in this part (D-DR ids).
  8. Observed, not changed.
  9. Links to FIXES-DR1.md and this file.
- **Never merge your own PR**, approve it, or push to `main`.
- After opening a PR, update the Status table in FIXES-DR1.md (part, branch,
  PR link, state), and the DR1 row in `docs/STATUS.md`. Push that commit to
  the same branch.
- Then continue with the next part (stacked if needed). Do not wait for
  review unless section 9 applies.

## 6. Hard rules (break none)

- **Package boundaries.** `@apty/dom-snapshot` is a leaf with DOM-only code
  and no `chrome.*`. `chrome.*` lives in `@apty/browser-runtime` or
  `apps/browser-extension`. `@apty/ui` never imports `@apty/browser-runtime`.
- **Style.** Plain objects with TypeScript types, not classes, for new code
  (existing classes such as `StateGraph` may stay). Comments only for a
  non-obvious why.
- **No `eval`, no `new Function`, no string-built code.** The 5.x config is
  interpreted.
- **Determinism.** Pure modules take no clock and no randomness. Salts, ids
  and times are inputs. The same capture gives byte-identical output.
- **Privacy** (output can reach an LLM, and client data may be healthcare
  data):
  - nothing new leaves a frame that `redactDomHealthOutput` would not allow;
  - accessible names and text in keys are salted hashes;
  - raw text is used in the frame only, for decisions such as
    destructive-keyword checks, and is never returned;
  - logs carry no page content;
  - fixtures are synthetic and redacted;
  - no customer data in the repository.
- **Clicking.**
  - Only `application-deep` mode clicks.
  - Nothing submits a form, types, or follows a destructive control.
  - Every click is re-verified **on the exact element about to be clicked**:
    one match, the safety check recomputed on that element, and the
    `targetId` equal. Otherwise it is refused with a reason.
- **Thresholds.** Every coefficient goes in a registry
  (`dom-health-thresholds.ts`, or the new `dom-readiness/thresholds.ts`) with
  `default`, `min`, `max`, `verified` and a source comment. No magic numbers
  in scoring code.
- **Faithful simulation.** Anything that predicts 5.x behaviour (selector
  capture, lookup, ignore compilation, merge) is a port checked against
  apty-dap source or parity vectors, never a guess. Cite apty-dap file:line
  in test names.
- **Docs move with code.** Update `docs/development/dom-config.md`,
  `docs/development/dom-health-architecture.md`, `ARCHITECTURE.md`,
  `CHANGELOG.md` (Unreleased) and `DECISIONS.md` whenever behaviour changes.
  Record each owner decision D-DR1 to D-DR9 as **Proposed** in `DECISIONS.md`
  in the first commit of the part that implements it.

## 7. The work

The full detail of every package (where, fix, test) is in FIXES-DR1.md.
This section holds what you must not get wrong.

### Part B: bugs and drift (fix on today's architecture)

| Id | Defect | Fix in one line | Must-pass test |
|---|---|---|---|
| B1 (H1) | Safe mode yields `INCOMPLETE_EVIDENCE` on any `<nav>` site: `a`/`li` nav items become `not-discovered` | Drop candidates that wrap an already-discovered `href`. `skipLinkClicks` is the default. Dedupe by path and text hash. The new `not-explored-by-mode` status does not count toward INCOMPLETE | 15-page link site in safe mode has a numeric score |
| B2 (H2) | Clicks can hit another element with the same 6-level path | Root-anchored full path with shadow hops; `targetId` hash; `querySelectorAll` needs exactly 1 match; safety recomputed on the resolved element | "Open" in toolbar 2 never clicks "Delete" in toolbar 1 |
| B3 (H3) | Crawl-limit leftovers are invisible in application coverage | `unexplored` → `not-explored` rows; a limit with queued work caps confidence at MEDIUM | 100 links, `maxPages: 15` → 85 rows, 15% coverage |
| B4 (H4) | Replay uses stale `frameId`s; errors swallowed | Store `frameKey`; resolve to `frameId` after each navigation; `frame-not-found`; count `replayErrors` | Frameset stand-in restores after reload |
| B5 (H5) | Destructive keywords not seen inside `.fs-mask` (text redacted before the check) | Decide on raw `composedText` in the frame; report `capturedText` | Masked "Delete record" is destructive and its text is redacted |
| B6 (H6) | `inaccessibleElements` is always 0 | Increment on `INACCESSIBLE` resolution | Closed-root fixture gives > 0, confidence < HIGH |
| B7 (H7) | Application confidence ignores page caps | Pass page frame flags; carry page `confidenceCaps` up | 1 of 3 pages unreadable → capped |
| B8 (H8) | A frame missing from one round reads as volatility | Delta per `frameKey` present in both rounds; `framesMissingInRound` | Volatility stays 100 |
| B9 (H9) | Cross-state replay counts absent elements as broken | Presence check first → `ABSENT`, excluded; sample by importance | Form controls on a list page → `ABSENT`; header search → `DIRECT_STABLE` |
| B10 (H10) | Always scored with the idealised `AUDIT_DES_CONFIG` | `selectionProfile: "apty-default"` (5.x defaults) by default, with `"assumed-configured"` labelled; record it in the result and bundle | `mat-input-N` ids used under `apty-default` |
| B11 | Fingerprint uses `nth-child` | Drop it; add hashed accessible-name and landmark; keep colliding groups | Swapped siblings → positional or wrong-target verdict |
| B12 (C1) | Rules with key `name` are a no-op in 5.x | Never written; manual review with the reason; alternative is a Partial Selector row | `name Regex ^j_idt\d+$` not in rules |
| B13 (C2) | Verified-stable values ignored on shape alone | Verified in ≥ 2 runs → stable with `patternShape: true` | `col-md-6` stable ×2 → no main rule |
| B14 (C3) | `maxZIndex` exported, though 5.x never reads it | Omit it; confirm by grep in apty-dap; record file:line | Export has no `maxZIndex` |
| B15 (C4) | Debounce counts bursts from elements proposed for ignoring | Probe records `sourceIds` per burst; recompute without ignored sources | Spinner + 300 ms re-render → 360 ms |
| B16 (C5) | Kept capture stores raw values for 30 days | Keep identifier-shaped values; hash others as `#h:<fnv1a(salt+v)>:<shape>` | No email or name stored; rules byte-identical |
| B17 (C6) | Ignored-root walk synchronous and uncapped | Detect during the budgeted walk; `TreeWalker` generator | 200k-element page yields under budget |
| B18 (C7) | Priority admits `d`/`integrity`; drops `aria-label`; replaces the preset | `NON_TARGET_ATTRIBUTES`; narrow `isStateAttribute`; export `proposed ∪ preset` (≤ 8) | `d`/`integrity` out, stable `aria-label` in |
| B19 | Doc and code drift | "two snapshots" → three; history-API "same" → `different`; `INCOMPLETE_EVIDENCE` never carries a score; collector header | Tests for the history-API rule |

**Part B is done when** each test failed on the base and passes on the
branch, `pnpm preflight` is green, and these E2E files pass:
`dom-health-*.e2e.test.mjs` and `dom-config-*.e2e.test.mjs`.

### Part F: foundations

- **F1 `element-evidence.ts`** (dom-snapshot)
  - `collectElementRecords(root, options)` → `ElementRecord[]` (design §3).
  - Interactive means:
    - the tags `a[href]`, `button`, non-hidden `input`, `select`, `textarea`,
      `summary` and `[contenteditable]`;
    - the widget roles;
    - `tabindex ≥ 0`;
    - elements with a click listener flagged by the MAIN-world hook (wrap
      `addEventListener` for `click`, `mousedown` and `pointerdown`; keep a
      `WeakSet` flag only, queried through a DOM event).
  - The **correlation key** is the salted hash of the parts below. It has
    **no position**.
    - `frameKey`;
    - the host-chain keys;
    - `tag` (+ `type`);
    - `role`;
    - the normalised accessible name;
    - the nearest landmark (role + name);
    - the nearest preceding heading;
    - a stable test attribute.
  - Colliding keys form a group with an ordinal tie-break. A match by ordinal
    is labelled `ordinal`, and groups stay in the denominator.
  - Both collectors call it once per frame. The B11 fingerprint becomes a
    view of the key.
- **F2 `value-dynamics.ts`**, the only definition of "dynamic"
  - Exports `shapeOf`, `predictedDynamicKind` and the verbatim 5.x
    `aptyIsValueDynamic`.
  - Holds a shape table with `source` and `evidence` per entry.
  - Replaces `looksDynamic` and the record regexes; old names become
    re-exports for one release.
  - The table test has 40+ cases and must include:
    - `j_idt42`, `mat-input-0`, `ui-id-7`, `gwt-uid-12`, `x-auto-45`,
      `radix-:r5:`, `:R2a6:`, `headlessui-menu-button-:r3:`, `ember123`,
      `ext-gen1234`;
    - `css-1x2y3z`, `sc-bdVaJa`, `jss12`, `makeStyles-root-12`,
      `svelte-1abc2de`, `data-v-1a2b3c4d`, `_ngcontent-ng-c1137`;
    - the negatives `btn-primary`, `save-btn`, `order-2024`, `col-md-6` and
      `MuiButton-root`.
- **F3 `apty-engine/config-compiler.ts` + `apty-engine/merge.ts`**: interpret
  `DOMConfigSchema` exactly as 5.x does.
  - Key `name` and key `selection` test the attribute name, and `className`
    means `class`.
  - Contains, Does not contain and Regex are unescaped regexes with no flags.
  - In and Not in are lists; OR at the root.
  - A class rule tests the whole class string.
  - Partial rows are grouped by attribute. They return group 1 or the whole
    match, and run before the ignores.
  - Merge rules: OR the rule trees; for priority, partial and scope the first
    non-empty wins; OR `frameSelectorTagOnly`.
  - Move `apty-selector.ts` and `des-engine.ts` under `apty-engine/` and keep
    re-exports.
  - Port apty-dap's `rule-node-to-snippet.helpers.spec.ts` and
    `dom-config.merge.spec.ts` cases one for one.
- **F4 parity vectors**
  - `tooling/scripts/apty-engine-vectors.mjs <apty-dap path>` runs the real
    5.x `createSelector` and `getIdentifiedElement` in jsdom, over:
    - fixtures with plain and digit ids;
    - partials;
    - open and closed shadow chains;
    - frames;
    - `:has()`;
    - identical rows;
    - a page of more than 1,000 elements;
    - under each config in `configs.json`.
  - It commits `apty-engine-vectors.json` with the apty-dap SHA.
  - The test requires the port to reproduce every selector string and lookup.
  - Without apty-dap, use `it.todo`, mark F4 partial and give the command.
- **F5 run types** (`browser-runtime/src/apty/dom-evidence/`)
  - The run types are `initial`, `fresh-document`, `sibling-record`,
    `new-session`, `next-build`, `second-locale` and `repeat`.
  - `fresh-document` **requires** a changed `performance.timeOrigin` and a
    `navigation.type` of `navigate` or `reload`. Otherwise the run is `repeat`
    with reason `same-document` (hash routes).
  - The sibling-record pick for URL states is deterministic (same
    `urlTemplate` with an `:id` segment, lowest in code-unit order). Click
    states prompt the SE.
  - `new-session` and `next-build` come from imported, schema-versioned
    capture files matched by RouteKey.

**Part F is done when** F1–F5 pass and DOM Config and DOM Health reproduce
Part B's fixture results, except for documented key changes.

### Part V: verifier and DOM Config generation v2

**Classification**: the first match wins (design §5.1).

| # | Bucket | Outcome |
|---|---|---|
| 1 | Noise (`DEFAULT_IGNORED_ROOTS`) | no rule |
| 2 | Covered by 5.x defaults | listed |
| 3 | Element-observed change (same correlated element, other value, independent run) | main, on |
| 4 | Set-observed change | main, on |
| 5 | **Verified stable** (same value, same element, ≥ 2 independent run types) | **kept; never overridden by any pattern or shape** |
| 6 | Predicted dynamic (F2 shape library) | review; main only if also observed changing, or a build-hash shape with no R4 run and "client deploys often" ticked |
| 7 | Digit-run pattern, unverified | review |
| 8 | Record-specific (GUID, ISO time, 5+ digits, 16+ hex), in any attribute | behind the switch |
| 9 | State-driven (`aria-expanded` and other state `aria-*`, `disabled`, `selected`, `tabindex`, `style`, state classes) | review |
| 10 | Layout-only | review |
| 11 | PII-bearing | main, shape template only |
| 12 | Stable | priority candidate |

`aria-label`, `aria-labelledby` and `aria-describedby` are identity
candidates, not state, subject to the locale rule.

**Expressibility** (before a rule is offered):

- A `name` or `selection` Attribute Value rule goes to manual review (B12).
- Class rules show their collateral.
- A partial row that replaces a preset function is warned in the merge
  preview.
- Ignore DOM events: only positive Equals and Regex on `id`, `class` and
  `tag`.

**Verification algorithm** (V1 + V2; pure selection in
`dom-verify/select-rules.ts`):

1. Per state, make two fresh-document visits.
2. In visit 1, capture `sel_B(e)` and `sel_{B+k}(e)` for every element `e`
   and every candidate `k` that can affect `e`. A candidate can affect `e`
   only if it matches an attribute or class on a level `match` considers for
   `e`, its ancestors included.
3. In visit 2, replay every stored selection with the presence check.
4. Compute:
   - `rescued(k)`: the elements whose D1 credit or `q` rises under `B+k`;
   - `harmed(k)`: the elements where either falls.
5. Decide per candidate:
   - **accept**: `rescued > 0` and `harmed = 0`;
   - **review**: `rescued ≥ 3 × harmed`, with both counts shown;
   - **reject**: everything else, with the reason.
6. Evaluate the accepted set together. While the combined harm is above 0,
   drop the rule with the smallest net benefit, for at most 2 passes.
7. The budget is 4,000 elements and 64 configs per call. Past it, the rule is
   "not verified" (review) and the result is labelled partial.

Every rule in the report carries
`verification: { rescued, harmed, status, states }`, shown next to it in the
UI.

**Settings**

| Setting | Rule |
|---|---|
| Priority | Verified-stable, on targets in `E`, not PII, never `head`/`script`/`style` or SVG geometry. Order: test attributes, `id`, `name`, `aria-label` (single-locale only), then by uniqueness. Export `proposed ∪ preset` (≤ 8), with the preset items marked |
| Debounce | `clamp(p90 × 1.2, 100, 1500)` over bursts recomputed without ignored sources |
| `maxZIndex` | never exported |
| Shadow DOM support | labelled "MutationObserver only" |
| Screen token / scope roots | a suggestion (review) when D4 < 0.8 |

**Export and drift**

- The export holds the accepted rules plus the review rules the SE ticked.
- Unmeasured values are written as `null`.
- The report shows an `effectiveConfig`: the F3 merge of the preset, or the
  pasted tenant config, with the overrides.
- "Check for drift" captures the current states as R4 and replays the stored
  Configured selections. It lists, per state, the elements and therefore the
  guide steps that would break.

**Part V is done when** V1–V4 pass, `dom-config-*.e2e.test.mjs` covers
crawl → verify → export, and every exported rule is `accepted` or ticked
`review`, with no default-on rule having `harmed > 0`.

### Part S: the DOM Readiness score

Weights: D1 30, D2 25, D3 15, D4 10, D5 10, D6 10 (registry,
`verified: false`). The score is `Score_C = round(Σ weight_d × D_d / 100)`,
computed for Baseline `B` and for Configured `B+K*`.

Notation:

- `E` is the set of rendered application-frame elements, not noise,
  deduplicated across states. Chrome is counted once per application.
- `w(e)`: `control` 1.0, `chrome` 0.5, `repeated` 1.0 for the first 3
  members of a group and 0.25 after that.

| Dim | Formula | Inputs |
|---|---|---|
| D1 Persistence | `P_t = Σ w·credit / Σ w` per run type; `D1 = Σ α_t P_t / Σ α_t` over measured types | Credit: DIRECT 1.00, RECOVERED 0.80, POSITIONAL 0.50, AMBIGUOUS 0.25, WRONG 0, NOT_RESOLVED 0, ABSENT excluded. α: fresh 0.35, sibling 0.25, session 0.25, build 0.15. **Without fresh-document: `NOT_MEASURED` → Quick scan, no grade.** The fixed 60 is deleted |
| D2 Anchor quality | `Σ w·q / Σ w` | q: one exact identity attribute 1.00; one level, 2+ attributes 0.85; `^=`/`$=` partial 0.70; two attribute-anchored levels 0.60; `:has()` or `*=` 0.45; three or more levels 0.35; tag only 0.20; any `nth-*`, ambiguous, unresolved or inaccessible 0 |
| D3 Reachability | `Σ w·reach / Σ w` | extension: cross-origin 1. injected: cross-origin 0 unless the origin is listed. Closed shadow, canvas, and inert-but-clickable are 0 in both modes |
| D4 Screen identifiability | `mean_s id(s)` | distinct `urlTemplate` 1.0; high route confidence 0.8; medium 0.5; low 0.2; merged RouteKey 0 |
| D5 Interaction + timing | `0.60·H + 0.25·τ + 0.15·ν` | H: share with ≥ 6 of 9 hit points after scroll-into-view. τ: p90 commit → stable, 1 at ≤ 1 s, linear to 0 at ≥ 5 s. ν = `1 − min(1, n_busy/5)` |
| D6 Semantics + locale | `0.4·n + 0.4·k + 0.2·(1−λ)` | n: quality accessible names. k: verified-stable test attribute, `id` or `name`. λ: text-anchored selections, counted only when multi-locale |

**Gates**: never averaged. A gate makes the affected states, and the grade
of an application that has them in scope, **Blocked**.

- **G1:** a target inside a closed shadow root.
- **G2:** a cross-origin application frame in injected mode without the
  script.
- **G3:** CSP `script-src` does not allow the Apty script host. Read it from
  the network capture, else from the `meta` tag; otherwise `unverified`.
- **G4:** a canvas covering ≥ 30% of the viewport, with pointer listeners and
  no DOM controls over it.
- **G5:** a `WRONG_TARGET` share above 2%.

**Grade bands**: ≥ 90 Excellent, ≥ 80 Good, ≥ 70 Fair, ≥ 50 Needs attention,
otherwise High risk. The evidence states that give no score (`NO_EVIDENCE`,
`FAILED`, `INACCESSIBLE`, `INCOMPLETE_EVIDENCE`) are kept.

**Confidence**:

- **HIGH** needs all of:
  - ≥ 3 states;
  - fresh-document runs on all states, and sibling-record or new-session
    runs on ≥ 60% of them;
  - ≥ 50 elements;
  - every application frame read;
  - the coverage checklist ≥ 70% answered;
  - the run is not partial.
- **MEDIUM**: fresh-document on ≥ 1 state and ≥ 10 elements.
- Otherwise **LOW**.
- Caps: the frame, virtualization and route caps; page caps carried up; any
  budget-partial frame caps at MEDIUM; a non-standard viewport caps at
  MEDIUM.

**Effort** (for the SOW):

- Residual elements are those under Configured with `q < 0.45` or a D1
  credit below 0.5.
- `hours = (residual × 10 + gatedStates × 120) / 60`.
- Both minute values are editable in the report and shown with their inputs.

**Result shape**:

- Keep `score` and `grade`: Configured when present, else Baseline.
- Add `baseline`, `configured`, `uplift`, `gates`, `dimensions` (value,
  numerator, denominator, exclusions), `runTypesMeasured`, `effort` and
  `selectionProfile`.
- Remove the 0/800/2000 ms rounds from scoring. Keep one settle read for
  reported volatility.
- Delete the old kernels once nothing reads them.

**UI** (S5):

- The headline is "Baseline 58 → Configured 84", with gates shown first.
- Show the six dimensions with their numerators and denominators.
- Show a states × run-types matrix.
- Show the effort with editable minutes.
- Label the Quick scan as such.
- Add "Use DOM Config's proposal" on DOM Health and "Score this proposal" on
  DOM Config.
- Every string goes through i18n (`en.json` and `zh.json`).
- Accessibility follows `docs/development/accessibility.md`.

**Tools** (S6):

- `run_dom_health_audit` and `run_application_dom_health_audit` gain the new
  fields and `deploymentMode` (`extension` | `injected`).
- Their descriptions must match the code.
- The validation bundle carries the dimensions, gates, run types and the
  thresholds in effect.

**Part S is done when** S1–S6 pass, the six `dom-health-apps-*.e2e.test.mjs`
files assert Baseline, Configured and gates, and no grade is ever shown
without R1.

### Part K: calibration

- **K1:** `tooling/e2e/fixtures/dom-readiness/<framework>/{a,b}/`, synthetic
  only.
  - The shapes: React+MUI, Angular Material, jQuery UI, JSF-style ids,
    ExtJS-style ids, LWC-like closed shadow, UI5 `__xmlview0--` ids, and the
    rest listed in the design §6.
  - Release B changes:
    - reorders menu items;
    - adds a field;
    - regenerates ids;
    - rebuilds CSS-in-JS hashes;
    - inserts a wrapper;
    - translates a label.
- **K2:** `tooling/scripts/dom-readiness-calibrate.mjs`
  1. Capture on A under Baseline and Configured.
  2. Replay on B and label each element broke or survived.
  3. Fit a logistic model with leave-one-framework-out evaluation.
  4. Write `docs/development/dom-readiness-calibration.md` with the AUC, the
     expected calibration error, the weights and the corpus version.
  5. Update the registry: fitted values `verified: true` with the corpus
     version; the rest stay `false`.
- **K3:** the Proposed data contract for the 5.x analytics owners. Per step
  and per release: `STEP_BROKEN` and element-not-found counts, the stored
  selector, and the application id. No user data.

**Part K is done when** the corpus runs in CI as an E2E file, the report is
committed, and the registry reflects the fit.

## 8. Verification commands

```bash
pnpm -r --filter "./packages/*" build
```

```bash
pnpm --filter @apty/dom-snapshot test
```

```bash
pnpm --filter @apty/browser-runtime test -- src/apty/dom-config src/apty/dom-health src/apty/application src/apty/dom-evidence src/apty/dom-verify src/apty/dom-readiness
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

Paste the summary lines (pass/fail counts) of each command into the PR body.
"Green" means you ran it and saw it pass, not that it should pass.

## 9. When to stop and ask (and only then)

Stop, report, and wait for the owner when:

- a fix would need a change in apty-dap or apty-assist;
- the design and the code contradict each other in a way that changes a
  score or an exported rule, and the design does not settle it;
- a privacy rule cannot be met by the fix as specified;
- a bug cannot be reproduced on the base: the regression test passes before
  the fix even after you strengthen it. Report the evidence, mark the
  package "not reproduced", and continue with the others;
- a part's PR gets review comments asking for a change of scope.

Everything else you decide yourself, following the design, and record the
decision in the PR body.

## 10. Hand-over after each part

Reply in the session with:

1. the PR link;
2. one table of work packages with commit SHA, status (done / partial / not
   reproduced) and test;
3. command results;
4. the score or rule changes on the fixtures (before → after);
5. what the owner must decide or do (D-DR ids, real-tenant runs);
6. the next part you are starting.

When all five parts are open, end with the full Status table from
FIXES-DR1.md and the list of partial items, each with the command that
finishes it.

## 11. Out of scope

- Any change to apty-dap or apty-assist. Upstream findings go to
  `dom-config.md` → "Open questions":
  - the `name` key ambiguity;
  - `maxZIndex` unused;
  - the shadow-host fallback to `document`;
  - Ignore DOM events treating negations as positive.
- A scored fallback in the 5.x player.
- Tenant calibration before the K3 contract is agreed.
- Narrowing `<all_urls>`.
- Merging PRs, publishing the extension, or tagging releases.

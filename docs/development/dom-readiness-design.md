# DOM Readiness: target design for DOM Config and DOM Health

Status: **Proposed** (5 Dec 2026). The implementation prompt is
[`docs/tasks/dom-readiness/FIXES-DR1.md`](../tasks/dom-readiness/FIXES-DR1.md).
This document is the design the prompt implements; the prompt holds the work
packages, file paths and acceptance checks.

Version names follow this repository: **5.x** is apty-dap (Studio, player,
`lib-client-element-identification`), **4.x** is apty-assist (`player3.0`,
`@apty/extension-core`).

## 1. Why a redesign

[`dom-config.md`](dom-config.md) and
[`dom-health-architecture.md`](dom-health-architecture.md) describe two
well-built features. A review on 5 Dec 2026 (code at `7d6e9ef`, apty-dap at
`1461e102`) found that together they still do not answer the question an SE
is asked at onboarding:

> Will the selector Studio writes today still find the same element tomorrow,
> on another record, in another session, and after the client's next
> release?

Three findings drive the redesign:

1. **The loop is open.** DOM Config proposes a configuration and never runs
   Apty's selector engine with it. DOM Health scores with a fixed profile
   (`AUDIT_DES_CONFIG`, `packages/dom-snapshot/src/health-audit-profile.ts`)
   that already ignores dynamic ids and unstable classes. Neither Apty's real
   defaults, the tenant's settings, nor DOM Config's proposal ever reach the
   score.
2. **Stability is measured on the wrong axis.**
   - A single-page audit compares three reads of one live document taken
     0, 800 and 2000 ms apart (`SNAPSHOT_DELAYS_MS`,
     `packages/browser-runtime/src/apty/dom-health.ts:48`); nothing reloads.
   - The application audit replays the seed's first 50 selections on other
     screens and counts an element that is not on that screen as a broken
     selector (`application-audit.ts:220-281`).
   - The element fingerprint contains `nth-child`
     (`health-selector-engine.ts:310-335`), so a reorder is read as "new +
     detached", which carries no weight, instead of as a failure.
3. **DAP-critical facts are not scored.** These are measured but carry no
   weight, or are not measured at all:
   - reachability in the deployment mode actually used: the injected player
     runs with `all_frames: false`, and closed shadow roots are unreachable
     at playback;
   - CSP, canvas UI, readiness time, text and locale reliance, and route
     identifiability for page rules.

Seventeen bugs found in the same review are listed in the prompt, Part B.

### What 5.x actually does (the model both features must simulate)

From apty-dap `1461e102`:

- **Capture.** `createSelector` = `withScopeRoot` → `match` → `optimize`
  (`libs/client/element-identification/src/selector.ts:11-19`). DOM settings
  act only here: ignore functions, partial selectors and attribute priority
  decide which attributes the selector may use.
- **Playback.** `getIdentifiedElement`
  (`element-identification.ts:14-63`) runs, in order:
  1. the screen-token gate;
  2. shadow-host hops, which fall back to `document` when a host is missing;
  3. `querySelectorAll`, taking the first rendered match;
  4. a container check that always passes, because `containers` is `[]`.

  The DES dynamic fallback is off
  (`tool-items-schema/src/mappers/application.mapper.ts`).
- **Retry.** Workflow steps retry every 1 s for `workflowWaitTime` (8 s by
  default) and then report `STEP_BROKEN`. Tooltips, launchers and validations
  re-identify their element on every debounced DOM change.
- **Configuration merge.** `mergeDomConfig` (`dom-config.merge.ts:33-61`)
  combines the preset with the tenant's overrides:
  - rule trees are ORed;
  - for priority, partial selectors and scope roots, the first non-empty
    value wins, so one tenant row replaces the whole preset;
  - `frameSelectorTagOnly` is ORed.
- **Unused field.** `maxZIndex` is stored and never read; the admin UI hides
  it (`DomAnalysisTab.tsx:197`).
- **The `name` key quirk.** In ignore rules, a condition keyed `name` (or
  `selection`) is compiled as a test on the attribute *name*
  (`rule-node-to-snippet.helpers.ts:115`). A rule on the value of the `name`
  attribute therefore cannot be written in the 5.x editor.

So **a guide survives only if its one stored selector keeps resolving to the
same element**. Every metric below is a measurement of that.

## 2. Target architecture

One evidence capture feeds both features. DOM Config and DOM Health become
two views over it, and a verifier closes the loop with a faithful,
parity-tested copy of the 5.x engine.

```mermaid
flowchart LR
  subgraph Capture["Capture (browser-runtime/apty/dom-evidence)"]
    P[Capture plan<br/>crawl + SE state checklist]
    R0[R0 initial]
    R1[R1 fresh document<br/>timeOrigin changed]
    R2[R2 sibling record<br/>same URL template]
    R3[R3 new session<br/>import]
    R4[R4 next build<br/>drift run]
    P --> R0 --> R1 --> R2
    P -.-> R3
    P -.-> R4
  end
  subgraph Frame["In each frame (dom-snapshot, pure DOM)"]
    EC[Element records<br/>correlation key, attrs, frame key]
    PR[Value profile + behaviour probe]
    VS[Verify: capture selection under configs A/B<br/>replay stored selections]
  end
  ES[(Evidence store<br/>versioned, minimised)]
  AN[Analyzer<br/>DOM Config engine v2]
  PC[Proposed config<br/>DOMConfigSchema]
  VF[Verifier<br/>rule selection by rescued/harmed]
  SC[Scorer<br/>Baseline and Configured]
  OUT[Reports: readiness, config export,<br/>blockers, effort, drift]
  TEL[(Calibration corpus<br/>+ tenant STEP_BROKEN)]

  R0 & R1 & R2 & R3 & R4 --> EC & PR --> ES
  ES --> AN --> PC --> VF
  VF -- verify sweep --> VS --> VF
  VF -- drop rules that hurt --> AN
  VF --> SC --> OUT
  PC --> OUT
  TEL -. fit weights .-> SC
```

### Layers and packages

These respect the dependency rules in `CONTRIBUTING.md`.

| Layer | Package / folder | Pure? | Responsibility |
|---|---|---|---|
| Engine port | `dom-snapshot/src/apty-engine/` (moved from `apty-selector.ts`, `des-engine.ts`) | DOM only | 5.x `match` + `optimize` + playback, kept faithful by a golden parity suite |
| Config compiler | `dom-snapshot/src/apty-engine/config-compiler.ts` (new) | yes | Interprets a `DOMConfigSchema` (rule trees, partial rows, priority, scope roots) into a `DesConfig`, with 5.x quirks and **no `eval`**; ports `mergeDomConfig` |
| Value dynamics | `dom-snapshot/src/value-dynamics.ts` (new; replaces three definitions) | yes | One shape library: framework id shapes, build-hash classes, record shapes. Apty's own `isValueDynamic` is kept verbatim for faithful simulation |
| Element evidence | `dom-snapshot/src/element-evidence.ts` (new) | DOM only | Per interactive element: correlation key, bounded attributes, ancestor summary, frame key, host chain, reachability facts |
| Verify in frame | `dom-snapshot/src/verify-in-frame.ts` (new) | DOM only | Capture selections for each element under N configs; replay stored selections; presence check by correlation key |
| Capture orchestration | `browser-runtime/src/apty/dom-evidence/` (new) | no (`chrome.*`) | Run plan, run types, fresh-document proof, sibling records, import of session and next-build runs |
| Analyzer | `browser-runtime/src/apty/dom-config/` (pure modules only) | yes | Classification with evidence precedence, rule and partial generation, settings |
| Verifier | `browser-runtime/src/apty/dom-verify/` (new; pure planner plus orchestrator) | split | Rule selection, configured-vs-baseline comparison, drift |
| Scorer | `browser-runtime/src/apty/dom-readiness/` (new; replaces the `dom-health-scoring.ts` kernels) | yes | Metrics, gates, confidence, effort |
| UI | `apps/browser-extension/src/components/investigation/dom-config/`, `.../dom-health/` | — | Two pages, one capture; DOM Health shows Baseline → Configured |

The `chrome.*` orchestration moves out of `dom-config/` (`crawl.ts` and
`collect-state-profile.ts` go to `dom-evidence/`). The folder then matches its
documented "pure functions" contract.

### Engineering rules

- **Share behaviour, prove parity.** The engine stays a port, because this
  repository cannot depend on apty-dap. A golden suite keeps it honest:
  `tooling/scripts/apty-engine-vectors.mjs` runs apty-dap's
  `lib-client-element-identification` from a local read-only checkout on the
  fixture HTML, and writes the expected selectors and lookups into
  `packages/dom-snapshot/src/__tests__/fixtures/apty-engine-vectors.json`.
  CI compares the port against those vectors, so CI never needs apty-dap. The
  vectors are regenerated whenever the apty-dap commit pinned in the file
  moves.
- **No `eval`.** The 5.x server compiles rules to JavaScript source. Here
  they are interpreted from the `RuleNode` tree, with the same semantics
  (Contains is an unescaped regex, `name`/`selection` keys test the
  attribute name, `className` means `class`).
- **Determinism.**
  - Element budgets replace time budgets for scoring. Time budgets stay only
    as a runaway guard, and they mark a result partial with capped
    confidence.
  - Hit tests run at a fixed audit viewport (1440×900 CSS px, emulated with
    `chrome.debugger` only when the SE allows it; otherwise the real viewport
    is recorded and confidence capped), after `scrollIntoView({block:
    "center"})`.
- **No module-level mutable state.** The collector registry and threshold
  overrides move into a per-audit context object, keyed by audit id.
- **Frame identity.** Anything replayed after a reload uses `frameKey`
  (`frame-identity.ts`) and is resolved to the new `frameId` after every
  navigation, never by reusing an old `frameId`.
- **Privacy.**
  - Correlation keys hash accessible names with a per-capture salt.
  - The stored capture keeps verbatim only values that pass the D3
    identifier check; other values become shape tokens (`#h:<hash>:<shape>`).
  - Nothing leaves the frame that the current exit redaction would not allow.
- **Thresholds.** Every constant is in a registry with `default`, bounds,
  `verified` and source: weights, bands, gates, confidence cut-offs and
  quality coefficients. "Verified" means fitted on the calibration corpus
  (section 6).

## 3. Evidence model

### Run types

| Run | How it is taken | What it proves | Automatic? |
|---|---|---|---|
| R0 `initial` | the state as reached, after `waitForDomStable` | baseline structure, uniqueness | yes |
| R1 `fresh-document` | re-navigation to the state; proven fresh when `performance.timeOrigin` differs and `navigation.type` is `navigate` or `reload`; a click state is replayed from the seed | per-load values (React `useId`, `mat-input-N`, JSF `j_idt`, GUIDs per render) | yes |
| R2 `sibling-record` | a second URL of the same `urlTemplate` that has an `:id` segment (discovered links), or the SE opens a second record for click states | record-specific values; repeated-row selectors | yes for URL templates; SE prompt otherwise |
| R3 `new-session` | a capture file exported from a second profile or user and imported, or the SE logs out and in, then "Capture current state" | per-session values (tokens, session ids, per-user ids) | import or manual |
| R4 `next-build` | a saved capture re-run after the client's release ("drift run") | build-hashed CSS-in-JS classes, Angular `_ngcontent-ng-c<n>`, version attributes, layout drift | scheduled or manual |
| R5 `second-locale` (optional) | the SE switches locale and captures | text, `aria-label`, `title` and `placeholder` reliance | manual |

A run that cannot be proven fresh is labelled `repeat` and gives no
persistence evidence. This fixes the hash-route case, where `tabs.update`
to the same URL does not create a new document.

### Element record (per interactive element per run)

Interactive means:

- the tags `a[href]`, `button`, `input:not([type=hidden])`, `select`,
  `textarea`, `summary` and `[contenteditable]`;
- the widget ARIA roles;
- `tabindex >= 0`;
- elements whose click listener the MAIN-world page hooks recorded (the hooks
  wrap `EventTarget.prototype.addEventListener` for `click`, `mousedown` and
  `pointerdown`; only a boolean flag is kept).

```ts
interface ElementRecord {
  key: CorrelationKey;          // see below; hashed text parts
  frameKey: string;             // frame-identity.ts
  hostChainKeys: string[];      // one correlation key per shadow host
  tag: string;
  role: string | null;
  attributes: Array<{ name: string; value: string }>; // bounded, privacy-shaped
  ancestors: AncestorSummary[]; // up to 3 levels: tag, id, stable classes, role
  reach: ReachFacts;            // frame origin, shadow open/closed, inert, canvas, virtualized
  visible: boolean;             // rendered and in a scrollable region
  hitTest: { points: number; reached: number } | null;
  importance: "control" | "chrome" | "repeated";
  selections?: Record<ConfigId, StoredSelection>; // verify sweep only
}
```

**Correlation key, never position.** The key is the concatenation of:

- `frameKey`;
- the host-chain keys;
- `tag`, plus `type` for inputs;
- `role`;
- the accessible name, normalised (trimmed, case-folded, digit runs masked)
  and salted-hashed;
- the nearest landmark (role and name hash);
- the nearest preceding heading hash;
- a stable test attribute, if present.

Elements whose keys collide form a **group**:

- table rows, lists and repeated cards are `importance: "repeated"`;
- within a group an ordinal is kept only as a tie-break, and a match by
  ordinal is labelled `ordinal` (low confidence);
- groups are never dropped from the denominator, unlike the fingerprint
  collision rule at `health-collector.ts:515-521` today.

### Presence before verdict

A replay verdict is computed only when the target run contains the element's
correlation key. Otherwise the verdict is `ABSENT`: excluded from persistence
and reported as a count. This replaces "NOT_RESOLVED on a screen that never
had the element".

## 4. The DOM Readiness score

Each metric is computed for a configuration `C`. The scorer runs it twice:

- **Baseline**: the application-type preset (5.x defaults when none is
  chosen) with the tenant's current configuration merged over it when the
  SE imports it (`mergeDomConfig` port), the same choice DOM Config uses;
- **Configured**: Baseline merged with the verified proposal.

The headline is "Baseline 58 → Configured 84". The uplift is what DOM
analysis is worth; the residual is the custom-selector effort.

### 4.1 Notation

- `E`: analysed elements; rendered, in `application` frames, not noise, and
  deduplicated across states. A chrome element that appears on every state is
  counted once per application, not once per state.
- `w(e)`: importance weight. `control` = 1.0; `chrome` = 0.5; `repeated` =
  1.0 for the first 3 members of a group and 0.25 after that.
- `sel_C(e, r)`: the selection Studio would store for `e` in run `r` under
  config `C`, from the parity-tested engine port.
- `play(sel, r')`: the 5.x lookup of `sel` in run `r'`: host hops, then
  `querySelectorAll`, then the first rendered match, else the first.
- Every metric is reported as 0–100 with its numerator, denominator and
  exclusions.

### 4.2 Dimensions and weights

| # | Dimension | Weight | Question |
|---|---|---|---|
| D1 | Persistence | 30 | Does the stored selector find the same element on later, independent runs? |
| D2 | Anchor quality | 25 | How robust is the selector Studio writes today? |
| D3 | Reachability | 15 | Can the player reach the element at all, in this deployment mode? |
| D4 | Screen identifiability | 10 | Can page rules, segments and launchers tell the screens apart? |
| D5 | Interaction and timing | 10 | Can the user click it, and is the page ready in time? |
| D6 | Semantics and locale | 10 | Are there stable, meaningful anchors that survive translation? |

`Score_C = Σ weight_d × D_d / 100`, rounded to an integer. The weights are
the starting values and are flagged unverified until calibrated (section 6).

### 4.3 D1 Persistence (30)

For each element `e`, capture run `c` and later independent run `r` of the
same state (run type `t ∈ {fresh-document, sibling-record, new-session,
next-build}`), where `e`'s correlation key is present in `r`:

| Verdict of `play(sel_C(e,c), r)` | Credit |
|---|---|
| `DIRECT_STABLE`: one match, the right element | 1.00 |
| `RECOVERED_STABLE`: several matches, rendered preference picked the right one | 0.80 |
| `POSITIONAL_STABLE`: right element, selector has `nth-*` | 0.50 |
| `AMBIGUOUS`: right element first among several rendered matches | 0.25 |
| `WRONG_TARGET`: another element | 0 (and counted for gate G5) |
| `NOT_RESOLVED` / `HOST_NOT_RESOLVED` | 0 |
| `ABSENT`: key not present in `r` | excluded |

```
P_t = Σ_e w(e)·credit(e,t) / Σ_e w(e)                 over pairs of type t
D1  = Σ_t α_t·P_t / Σ_t α_t                            over measured types
α   = fresh-document 0.35, sibling-record 0.25, new-session 0.25, next-build 0.15
```

D1 needs at least the fresh-document type. Without it D1 is `NOT_MEASURED`,
and the result is a **Quick scan**: the five other dimensions with their
values, no readiness grade, and the evidence state `PARTIAL_EVIDENCE`. The
fixed 60 used today is removed.

### 4.4 D2 Anchor quality (25)

Read from the optimized selector's facts
(`AptySelectorFacts`, `apty-selector.ts:51-64`) in the latest fresh run of
each state:

| Selector shape | q(e) |
|---|---|
| One level, one identity attribute, exact (test attribute, `id`, `name`, `aria-label`, or a configured priority attribute) | 1.00 |
| One level, two or more attributes or classes, exact | 0.85 |
| One level, a partial selector `^=` or `$=` on an identity attribute | 0.70 |
| Two levels, both attribute-anchored | 0.60 |
| A `:has()` descendant, or a `*=` partial | 0.45 |
| Three or more levels | 0.35 |
| Tag only (globally unique tag) | 0.20 |
| Any `nth-child` / `nth-of-type`; ambiguous (2+ rendered matches); not resolved; inaccessible | 0.00 |

```
D2 = Σ_e w(e)·q(e) / Σ_e w(e)
```

D2 is structural only; dynamics are D1's job, so nothing is counted twice.

### 4.5 D3 Reachability (15)

`reach(e) ∈ {0, 1}` for the deployment mode the SE selects (`extension` or
`injected`; default `extension`):

| Location of `e` | extension | injected |
|---|---|---|
| top document, same-origin frame | 1 | 1 |
| cross-origin frame | 1 | 0, unless that origin is listed as having Apty's script |
| open shadow root | 1 | 1 |
| closed shadow root (5.x playback opens hosts with `host.shadowRoot`) | 0 | 0 |
| canvas-drawn control (no DOM element; inferred from a canvas ≥ 30% of the viewport with pointer listeners) | 0 | 0 |
| `inert` or `aria-hidden` subtree that is still clickable | 0 | 0 |

```
D3 = Σ_e w(e)·reach(e) / Σ_e w(e)
```

Virtualized lists do not lower D3; they cap confidence (section 4.10) and are
listed, with declared and rendered counts.

### 4.6 D4 Screen identifiability (10)

For each distinct state `s` (by `RouteKey`, `route-key.ts`):

| How `s` differs from every other state | id(s) |
|---|---|
| distinct `urlTemplate` | 1.0 |
| same URL, distinct nav trail or heading in a stably keyed frame (route confidence `high`) | 0.8 |
| route confidence `medium` | 0.5 |
| structure hash only (`low`) | 0.2 |
| two observed screens share one RouteKey (merged) | 0.0 |

`D4 = mean_s id(s)`. With D4 < 0.8, the report suggests a screen-token
function or scope roots for the affected states.

### 4.7 D5 Interaction and timing (10)

- `H`: the share of visible elements in `E` (after scroll-into-view, at the
  audit viewport) with at least 6 of 9 hit-test points on `e` or inside it.
  Ignored overlays are looked past (`elementsFromPoint`).
- `τ`: per state, the p90 over runs of the time from navigation commit to DOM
  stable. Scoring: `τ = 1` at ≤ 1000 ms, falling linearly to `0` at ≥ 5000 ms.
  The 5.x workflow wait is 8 s, so above 5 s steps start to time out.
- `ν`: `1 − min(1, n_busy / 5)`, where `n_busy` is the number of continuously
  mutating elements that **cannot** be put in Ignore DOM events (they hold
  controls or are containers).

`D5 = 0.60·H + 0.25·τ + 0.15·ν` (× 100)

### 4.8 D6 Semantics and locale (10)

- `n`: the share of `E` with a quality accessible name. Empty names, generic
  names ("button", "click here", "icon") and digit-only names fail.
  `aria-labelledby` and `label[for]` count only when the referenced text is
  non-empty, and `input[type=submit|button]` uses its `value`.
- `k`: the share of `E` with a verified-stable test attribute or a
  verified-stable `id`/`name`.
- `λ`: the share of selections whose anchors depend on text-derived values
  (`aria-label`, `title`, `placeholder`, `alt`, `value`, or text). It is
  counted only when the application is multi-locale: an R5 run exists, or the
  SE ticks it.

`D6 = 0.4·n + 0.4·k + 0.2·(1 − λ)` (× 100)

### 4.9 Gates (Blocked), never averaged

A gate caps the affected states at **Blocked** whatever the number. The
application grade becomes Blocked when a gated state is in scope:

| Gate | Trigger |
|---|---|
| G1 closed shadow | any target in `E` inside a closed shadow root of an application frame |
| G2 unreachable frame | an application frame cross-origin in injected mode without the script |
| G3 CSP | the main document's CSP `script-src` does not allow the configured Apty script host (header from the network capture when on, else `meta[http-equiv]`; `unverified` when neither is available) |
| G4 canvas | a canvas covering ≥ 30% of the application frame's viewport with pointer listeners and no DOM controls over it |
| G5 wrong target | `WRONG_TARGET` share in D1 > 2% |

### 4.10 Grade, evidence and confidence

- Bands are unchanged: ≥ 90 Excellent, ≥ 80 Good, ≥ 70 Fair, ≥ 50 Needs
  attention, otherwise High risk. A gate overrides with Blocked, and "Not
  assessed" applies when the score is null.
- The evidence states of `dom-health-scoring.ts` are kept: `NO_EVIDENCE`,
  `FAILED`, `INACCESSIBLE` and `INCOMPLETE_EVIDENCE` give no score.
- Confidence (thresholds in the registry):
  - **HIGH** needs all of:
    - ≥ 3 states;
    - fresh-document runs on all states, and sibling-record or new-session
      runs on ≥ 60% of them;
    - ≥ 50 analysed elements;
    - every application frame read;
    - the SE's coverage checklist ≥ 70% answered;
    - the run is not partial.
  - **MEDIUM**: fresh-document on ≥ 1 state and ≥ 10 elements.
  - Otherwise **LOW**.
  - Caps:
    - the existing frame, virtualization and route caps;
    - per-page caps carried to the application level;
    - any budget-partial frame caps at MEDIUM;
    - a non-standard viewport caps at MEDIUM.

### 4.11 Effort estimate (for the SOW)

Under the Configured config, the residual elements are those with
`q(e) < 0.45` or a D1 credit below 0.5. They are listed per state. The
estimate is

```
effort_hours = (residual × minutesPerElement + gatedStates × minutesPerGate) / 60
```

with `minutesPerElement` = 10 and `minutesPerGate` = 120, both editable in
the report. The result is labelled an estimate, with its inputs shown.

### 4.12 What is kept, changed or removed from today's score

| Today (`dom-health-scoring.ts`) | Target |
|---|---|
| `automaticSelection` 0.30 | folded into D2 (structure) and D1 (outcome) |
| `selectorStability` 0.30, 60 when untracked, 2 s rounds | D1 on independent run types; `NOT_MEASURED` without fresh-document |
| `recoveryEfficacy` 0.08 | removed: it duplicated automaticSelection with a tiny denominator (one positional element of 100 cost 8 points) |
| `selectorComplexity` 0.08 | D2 |
| `ambiguityRisk` 0.12 | D2 (q = 0) and G5 |
| `hitTestTargetability` 0.06 | D5 `H`, viewport-fixed and scroll-aware |
| `domVolatility` 0.04 | removed from the score; reported. Readiness time `τ` and noise `ν` replace it |
| `accessibilitySignal` 0.02 | D6 `n`, quality-checked |

## 5. DOM Config generation v2

```mermaid
flowchart TD
  A[Evidence: runs R0..R5 per state] --> B[Element diff by correlation key]
  A --> C[Value-set diff, existing D1]
  B & C --> D[Classify with evidence precedence]
  D --> E[Candidate rules, partial selectors, priority, settings]
  E --> F[Expressibility check against 5.x compiler semantics]
  F --> G[Verify sweep: selections under Baseline and Baseline+candidate]
  G --> H{rescued > 0 and harmed = 0?}
  H -- yes --> I[Accepted, default on]
  H -- rescued ≥ 3 × harmed --> J[Review, unticked, with counts]
  H -- otherwise --> K[Rejected, reason listed]
  I & J --> L[Merge preview with preset, mergeDomConfig port]
  L --> M[Export DOMConfigSchema overrides]
  M --> N[Drift run later: re-verify against R4]
```

### 5.1 Classification with evidence precedence

First match wins. These buckets replace the table in `dom-config.md`,
"Buckets":

| Order | Bucket | Evidence | Rule |
|---|---|---|---|
| 1 | Noise | `DEFAULT_IGNORED_ROOTS` | none |
| 2 | Covered by defaults | 5.x built-in ignores | none, listed |
| 3 | Element-observed change | the same correlated element shows another value in an independent run | main, default on |
| 4 | Set-observed change | value missing from an eligible run (today's `set-diff`) | main, default on |
| 5 | **Verified stable** | the same value on the same element in ≥ 2 independent run types, or in every eligible run when no element identity exists | **kept; never overridden by a pattern or shape** |
| 6 | Predicted dynamic | the shared shape library (`value-dynamics.ts`): `j_idt\d+`, `mat-[a-z-]+-\d+`, `ui-id-\d+`, `gwt-uid-\d+`, `x-auto-\d+`, `ext-gen\d+`, `ember\d+`, `:r[0-9a-z]+:` and `«r…»`, `radix-:`, `headlessui-`, `react-aria\d+`; build-hash classes (`css-[a-z0-9]{5,}`, `sc-[A-Za-z]{5,}` with its partner, `jss\d+`, `makeStyles-`, `svelte-[a-z0-9]{6,}`, `astro-`, `emotion`); Angular `_ngcontent-ng-c\d+`; `data-v-[0-9a-f]{8}` | review by default; main only when also observed changing, or for a build-hash shape when no R4 run exists and the SE ticks "the client deploys often" |
| 7 | Pattern | 2+ values differing only in digit runs, not verified stable | review (main only with observed change) |
| 8 | Record-specific | GUID, ISO time, 5+ digits, 16+ hex, in any attribute (not only URLs and `data-*`) | behind the switch |
| 9 | State-driven | `aria-*` state attributes (`aria-expanded`, `-selected`, `-pressed`, `-checked`, `-current`, `-disabled`, `-busy`, `-hidden`), `disabled`, `selected`, `tabindex`, `style`, state classes | review |
| 10 | Layout-only | as today | review |
| 11 | PII-bearing | email, phone, 5+ digits | main, shape template only |
| 12 | Stable | none of the above | priority candidate |

`aria-label`, `aria-labelledby` and `aria-describedby` are no longer "state"
by prefix. They are identity candidates, subject to the locale rule.

### 5.2 Expressibility against 5.x

Before a rule is offered, it is checked against the compiler port:

- **Attribute Value rules on `name`** (and on an attribute literally called
  `selection`) cannot be expressed, because 5.x reads those keys as
  attribute-name tests. They go to manual review with the reason and a
  suggested alternative: a Partial Selector row for `name`, or an app-type
  preset function, to be raised with the 5.x owners.
- **Class rules** test the whole class string. A class rule shows its
  collateral (stable tokens on the same elements), and the verifier measures
  whether the collateral hurts.
- **Partial selector rows** bypass every ignore rule and replace the preset's
  whole partial function. When the preset has one, the merge preview shows
  what is lost, and the export warns.
- **Ignore DOM events** in 5.x ignores negations and AND structure, so only
  positive Equals and Regex rows on `id`, `class` and `tag` are written (as
  today).

### 5.3 Verification (rule selection)

Inputs: the candidate rules `K`, the Baseline config `B`, and the states with
at least two independent runs.

1. **Sweep** each state twice, fresh-document each time (V1, V2). In V1 the
   frame responder captures, for every element in `E`, `sel_B(e)` and
   `sel_{B+k}(e)` for each candidate `k` that can affect `e`. A rule can
   affect `e` only if it matches an attribute or class on one of the levels
   `match` considers for `e`, its ancestors included; this bounds the work.
   In V2, every stored selection is replayed with the presence check.
2. For each `k`, `rescued(k)` is the number of elements whose D1 credit or
   `q` rises under `B+k`, and `harmed(k)` the number where either falls.
   `q` is compared only when both selections find the element: a selection
   that misses on the later run has no anchor quality to lose (D-DR12).
3. **Accept**: `rescued > 0` and `harmed = 0`. **Review**: `rescued ≥ 3 ×
   harmed`, with both counts shown. **Reject**: everything else, with the
   reason.
4. Evaluate the accepted set together once (`B+K*`). If the combined harm is
   greater than 0, drop the rule with the smallest net benefit and repeat, at
   most 2 passes.
5. The Configured score is computed from the `B+K*` selections of V1/V2. The
   Baseline score is computed from the `B` selections.

Budget: at most 4,000 elements and 64 candidate configs per state, and
1 config per rule above 64, evaluated in batches. Past the budget, the rule
is "not verified" (review) and the result is partial.

### 5.4 Settings

| Setting | v2 rule |
|---|---|
| Attribute priority | Candidates are verified stable, present on elements in `E` (never `head`, `meta`, `link`, `script` or SVG geometry such as `d`, `points`, `viewBox`, `integrity`), and not PII. Order: test attributes, `id`, `name`, `aria-label` (single-locale only), then by uniqueness. The export is `proposed ∪ preset order` (at most 8) so no preset item is dropped silently; the UI shows which came from the preset. |
| Partial selectors | Today's digit rule, plus hash-suffix stems (`extractStablePrefix`/`extractStableSuffix`) verified like rules. A preset-replacement warning applies. |
| Ignore DOM events | As today. |
| DOM change debounce | `clamp(p90 × 1.2, 100, 1500)` over bursts recomputed **without** the mutations of sources proposed for Ignore DOM events. The probe records which sources took part in each burst. |
| Shadow DOM support | Labelled for what it does in 5.x: it only makes the MutationObserver watch shadow roots. It has no effect on identification. |
| `maxZIndex` | Never exported: 5.x does not read it. This answers the open question in `dom-config.md`. |
| Screen token / scope roots | A suggestion (review), when D4 < 0.8 for same-URL states: a template that reads the stable marker found (heading or nav trail). Never default on. |

### 5.5 Export and drift

- `toAptyDomConfig` exports only accepted rules and the rules the SE ticked
  from review. Unmeasured values are `null`, and `maxZIndex` is omitted.
- The report shows the **effective merged config** (preset plus overrides
  through the `mergeDomConfig` port) next to the overrides, so the SE sees
  exactly what 5.x will run.
- **Drift run.** After a client release, the SE re-opens the kept capture and
  runs "Check for drift". The current states are captured as R4, the stored
  Configured selections are replayed, and the report lists the elements, and
  therefore the guide steps, that would break, before users hit them.

## 6. Calibration

Weights and thresholds stay "unverified" until fitted.

1. **Corpus.** In `tooling/e2e/fixtures/dom-readiness/`, one small
   application per framework shape, each in a release A and a release B. B
   changes what real releases change: reordered menu items, an added field,
   regenerated ids, rebuilt CSS-in-JS hashes, an inserted wrapper div, and a
   translated label. The frameworks:
   - React + MUI;
   - Angular Material;
   - jQuery UI;
   - JSF-style ids;
   - ExtJS-style ids;
   - an LWC-like closed shadow DOM;
   - UI5-style `__xmlview0--` ids;
   - a legacy frameset.
2. **Ground truth.** For every interactive element, capture its 5.x
   selection in A and replay it in B. The label is "broke" or "survived".
3. **Fit.** A logistic model over the per-element features behind D1 to D6,
   evaluated on held-out frameworks. The report gives AUC and expected
   calibration error, and the registry records the fitted weights with
   `verified: true` and the corpus version.
4. **Tenants.** When the 5.x analytics owners agree on a data contract
   (per-step `STEP_BROKEN` and not-found counts per release), the same fit is
   repeated on real outcomes. Until then the score says "calibrated on
   fixtures".

## 7. Decisions this design proposes

These are recorded as Proposed in
[`docs/tasks/dom-readiness/FIXES-DR1.md`](../tasks/dom-readiness/FIXES-DR1.md#owner-decisions-this-prompt-proposes).

- **D-DR1.** No readiness grade without fresh-document persistence; a
  single-load check is a Quick scan.
- **D-DR2.** Baseline is 5.x defaults plus the preset (or the tenant's
  config); `AUDIT_DES_CONFIG` survives only as a labelled "assumed configured"
  variant for comparison.
- **D-DR3.** The weights D1 30, D2 25, D3 15, D4 10, D5 10, D6 10, flagged
  unverified until section 6.
- **D-DR4.** Gates G1 to G5 cap the grade at Blocked.
- **D-DR5.** Verification costs two extra fresh visits per state. It is on by
  default; the SE can skip it, in which case rules stay unverified and there
  is no Configured score.
- **D-DR6.** `maxZIndex` is never exported.
- **D-DR7.** `name`-value rules go to manual review.
- **D-DR8.** The stored capture is minimised to identifier-shaped values and
  shape tokens.
- **D-DR9.** DOM Config and DOM Health share one capture; a run started on
  either page can feed both.

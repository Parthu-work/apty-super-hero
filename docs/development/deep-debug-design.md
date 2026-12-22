# Deep debugging: target design for end-to-end client-side diagnosis

Status: **Proposed** (18 Dec 2026). The implementation prompt is
[`docs/tasks/deep-debug/IMPLEMENTATION-PROMPT.md`](../tasks/deep-debug/IMPLEMENTATION-PROMPT.md).
This document extends [`se-flow-design.md`](se-flow-design.md), which stays
the single source of truth for the case run, the checklist and the
network-call policy. It adds the deeper checks an enterprise SE needs on the
customer page. Its companion,
[`studio-admin-debug-design.md`](studio-admin-debug-design.md), covers what
happens before the page: Studio capture, Admin, publishing and analytics.
What Studio's picker makes of an element on the page (CAP-01 to CAP-07,
built into the selector check) is in its
[§7.7 Studio element capture](studio-admin-debug-design.md#77-studio-element-capture).

**Depends on PR #152.** Rows marked "PR #152" (LC5-05, WNV-10/AT5-04 for
5.x, the step-message router, LD5-ENV-01) and the files they cite
(`DX/step-pages-5x.ts`, `DX/restriction-5x.ts`) are in that PR, not on
this branch's base (`8831bee`). This design PR merges after it.

Version names follow this repository: **5.x** is apty-dap, **4.x** is
apty-assist. Both are read only. Apty claims cite `repo:path:line` at:

- apty-dap `719b998a`, paths under `packages/`;
- apty-assist `149cfc0`, paths under `player3.0/src/` unless prefixed.
  `@apty/extension-core` and `@apty/rules-engine` are not in that repo
  (decision O-3); claims about them come from the compiled copy in
  `react-components/workflows/static-4.24.3/workflows.js` and are marked
  **[bundle]**.

Agent paths are at `009ff8b` plus PR #152. "Working tree" means
uncommitted work in apty-super-hero that is not yet a PR. Abbreviations:
`BR` = `packages/browser-runtime/src/apty`, `DX` = `BR/diagnosis`, `AC` =
`packages/agent-core/src`, `DS` = `packages/dom-snapshot/src`.

## 1. Why

A sweep of the Jira projects CS and APTY (Jun 2023 to Dec 2026) read about
450 tickets; about 360 are about the player, Studio or Admin. Per category
(a ticket can be in more than one):

| # | Category | Tickets | Evidence on the page? |
|---|---|---|---|
| 1 | Entry points, flow start, page mismatch | 50 | Almost all |
| 2 | Rules, segments, user identification | 41 | Most |
| 3a | Custom scripts | 40 | Most |
| 3b | CSP and adjacent browser blocks | 13 | All but Apty's own CSP |
| 6 | Other client-side (z-index, validations, advance-on, themes) | 49 | Most |
| 7 | Restricted pages, app URL mismatch, deployment | 41 | Most |
| 8 | Iframes | 40 | All |
| 9 | Shadow DOM | 11 | All |
| 10 | SPA route changes | 21 | All |
| 11 | Multi-language | 30 | Most; admin save bugs are server-side |
| 12 | Performance and slow loads | 31 | Most; load tests are server-side |
| 4, 5 | Studio and Admin | 66 + 85 | See the companion design |

Three findings drive this design.

1. **Engineers repeat the same eight steps** on every ticket: read the CDN
   JSON in DevTools; read the console; read storage; open Admin; evaluate the
   selector or script in each frame and world; compare A/B (Studio vs
   player, extension vs injected, first load vs reload, direct URL vs SSO,
   Apty on vs off); republish or rebuild; and, last, ask for a custom build
   or a call. The Agent automates the first three for the files and parts
   of the fourth. It does not yet do the per-context evaluation or the A/B
   comparisons, and those decide most of categories 1, 8, 9, 10 and 12.
   §5 turns the eight steps into an ordered checklist; §6.14 and §7.4 add
   the A/B comparisons.
2. **Several Agent rows were wrong in a way an SE would notice.** Before
   PR #152 the Agent called "first step of testing" an unpublished workflow
   (a name-parsing error), only counted 5.x restriction patterns, and could
   not say that a workflow was played away from its start page. Still open
   on `main`: 4.x step elements are probed in the top frame only, so a step
   inside a frame is reported "not on this page" (`DX/flow-4x.ts:1282-1312`).
   The working tree now probes child frames by path, with frame reach and
   snippet detection, but only for selection types 3 and 4
   (`BR/probes/frame-elements-4x.ts:12-16`, `DX/element-frames-4x.ts:20-113`);
   types 1 and 5 wait for O-3. SEL-13 conflates a missing shadow host with
   a closed root, and SEL-06 advises "select again in Studio" for an element
   inside a closed root that no selection can reach.
3. **The player is silent where the SE needs words.** A 5.x run played off
   its start page falls back to step 1 with no log and shows the broken
   balloon after `workflowWaitTime`
   (`libs/client/workflow-engine/src/run/workflow-step.service.ts:129-138`).
   A 4.x run shows "Workflow cannot be played. Please contact your admin!"
   after 15 s (`components/tools-ui/play-flow/play-flow.effects.ts:300-342`).
   An invalid restriction pattern, a shadow host whose root is closed and an
   unmatched entry rule are all dropped without a log in both versions. The
   Agent has to supply the sentence the player does not.

The goal is enterprise-grade diagnosis. **The target is 100% precision on
decided rows**: every `fail` the Agent shows as a cause is correct and backed
by evidence, and a rule with one confirmed miss is demoted to candidate
automatically until it is fixed and re-verified. It is not a promise to
find every cause, and it never covers server-side causes. §9 lists what the
browser can decide, what it can only infer and what it can never see.

## 2. What the SE experiences

The SE opens the Agent on the customer page and types the symptom. The
checklist fills in as in [`se-flow-design.md`](se-flow-design.md#1-what-the-se-experiences).
What changes is the depth of the rows and the result. Six examples:

- **Played away from the start page (5.x, built in PR #152, page named by
  this design).** "Step 1 'Click New' matches nothing on this page. Steps 4
  to 6 match here. Step 4 is an entry point, but its rule is false here:
  `page.path contains /orders/edit` (the path is `/orders/list`). Step 1 was
  captured on a page whose screenshot is attached (step 1's screenshot).
  Open an order and play the workflow there, or fix the entry rule."
- **Played away from the start page (4.x, planned).** "Step 1 belongs to
  page 'Opportunity Detail' (URI `/opportunity/.*/view`, captured at
  `/opportunity/:id/view`), which does not match this URL. The milestone
  step 3 belongs to 'Opportunity List', which is active here, but step 3 is
  not a milestone: `isMilestone` is false. The 'Workflow cannot be played'
  message will show 15 s after Play."
- **Inside a frame.** "The element is in frame 2 (cross-origin, depth 1).
  The step's frame path is empty, so the player looks only in the top
  page."
- **Slow page, with a start anchor.** "You replayed step 3 while the Agent
  watched. Its element appeared 9.4 s after the click that started the
  step. This tenant's `workflowWaitTime` is 8 s (player 5.2.6), so the
  player shows the broken balloon first and recovers when the element
  appears. Raise the wait time to 12 s." Without a start anchor the same
  row is a candidate: "The element appeared 9.4 s after the Agent started
  watching; when the step started is not known."
- **CSP (4.x injected).** "The page's `script-src` does not allow
  `https://client.app.apty.io`, so the injected loader never runs. Seen 3
  violations of `script-src-elem` for that host."
- **CSP (5.x injected).** "The snippet loads `widget-script.js` as a module
  from the content host. `script-src` allows the host, but the content host
  answered without `Access-Control-Allow-Origin`, and module scripts are
  fetched with CORS: this is not CSP (CSP-08)."

Rows the Agent cannot decide stay "?" and name the value that would decide
them, as today.

## 3. Principles

The principles of [`se-flow-design.md`](se-flow-design.md#2-principles)
hold. This design adds five.

| Principle | Meaning |
|---|---|
| Decide in the player's context | A selector, rule or script is evaluated in the frame, world and shadow root the player would use (§4.4), and only there. A match anywhere else is reported as "found in the wrong place", never as a pass |
| Mirror per release | A rule whose behaviour changed between player releases (the 5.x step wait 5 s → 8 s at 5.2.4, the 4.x restriction regression 4.29.5-4.29.6) is gated on the release the page runs, through `AC/apty/releases.ts` |
| Watch, then decide | Timing questions are answered by watching the page for the player's own threshold plus a margin, from a known start, never by one snapshot |
| Observe, do not alter | Probes listen; they do not patch page globals, write page storage or add work to a page that is already slow. Where a probe must hook something, it chains safely and is removed at case end |
| No customer code by default | Customer scripts are read, parsed and checked statically. Running one needs the org policy and the SE's consent for that case (decision D-DD2) |

## 4. Architecture

### 4.1 Packages and modules

New modules are marked **new**; the rest exist.

```
@apty/agent-core      pure
  apty/releases.ts           + thresholds per release (step wait, split wait, gate waits) (extended, not a new module)
  apty/rules                 5.x evaluator, 4.x segments; + 4.x URI/label form evaluator (new)
  apty/scripts               inventory, parse, verdicts; + purity allow-list, sandbox policy (new)
  apty/page-model            PageModel, URL/title masking (new)
  apty/csp                   directive parser; nonce, hash, 'strict-dynamic'; per-need evaluator (new; moves logic out of BR/probes/page-csp.ts)
  apty/i18n                  text-dependence classifier for selectors and rules (new)
  apty/ab-diff               case snapshot diff for A/B comparisons (new)
  apty/coverage              rule labels, manifest, symptoms → groups

@apty/browser-runtime  Chrome
  apty/probes
    frame-map.ts             frame tree + reach per frame, about:blank and srcdoc included, snippet presence (new)
    frame-elements-4x.ts     4.x element per frame, types 3/4 (working tree); types 1/5 after O-3
    shadow-map.ts            host chains: missing / closed / not attached / open (new)
    nav-timeline.ts          passive route events: webNavigation, Navigation API, popstate, hashchange, title (new)
    appear-watch.ts          time from a start anchor until a selection first matches (new)
    page-perf.ts             navigation timing, long tasks, mutation rate, resource timing (new)
    csp-policies.ts          header + meta + report-only, per frame document (new; extends page-csp.ts)
    locale-sources.ts        each language source the player reads, per version (new)
    event-trace.ts           passive listeners on one target during a replay: which events arrive (new)
    script-dry-run.ts        opt-in sandboxed run of one customer script in the player's world (new)
  apty/diagnosis
    step-pages-5x.ts         LC5-05 (PR #152)
    restriction-5x.ts        WNV-10 / AT5-04 (PR #152)
    element-frames-4x.ts     FRM-01 for types 3/4 (working tree)
    step-pages-4x.ts         LC4-* (new)
    split-steps.ts           LCS5-*, LCS4-* (new)
    run-state.ts             LC4-04/05, LC5-06, WIN-* (new)
    user-id.ts               USR-* (new)
    frames-reach.ts          FRM-02..08 (new)
    shadow-chain.ts          SEL-15..17, SHD-* (new)
    nav-route.ts             NAV-* (new)
    csp-directives.ts        CSP-* (new)
    timing.ts                PRF-* (new)
    language.ts              LNG-* (new)
    page-ui.ts               ADV, VAL, ZIX, THEME, CCS, A11Y, BFC (new)
    ab-compare.ts            ABX-* (new)
  apty/case-run              orchestrator; adds the ordered checklist (§5)
```

`@apty/ui` gains no new dependency. New row text lives in
`packages/ui/src/i18n/locales/en.json`, as for every row today.

### 4.2 Evidence pipeline

Each probe produces facts; each check group turns facts and files into
`Finding`s (`DX/check-group.ts:65-82`); `collect` turns findings into
checklist rows and causes; the case run aggregates them into one answer
(`AC/case-run/aggregate.ts`). New probes feed the same pipeline. Nothing
reaches the model or the UI except rows and causes, and those carry masked
URLs only (§4.3).

```mermaid
flowchart LR
  subgraph Tab["Customer tab"]
    FM[frame-map<br/>reach, snippet]
    SM[shadow-map<br/>host chain states]
    NT[nav-timeline<br/>passive route events]
    AW[appear-watch<br/>time from anchor]
    PP[page-perf<br/>timing, long tasks]
    CP[csp-policies<br/>header, meta, report-only]
    LS[locale-sources]
    ET[event-trace<br/>replay only]
    PI[page-inputs<br/>MAIN world, existing]
    EP[element-probe<br/>per frame, existing]
  end
  subgraph SW["Agent service worker"]
    WN[webNavigation +<br/>webRequest log]
  end
  subgraph Files["Replay (existing)"]
    CDN[CDN files<br/>app-data, workflow, form, rules...]
  end
  MASK[mask URLs and titles]
  subgraph Groups["Check groups (DX)"]
    G1[step-pages, split, run-state]
    G2[frames-reach, shadow-chain]
    G3[nav-route, timing]
    G4[csp-directives, scripts]
    G5[language, page-ui, user-id]
    G6[ab-compare]
  end
  F[(Findings<br/>pass / fail / ? / info<br/>decided, inferred)]
  R[ChecklistRow + Cause<br/>rule registry, demotion]
  A[Answer<br/>issues, candidates, not checked]

  FM & SM & NT & AW & PP & CP & LS & ET & PI & EP & WN --> MASK --> Groups
  CDN --> Groups
  Groups --> F --> R --> A
```

The probes and their transport:

```
Agent service worker
  ├─ webNavigation.onCommitted / onHistoryStateUpdated / onReferenceFragmentUpdated  (registered at SW start, ring buffer per tab)
  ├─ webRequest.onBeforeRedirect (main_frame, sub_frame) + onHeadersReceived (CSP headers)
  ├─ webNavigation.getAllFrames ──► frame-map (frame ids, origins, errors)
  │
  ├─ tabs.sendMessage(frameId) ─► content script (all frames, about:blank, origin fallback)
  │       ├─ element-probe, shadow-map, appear-watch, event-trace (ISOLATED)
  │       └─ page-perf (PerformanceObserver), locale-sources, title observer
  │
  └─ scripting.executeScript(world: MAIN or ISOLATED, func) ─► page-inputs, Navigation API listener, script-dry-run
```

### 4.3 Data the probes add, and what is kept

`PageModel` (pure type in `AC/apty/page-model/`) is built once per case and
shared by every group:

| Field | Filled by | Used by |
|---|---|---|
| `frames[]`: frameId, parent, depth, origin, masked path, `crossOrigin`, `aboutBlank`, `errorOccurred`, `answered`, rect, visible, inside a shadow root, Apty markers and snippet present | `frame-map.ts` | FRM, SEL-05/12, LC4, CSP |
| `shadowChains[selectionId][level]`: `missingHost` / `closedRoot` / `notAttached` / `open`, with match count | `shadow-map.ts` | SEL-15..17, SHD |
| `nav[]`: time, kind (`push`, `replace`, `pop`, `hash`, `title`, `frameSrc`, `load`, `redirect`), masked URL, title hash; transition type and qualifiers; navigation entry type | `nav-timeline.ts`, SW log | NAV, LC5-05, LC4, PRF |
| `appear[selectionId]`: anchor kind and time, first-match time per frame, or "not within N ms" | `appear-watch.ts` | PRF-01, LC5-05, LC5-09, LC4 |
| `perf`: navigation-relative DOMContentLoaded and load, long-task total, mutations/s, player root mount time, CDN resource timings (injected only) | `page-perf.ts` | PRF |
| `policies[frameId]`: enforced and report-only CSP, from header and meta | `csp-policies.ts` | CSP |
| `locale`: each source the player reads, in its order, and the stored choice when readable | `locale-sources.ts` | LNG |
| `events[targetId]`: event types that reached the target during a replay, and whether one was cancelled | `event-trace.ts` | ADV |

**Masking.** URLs and titles carry record ids, search terms and SSO
tokens. The existing 4.x frame probe never lets a URL leave a frame
(`BR/probes/frame-elements-4x.ts:1-7`); PageModel keeps that rule. Before a
URL is stored it becomes origin plus a path template (segments with digits,
UUIDs or more than 24 characters become `:id`), query keys without values,
and no fragment. Titles are stored as a hash and a length; rows compare
hashes ("the title did not change across these 4 routes"). Regexes from
the files (restriction patterns, form URIs, entry rules) are evaluated
against the real URL inside the probe, and only the boolean and the
deciding pattern leave it. The SE can reveal the raw URL on screen for one
row; it is never stored, exported or sent to a model.

### 4.4 Where customer scripts and reads run

Every rule that evaluates a script or a window value names one cell of this
table. It is the basis of RUL-03, SCR-08/09 and the dry run (§6.5).

| Kind | 5.x extension | 5.x injected | 4.x extension | 4.x injected |
|---|---|---|---|---|
| Application load | Sval, isolated world; top with `apty`, frames without (`libs/client/utilities/src/script-runner.ts`) | Sval in the **page realm** of each frame running the snippet: the snippet loads `widget-script.js` and `tools-script.js` as page modules (`apps/core-service/src/dap/injected-snippet/widget-snippet.service.ts:43-71`) | `custom-js.js`: Sval, isolated, once per frame (`services/script-execution.service.ts:14-21`) | Sval in the `#letznav-frame-script` realm, an about:blank child of the page (`inject/elements.ts:31-54`) |
| Segment / augmentation | Sval, isolated; results merged into MAIN `window.aptyAugmentation` | Sval, page realm | **Page MAIN world**: inline `<script id="apty-segment-script">`, then `new Function` (`player3.0/window.var.js:15-77`); needs `'unsafe-inline'` and `'unsafe-eval'` | Sval, `#letznav-frame-script` realm (`segments.helpers.ts:40-62`) |
| Rule custom script | Sval, isolated, every frame | Sval, page realm | Sval, isolated, top only (`services/rule-engine.service.ts:233-273`) | Native `window.parent.Function`, page realm (`shared/helpers/element-helpers.ts:38-57`); needs `'unsafe-eval'` |
| Element custom script (type 2) | Sval, sync, isolated | Sval, sync, page realm | Sval, isolated | Native `window.parent.Function`, page realm; needs `'unsafe-eval'` |
| Step script / CTA script | CTA: Sval, isolated, top and frames; never stops the run | CTA: Sval, page realm | Step `script`: Sval with `letzNavApi`, isolated, each matching frame (`play-flow.service.ts:408-419`) | Sval with `letzNavApi`, frame-script realm |
| Form custom script, decision condition | — | — | Sval, isolated, top only | Native, page realm |
| Window-variable reads | MAIN, through `window-script.js` | Page realm | Page MAIN through `window.var.js`, walk restarts at `window.top` (`player3.0/window.var.js:5-14`) | Page realm, from `window.top` |

Two consequences the rows state. A page global (`window.__USER__`) is
invisible to every isolated-world and frame-script-realm script (CS-2963,
CS-3114), and in 4.x injected mode `window` inside a frame-script-realm
script is the about:blank frame, not the page.

## 5. The debugging checklist the Agent runs

This is the engineers' repeated sequence from the ticket sweep, made
explicit and ordered so that an early, decided answer stops the search. A
step that ends in a decided cause stops later steps only when they cannot
change the answer (for example, a restricted page hides everything, so
element checks become informational).

| # | Question | Evidence | Rule families | Stops later steps? | Tickets that needed it |
|---|---|---|---|---|---|
| 0 | Which player, mode and release is on this page? | page probes, Client list, version stamp, snippet presence | LD4, LD5, C4X, DAP | No | every ticket |
| 1 | Is the player loaded here at all? | content script matches, policy, built-ins, start-up logs, "No matching version" | LD4, LD5, LD5-ENV-01, W4X, LOG-05 | Yes, if not loaded | CS-2641, CS-3090, CS-3052, CS-2871 |
| 2 | Does the page URL match an application and environment? | `app-urls.json`, env URL patterns | WNV-02/03/04, W4X-02/03 | Yes | CS-2469, CS-2871 |
| 3 | Is the page restricted? | `restrictionPatterns` / `restrictURLs` on the URL | WNV-10, LD4-P4-14, RST | Yes, for display | CS-3080, CS-2809 |
| 4 | Are the files present and fresh? | CDN files, content-config timestamps | LD5, SCH, LD5-C-5; PUB in the companion | Yes, if missing | APTY-6061, CS-3140 |
| 5 | Is anything blocked by CSP, CORS or ORB? | policies, violations, failed requests | CSP, SCR-12, LOG-04 | Yes, if the loader is blocked | CS-2735, CS-2780, APTY-5266 |
| 6 | Who is the user, and is the item visible to them? | user id, user file status, segments, rules, schedule | USR, CNV, WNV-05/06, AT5 | Yes, for that item | CS-2779, CS-2963, CS-3114 |
| 7 | Which step does the run start or resume at? | entry rules, milestones, stored run, other windows | LC5-01, LC5-05, LC5-09, LC4-04/05, WIN, FL4-F4-82 | No | CS-3003, APTY-4186, CS-3039 |
| 8 | Is that step's page this page? Which page is it? | every step's selector here, forms, capture metadata, frames | LC5-05, LC4-02 | No | CS-3092, CS-3039 |
| 9 | Do split, jump and decision steps route as expected? | branch rules, decision conditions, wait | LCS5, LCS4 | No | CS-2795, CS-2364 |
| 10 | Does the element resolve in the player's context? | frames, shadow chain, match count, visibility | SEL, FRM, SEL-15..17, SHD | No | CS-2815, CS-3062 |
| 11 | Does it resolve in time? | appear time from an anchor vs the player's wait | PRF-01, ST5-03, FL4-F4-38 | No | CS-2590, CS-1882 |
| 12 | Does the step advance, validate and show correctly? | event trace, validation target, stacking, theme | ADV, VAL, ZIX, THEME, CCS | No | CS-3141, CS-3042, CS-3081 |
| 13 | Do the customer scripts do what the player expects? | static verdicts; sandboxed dry run with consent | SCR | No | CS-2247, APTY-4581 |
| 14 | Is the language right and is the text there? | locale sources, translations, text-dependent selectors | LNG, LO5, LO4 | No | CS-2927, CS-2618 |
| 15 | Did the route change under the run? | nav timeline, re-render, instances | NAV | No | CS-3061, CS-2583 |
| 16 | Is the page slow, and is Apty part of it? | long tasks, mutations, segments, z-index mode | PRF-03..10 | No | CS-2689, CS-3138 |
| 17 | What did the player say? | console lines, analytics events, retries | LOG | No | CS-3109, CS-2998 |
| 18 | Does it differ between two runs? | A/B case snapshots | ABX | No | CS-3154, CS-3028, CS-2792 |
| 19 | Is it a known regression of this release? | release vs fix versions | DAP, C4X | No | CS-2757, CS-2104 |

Steps 7 to 15 run per item and per step. Steps 0 to 6 run once per case;
16 to 19 run on request or when an earlier step leaves only "?". The order
is encoded in `BR/case-run/` as the group order per symptom
(`AC/apty/coverage/symptoms.ts`), so the checklist shows the SE the same
sequence an engineer would follow.

## 6. Area by area

Each subsection gives the player behaviour (cited), what the Agent checks
now, the gap, the rules and the evidence the row shows. "Decided" means the
row can be `fail`; "inferred" means a fail is shown as a candidate
(`AC/apty/coverage/inferred.ts`).

### 6.1 Entry points and playing away from the start page

**Player.**

- 5.x has no start URL. The run starts at the last attached step with
  `enableEntryPoint` whose `entryPointRuleId` passes the visibility gate,
  else at `order === 1`, silently
  (`libs/client/workflow-engine/src/run/workflow-step.service.ts:129-138`).
  The visibility gate waits up to 15 × 100 ms for rule results, and a
  missing result counts as false (visibility rules, composed at
  `apps/player/src/main-content-script/ioc.ts:71-74`), so on a slow page an
  entry rule that would be true a second later is false at Play. The step
  waits `workflowWaitTime` (8 s default from 5.2.4, else 5 s) and then shows
  the broken balloon
  (`libs/client/tool-items-schema/src/mappers/flow-step.mapper.ts:48-49`;
  `libs/client/tool-items-components/src/workflow/BrokenRecoveryStep.tsx`).
  Permalink starts are not gated by visibility (`workflow-engine.service.ts:501-517`).
- 4.x has no start URL either. A page is a "frame" (form) in `form.json`.
  The player takes the last milestone step whose form is active, else step
  1 (`components/player-ui/body/content/tool-list/flows/flows.effects.ts:280-302`).
  A milestone whose element is present but whose form is not active stays
  hidden (`flows.effects.ts:352-410`). The error comes at one of two times:
  - **at once**, when the flow is not in the loaded list or its name lacks
    the current locale (`flows.effects.ts:583-598`): a translation,
    segment or deployment cause;
  - **after `workflowWaitTime`** (15 s default,
    `shared/helpers/app.helper.ts:44-47`), the "WorkFlow Error" modal
    (`play-flow.effects.ts:300-342`): an element or page cause. With the
    feature flag `brokenWorkflowRecovery` on, the `StepBrokenWidget` shows
    instead of the modal (`flows.effects.ts:270-273`,
    `components/tools-ui/step-broken-widget/broken-step-widget.component.tsx:289`).
  - When `flow-<id>.json` is empty (a 404 falls back to `[]`), the player
    **returns silently**: no modal and no log (`flows.effects.ts:613-617`).
- 4.x form types [bundle]: URI (regex on the full top `href`, unanchored,
  case-sensitive), custom script (truthy), element anchors (every anchor
  Present or NotVisible), label comparison (strict `===` on `innerText`).
  A form also has a `url` field (`shared/types/common-models.types.ts:131-147`).

**Agent now.**

- 5.x: LC5-01 picks the start step; LC5-05 (PR #152,
  `DX/step-pages-5x.ts`) runs every step's selector when the start step's
  element is missing and names the step whose page this is, the entry rule
  that is false here with its deciding conditions, or "no step of this
  workflow runs on this page".
- 4.x: FL4-F4-29 lists milestones that may start (info only). Form
  activity is never decided: `frameVerdict` returns open for every valid
  form (`DX/frames-4x.ts:32-52`).

**Naming the expected page.** "Not on this page" is half an answer; the SE
needs "it is on page X". The evidence, best first:

| Version | Evidence | Shown as |
|---|---|---|
| 4.x | Step 1's form: name, type, `URI` regex, and its `url` field when set | "Step 1 belongs to 'Opportunity Detail' (URI `/opportunity/.*/view`)" |
| 4.x | Capture-time `urlRegex` and `pageTitle` on the step, when the published step carries them (to verify per editor: both editors drop `uriHash` and `iFramePath`) | masked path template; title only on the SE's screen |
| 5.x | The step's entry rule page conditions (`page.path`, `page.title`) | the condition and its value |
| 5.x | The step's screenshot (`screenshotConfig`) and `screenToken` | the image on the SE's screen; never sent to a model |
| both | Another step of the same workflow that matches here | "Steps 4 to 6 match here" |

**Rules.**

| Rule | Version | Decides | Status | Evidence on the row |
|---|---|---|---|---|
| LC5-05 | 5.x | Start step's element missing here; names the step whose page this is, or the false entry rule; adds the expected page from the entry rule and screenshot | Built (PR #152); expected page planned | Matching step numbers, the entry rule's deciding conditions and page values |
| LC5-06 | 5.x | A stored run waits for step N whose element is not on this page | Planned. Injected: read in the local-storage frame by the Agent's own content script (D-DD3). Extension: only with the Client contract, gated by `aptyClientRecord` | Stored run, step N, matching steps |
| LC5-07 | 5.x | Step-level `visibilityRuleId` false here | Planned | Rule conditions and page values |
| LC5-08 | 5.x | Auto-trigger start step not on this page | Planned | AT5 step, its selector result |
| LC5-09 | 5.x | Entry rule true now but its input arrived late: at Play the 1.5 s gate probably read it false, so the run started at step 1 | Planned, **inferred** (Play time unseen); decided when appear-watch has a replay anchor | Entry rule, the late input, appear time from the anchor |
| LC5-10 | 5.x | Entry flag set with no rule, or a rule id missing from `rule.json` (CS-3003, APTY-4186) | Planned | Step, rule id |
| LC4-01 | 4.x | Form (page) of a step active here: URI decided, label comparison decided, anchors probed per frame, custom script "?" unless constant | Planned | Form name, type, URI regex, anchor results |
| LC4-02 | 4.x | Played away from the start page: step 1's form inactive; names step 1's page and the milestone or step that belongs here | Planned | As LC5-05, with form names and `url` |
| LC4-03 | 4.x | Milestone element present but its form inactive, so the step stays hidden | Planned | Step, form, anchor results |
| LC4-06 | 4.x | Error timing: an immediate error means the flow is missing for this locale, segment or deployment; a 15 s error means element or page | Planned; decided when the Agent watched Play, else asked | Flow in the loaded list, `name[locale]`, time to modal |
| LC4-07 | 4.x | `flow-<id>.json` empty or missing: Play does nothing, silently | Planned | File status and length |

### 6.2 Split, jump and decision steps

**Player.** 5.x split steps take the first branch whose rules are all
truthy; with none, the run fails with `No jump step rule found for step`
(`libs/client/workflow-engine/src/run/workflow-step.service.ts:101-109`);
the split waits 5 s, or from 5.2.5 its own `waitForSplit` (5-60 s)
(`AC/apty/releases.ts`, `SPLIT_WAIT_FROM`). A split routed to a workflow
that cannot be loaded keeps the current run
(`workflow-engine.service.ts:307-400`). 4.x decision points race their
rules for `decisionPoint.timeOut` s or 2000 ms, then move to the next step
(`play-flow.effects.ts:175-248`); condition scripts run in the top frame only
(`play-flow.service.ts:464-476`). The 4.24 rules engine re-runs on every
mutation, so a jump can fire before the new view renders (CS-2364,
CS-2327).

| Rule | Version | Decides | Status |
|---|---|---|---|
| LCS5-01 | 5.x | Which branch each split would take now, with each branch's first false condition; none matches → the run will fail with "No jump step rule found" | Planned |
| LCS5-02 | 5.x | Branch input arrives after the split's wait (appear-watch on the branch's element condition) | Planned; decided with a replay anchor |
| LCS4-01 | 4.x | Decision conditions evaluated: element presence, label, input value; script conditions "?" unless constant; the top-frame-only rule for scripts that need a frame's document (CS-2795) | Planned |
| LCS4-02 | 4.x | Decision timeout (2 s default) shorter than the time the next view takes to render | Planned; decided with a replay anchor |

### 6.3 Run state, windows and user identification

**Player.** 5.x stores the run per application and environment
(`apty_player_local_storage_flow`) in `chrome.storage.local` (extension) or
the local-storage iframe (injected); a tab continues the run when it
becomes visible (`workflow-continuation.service.ts:545-614`). So two tabs
share one run, and the older tab evaluates a step that is not on its page
(CS-3039). 4.x keeps the run in `window.top.sessionStorage`
`apty_player_session_storage_persistent_fractions` (`{fractions, ts}`,
written on every step change and on `pagehide`,
`shared/storage/storage.effects.ts:41-72,129-203,428`); extension mode
prefers the background copy (`:294-300`). A new window copies the opener's
session storage over `postMessage` after 500 ms (`:257-263,307-330`).
Sessions storage is per origin, so a run that crosses origins loses its
state (CS-2138). Resume waits for every resolver action, including
`UPDATE_ACTIVE_SEGMENTS` and `EXECUTE_SEGMENT_JS`
(`components/resolver/resolver.effects.ts:60-71`): if segment JS never
answers, the run never resumes. 4.x identifies the user before loading
`users/<id>.json`; 5.x keeps preferences through a preference call.

| Rule | Version | Decides | Status |
|---|---|---|---|
| LC4-04 | 4.x | Stored run: flow, step, source, expiry from the fractions; the stored step is not on this page (LC4-02 on it) | Planned; decided in injected mode, inferred in extension mode (the background copy wins) |
| LC4-05 | 4.x | Resume blocked: a resolver input never arrived (segment JS failed or blocked by CSP, segments never resolved) | Planned, inferred |
| WIN-01 | both | Another tab of this application is open and the run is shared: the active step belongs to that tab (CS-3039, CS-2205, CS-3129) | Planned; uses `tabs` only, no probe in the other tab without consent |
| WIN-02 | 4.x | New window opened before the opener answered (500 ms copy) (CS-2357, CS-2642) | Planned, inferred |
| WIN-03 | both | The run crossed origins during the case (nav timeline): state is per origin (CS-2138, CS-2129, CS-2094) | Planned |
| USR-01 | 4.x | User id has characters unsafe in a file name, so `users/<id>.json` fails (CS-2779) | Planned; the id is shown as a hash plus its character classes |
| USR-02 | 4.x | `users/<id>.json` answers 403 or 404 (CS-2899, CS-3018) | Planned; status only, the body is never read |
| USR-03 | 4.x | Identification is slow: time from load to the user file (CS-1547) | Planned, injected only (Resource Timing) |
| USR-04 | 5.x | Preference call failed, so dismissed content shows again (CS-3143) | Planned; injected by network, extension "?" |
| USR-05 | 5.x | Started from a permalink, which bypasses segments by design (APTY-6050) | Planned, info |

### 6.4 Rules and entry-point rules

**Player.** 5.x rules: a missing variable resolves to `undefined`, so
`neq`, `notContains`, `notIn` and `isEmpty` are true; `eq` is strict;
`contains` is case-sensitive; regex has no flags
(`libs/shared/rules-engine/src/rule/compare.ts`, `resolver.ts`). Window
values are read in the MAIN world by splitting on `.`; `?.` is not
understood. A rule that throws is "not met", logged once
(`libs/client/rules-evaluation/src/evaluation/rule-evaluation.service.ts:134`).
Rules re-run on DOM mutation and the 500 ms storage poll; the 5 s interval
exists **only when some rule uses time-based variables**
(`userActivity.lastActivityTime` or `dateTime`, `:176-184`). 4.x: the
evaluator is closed [bundle]; custom-script rules run as in §4.4,
synchronously (`services/rule-engine.service.ts:233-273`).

**Agent now.** The 5.x evaluator mirrors the grammar and is tri-state
(`AC/apty/rules/evaluate.ts`); page inputs are read in the MAIN world of
the top frame (`DX/rule-results.ts`). PR #152 adds the note for JavaScript
syntax in window paths (CS-2996). 4.x rule truth is never decided.

| Rule | Decides | Status |
|---|---|---|
| LC5-01 + traces | The start-step row shows the first false condition with expected and actual values | Planned (traces exist in `ConditionTrace`) |
| RUL-01 | Rule element condition evaluated in the frame and shadow root of its selection, with match count | Planned |
| RUL-02 | `element.text` read and compared with the player's semantics | Planned |
| RUL-03 | Value read from the wrong place per §4.4: the value exists in MAIN/top but the player reads isolated, frame-script realm or a frame, or the reverse (CS-2963, CS-3114) | Planned; extends SCR-09 to all frames and both modes |
| RUL-04 | Storage value written after the rule read it (augmentation → storage → rule, CS-2900); 5.x storage poll 500 ms | Planned, inferred |
| RUL-05 | Regex or list value with special characters that the player does not escape (CS-1698, CS-1951) | Planned |
| RUL-4X-01 | 4.x URL, path, query and title expressions decided where they are pure string comparisons | Planned, inferred until O-3 gives the evaluator |

### 6.5 Custom scripts

**Player.** Where each kind runs is §4.4. 5.x: 5 s timeout and `null` on
failure (`libs/client/utilities/src/script-runner.ts`); element scripts are
synchronous; CTA scripts never stop the workflow. 4.x: element and rule
scripts need `'unsafe-eval'` in injected mode; segment JS needs
`'unsafe-inline'` and `'unsafe-eval'` in extension mode.

**Agent now.** Static verdicts SCR-01 to SCR-23 over every script in the
case's files (`AC/apty/scripts/verdicts.ts`, `BR/scripts/scripts-group.ts`);
constant scripts are decided; SCR-08/09 look up selectors and window paths
in the top frame. Scripts are never run (decision O-4).

**Gaps.** Timing (the script reads state before it exists, CS-2467); wrong
frame or realm (APTY-4581, CS-2795); polling scripts never cleared;
non-constant scripts that decide entry rules stay "?".

**Design.** Three layers; the third behind policy and consent.

1. **Static, always.** Purity is an **allow-list**, not a deny-list. A
   script is *pure* only if every call in it is to an allow-listed
   built-in (DOM reads such as `querySelector`, `getAttribute`, `matches`,
   `closest`, `getBoundingClientRect`; `String`, `Array`, `Math`, `JSON`,
   `RegExp` methods) and every member access is static. A computed member
   that is called (`el['cli' + 'ck']()`), any host function
   (`pendo.getSerializedMetadata()`, CS-3114), `eval`, `Function`,
   `import()`, `with`, `constructor` chains, getters defined in the script
   and any write to a global mark it impure. The row names the first
   impure call.
2. **Lookups in every frame and realm.** SCR-08/09 run in each frame and
   realm of §4.4 that the player would use, not only the top frame.
3. **Sandboxed dry run, with policy and consent (D-DD2).**
   `script-dry-run.ts` runs one pure script, on the SE's click, in the
   player's realm for that mode (§4.4): `scripting.executeScript({world,
   frameIds, func})` with a **bundled Sval** passed in the function, so no
   string is evaluated natively and the page CSP's `'unsafe-eval'` does not
   matter (whether the player itself is blocked by CSP is CSP-01/SCR-12's
   question). For 4.x injected frame-script-realm kinds it targets the
   `#letznav-frame-script` frame. The sandbox:
   - gives the script read-only proxies of `window`, `document`,
     `localStorage`, `sessionStorage` and `location` that throw on any
     set, define, delete, and on any call not on the allow-list;
   - replaces `fetch`, `XMLHttpRequest`, `setInterval`, `setTimeout` and
     `postMessage` with stubs that throw;
   - instruments every loop before interpretation with an iteration
     counter (100 000), because a synchronous loop cannot be stopped by a
     timer, and stops at the player's timeout (5 s 5.x);
   - reads `document.cookie` as empty;
   - records the return type and a summarised value, the exception and the
     duration, now and again after the DOM settles.

   Any throw from the sandbox ends the run with "impure at run time:
   <call>". A corpus of adversarial scripts (getters, Proxies, aliased and
   computed members, prototype pollution, `constructor.constructor`, async
   tricks, infinite loops) is part of the tests and must all end impure or
   stopped, with no page change.

This replaces se-flow-design O-4's "fresh isolated world via CDP": a fresh
isolated world cannot see the page globals that the injected player's
scripts read, so it would give a different answer from the player (D-DD2).

| Rule | Decides | Status |
|---|---|---|
| SCR-24 | Dry-run result does not satisfy the contract (boolean for rules, element for element scripts, record for segment scripts), with the value type | Planned, policy + consent |
| SCR-25 | Result differs between first run and settled DOM: a timing dependency (CS-2467, CS-2364) | Planned, policy + consent |
| SCR-26 | Polling script with no clear (`setInterval` left running) (CS-2062) | Planned, static |
| SCR-27 | Element script returns no element in its realm, but one exists in another frame, realm or shadow root (APTY-4581, CS-2795) | Planned, policy + consent |
| SCR-28 | The script needs a page global and runs in a realm that cannot see it (§4.4) | Planned, static |
| SCR-08/09 in all frames | Selectors and window paths a script uses, per frame and realm | Planned |

### 6.6 CSP, per directive

**Player, 5.x extension mode.** CDN and analytics are fetched by the
player's service worker, so page `connect-src` does not apply; the one page
script is `window-script.js` from `chrome-extension://`, which Chrome
generally exempts (not verified). Emotion styles and fonts are inline
`<style>` without a nonce (`libs/client/tool-items-theme/src/WithEmotionCache.tsx:26-33`,
`use-fonts.ts:8-35`); whether the page's `style-src` applies to these
content-script insertions is **not verified**.

**Player, 5.x injected mode.** The customer loader is the tenant snippet
`tenant-<id>/widget-snippet.js`
(`apps/core-service/src/dap/injected-snippet/widget-snippet.service.ts:11-85`):

- it fetches `CONTENT_URL/tenant-<id>/app-urls.json` from the page
  (`connect-src`, `:27-30`);
- with no matching environment it logs `[Apty] No matching version found
  for the current URL:` and stops (`:80`);
- it injects `widget-script.js` only when `window.top === window.self` and
  `tools-script.js` in **every frame that runs the snippet**, both as
  `type="module"` scripts from `CONTENT_URL/assets/<version>/widget/widget-injected/`
  (`:43-71`) — `script-src` must allow that host, and because module
  scripts are fetched in CORS mode the CDN must answer with CORS headers;
- it sets `iframeLocalStorageURL` on the same base (`frame-src`, `:65`).

(`apps/player/injected-entrypoint/injected-entrypoint.ts` is a WXT content
script that loads the same files from `chrome-extension://`; it is a
development harness, not the customer loader.) No nonce and no Trusted
Types policy exist anywhere in 5.x.

**Player, 4.x.** Injected bundles load with `<script src>` from the Apty
host (`inject/elements.ts:18-77`); the about:blank frame bootstraps with an
inline `<script>` written with `document.write`, which inherits the
parent's policy and needs `script-src 'unsafe-inline'`
(`inject/elements.ts:51-53`); element and rule scripts need
`'unsafe-eval'`; extension-mode segment JS needs `'unsafe-inline'` and
`'unsafe-eval'` (§4.4). Nonce support through
`window.top.__APTY_CSP_CONFIG__.nonce` is reported in CS-2735 and CS-2907
but **does not appear in apty-assist `149cfc0` player3.0 source**; it lives
in the injected hook, which the Agent cannot read.

**Agent now.** `BR/probes/page-csp.ts` reads enforced main-frame headers and
meta; it evaluates `eval`, inline script and inline style only. SCR-12 and
LD4-D-22 use it, for 4.x only. Violations are captured by the console
bridge (`apps/browser-extension/src/entrypoints/content/console-bridge.ts`)
and LOG-04 fails when Apty hosts are blocked.

**Policy model** (`AC/apty/csp`). Directive fallback (`script-src-elem` →
`script-src` → `default-src`), host-source matching, `'self'`, schemes,
nonces and hashes, and `'strict-dynamic'`: with `'strict-dynamic'` and a
nonce or hash, host allow-lists and `'unsafe-inline'` are ignored, and a
script inserted by an already trusted script is allowed. Without this, a
host-allowlist verdict is wrong on nonce + strict-dynamic policies.

**Rules.** Each evaluates one need of one mode against the effective policy
of the document that has the need, per frame for the 5.x snippet; a
violation seen in the case upgrades a candidate to a fail.

| Rule | Need | Mode | Class | Status |
|---|---|---|---|---|
| CSP-01 | `script-src` allows the loader: 5.x module scripts from the content host; 4.x bundles from the Apty host | injected, both | Decided; the 4.x nonce branch is inferred until verified in a browser or the hook source | Planned |
| CSP-02 | `connect-src` allows the content host (`app-urls.json`, files), API and analytics ingest | injected, both | Decided | Planned |
| CSP-03a | `frame-src`/`child-src` allows the 5.x local-storage iframe origin | 5.x injected | Decided | Planned |
| CSP-03b | `script-src 'unsafe-inline'` for the 4.x about:blank bootstrap (inherited policy) | 4.x injected | Decided | Planned |
| CSP-04 | `style-src` allows inline styles (Emotion, themes, custom CSS) (APTY-4775) | both | Decided in injected mode; inferred in extension mode until verified | Planned (4.x part is SCR-12) |
| CSP-05 | `font-src` and `img-src` allow Apty fonts and images (closes TH5-C-21) | both | As CSP-04 | Planned |
| CSP-06 | `require-trusted-types-for 'script'` breaks `innerHTML` sinks (announcements, broken-step balloon) | both | Decided in injected mode | Planned |
| CSP-07 | A report-only policy would break the player when enforced | both | Info | Planned |
| CSP-08 | Not CSP: CORS (including module-script CORS on the 5.x content host), ORB or a failed preflight explains the failure (APTY-5860, APTY-5266, CS-2867) | both | Decided from the request's outcome | Planned |
| CSP-09 | Not CSP: Salesforce Lightning Web Security or Locker (CS-3096) | both | Inferred | Planned |
| LOG-05 | 5.x snippet said "No matching version found" | 5.x injected | Decided | Planned |

### 6.7 Restricted pages

**Player.** 5.x: each `restrictionPatterns` entry becomes `new RegExp`,
unanchored, tested on `location.href`; invalid patterns are dropped; a match
renders nothing but the workflow engine keeps running, so a step can still
time out invisibly; re-evaluated on history change
(`apps/player/src/main-content-script/widget/widget-restriction.service.ts:10-67`).
4.x: `restrictURLs` are tested the same way, but only the container is
hidden, and only after a mutation on the top document notices that `href`
changed (`index.tsx:97-166`); sagas, polling and the error modal keep
running inside the hidden container.

**Agent now.** LD4-P4-14 decides 4.x (`DX/load-4x.ts:326-386`). WNV-10 and
AT5-04 decide 5.x (PR #152, `DX/restriction-5x.ts`).

| Rule | Decides | Status |
|---|---|---|
| WNV-10 / AT5-04 | 5.x pattern matches this page | Built (PR #152) |
| LD4-P4-14 | 4.x pattern matches this page | Built |
| RST-01 | A run is active on a restricted page: steps time out unseen | Planned |
| RST-02 | Restriction rows run for S-STEP, tooltip, launcher and validation symptoms | Planned (symptom wiring) |
| RST-03 | 4.x releases that ignore `restrictURLs` (CS-2809, CS-2830) | Planned, version-gated |
| RST-04 | 4.x first load: no mutation since load, so the pattern is not yet applied | Planned, inferred |

### 6.8 Iframes

**Player.** 5.x matches `iframePath` per depth with
`iframeElement.matches(selector)`
(`libs/client/utilities/src/dom/filter-iframe-tool-items.ts`) and discovers
frames inside open shadow roots; the iframe handshake waits 15 s, and a
cross-origin frame waits for its UUID with no limit
(`libs/client/ipc-initiator/src/iframe-connections.ts:8`). 4.x
`isCurrent(path)` checks depth and, level by level,
`parent.querySelectorAll(attachIn)` [bundle]; frames inside shadow roots are
discovered only with `isShadowDOMSupportEnabled`; hidden zero-size frames
and `IGNORE_FRAME_IDS` are skipped (`isolation.helpers.ts:215-223`). In
injected mode the player reaches a cross-origin frame **only if the
snippet also runs in that frame's document** (5.x `tools-script.js` in any
frame that runs it, `widget-snippet.service.ts:68-71`).

**Agent now.** The frame tree (`BR/frame-tree.ts`) reaches every frame; the
5.x element probe runs per frame but skips about:blank
(`BR/element-probe.ts:39`); SEL-05 and SEL-12 explain frame scope and depth.
On `main`, 4.x probes run in the top frame only
(`BR/probes/page-4x.ts:306-310`). The working tree adds per-frame probing
for types 3 and 4 with reach and snippet detection
(`DX/element-frames-4x.ts:116-130`).

| Rule | Decides | Class | Status |
|---|---|---|---|
| FRM-01 | 4.x step, tool and rule elements probed in the frame named by `frames[].attachIn` / `iFramePath` (removes the false FL4-F4-32) | Types 3/4 decided (type 3 with several matches: which wins is inferred); types 1/5 inferred until O-3 | Working tree for types 3/4; types 1/5 planned |
| FRM-02 | Frame path level k: its selector matches nothing in its parent, or matches another frame | Decided | Planned |
| FRM-03 | Frame not loaded, errored, or about:blank/srcdoc skipped by the player | Decided | Planned |
| FRM-04 | Cross-origin frame in injected mode, and the snippet does not run in its document: the player cannot reach it | Decided when the Agent's content script answers in the frame; else "?" | Planned |
| FRM-05 | 4.x frame skipped as hidden or ignored (upgrades LD4-P4-18 from info) | Decided | Planned |
| FRM-06 | Cross-origin frame origin not in the configured cross-origin list (CS-2815) | Decided with Admin data (companion ADM-12); else "?" | Planned |
| FRM-07 | 4.x frame inside a shadow root and `isShadowDOMSupportEnabled` off: the player never discovers it | Decided | Planned |
| FRM-08 | 4.x snippet appended inside a frame instead of the top document (CS-2623, CS-2551) | Decided | Planned |

### 6.9 Shadow DOM

**Player.** 5.x `selectElementRoot` walks `shadowRootSelectors`; when a
host is missing or its root is closed it **silently falls back to
`document`** (`libs/client/element-identification/src/containers.ts:4-16`).
The deep shadow search is off (`queryShadowDOMAsFallback: false`,
`libs/client/tool-items-schema/src/mappers/application.mapper.ts:51`), and
mutations inside shadow roots are observed only with
`enableShadowDOMSupport` (`:47`). 4.x behaves the same for `shadowRoots`
[bundle]; its deep search runs only with `ShadowRootsPlayer` in injected
mode (`shared/helpers/element-identification.helpers.ts:174-235`).

**Agent now.** SEL-13 (broken host) and SEL-06 (matches inside a shadow root
but no path) exist; closed roots are "not checked". The Agent's deep query
enters closed roots too (`DS/composed-tree.ts`), so SEL-06 can advise a
Studio re-select that cannot work. 4.x probes use plain
`document.querySelector`.

| Rule | Decides | Status |
|---|---|---|
| SEL-15 | Host selector at level k matches nothing (not rendered or renamed) (APTY-4579) | Planned (splits SEL-13) |
| SEL-16 | Host found, root closed: the player can never reach the element; no Studio re-select helps | Planned (splits SEL-13, corrects SEL-06) |
| SEL-17 | Host found, root not yet attached (custom element not upgraded): a timing cause, re-checked by appear-watch (CS-3062) | Planned |
| SHD-01 | Element is inside a shadow root and the shadow flag is off, so only the 1 s retry finds it (5.x `enableShadowDOMSupport`, 4.x `isShadowDOMSupportEnabled`) | Planned, inferred |
| SHD-02 | 4.x probe walks `shadowRoots` like the player, and the deep search only in injected mode with the flag (CS-2135) | Planned |
| SHD-03 | Salesforce Lightning Web Security or Locker detected (CS-3096) | Planned, info |
| SHD-04 | Shadow root inside a cross-origin frame: needs frame reach (FRM-04) and the shadow flag in that frame (CS-2103, CS-1722) | Planned |

### 6.10 SPA route changes

**Player.** 5.x hooks `pushState`, `replaceState`, `popstate` and
`hashchange` in the MAIN world
(`libs/client/rules-evaluation/src/main-world/history-change-observer.ts`),
but the event **only re-evaluates restriction**
(`apps/player/src/main-content-script/messaging/window-ipc.service.ts:58`).
Rules re-run on DOM mutation and the 500 ms storage poll; the 5 s interval
runs only when a rule is time-based (`rule-evaluation.service.ts:176-184`).
4.x hooks history only for Pulse; everything else is mutation-driven, and
the current step is not reset on a route change, so a step from the
previous route fails at the threshold. 4.x Pulse identifies a page by its
title (CS-2971, CS-2766).

**Agent now.** The tab URL is read once per check; W5-73 and P4-14 are info
rows. A history hook exists for DOM Health (`packages/browser-runtime/src/runtime/page-hooks-registration.ts`),
not for diagnosis.

**Design.** The timeline is **passive**: `webNavigation.onHistoryStateUpdated`,
`onReferenceFragmentUpdated` and `onCommitted` in the service worker (no
page code), the Navigation API's `navigate` and `currententrychange` events
where available, `popstate`, `hashchange`, and a `<title>` observer. It
does not patch `pushState` or `replaceState`, which the player also patches
and which some hosts replace (CS-3090). It begins when the probe is
installed; earlier route changes are "?" except what the SW log holds.

| Rule | Decides | Status |
|---|---|---|
| NAV-01 | The case records a navigation timeline (masked) and shows the last route changes | Planned, info |
| NAV-02 | 5.x: route changed with no DOM mutation after it, and no rule is time-based: URL rules hold the old result until the next DOM mutation or storage change (no periodic re-check for this application) | Planned, inferred; `hasTimeBasedRules` computed from `rule.json` |
| NAV-03 | The running step belongs to the previous route (4.x CS-3092, 5.x CS-3039) | Planned; uses LC5-05 / LC4-02 on the new route |
| NAV-04 | Several live instances of the view; the player takes the first, which is in an inactive tab (CS-2836, CS-2984, CS-1882) | Planned |
| NAV-05 | Apty step attributes or listeners lost after a host re-render (`data-apty-workflow-step-id` gone, CS-2583, CS-2774) | Planned |
| NAV-06 | First load arrived through a redirect or SSO chain: SW `webRequest.onBeforeRedirect` and `transitionQualifiers` (`server_redirect`, `client_redirect`), plus `document.referrer` (CS-3154, CS-2484). Navigation Timing `redirectCount` is 0 for cross-origin redirects, so it is not used | Planned, info or candidate; "?" when the SW was not running at that load |
| NAV-07 | 4.x Pulse page identity: the title (hash) did not change across distinct routes, so Pulse records one page (CS-2971, CS-2766) | Planned |
| NAV-08 | 4.x injected display condition read a stale location at first evaluation (frame vs top location, CS-3061) | Planned, inferred |
| NAV-09 | Permalink parameter still in the URL after the flow closed (CS-2080) | Planned, info |

### 6.11 Multi-language

**Player.** 5.x picks the stored choice, else the **default** locale, else
`<html lang>` prefix, else the first enabled locale
(`apps/player/src/main-content-script/locale/locale.service.ts:30-54`): with
a default set, the page language is ignored. Content falls back to `en`,
not to the app default (`libs/shared/core/src/utilities/locale-fallback.ts`).
With `shouldValidateLocales`, a workflow without a name, success or
feedback text in the language is dropped from the widget
(`libs/client/tool-items-schema/src/mappers/workflow.mapper.ts:28,39`).
4.x: stored choice, player default, Workday or `<html lang>` or browser
language (matched by code, `aliasCodes`, then prefix), default, first
(`components/app/locales/locales.effects.ts:96-146`), re-detected on every
DOM change with `detectLocaleOnDomChange` (`:150-157`); a missing
translation hides the flow, and a language change ends the running flow
(`:68`). UI strings come from `locales/<code>.json`.

**Agent now.** LO5-G5-13 picks the 5.x language ("?" when the stored choice
is unread), LO5-G5-14 flags borrowed text; 4.x `pickLocale4x`; DOM Readiness
measures locale reliance for onboarding only.

| Rule | Decides | Status |
|---|---|---|
| LNG-01 | Each language source with its value, the one the player stopped at, and why (CS-2927, CS-2121) | Planned |
| LNG-02 | 4.x container (label or tag) lacks the language, so its content is hidden (CS-2070) | Planned |
| LNG-03 | Selector or rule depends on visible text (`:contains`, XPath `text()`, localized attributes, `element.text`, `page.title`, label comparison) and the page language differs from the capture (CS-2618) | Planned |
| LNG-04 | Code mismatch (`pt-BR` vs `pt`, alias codes, APTY-6264, APTY-6226) | Planned |
| LNG-05 | Step N has no text in the reader's language (5.x step `locales[]`) (CS-2556, APTY-5854) | Planned |
| LNG-06 | 5.x `shouldValidateLocales` drops the workflow: name, success or feedback text missing in the language | Planned |
| LNG-07 | 4.x `detectLocaleOnDomChange`: whether it is on, and whether the host changed `<html lang>` after load (CS-2927) | Planned |
| LNG-08 | 4.x search keywords exist only for some locales (CS-1918, CS-2440) | Planned |
| LNG-09 | UI string keys missing from `locales/<code>.json` (CS-1919, CS-1894) | Planned |

### 6.12 Performance and slow pages

**Player.** 5.x step wait: `workflowWaitTime` s (8 s default; 5 s before
5.2.4), or `optionalTimeOut` for optional steps
(`libs/client/tool-items-schema/src/mappers/flow-step.mapper.ts:48-49`;
`application.mapper.ts:55`); retries every 1 s. A hidden but present
element counts as success. DOM debounce `domDebounceTime ?? 100` ms
(`libs/client/utilities/src/dom/dom-change.service.ts:24,75`). 4.x: 15 s
`flowThreshold` and `stepStopThreshold`, overridable by
`customConfig.workflowWaitTime`; mutations debounced 100 ms with 500 ms
max wait; `customConfig.ignoreDOMConditions` filters mutations
(`dom-tracking.service.ts:127-148`); no CDN timeout.

**Agent now.** S-LAUNCH retries at 1, 2 and 2 s (`DX/launch-element-5x.ts:38-66`);
ST5-03 and FL4-F4-38 state the wait as info; no long tasks, no navigation
timing, no file durations.

**The start anchor.** PRF-01 compares two times; the Agent sees the
element's first match but usually not when the player started the step
(5.x extension activation logs are debug level; the default is WARN).
Anchors, best first:

1. **Replay under watch.** The SE presses "Watch" and performs the action
   that starts the step; the anchor is the SE's own event (event-trace).
2. **4.x step change.** The fractions' `ts` changes when the step changes
   (`storage.effects.ts:428`).
3. **Player log line**, when the level was raised (companion D-SA5).
4. **None.** Then the row is inferred and says the time is from the start
   of the watch.

`appear-watch.ts` watches for at most the player's wait plus 50%, capped at
30 s, with one MutationObserver (childList and subtree, no attributes) on
the frames the step's path names, callbacks coalesced per animation frame,
and a 500 ms poll fallback; it stops at the first match, and it backs off
to the poll alone if callbacks exceed 200 per second (which is itself
PRF-03 evidence). The SE sees a live "waiting for step 3's element (4 s of
12 s)" row.

| Rule | Decides | Status |
|---|---|---|
| PRF-01 | Element appeared after the player's wait for this release and tenant, or did not appear within wait + 50% | Planned; decided with an anchor (1-3), inferred without |
| PRF-02 | Element present but hidden counts as success, so no balloon shows | Planned, info |
| PRF-03 | Mutation storm: mutations per second and long-task time during the case (CS-2689, CS-3138, CS-2972) | Planned, inferred |
| PRF-04 | Player file fetch durations (injected: Resource Timing; extension: "?" unless the Client contract, gated by `aptyClientRecord`) | Planned |
| PRF-05 | Start-up timeline: navigation, player root mount, first content | Planned, info |
| PRF-06 | Many active segments and rules evaluated per mutation (CS-2703) | Planned, inferred |
| PRF-07 | Player storage size near the browser limit (CS-2945) | Planned |
| PRF-08 | z-index mode is dynamic and `ignoreDOMConditions` / `ignoreDOMEvents` is empty on a mutation-heavy page (CS-2689, CS-2759, CS-1797) | Planned, inferred; advice only |
| PRF-09 | Console lines per DOM change from the player (CS-2934, CS-3138) | Planned |
| PRF-10 | Injected bundle size and load order: not deferred, blocking parse (CS-2876) | Planned, info |

PRF-01's advice is about the wait, never "make the step optional": an
optional step is skipped, which changes the workflow.

### 6.13 Other client-side

Category 6 holds 49 tickets that are neither selectors nor rules. Each
family reads the page around the target element.

| Rule | Decides | Evidence | Tickets | Status |
|---|---|---|---|---|
| ADV-01 | The host acts on `pointerdown`/`mousedown` while the step advances on click (or the reverse), or the click is cancelled before it reaches the target: 5.x `workflowAdvanceOnClickEventType` (`application.mapper.ts:47`), 4.x `multipleAdvanceOn[]` | event-trace during a replay: event types that reached the target, `defaultPrevented`, propagation stopped | CS-1980, CS-3141, CS-3000, CS-3098 | Planned; decided under replay |
| ADV-02 | The click lands on a portal or overlay element, not the step's element (dropdown options) | `elementsFromPoint` at the click | CS-2097, CS-2592 | Planned |
| VAL-01 | The validation's element is a wrapper, not the input that changes | element tag, form-control descendants | CS-3042 group | Planned |
| VAL-02 | Validation or disable-DOM runs only for elements in the viewport, and the element is outside it | rect vs viewport | CS-3042 group | Planned |
| ZIX-01 | Apty's root or balloon is under a host layer: stacking-context chain of the target and the Apty root, the configured max z-index, the occluder from `elementsFromPoint` | computed styles | CS-3081 group, CS-1797 | Planned |
| ZIX-02 | A `transform`, `filter` or `contain` ancestor makes fixed positioning relative to it | computed styles | CS-3081 group | Planned |
| THEME-01 | Theme id in the content is missing from the themes file, so the default theme applies | CDN files | CS-3013 group, CS-2954 | Planned |
| THEME-02 | Host CSS overrides Apty's elements (4.x is not shadow-isolated) | computed styles on Apty nodes | CS-3013 group | Planned |
| CCS-01 | Custom CSS with auto-position causes a layout loop: style attribute toggling on Apty nodes during a watch | mutation records on Apty nodes | CS-2602 | Planned, inferred |
| CCS-02 | Custom CSS applies only to the default theme (4.x, fixed in a later release) | release gate | CS-2954, CS-2828 | Planned, version-gated |
| A11Y-01 | Focus lock competes with the host's own focus trap | focus events during a replay | CS-2793 group, CS-3069 | Planned, info |
| BFC-01 | Page restored from the back/forward cache: `pageshow.persisted`, navigation type `back_forward`; player state may be stale | page-perf, nav timeline | CS-1884 | Planned, inferred |

### 6.14 A/B comparisons

The engineers' sixth step compares two runs. The Agent cannot switch the
player's mode or turn Apty off itself (that would be a write to another
extension); the SE does the switch, and the Agent records both runs and
diffs them.

A **case snapshot** is the masked PageModel summary plus the findings,
labelled A or B by the SE. `AC/apty/ab-diff` compares two snapshots field by
field and reports what changed: frames and their reach, shadow chain
states, nav events and redirects, appear times, CSP violations, player
lines, rule results.

| Rule | Compares | Tickets | Status |
|---|---|---|---|
| ABX-01 | First load vs reload | CS-3154, CS-3062, CS-3061 | Planned |
| ABX-02 | Extension vs injected (two cases, two machines or profiles) | CS-2792, CS-2780 | Planned |
| ABX-03 | Direct URL vs SSO launch | CS-3154, CS-2484 | Planned |
| ABX-04 | Apty on vs off: long tasks, load time, mutation rate | CS-3028, CS-3017 | Planned, inferred |
| ABX-05 | Studio vs player: the companion's capture-vs-playback flow | CS-2881, CS-1848 | Planned (companion CAP) |
| ABX-06 | Old vs new player release on the same page | CS-2757, CS-2719 | Planned |

## 7. Flows

### 7.1 Played away from the start page

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant CT as Customer tab
  participant CDN
  SE->>AG: "Workflow X shows an error / broken balloon"
  AG->>CT: player, mode, release, app and environment (steps 0-3)
  AG->>CDN: workflow, steps, rule.json (5.x) or flow-<id>.json, form.json (4.x)
  alt 4.x flow file empty
    AG-->>SE: LC4-07: Play does nothing, silently
  end
  AG->>CT: stored run (4.x fractions; 5.x injected local-storage frame)
  AG->>AG: predict the start step (entry rules / active forms), LC5-01, LC4-04
  AG->>CT: every step's selector in its frame and shadow root
  CT-->>AG: match counts per step
  alt start step matches here
    AG->>AG: continue at step 10 of the checklist (element, timing)
  else start step missing here
    AG->>AG: which steps match here; which entry rule or form is false
    AG->>CDN: step 1's form url, capture metadata, screenshot (expected page)
    AG-->>SE: "Step 1 is on page 'Opportunity Detail'; steps 4-6 match here; step 4's entry rule is false: ..." (LC5-05 / LC4-02)
  end
  opt SE replays under watch
    SE->>CT: Play
    CT-->>AG: anchor, appear time, entry-rule input time
    AG-->>SE: LC5-09 / PRF-01 decided, or 4.x error timing (LC4-06)
  end
```

### 7.2 Script dry run with consent

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant CT as Customer tab
  AG->>AG: static verdicts, purity allow-list (SCR-01..23, SCR-26, SCR-28)
  alt policy scriptDryRun is off, or the script is impure
    AG-->>SE: row "?" with the first impure call, or "dry runs are off by policy"
  else pure and allowed
    AG->>SE: "Run this rule script once, read-only, in the player's world?"
    SE-->>AG: yes (this case only)
    AG->>AG: pick realm and frames from §4.4 for this version and mode
    AG->>CT: executeScript(world, frameIds, func = bundled Sval + sandbox + script)
    CT-->>AG: type, summarised value, exception, duration
    AG->>CT: same again after the DOM settles
    CT-->>AG: second result
    AG-->>SE: SCR-24 / SCR-25 / SCR-27 with both results
  end
```

### 7.3 CSP

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent (SW)
  participant CT as Customer tab
  AG->>AG: headers from webRequest for main_frame and sub_frame (D-DD4)
  AG->>CT: meta policies per frame, securitypolicyviolation events
  AG->>AG: mode and version: list the needs (5.x snippet: connect, module script + CORS, frame; 4.x: script, inline, eval, connect)
  loop each need, in the document that has it
    AG->>AG: AC/apty/csp: fallback chain, nonce, hash, strict-dynamic
  end
  AG->>AG: failed requests: CORS, ORB, preflight (CSP-08); LWS markers (CSP-09)
  AG-->>SE: first blocked need with the directive, the host and any violation seen
```

### 7.4 A/B capture

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant CT as Customer tab
  SE->>AG: "Missing on first load, fine after refresh"
  AG->>SE: "Open the page the way users do (A), then reload (B)"
  SE->>CT: first load through SSO (A)
  AG->>CT: probes from install; SW log holds redirects and transitions
  AG->>AG: snapshot A (masked)
  SE->>CT: reload (B)
  AG->>CT: probes again
  AG->>AG: snapshot B
  AG->>AG: AC/apty/ab-diff A vs B
  AG-->>SE: "A arrived through 3 redirects; the player root mounted 6.1 s after load in A and 1.2 s in B; step 1's element appeared after the wait only in A" (ABX-01, ABX-03, NAV-06)
```

## 8. Both versions

Every rule names its version. Rules shared in idea but not in behaviour get
separate IDs (LC5-05 and LC4-02, LCS5 and LCS4). Version adapters stay in
`AC/apty/versions`; new thresholds go to `AC/apty/releases.ts` (which
already holds `STEP_WAIT_TIME_FROM = "5.2.4"` and `SPLIT_WAIT_FROM`) with the
release that introduced them, and each is cited in the coverage manifest
(`docs/development/coverage-manifest.json`) so that drift fails
`audit:apty-coverage`.

## 9. Accuracy

The promise from [`se-flow-design.md`](se-flow-design.md#10-accuracy-drift-and-measurement)
stands and is made measurable: **decided rows are 100% precise**. A decided
rule with one confirmed wrong row (from the SE's "Was this right?" or a
fixture) is demoted to candidate by the rule registry at once, and stays
there until the fix and a re-verification. It is not a promise to find
every cause.

| Class | Meaning | Examples |
|---|---|---|
| **Decided** | The Agent reads the same input and runs the same logic as the player, cited and hashed. Can be a `fail` | URL and restriction regexes; 5.x rules on observed inputs; 5.x selector lookup in the right frame and open shadow root; 4.x type 3 (0 or 1 match) and type 4 lookups; 4.x URI and label forms; CSP directive vs need in injected mode, with nonce, hash and `'strict-dynamic'`; locale order; file presence; appear time vs wait **with a start anchor**; snippet presence per frame |
| **Inferred** | The logic is mirrored but one input is estimated, or the player code is not visible ([bundle]). Shown as a candidate | 4.x types 1 and 5 lookups; 4.x type 3 with several matches; 4.x rule truth; extension-mode CSP-04/05; the 4.x nonce branch of CSP-01; mutation storms; SPA rules stale; shadow flag effects; the 5.x entry-rule race; timing without an anchor; static verdicts on non-constant scripts; 4.x extension-mode stored run |
| **Unknowable from the browser** | The deciding fact is on a server, in another extension, or in the past. Always "?" or out of scope, with who can decide it | ClickHouse lag and dropped analytics events; Redis publish locks; Keycloak and SCIM; S3 write failures swallowed by content-config; Client storage in extension mode without its contract; route changes and redirects before the Agent was running; what the user did before the SE arrived |

Server-side causes are never claimed. When the browser shows a symptom of
one (a stale timestamp, a 5xx), the row names the symptom and the owner, and
the companion design gives the read paths that narrow it.

Measures, in addition to §10 of the SE flow design:

| Measure | Target |
|---|---|
| Precision of decided rules, from "Was this right?" and fixtures | 100%; one confirmed miss demotes the rule |
| Precision of candidates | Reported per rule; a rule below 80% is reviewed |
| False "not on this page" for elements in frames or shadow roots | 0 (FRM-01, SEL-16 tests) |
| Share of "?" rows in categories 1, 8, 9, 10 | Halved after build step 6 |
| Rows that state a timing cause as decided without an anchor | 0 |

## 10. Ticket coverage matrix

Status: **done** (on main), **PR #152** (in review), **working tree**
(uncommitted Agent work), **planned** (this design), **product gap** and
**out of scope** (server or other teams).

| Category | Tickets | Rule IDs | Status |
|---|---|---|---|
| 1 Entry flag without a rule | CS-3003, APTY-4186 | LC5-10, LC5-05 | planned; PR #152 |
| 1 Played away, 5.x | APTY-4186, CS-3039 | LC5-01, LC5-05 | done, PR #152 |
| 1 Expected page named, both | CS-3092, CS-1933, CS-1600 | LC5-05, LC4-02 | planned |
| 1 4.x forms | CS-3092, CS-2889, CS-1933, CS-1600, CS-2520 | LC4-01, LC4-02, LC4-03 | planned |
| 1 4.x form not in published data | CS-3108 | companion PUB-4X-02, LC4-01 | planned |
| 1 Stored run, resume | CS-2619, CS-2492, CS-3129, CS-3125 | LC4-04, LC4-05, LC5-06 | planned |
| 1 Windows and origins | CS-3039, CS-2205, CS-2357, CS-2642, CS-2138, CS-2129, CS-2094, CS-1728, CS-1839 | WIN-01..03 | planned |
| 1 Split, jump, decision | CS-2795, CS-2685, CS-3113, CS-2879, CS-2364, CS-2327 | LCS5-01/02, LCS4-01/02 | planned |
| 1 Step messages pasted, "workflow error" | CS-3109, CS-2998, CS-3125 | router, LOG | PR #152 |
| 1 Context mode | CS-2792, CS-2641, CS-2774 | FRM-04, ABX-02, W4X | planned; W4X done |
| 1 Auto-trigger | CS-2827, CS-3107 | LC5-08, AT5 | planned; AT5 done |
| 1 Regressions | CS-2757, CS-2711, CS-2618, CS-2590, CS-2725 | DAP, C4X, ABX-06 | partly done |
| 1 Migration | CS-2886, CS-2884, APTY-4594, CS-3158 | companion MIG | planned |
| 1 Process starts from any step | CS-3101 | — | product gap (APTY-5870) |
| 2 Window paths and syntax | CS-2996 | resolver note | PR #152 |
| 2 World and frame | CS-2963, CS-3114, CS-2561 | RUL-03, SCR-09, SCR-28 | planned |
| 2 Storage timing | CS-2900 | RUL-04 | planned (inferred) |
| 2 Element, text, operators | CS-2824, CS-3056, APTY-3969 | RUL-01, RUL-02 | planned |
| 2 Regex and special characters | CS-1698, CS-1951 | RUL-05 | planned |
| 2 Schema drops, wrong data | APTY-5931, APTY-3690, APTY-5942 | SCH; companion ADM-05 | done (SCH); planned |
| 2 Content not linked | CS-2990, CS-3102, CS-2832 | CNV; companion ADM-04 | done; planned |
| 2 4.x segments and rules | CS-2830, CS-2457, CS-1889, CS-2119, CS-2502 | RUL-4X-01, RST-03 | planned (inferred) |
| 2 User identification | CS-2779, CS-2899, CS-3018, CS-3043, CS-1627 | USR-01..03 | planned |
| 2 Preferences, permalinks | CS-3143, APTY-6050 | USR-04, USR-05 | planned |
| 2 Admin rule editors | CS-2698, CS-2847, CS-3021 | companion ADM-05 | planned |
| 2 Daily user count, out-of-segment DAPTY | CS-2850, CS-3119 | — | out of scope |
| 3a Static script checks | CS-2247, CS-1843, CS-2222 | SCR-01..SCR-23 | done |
| 3a Host built-ins replaced | CS-3090, CS-3024, CS-2026 | LD5-ENV-01 | PR #152 |
| 3a Wrong frame or realm | APTY-4581, CS-2795, CS-2111, CS-2110, CS-1975, CS-1972 | SCR-27, SCR-28 | planned |
| 3a Timing, polling | CS-2467, CS-2364, CS-2062, CS-2061, CS-2582 | SCR-25, SCR-26 | planned |
| 3a Snippet in a frame | CS-2623, CS-2551 | FRM-08 | planned |
| 3a Custom CSS | CS-2954, CS-2828, CS-2602 | CCS-01, CCS-02 | planned |
| 3a Advance type mistaken for a script need | CS-1980 | ADV-01 | planned |
| 3a Server-side script saves | CS-2475, CS-2219 | — | out of scope |
| 3b CSP, 4.x | CS-2780, CS-2735, CS-2907, CS-1933, CS-2448, APTY-2010 | SCR-12, LOG-04, CSP-01..06 | 4.x eval done; rest planned |
| 3b Styles | APTY-4775 | CSP-04 | planned |
| 3b Not CSP | CS-3096, APTY-5860, APTY-5266, CS-2867, CS-1985 | CSP-08, CSP-09 | planned |
| 3b Apty's own CSP | APTY-1853 | companion ADM-13 | planned |
| 6 z-index, positioning | CS-3081, CS-3073, CS-3071, CS-3051, CS-1797 | ZIX-01, ZIX-02 | planned |
| 6 Validations, disable-DOM | CS-3042, CS-2992, CS-2628, CS-2799 | VAL-01, VAL-02 | planned |
| 6 Advance-on | CS-3141, CS-3000, CS-2097, CS-2592, CS-2583 | ADV-01, ADV-02, NAV-05 | planned |
| 6 Themes and fonts | CS-3013, CS-3006, CS-2938, CS-3065 | THEME-01, THEME-02, CSP-05 | planned |
| 6 Storage size | CS-2945 | PRF-07 | planned |
| 6 Accessibility | CS-2793, CS-2746, CS-2684 | A11Y-01 | planned (info) |
| 6 bfcache | CS-1884 | BFC-01 | planned (inferred) |
| 6 First-load display condition | CS-3061 | NAV-08 | planned |
| 7 Restricted pages | CS-3080, CS-2809 | LD4-P4-14, WNV-10, RST-01..04 | done (4.x), PR #152 (5.x), planned |
| 7 App URL mismatch | CS-2469, CS-2871, CS-2641, CS-2168, CS-2161 | WNV-02/03/04, W4X-02/03, LOG-05 | done; LOG-05 planned |
| 7 Widget display, republish | APTY-6061, CS-3140, CS-3130, CS-3008 | WNV-07; companion PUB | done; planned |
| 7 Redirects | CS-2484, CS-3154, CS-3009 | NAV-06, ABX-03 | planned |
| 7 Builds, GPO, IE mode | CS-2699, CS-2617, CS-3112, CS-2146 | — | out of scope (deployment) |
| 8 Cross-origin list | CS-2815, CS-1601, CS-1825, CS-2063, CS-2626 | FRM-06; companion ADM-12 | planned |
| 8 Unsupported combinations | APTY-4581, CS-2561, CS-2729 | FRM-04, SCR-27 | planned |
| 8 4.x frames | CS-2881, CS-2921, CS-1950 | FRM-01, FRM-02 | working tree (types 3/4); planned |
| 8 Frame attributes lost | CS-2774, CS-2176, CS-2041 | FRM-05, NAV-05 | planned |
| 8 Picker in frames | CS-3121, CS-3131, CS-2244, CS-3010 | companion CAP5 | planned |
| 8 5.x frames | CS-2815 (5.x analogues) | SEL-05, SEL-12 | done |
| 9 Shadow DOM | CS-3062, CS-2135, APTY-4579, APTY-5270 | SEL-06, SEL-13, SEL-15..17, SHD-01/02 | partly done; planned |
| 9 Shadow in frames | CS-2103, CS-1608, CS-1722 | SHD-04 | planned |
| 9 LWS, closed | CS-3096 | SHD-03, SEL-16 | planned |
| 9 Chained shadow scripts | CS-1852, CS-1725 | SCR-24 | planned |
| 9 Flags not migrated | CS-2887 | companion ADM-08, MIG-02 | planned |
| 10 SPA routes | CS-3061, CS-3092, CS-2583, CS-2836, CS-2984, CS-2989, CS-1882 | NAV-01..05, NAV-08 | planned |
| 10 Pulse page identity | CS-2971, CS-2766 | NAV-07 | planned |
| 10 Permalink parameter | CS-2080 | NAV-09 | planned |
| 10 Redirects, origins | CS-3154, CS-2484, CS-2138 | NAV-06, WIN-03 | planned |
| 10 Not reproducible, diagnostic logs | CS-3034 | LOG | partly done |
| 11 Detection | CS-2927, CS-2121 | LO5-G5-13, LNG-01, LNG-07 | partly done; planned |
| 11 Missing translations | CS-2070, CS-2556, APTY-5854, CS-2198 | LNG-02, LNG-05, LNG-06 | planned |
| 11 Text-dependent selectors | CS-2618 | LNG-03 | planned |
| 11 Codes and UI strings | APTY-6264, APTY-6226, CS-1919, CS-1894 | LNG-04, LNG-09 | planned |
| 11 Search per locale | CS-1918, CS-2440 | LNG-08 | planned |
| 11 Translation publish bugs | CS-2635, APTY-5939, APTY-6039, APTY-5645 | companion PUB-09 | planned |
| 11 Admin translation editors, exports | CS-2461, CS-3048, CS-3040, CS-2901 | — | out of scope (server) |
| 12 Timing | CS-2590, CS-1882, CS-3109, CS-2711 | ST5-03, FL4-F4-38, PRF-01 | info done; planned |
| 12 Mutation storms | CS-2689, CS-2759, CS-3138, CS-2934, CS-2972, CS-2802, CS-2703 | PRF-03, PRF-06, PRF-08, PRF-09 | planned |
| 12 Slow identification | CS-1547 | USR-03 | planned |
| 12 Bundle and load order | CS-2876 | PRF-10 | planned |
| 12 Apty on vs off | CS-3028, CS-3017 | ABX-04 | planned |
| 12 Regressions | CS-2719, CS-2108, CS-2085, CS-2104 | DAP, C4X, ABX-06 | partly done |
| 12 Load tests | APTY-6170, APTY-6179 | — | out of scope |
| 4, 5 Studio, Admin, publish, analytics | see the companion | STU, CAP, ADM, PUB, ANL, MIG | planned |

## 11. Configuration

New org policy keys, added to
[`se-flow-design.md` §9](se-flow-design.md#9-configuration-org-policy-set-once-by-it):

| Key | Holds | If absent | Used by |
|---|---|---|---|
| `scriptDryRun` | `off` or `consent` | `off`: no customer script is ever run; SCR-24/25/27 stay "?" | §6.5, D-DD2 |

Probes that read headers of sub-frame documents (D-DD4) and the SW
navigation log (NAV-06) need no new key: they read the page the SE asked
about, store masked values and make no request. Rows that need the Client
contract (LC5-06 and PRF-04 in extension mode) run only when
`aptyClientRecord` is `optional`, per the se-flow principle "No Client
dependency".

## 12. Build plan

One PR per step. Each step adds its rule IDs to the `RuleId` union
(`DX/types.ts`), labels to `AC/apty/coverage/rule-labels.ts`, conditions with
hashed ranges to `coverage-manifest.json`, rows to
[`se-flow-coverage.md`](se-flow-coverage.md), co-located tests (pass, fail
and "?" each), and runs `npm run preflight` and `npm run audit:apty-coverage`.

| Step | Content | Why this order |
|---|---|---|
| 1 | FRM-01 for types 3/4 (finish the working tree); SHD-02: 4.x probes walk `shadowRoots`; `AC/apty/page-model` masking | Removes today's false fails; masking before any new probe |
| 2 | SEL-15/16/17 split of SEL-13, SEL-06 corrected for closed roots | Removes wrong advice |
| 3 | LC4-01/02/03/06/07 and the expected page for LC5-05 and LC4-02 | Category 1 is the largest |
| 4 | `appear-watch.ts` with anchors and caps, `event-trace.ts`; PRF-01, LC5-09, wired into LC5-05, LC4-02 and S-STEP | Turns "?" timing into decided rows |
| 5 | `frame-map.ts`, FRM-02..08, SHD-04, element probe on about:blank | Category 8 |
| 6 | `csp-policies.ts`, `AC/apty/csp` with nonce, hash and `'strict-dynamic'`, CSP-01..09, LOG-05 | Blocks rollouts |
| 7 | `nav-timeline.ts` (passive) and the SW log; NAV-01..09, WIN-03 | Category 10 |
| 8 | LC4-04/05, LC5-06 (injected first), WIN-01/02, USR-01..05 | Run state and identity |
| 9 | LCS5-01/02, LCS4-01/02 | Split and decision steps |
| 10 | `locale-sources.ts`, LNG-01..09 | Category 11 |
| 11 | RUL-01..05, LC5-01 traces, LC5-07/08/10 | Rules depth |
| 12 | Purity allow-list, SCR-26, SCR-28, SCR-08/09 in all frames and realms | Safe script checks |
| 13 | `script-dry-run.ts`, the sandbox and its adversarial corpus, SCR-24/25/27, behind `scriptDryRun` and D-DD2 | Needs the owner decision |
| 14 | `page-ui.ts`: ADV, VAL, ZIX, THEME, CCS, A11Y, BFC | Category 6 |
| 15 | PRF-02..10, RST-01..04 | Completes performance and restriction |
| 16 | `AC/apty/ab-diff`, `ab-compare.ts`, ABX-01..06 | A/B comparisons |

Each step is also covered in `tooling/e2e/se-flow-kit.mjs` with a fixture
page per behaviour (nested frames, a cross-origin frame with and without
the snippet, closed and late shadow roots, an SPA with `pushState` and no
mutation, a strict-CSP page with nonce and `'strict-dynamic'`, a slow
element, a host that acts on `mousedown`).

## 13. Risks and decisions

**Risks.**

| Risk | Mitigation |
|---|---|
| Watching a page for up to 30 s makes the case feel slow | Live row with elapsed time; the SE can stop the watch; only for timing questions |
| appear-watch adds load to a page that is already slow (mutation storms) | One observer per named frame, no attribute observation, callbacks coalesced per frame, back-off to a 500 ms poll above 200 callbacks/s, hard 30 s stop |
| Hooks clash with the player's own history patch or a host's replaced built-ins (CS-3090) | No history patching: passive webNavigation and Navigation API events only |
| URLs and titles leak record ids, search terms or SSO tokens | Masked before storage (§4.3); raw URL only on screen, on request |
| A dry run changes the customer's data | Policy `scriptDryRun` off by default; allow-list purity; read-only proxies that throw on any write or non-allow-listed call; loop counter; consent per case; adversarial test corpus |
| The 4.x [bundle] copy differs from the pinned player | Rules that rely on it are inferred until O-3 |
| Probes in every frame are slow on frame-heavy pages (Infor, Oracle) | Budget per case; frames beyond depth 4 are summarised |
| Player behaviour drifts | Manifest hashes; `audit:apty-coverage` at each release |

**Decisions this design proposes.**

| ID | Question | Proposed default |
|---|---|---|
| D-DD1 | Watch the page for timing questions up to the player's wait + 50%, max 30 s | Yes |
| D-DD2 | Run customer scripts that the allow-list marks pure, in a sandbox, in the player's realm (§4.4) through `scripting.executeScript` with a bundled Sval, with the SE's consent per case. **Revises se-flow O-4** ("No"; "a fresh isolated world via CDP"): a fresh isolated world cannot see the page globals the injected player reads | Behind `scriptDryRun`, off by default; consent each case |
| D-DD3 | Read the 5.x injected run from the local-storage frame with the Agent's own content script | Yes, read only |
| D-DD4 | Capture CSP headers of sub-frame documents and report-only policies | Yes |
| D-DD5 | Split SEL-13 into SEL-15/16/17 and keep SEL-13 as an alias for stored rows | Yes |
| D-DD6 | New rule families LC4, LCS5, LCS4, WIN, USR, RUL, FRM, SHD, NAV, CSP, LNG, PRF, RST, ADV, VAL, ZIX, THEME, CCS, A11Y, BFC, ABX | Yes |
| D-DD7 | Mask URLs and titles in PageModel; never store a raw URL | Yes |
| D-DD8 | Passive navigation timeline; no history patching | Yes |

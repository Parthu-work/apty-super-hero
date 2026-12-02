# Phase 1 completion prompt: finish workflows, end to end (4.x and 5.x)

You are the **implementation session** that finishes Phase 1 (workflows) of
the SE debugging flow in **Parthu-work/apty-super-hero**. A separate
**review session** checks your work: after each item you print a REPORT
block (§7) that the owner pastes there. Write every report so someone who
cannot see your terminal can judge it.

---

## 1. Where you start

- Branch **`phase1-4x`** (head `a41696d` or later). Work and push **only**
  there. No pull request. Never merge, force-push or push elsewhere.
- Everything from sessions A, B and C is merged into it. 162 of the 218
  Phase 1 conditions in `docs/development/coverage-manifest.json` have
  `ruleIds`; 56 do not (§4, block B).
- The product works end to end and was hand-tested by the owner on a live
  5.x customer page (§4, block A): the Agent found the tenant, application
  and environment from the page, read the published files from Apty's CDN
  with no login, ran the checks, showed the result and Ask Dapty guidance
  from the owner's KB.

## 2. Read first (only these; read master-prompt sections on demand)

1. `CLAUDE.md`, `AGENTS.md`.
2. This file.
3. `docs/tasks/se-flow/AUDIT-CORRECTIONS.md` (binding; it overrides the
   master prompt, the Phase 1 prompt and the design where they differ).
4. `docs/tasks/se-flow/PHASE-1-WORKFLOWS.md` §4 (scope per WP) and §5.1
   (every condition in scope).
5. The **two hand-offs at the end** of `docs/tasks/se-flow/PHASE-1-REVIEW.md`
   ("Session A on `phase1-4x`" and "Hand-off (session C …)"), and its §6
   (test changes) and §7 (partial items).
6. For a WP's details, the matching section of
   `docs/tasks/se-flow/IMPLEMENTATION-PROMPT.md` (WP13 ~line 1875, WP14
   ~1913, WP15 ~1970, WP16 ~2007, WP17 ~2242). Do not read the whole file.

## 3. Rules (unchanged from the master prompt §1, plus these)

- apty-dap (5.x, cite `3f3adba`; `dc502c81` for AUDIT-CORRECTIONS §F) and
  apty-assist (4.x, `bbb4cbc`) are **read only**. Never import Apty code.
  Every mirrored rule cites `repo:path:line@commit` and `verifiedOn`
  (and `minPlayerVersion` where AUDIT-CORRECTIONS A6/F applies).
- GET only, no credentials or cookies, catalogue paths only, the host gate
  (A1) on every path, fetch limits (A2). Nothing on disk except the
  stripped case record (A13). No customer code executed (O-4 is "no").
  Script and style text never reaches a model (A8).
- **Every behaviour change:** a test that fails on the old code and passes
  on the new (show both). Never delete, skip or weaken a test; an
  assertion change needs owner approval unless a binding decision
  requires it, and every change is recorded in `PHASE-1-REVIEW.md` §6.
- **Before every push:** `tsc` for every touched package (rebuild
  `@apty/agent-core`, `@apty/browser-runtime`, `@apty/ui` `dist` first),
  biome check (it sorts imports), the affected unit suites, and **every
  E2E file the change affects** (always `visibility-check` for a 5.x
  Load or content-check change). The pre-push hook runs the full
  preflight. Delete `apps/browser-extension/dist-e2e` to force an E2E
  rebuild.
- Shared files (`types.ts`, `en.json`/`zh.json`, `coverage-manifest.json`,
  `managed-schema.json`): add entries; do not reorder or rewrite existing
  ones. `managed-schema.json` only uses Chrome policy-schema keywords
  (guard test `src/lib/managed-schema.test.ts`).
- **No multi-agent workflows.** One session at a time on this branch.
- Never write customer names, customer hosts or real item names into the
  repository. Use synthetic fixtures.
- Commit and push **one item at a time**, then print its REPORT (§7).

## 4. Work, in this order

### Block A — owner's hand-test findings (do first)

Context: on a live 5.x customer page (Extension mode, content host
`*.apty.ai`), the owner asked about a workflow with 35 steps, 7 entry
points and one segment "All Users" whose rule is a custom script
`return true`.

- **A-1. Routing misses common phrasings.** "`<workflow>` is not playing
  what to do?" fell through to the KB-card answer: no case, checklist or
  Ask Dapty. `router.ts:270-283` matches only "doesn't/won't … play|open|
  start". Add, with router tests (three phrasings each): "is not playing",
  "not playing", "is not working", "not working", "isn't working",
  "doesn't work", "stopped working", "not starting", "won't play",
  "nothing happens", with or without "what to do". **Fallback:** when the
  message names an item that resolves to a workflow and carries a negative
  ("not", "n't", "never", "no longer", "stopped", "broken", "fails") but
  matches no specific symptom, route to the **union of S-LAUNCH and
  S-AUTO**, never to the KB-only answer. A bare how-to (`isBareHowTo`) is
  unchanged.
- **A-2. The card title must match the symptom.** For "doesn't open when
  I click it" the card said "Why … may not be visible". Titles: S-LIST
  "may not be visible", S-AUTO "may not start by itself", S-LAUNCH "may
  not open", S-STEP "may be stuck or end early". en and zh.
- **A-3. Decide constant scripts by reading them.** A custom script whose
  function body (inside the player's wrapper, parsed with acorn) is a
  single `return <literal>` (`true`, `false`, a number, a string, `null`)
  or `return !0` / `return !1`, with no other statement, is decidable
  without running it: the player reads `!!result` (5.x rule
  `customScript`, 4.x `customScriptPool`). Decide such conditions as
  pass/fail with the evidence "decided by reading the script: it always
  returns true". Any other statement keeps today's "?". Apply it wherever
  WP5 evaluates rules (segments, visibility, entry points, auto-trigger).
- **A-4. Evaluate entry-point and visibility rules that test elements.**
  The start-step row stayed "?" because the entry-point rule ("… visible")
  tests an element. Wire the existing element probe into the rule pass
  for `element.<id>.(exists|visible|text)` when the selector is CSS, XPath
  or picker **and** has one unambiguous match (master WP5 sources table);
  otherwise "?" with the reason. The start-step row then names the step
  the player will start at (last attached entry point whose rule is true,
  else `order === 1`; AUDIT-CORRECTIONS D2 W5-40).
- **A-5. "Doesn't open" must check the start step's element.** The most
  common real cause of "nothing happens when I click it" is a start-step
  element the player cannot find. For S-LAUNCH (and the A-1 fallback),
  after deciding the start step, run the element check for that step on
  the page (the same probe S-STEP uses) and report found / not found /
  ambiguous with the selector. 4.x: the first step rules of F4-29/F4-31.
- **A-6. Specific "next check" advice.** "Test as a user known to match
  the segment" was shown when the only segment is "All Users"
  (constant-true). Build the next check from the rows that are actually
  undecided, most decisive first; never suggest a segment test when every
  segment is decided true.
- **A-7. KB cards with no pack loaded.** After a reinstall the panel said
  "Packs: none loaded" and the KB-card fallback silently had nothing.
  When the fallback is reached with no pack, add an info row "KB cards
  unavailable: no KB pack is loaded" with how to load one (the existing
  pack-load path).
- **A-8. Record the real-tenant result.** In
  `docs/development/se-flow-real-tenant.md`, fill the 5.x row: run on
  2026-11-30 against the owner's KB tenant (`client.app.apty.ai`):
  `content-config.json`, `app-urls.json`, `app-data.json` 200 `ok` with no
  credentials; a missing file 200 `{status:404}` → `not_published`; a path
  under a wrong tenant → the same 200 page (A3 confirmed); `workflow.json`
  `not_published` because that tenant has no workflows, so the item-file
  and timestamp checks still need a tenant with published workflows. Also
  record: the hand test on a live 5.x customer tenant read
  `workflow.json` and a 35-step steps file with no credentials. Add the
  note that Node's `fetch` needs `NODE_USE_ENV_PROXY=1` (and
  `NODE_EXTRA_CA_CERTS`) behind a proxy.

- **A-9. Built-in Ask Dapty default (owner decision D-KB-DEFAULT).** The
  owner wants Ask Dapty to work with no setup on every SE's machine. Ship
  the KB settings as a built-in default in the Agent's code:
  `aiBackendURL` `https://api.app.apty.ai`, `kbTenantId`
  `019d6cf3-17f2-7455-826e-2d7eec6dbec7`, `kbApplicationIds` 4.x and 5.x
  both `019d6cf4-ad14-74b9-987d-8516bbe8b5e9`, `envId`
  `019d6cf4-ad1a-757d-8079-b84b8921662b`, `applicationType` `GENERIC`.
  None is a secret (the route is public). Rules:
  - a managed policy `askDapty`, when present, **replaces** the default
    (same validation as today); a policy may also turn Ask Dapty off
    explicitly (add an `enabled: false` form, Chrome-schema-safe);
  - the default is fixed in code (agent-core config), never read from the
    page, chat or a model, so the A1/§1.6 host rule still holds;
  - Options shows "Ask Dapty: built-in KB" vs "set by policy" vs "off";
  - update `ORG_POLICY.md`, `PRIVACY.md` (the call now happens by default)
    and the design note in `se-flow-design.md` §9; record D-KB-DEFAULT in
    `PHASE-1-REVIEW.md` §4;
  - tests: no policy → default used; policy → policy used; policy off →
    no call; the E2E "Ask Dapty unset" mode now uses an explicit policy
    "off" (record that test-setup change in §6).

- **A-10. Several applications match this page.** The player takes the
  first application in `app-urls.json` (file order) with an environment
  whose pattern matches the page, trying environments by `order` (5.x
  `libs/client/tool-items-schema/src/helpers/active-application.helpers.ts:3-45`;
  4.x `shared/helpers/injected.helpers.ts:18-49`, apps in order). Mirror
  it, and:
  - when more than one application matches, add an info row: "This page
    matches applications X and Y; the player uses X (first in the list)";
  - when the workflow the SE named is not in X's `workflow.json` (4.x
    `flow.json`) but is in Y's, make that a cause: "This workflow is in
    application Y, but this page loads application X because X is listed
    first and its patterns also match. Narrow X's URL patterns or reorder
    the applications." Fetch Y's list file only in that case (one extra
    request, counted in the WP15 request assertions);
  - fixtures: two applications with overlapping patterns, both versions;
    the same names in both, and a name only in the second.

### Block B — the 56 Phase 1 conditions without `ruleIds`

Each becomes a checklist row (cause, "?" with the deciding value, or info,
per the inventory) **and** gets its `ruleIds`. Map an existing row instead
of duplicating it where one already covers the condition (as SCR-19 →
LD5-C-1). Rows marked INFERRED or NOT VERIFIED in AUDIT-CORRECTIONS are
`candidate`.

- **B-1. Mapping gaps for work already built:** `SCR-13/4x` (built as
  D-01; map it), `SCR-06/4x`, `SCR-14/5x`, `SCR-11/4x` (injected only;
  extension mode "?", A12/AUDIT §A note). Check each against what exists
  before writing code.
- **B-2. WP16 rest (static, no execution):** `SCR-07/5x`,
  `SCR-08/4x`, `SCR-08/5x`, `SCR-09/4x`, `SCR-09/5x` (with world parity,
  AUDIT D6.8 for 4.x `WINDOW_VARIABLE`), `SCR-15/5x` (`domConfig`
  functions), `SCR-16/4x` (smart-canvas workflow buttons), `SCR-17/4x`
  (JSONPath arrays), `SCR-20/4x` (`letzNavApi` calls), `SCR-21/4x`
  (decision points, 2 s), `SCR-22/5x` (Workday / Salesforce inputs).
- **B-3. WP17 rest, 5.x:** `C-6` (self-hosted), `C-7` (host
  permissions `*.apty.ai`), `C-10` (init errors at debug), `C-14`
  (autopilot), `C-15` (permalink parsing), `C-16` (dev-mode User ID read,
  before asking the SE), `C-17` (injected storage iframe), `C-18` (DOM
  config properties; re-read at `a2d73e67` per §F2).
- **B-4. WP17 rest, 4.x:** `D-02`, `D-03`, `D-04`, `D-05`, `D-06`,
  `D-07`, `D-08`, `D-09` (pauseFlow **ends** the run, D5), `D-10`, `D-13`,
  `D-14`, `D-15` (always tell the SE a clean console proves nothing),
  `D-17`, `D-18`, `D-19` (P4-04 candidate), `D-20`, `D-21`, `D-22`, `D-23`,
  `D-24`, `D-25`, `D-26`, `D-27`, `D-29`, `D-30`, `D-31`, `D-32` (WF only),
  `D-33`, `D-34` (corrected per D5), `D-35`, `D-37`, `D-38`, `D-39`, and
  the remaining 4.x feature-flag map rows for S-WIDGET, S-LIST, S-AUTO,
  S-LAUNCH, S-STEP. Several of these are already partly covered by
  WP9/WP16 code: map before you build.

### Block C — 5.x stuck-step element rows

- **C-1. ST5-07 container score.** Port the player's container score
  (≥ 0.75) and screen-token gate (`libs/client/tool-items-content-script/
  src/common/element-identification/element-identification.service.ts:
  42-134`; `libs/client/element-identification/src/scope.ts:137-141`) as a
  pure function in agent-core with parity tests against the player's
  source (bundle the pinned sources in scratch, as was done for the rule
  engine). A screen token still needs the customer function: "?" unless
  constant (A-3 logic).

### Block D — WP13, WP14, WP15

- **D-1. WP13 rest:** the "Was this right?" mark on each issue, the
  per-rule precision registry and demotion to `candidate` (master WP13).
  The 4.x smoke-test mode (A4 SSO files, A5 header comparison) without a
  run until the owner gives a 4.x tenant.
- **D-2. WP14** for all Phase 1 code (master WP14): security review of
  every page reader and new fetch path, limits, abort on close, docs
  (`ORG_POLICY.md`, `PRIVACY.md`, `SECURITY.md`), dead code (knip's
  unused exports from earlier work: `runFlow4x`, `runLoad4x`,
  `packAsGroup` and any others; delete only what nothing reaches).
- **D-3. WP15** (master WP15 items 1–8): the four workflow symptoms ×
  4.x and 5.x, the bare how-to, Ask Dapty in all five modes, Ask AI
  anyway, request counts per §3.2 (5.x one content-config, 4.x two),
  GET only, no cookie, `token=` on 4.x, no model on the check path, no
  customer code ran, no console errors, Re-check flips a row. Include a
  case for every Block A finding.
- **D-4. `docs/STATUS.md`:** its Phase 1 table still says WP12–17 "Not
  started". Bring every row up to date.

### Block E — Phase 1 hand-over

- Finish `PHASE-1-REVIEW.md` (master §11 items 1–8). List every
  condition from `PHASE-1-WORKFLOWS.md` §5.1 with its rule ID, or the
  reason it is partial. Run the **full** E2E suite once and record the
  result; in this container `perf-budgets` and `panel-layout` fail on
  timing for reasons that predate Phase 1 (record, do not change budgets).

## 4a. Order of work (one $20 account; most valuable first)

The blocks above are grouped by kind. **Work in this order instead:**

1. **Owner findings** (§4b), whenever the owner gives one: they come
   first, after you finish and push the item in hand.
2. Block A, items A-1 to A-10, in order.
3. WP15 (D-3) for the four workflow symptoms × 4.x and 5.x, with a case
   for every Block A item and every finding; and the core of WP14 (D-2):
   security review of every page reader and fetch path, abort on close.
4. D-4 (`STATUS.md`) and A-8 (the real-tenant record).
5. Block B in this order: C-16, C-14, C-15, D-15, D-32, D-33, D-34, D-35,
   then the rest of B-1…B-4.
6. Block C, then the rest of Block D, then Block E.

## 4b. Owner findings (hand testing), diagnosed and fixed in this session

The owner tests the built extension on real 4.x and 5.x pages and pastes
findings here, one or several at a time, in this form (fields may be
missing):

```
Version: 5.x / 4.x     Page: <which kind of page>
I typed: "<exact text>"
I expected: <cause>
The Agent showed: <result, or the Copy for support text>
Problem: wrong / missing / unclear / crashed
```

For **each** finding:

1. **Reproduce it** with a synthetic fixture (a fake content host and
   page, as the E2E files do). Never copy customer names, hosts, IDs or
   item names into the repository or a commit; rename everything.
2. **Find the cause** in the Agent's code, and check the Apty behaviour
   it depends on at the pinned commit (`repo:path:line@commit`).
3. **Classify it:**
   - **Agent bug** (wrong row, wrong cause, crash, wrong wording);
   - **missing condition** (the player does something the Agent does not
     check: add it to the inventory and manifest with a new ID);
   - **routing or wording gap** (the SE's words, titles, advice);
   - **Apty defect the Agent should name** (the player is wrong: say so,
     cite it);
   - **not a bug** (the Agent is right: explain why, with evidence).
4. **Print a FINDING block** (§7a) with the diagnosis, evidence, the
   proposed fix and its rough size.
5. If the fix needs **no owner decision**, add it as the next item
   (`F-1`, `F-2`, …) and implement it straight away: fail-then-pass test,
   a WP15 E2E case, affected E2E files, push, REPORT. If it **needs a
   decision** (a design change, an assertion change no decision covers,
   or a trade-off), stop after the FINDING block and wait for the owner.
6. Several findings with the same cause become one fix; say so.

## 5. Owner decisions already answered (do not ask again)

Defaults for O-3, O-4, O-5, O-6, D-UA, D-WIN, D-CLIENT, D-SELFHOSTED,
D-ASKFIRST, D-DAPTY-WHEN, D-4XHEADERS, D-HTTP-ONPREM; **D-ACORN yes**;
**D-TESTS** as recorded in §6; **D-RELEASES**: per-environment widget
display from 5.2.4, the `a2d73e67` release unknown (both values,
candidate); **D-MODELB**: the Agent's configured model, any provider;
**D-KB**: KB tenant `019d6cf3-17f2-7455-826e-2d7eec6dbec7`, both versions
use KB app `019d6cf4-ad14-74b9-987d-8516bbe8b5e9` with environment
`019d6cf4-ad1a-757d-8079-b84b8921662b`, version-prefixed question;
**D-ASKAI-TOOLS**: Ask AI anyway stays text-only; **D-KB-DEFAULT**: the KB settings are built in, a policy overrides (A-9); "Ask Dapty not set up"
counts like a give-up for the KB cards on workflow symptoms.

## 6. When to stop and ask

Stop, print a REPORT with `Questions for owner`, and wait, only for:
- an assertion change that no binding decision requires;
- a decision the prompts and AUDIT-CORRECTIONS do not cover;
- missing information (a 4.x tenant, a release mapping).
Otherwise continue in the §4a order without waiting for confirmation, and
fold in owner findings (§4b) as they arrive.

Near the end of your budget: finish the current step, commit, push, and
update the hand-off at the end of `PHASE-1-REVIEW.md` with the exact next
step and files. Then print a REPORT.

## 7. REPORT format (print after every pushed item)

```
=== REPORT <item id, e.g. A-3> ===
Head: <branch>@<short sha>  (pushed: yes/no)
Commits: <sha> <subject> [, …]
What changed (behaviour the SE sees):
  - …
Where (files):
  - …
Apty evidence cited (repo:path:line@commit):
  - …
Decisions I took (and why):
  - …
Tests:
  - fail-then-pass: <test name> fails on old (<how shown>), passes on new
  - unit: <package> <passed>/<total>
  - E2E: <file> <passed>/<total> [, …]
  - preflight on push: pass/fail
Test assertions changed (and the decision that allows it): none / …
Manifest ruleIds added: …
Partial / not done (and why): …
Questions for owner: none / …
Next: <item id>
=== END REPORT ===
```

Keep "What changed" in plain words for an SE; keep evidence exact.

### 7a. FINDING format (print for every owner finding, before fixing)

```
=== FINDING <F-n> ===
Owner's report (summarised, no customer names): …
Reproduced: yes (fixture: <file>) / no (why)
Cause (Agent code, file:line): …
Apty behaviour (repo:path:line@commit): …
Class: Agent bug / missing condition / routing or wording / Apty defect / not a bug
Proposed fix: …
Size: small / medium / large
Needs owner decision: no / yes — <the question, with options and your recommendation>
=== END FINDING ===
```

## 8. Definition of done (Phase 1, workflows)

1. Blocks A–E done, or partial with exactly what is missing.
2. All 218 manifest conditions have `ruleIds` or a recorded reason;
   `audit:apty-coverage` passes.
3. WP15's matrix passes for the four workflow symptoms on both versions,
   including every Block A case.
4. `npm run preflight` green; the full E2E suite run once and recorded.
5. `STATUS.md` and `PHASE-1-REVIEW.md` current.

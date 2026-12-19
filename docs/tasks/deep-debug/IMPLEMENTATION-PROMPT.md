# Deep debugging and Studio/Admin debugging: implementation prompt

18 Dec 2026 · Apty Customer Success

## How to run this prompt

This is the implementation prompt for two designs. Do the build steps
below in order, one PR per step, until every acceptance check passes. Do
not stop at a plan. Where a step cannot be done in your environment (no
apty-dap or apty-assist checkout, no real tenant, no Chromium for E2E), do
everything else, mark the step partial in [Status](#status), and say what
is left and the command that finishes it.

- **Designs.** [`deep-debug-design.md`](../../development/deep-debug-design.md)
  (the customer page) and
  [`studio-admin-debug-design.md`](../../development/studio-admin-debug-design.md)
  (Studio capture, Admin, publishing, analytics) are the target. When this
  prompt and a design disagree, the design wins; fix this file in the same
  commit.
- **Base.** `origin/main` after PR #152 is merged. Line numbers in the
  designs are at apty-dap `719b998a` and apty-assist `149cfc0`; re-check
  each cited range before mirroring it, and record `verifiedOn`.
- **Read only.** apty-dap and apty-assist are never changed.
- **Owner decisions first.** Steps behind D-DD2 (script dry run) and
  D-SA1 (Admin session reads) wait for the owner; build everything else.

## Rules for every step

1. Rule IDs go into the `RuleId` union (`packages/browser-runtime/src/apty/diagnosis/types.ts`),
   labels into `packages/agent-core/src/apty/coverage/rule-labels.ts`,
   conditions with hashed ranges into `docs/development/coverage-manifest.json`,
   rows into [`se-flow-coverage.md`](../../development/se-flow-coverage.md).
2. Each rule has co-located tests for pass, fail and "?"; inferred rules
   also test that a fail is shown as a candidate.
3. New thresholds go into `packages/agent-core/src/apty/releases.ts` with
   the release that introduced them.
4. No raw URL, title, token or cookie is stored, logged, exported or sent
   to a model: use the PageModel masking (deep-debug §4.3) and the
   redaction rules (studio-admin §5).
5. `npm run preflight` and `npm run audit:apty-coverage` pass before the
   PR is opened. Each PR body ends with the design section it implements.

## Build steps

Customer page, in the order of [deep-debug §12](../../development/deep-debug-design.md#12-build-plan):

| Step | Content | Acceptance |
|---|---|---|
| D1 | FRM-01 for types 3/4 (finish the working tree), SHD-02, PageModel masking | No false "not on this page" for a 4.x type 3/4 step in a frame (E2E nested-frame page) |
| D2 | SEL-15/16/17, SEL-06 for closed roots | Closed-root fixture never advises a re-select |
| D3 | LC4-01/02/03/06/07; expected page for LC5-05 and LC4-02 | The 4.x played-away fixture names step 1's form |
| D4 | `appear-watch.ts` with anchors and caps, `event-trace.ts`, PRF-01, LC5-09 | No timing row is decided without an anchor |
| D5 | `frame-map.ts`, FRM-02..08, SHD-04 | Cross-origin frame with and without the snippet |
| D6 | `csp-policies.ts`, `AC/apty/csp` with nonce, hash, `'strict-dynamic'`; CSP-01..09, LOG-05 | Strict-CSP fixture with nonce + strict-dynamic is judged correctly |
| D7 | Passive `nav-timeline.ts`, SW navigation log; NAV-01..09, WIN-03 | No history patching; SPA fixture with `pushState` and no mutation |
| D8 | LC4-04/05, LC5-06 (injected), WIN-01/02, USR-01..05 | Stored-run fixtures for both versions |
| D9 | LCS5-01/02, LCS4-01/02 | Split and decision fixtures |
| D10 | `locale-sources.ts`, LNG-01..09 | Default-locale fixture explains why `<html lang>` is ignored |
| D11 | RUL-01..05, LC5-01 traces, LC5-07/08/10 | Traces on the start-step row |
| D12 | Purity allow-list, SCR-26, SCR-28, SCR-08/09 per frame and realm | Adversarial static corpus all impure |
| D13 | `script-dry-run.ts` sandbox, SCR-24/25/27 (after D-DD2) | Adversarial run corpus: no page change, every run impure or stopped |
| D14 | `page-ui.ts`: ADV, VAL, ZIX, THEME, CCS, A11Y, BFC | `mousedown` host fixture decides ADV-01 under replay |
| D15 | PRF-02..10, RST-01..04 | Mutation-storm fixture; appear-watch backs off |
| D16 | `AC/apty/ab-diff`, ABX-01..06 | First-load vs reload diff on the SSO fixture |

Studio and Admin, in the order of [studio-admin §11](../../development/studio-admin-debug-design.md#11-build-plan):

| Step | Content | Acceptance |
|---|---|---|
| S1 | `studio-presence.ts`, `studio-frames.ts`: STU-01, 03, 05, 10 | `blob:` and about:blank frames reported per version |
| S2 | `capture-replay.ts`, `dom-config-lint.ts`: CAP5 and CAP4 rules of phase A | Throwing ignore function predicts the picker lock-up |
| S3 | PUB-04..09, PUB-4X-02, MIG-01..04 | Stale content-config fixture |
| S4 | ANL-01 (info, version-gated), ANL-02, 05, ANL-4X-01, 03, 04 | ANL-01 is never a fail on 5.x releases up to `719b998a` |
| S5 | Consent for every debugger attach; STU-08, ANL-04, ANL-4X-02, ADM-13 | No attach without a click in the case |
| S6 | Log-level raise with marker and restore (D-SA5); ANL-03 | Value restored after case end, `pagehide` and restart |
| S7 | `admin-tab.ts`, `studio-admin-channel.ts` (three verbs), STU-02, ADM-01 | Test: no other Studio verb can be built |
| S8 | `admin-capture.ts`, header redaction (after D-SA1) | No `Authorization`, `Cookie`, `Set-Cookie` in any stored capture |
| S9 | ADM-02, 03, 07..10, 12, 14; ANL-06 | "Authored" column on page rows |
| S10 | `admin-read.ts` (`access_token` only), PUB-01/02, ADM-04..06, CAP4-06 | Token-shape scan of rows, logs and exports finds nothing |
| S11 | Studio contract client (after the Studio release) | Contract fixture extension |
| S12 | 4.x `editor-ui` capture: STU-11, PUB-4X-01 | — |
| S13 | CAP5-11, CAP5-13 (after D-DD2) | — |

## Status

| Step | State |
|---|---|
| All | Not started; the designs are Proposed |

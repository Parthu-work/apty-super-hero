# Phase 1 review: Ask Dapty (WP11) and Ask AI anyway (WP12)

Branch `phase1-dapty`, started from `claude/blissful-cannon-g8o8bz` at
`9089f78` (WP7). Scope: WP11 in full, built and tested against a fake
ai-service SSE server. WP12 was not started (the owner asked not to).
`STATUS.md` and `PHASE-1-REVIEW.md` are untouched; this file is the record.

## 1. Owner decisions as answered

Defaults for all, and **no KB tenant is available** (D-KB). So `askDapty`
is absent in every real deployment for now and no call is made: every
workflow case shows "Ask Dapty: not set up (no KB tenant)". D-DAPTY-WHEN:
parallel by default, `nothing-found` behind the policy key `askDaptyWhen`.

**Owner decision after WP11 (cards when Ask Dapty is not set up):** "Ask
Dapty not set up" is treated like a give-up for the KB cards. A case for
S-LIST, S-AUTO, S-LAUNCH or S-STEP looks up the card for the SE's question
when Ask Dapty is unset, gave up, errored or may have used the web. Every
other check message keeps the K6 rule: a check-pack message never queries
the KB. The owner approved migrating the two K6 assertions this conflicts
with, scoped to the workflow symptoms (§4).

## 2. Commits

| Commit | What |
|---|---|
| `4e71d01` | `askDapty` / `askDaptyWhen` policy keys (UUIDs, origin, application type checked at parse, A11), `managed-schema.json`; agent-core `ask-dapty/{types,classify}.ts` |
| `ef96442` | browser-runtime `apty/ask-dapty/{client,rows,case}.ts`; the case run asks Ask Dapty beside the workflow checks (`responder.ts`); `DiagnosisResult.askDapty` |
| `8e6c4a9` | Guidance panel and cards gate in the result card; Options status ("Ask Dapty: KB tenant set · not set"); en/zh strings; `PRIVACY.md` and store disclosure; this file |
| `0e49692` | The KB card for the SE's question when Ask Dapty gives up, errors or may have used the web, shown with the existing `KbMatchesCard` |
| `690f666` | `tooling/e2e/ask-dapty.e2e.test.mjs`; this file's hand-off |
| (this commit) | Owner decision: the card lookup also runs when Ask Dapty is not set up (workflow cases only); the two K6 assertions migrated |

## 3. What was built, against the master prompt's WP11

- **Request** (item 1): `POST {aiBackendURL}/ai-service/api/v1/ai/{kbTenantId}/widget/chat/stream?applicationId={kbApplicationIds[version]}`,
  body `{message, context: [], envId, applicationType}`, no `userId`, no
  `chatId`, `credentials: "omit"`, `redirect: "error"`, `no-referrer`,
  `no-store`. One-shot route once if the stream has no headers in 5 s,
  answers 4xx, or returns a 200 that is not `text/event-stream` (the
  player's own check). 20 s with no frame ends the call as `timeout`;
  256 KB reply cap; the case's abort signal stops it. `done` ends the read
  (the trailing title is not waited for).
- **Parse** (item 2): own SSE parser (CR / LF / CRLF split across chunks,
  multi-line `data:`, comments); `done.reply` authoritative; `tool_start`
  names kept.
- **Classify** (item 3), pure, in agent-core: exact give-up text, or ≥ 0.9
  normalised similarity with no suggestions; the error reply that arrives
  as a normal `done` (A11); `kb_answer` needs a `knowledge_retrieve` round
  and `[n]` markers or no URL outside the KB origins; otherwise
  `web_or_unknown`. The one-shot route has no tool rounds, so it is never
  `kb_answer`.
- **Rows** (item 4): one `Knowledge` row, source `dapty`, status `info`
  (never a cause): asking… / answered from the KB / gave up / may include
  web results / error: <reason> / not set up (no KB tenant). Also "not
  asked (the KB tenant has no 4.x application)" and "not asked (the Apty
  version is not known)". A give-up on the first call after setup can carry
  "Check the Ask Dapty KB configuration." (`firstCallSinceSetup`; nothing
  sets it yet, see §6).
- **Cards gate** (item 5): open unless `kb_answer`. For a workflow case,
  when Ask Dapty gave up, errored, may have used the web, **or is not set
  up** (owner decision, §1), the case runs `localKbMatches` for the SE's
  question after Ask Dapty settles (the gate depends on its outcome), and
  the result card shows the matching card with the existing
  `KbMatchesCard`: beside the result, never a cause, never in the
  transcript. Ask Dapty runs only for the four workflow symptoms, so no
  other check reaches the lookup and K6 holds for them unchanged. With the
  gate closed (a KB answer) the pack's own no-cause card layers are held
  back too.
- **Guidance panel** (item 6): "Ask Dapty guidance · KB" or "· may include
  web results", outside the issues list, plain text through `redactText`
  (no links or images rendered, A8). Not in the transcript the model reads.
- **Privacy** (item 7, as corrected by A11): the call is gated on
  `askDapty` being set plus redaction, **not** `kbEgressAllowed`; the
  `applicationType` is the KB tenant's own, from the policy. Documented in
  `PRIVACY.md` and `docs/store/WEB_STORE_LISTING.md`.
- **A11 cost rule**: `context` stays empty (a made-up history to skip the
  title call could change the answer); instead one call per changed
  question (`createAskDaptyAsker`, keyed by version and masked, whitespace-
  normalised question).
- **Scope**: Ask Dapty is asked only for S-LIST, S-AUTO, S-LAUNCH and
  S-STEP cases; every other symptom is unchanged.

Citations (verified at apty-dap `dc502c81`; the line numbers the master
prompt gives are from `3f3adba` and have moved):
`ai-chat-widget.service.ts:23-24` (give-up), `:87-92` (error reply),
`:94-97` (title call on empty context), `:157` (`knowledge_retrieve`);
`ai-chat-widget.controller.ts:41-94` (stream route and frames);
`ai-chat-widget.schema.ts:20-45`; `ai-chat-widget.contract.ts:16-26`;
`player/src/common/widget-chat-stream.ts:18-64,111-170`;
`widget-chat-api-client.service.ts:55-88`;
`libs/shared/core/src/types/application.ts:3-24` (application types).

## 4. Tests (only the affected ones were run, as asked)

- agent-core: `ask-dapty/classify.test.ts` 10, `config/org-policy.test.ts`
  +6 (`config/` 134 in all, passing).
- browser-runtime: `apty/ask-dapty/client.test.ts` 15 (a real `node:http`
  fake ai-service: KB answer split mid-line and mid-CRLF, request shape and
  masking with no cookie, give-up, error event, error reply, 502, oversize,
  stall → timeout with no fallback, never-opens / 400 / non-SSE → one-shot
  once, no call without a tenant or an application, abort);
  `rows.test.ts` 9; `case.test.ts` 5; `diagnosis/responder.test.ts` +4
  (identical check rows, verdict, gates and transcript for KB answer,
  give-up, error and unset; guidance kept out of the transcript;
  nothing-found mode; not asked for S-WIDGET). `apty/diagnosis`,
  `apty/case-run`, `apty/ask-dapty` and `runtime/org-policy`: 555 passing.
- browser-extension: `check-result-card.test.tsx` +2,
  `apty-sections.test.tsx` +2; ui `i18n` (same keys en/zh) passing.
- Cards gate: `responder.test.ts` +3 (card looked up and attached for
  give-up, error, web and not set up; none for a KB answer; none when the
  cards have no match), `check-result-card.test.tsx` +1 (the card shows).
- **Migrated K6 assertions** (owner-approved, scoped to workflow symptoms),
  in `responder.test.ts`, "the KB matches answer (KB-RAG K6)":
  - "runs the check the SE asked for from a card…": was "the KB is not
    queried" for the workflow check; now the check still answers
    (`run_diagnosis`, `content-not-visible`) and the card is looked up
    once beside it.
  - "never answers in place of a check pack": was "the KB is not queried";
    now the workflow check still answers, the card sits on
    `result.askDapty.card` and not in the transcript, **and** a
    non-workflow message ("the widget is not visible") asserts the old rule:
    the KB is not queried at all.
  - My own WP11 test "asks the cards nothing when Ask Dapty is not set up"
    became "looks up the card when Ask Dapty is not set up, as for a
    give-up". Fail-then-pass: with the code change, exactly these three fail
    under the old assertions; with the migrated ones, `apty/diagnosis` and
    `apty/ask-dapty` pass (553).
- E2E re-run after the decision, on a rebuilt `dist-e2e`: 6 of 6 (no KB
  pack is loaded there, so the unset run's lookup finds no card, and the
  four runs stay identical).
- **E2E** `tooling/e2e/ask-dapty.e2e.test.mjs`: 6 of 6, run twice. The
  policy build, a fake 5.x content host, a fake ai-service SSE server and
  the mock model; no Client. The same S-LIST symptom ("Take a tour", cause
  `hideFromWidget`) runs with the ai-service answering from the KB, giving
  up, sending an error event, and with `askDapty` unset. Asserted: the
  guidance region for the KB answer, the row for give-up / error / unset;
  identical verdict text, what-to-do and details (the Ask Dapty sections
  removed) and identical content-host requests in all four; no model
  request; no console errors; no ai-service call when unset; each call a
  POST to the stream route with only `message`, `context: []`, `envId`,
  `applicationType`, no cookie.
- `knip --strict` clean; typecheck clean in agent-core, browser-runtime,
  browser-extension.
- The pre-push hook ran the full `npm run preflight` on the first two
  commits: green.

**Fail-then-pass.** With the policy change stashed, 13 of the new
org-policy tests fail (`"askDapty" is not a policy key`). The classifier,
client, rows and case modules are new, so their tests fail without them.
The changed WP7 assertion: the stream test of a workflow case now also
expects the two Ask Dapty rows ("not set up", no policy in that test); it
was extended, not loosened.

## 5. Not run

- No real ai-service or KB tenant (none available).
- The E2E covers four of the master prompt's five runs: the 20 s stall is
  proven in the client unit tests (`client.test.ts`, shortened timers), not
  in the browser, to keep the suite fast.
- Real models (WP12 not started).

## 6. Partial, and why

- **"Ask AI anyway appears only in the give-up, error and unset runs"**:
  WP12, not built.
- **`firstCallSinceSetup`**: the row supports it, but nothing records the
  first call after the policy changed.
- **Local SE setting for D-DAPTY-WHEN**: only the policy key exists;
  `askDaptyWhen(state, local)` takes a local value, but no Options control
  or stored setting feeds it.
- **Result timing**: left to WP10 (the integrator's call). Today the
  final result waits for Ask Dapty (at most 5 s + 20 s) and then for the
  card lookup; if WP10 shows the result first, push the Ask Dapty row,
  guidance and card after `final`. The responder keeps all three on
  `DiagnosisResult.askDapty`, so they can move without changing the client.

## 7. Hand-off

WP11 is done except the items in §6. Branch `phase1-dapty`, every commit
pushed with the pre-push `npm run preflight` green.

For the integrator:
- Ask Dapty lives in `packages/browser-runtime/src/apty/ask-dapty/`
  (`client.ts` the call, `rows.ts` the row, guidance and gate, `case.ts` the
  case wiring) and the pure classifier in `packages/agent-core/src/ask-dapty/`.
  `responder.ts` calls `runCaseAskDapty` from its `settle`, then `caseCard`.
- The sources `askDaptyOf`, `askDaptyWhenOf` and `kbMatchesOf` are
  injectable; the E2E uses the real ones through the policy build.
- When WP10 replaces the responder's case run, keep: workflow symptoms
  only; Ask Dapty never changes rows, causes or requests (the E2E checks
  it); the card only after a give-up, error, web answer or no Ask Dapty (workflow cases only; K6 for every other check); nothing from
  Ask Dapty or the card in the transcript.

For WP12 (not started; it goes to the integrator or next week): offer
Ask AI anyway when the result is `no_cause_in_data` / `no_data`,
`DiagnosisResult.askDapty.kind` is `gave_up`, `error` or `not_set_up`, and
`askDapty.card` is absent. For workflow cases the card lookup has already
run for all three of those outcomes, so an absent `card` means no card
covers the question and WP12 need not search the cards again. For any
other symptom, `askDapty` is absent (Ask Dapty is not asked), so WP12 must
decide those cases itself. `askDaptyGuidance` already masks the reply for
the A8 untrusted-content frame.

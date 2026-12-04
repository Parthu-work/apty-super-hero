# All features review: every SE-flow feature, 4.x and 5.x

Running record for the owner's review of the work under
[`ALL-FEATURES.md`](ALL-FEATURES.md) (the master prompt of 2026-12-04).
It continues [`PHASE-1-REVIEW.md`](PHASE-1-REVIEW.md), whose sections,
decisions and condition map stand. It is filled in as each item lands,
and the final hand-over completes every section.

Branch `phase1-4x`, from `0692d69` (Phase 1 accepted by the owner on
2026-12-04).

## 1. Commits per item

| Item | Commit | Summary |
|---|---|---|
| Start | `2e351b7` | `ALL-FEATURES.md` (the prompt, verbatim) and this review |
| P1c Q1 | `8f0db93` | SCR-15 / SCR-02: a script the redaction cut is "?", never a parse fault (owner Q1) |
| P1c Q2 | the commit after `8f0db93` | `screenToken` / `screenTokenFunction` kept beside the redacted JSON for ST5-08 and SEL-14 only; redacted on every path out (owner Q2) |

## 2. Test output

## 3. Fail-then-pass proofs

### Phase 1-close Q1: SCR-15 on redacted text

`scriptVerdicts` (agent-core `apty/scripts/verdicts.ts`) used to report a
parse failure as a fault of the script, even when the text it parsed
held a redaction placeholder (`<REDACTED>`, `<REDACTED-EMAIL>`, …).
Text holding a placeholder is not the customer's script, so its
parse failure is now a "?" row under SCR-15 (a `domConfig` function)
or SCR-02 (any other script). The row names the redaction and points
to Settings → redaction Off or Studio. A real parse failure with no
placeholder stays ✗. `ScriptVerdict.status` gains `unknown`. The fix is
the Block C patch, which survived in this container's scratchpad, so it
was applied rather than rewritten.

- Unit: with the old `verdicts.ts`, agent-core "SCR-02, SCR-15: text
  the extension's redaction cut is ?…" and browser-runtime "SCR-15/5x:
  a function the extension's redaction blanked is ?…" fail. With the new
  one, both pass (27/27 and 29/29 in their files).
- E2E (`se-flow-5x` "SCR-07/5x, SCR-15/5x…"): on a build of the old
  `verdicts.ts` the "?" row for `ignoreSelectorIdFunction` is missing
  and the test fails. On the new build it passes.
- Affected: agent-core 1105, browser-runtime 3061; E2E se-flow-5x 26/26,
  se-flow-4x 26/26, scripts-static 1/1, segment-js-freeze 2/2.

### Phase 1-close Q2: screen tokens for the local check only

The secret pass blanks every key holding "token" in every redaction mode,
so ST5-08 and SEL-14 only ever saw `<REDACTED>` in the browser and stayed
"?" (PHASE-1-REVIEW §3 Block C, §7). Now:

- agent-core `apty/local-only.ts`: `LOCAL_ONLY_KEYS` (`screenToken`,
  `screenTokenFunction`), the one place that names them;
  `localOnlyValues` / `localOnlyValuesOfText` read them, with their JSON
  paths, from a body before redaction; `withLocalOnly` puts them back on a
  copy, only where the redaction left a string.
- `readResourceBody` takes `{ localOnly: true }`, passed only by the check
  loader (`diagnosis/loader.ts`) and the Agent's replay fetch
  (`replay/content-source.ts`). The values go in `localOnly` beside the
  redacted body, never into it; every other caller (the network
  inspector, the network-calls panel, `inspect_extension_network`) is
  unchanged. The replay and CDN sources carry them on their bodies
  (`AptyResourceBody.localOnly`); the Client's reply is rebuilt field by
  field, so a Client cannot set them.
- `LoadedFile.localOnly`; `pack-kit` `localJsonOf(file)`. Only
  `step-play-5x.ts` (ST5-08) and `element-not-found.ts` (SEL-14, each
  part's `screenToken` beside its redacted element) read through it.
  `file.json`, `DiagnosisResult`, rows, the case record, Copy for support,
  the Ask AI anyway prompt, Ask Dapty and `fetch_apty_file` stay on the
  redacted JSON.
- Kept out on purpose: the scripts inventory still reads the redacted
  JSON, since SCR rows quote parse messages, selectors and window paths a
  token function could hold. SCR-15 on a blanked token field stays "?",
  and its fix now says to read it in Studio (redaction Off blanks it too).
- A case read only from the page's network capture (KB-RAG K15) keeps
  the bodies the capture stored, already redacted, so its screen rows stay
  "?" (§7).

Fail-then-pass: with the old sources (tests kept), agent-core
`local-only.test.ts` and "SCR-15: a blanked token field points to
Studio…" fail; browser-runtime `screen-token-local.test.ts` (2),
element-not-found "decides on the tokens the loader kept…" and
content-source "keeps a screen token beside the redacted body…" fail;
the se-flow-5x Block C case fails on a build of the old sources (no
ST5-08 cause). With the new sources all pass. The `fetch_apty_file` test
("returns and keeps the screen-token function only redacted…") is a
guard: it passes before and after.

The proof that no value leaves: `screen-token-local.test.ts` loads raw
files through `loadEvidenceFrom` (redaction Off), checks ST5-08 decides
✗, runs `runCase5x`, and asserts `screen-zq8` is in none of the case
result, `caseSupportText`, `askAiPrompt` and the Ask Dapty request body.
The E2E case asserts it is on neither the card nor the rows, nor in
extension storage, and that no model request was made.

- Affected: agent-core 1109, browser-runtime 3066; E2E se-flow-5x 26/26,
  se-flow-4x 26/26, scripts-static 1/1, ask-dapty 9/9, visibility-check
  17/17.

## 4. Owner decisions as answered

The 2026-12-04 answers are in `ALL-FEATURES.md` §5 (Q1 to Q6, branch,
Ask Dapty, Ask AI anyway). Phase 1's decisions (PHASE-1-REVIEW §4,
PHASE-1-COMPLETION §5) stand.

## 5. Facts found changed

## 6. Test changes

| File | Change |
|---|---|
| `tooling/e2e/se-flow-5x.e2e.test.mjs` ("ST5-07, ST5-08…"; was "…redaction blanks both screen tokens, so the screen stays ?") | **Migrated (owner Q2, 2026-12-04, approved):** the expected screen row is ✗ `stepScreenConstantOther` with ST5-08 as the cause on the card, in Standard and Off (was "?" `stepScreenToken` and no ST5-08). Added: no token in extension storage. Unchanged: the ST5-07 row, no token on the card or rows, the clean-case checks |
| `tooling/e2e/se-flow-5x.e2e.test.mjs` ("SCR-07/5x, SCR-15/5x…") | **Migrated (owner Q1, 2026-12-04, approved):** the broken `domConfig` function moved from `screenTokenFunction` to `partialSelectorsFunction`, so the expected text names that field. The loader redacts every key holding "token", so the old case passed only on `<REDACTED>`. Added: a second function holding an email, which Standard redaction cuts, must be a "?" row in the not-checked list, and the email must not show |

## 7. Partial, and why

- PHASE-1-REVIEW §7 Block C (ST5-08 / SEL-14 not reached in the browser,
  W5-43 partial): **closed** by Q2 for the Client, CDN, replay and HAR
  paths. A case whose files come only from the page's network capture
  still has the tokens blanked, as the capture stores redacted bodies;
  its screen rows say "?", never a wrong ✓ or ✗.

## 8. Not run

## 9. Every condition and its rule

Phase 1: PHASE-1-REVIEW §9, updated here as Phase 1-close changes rows.
Phases 2 and 3 are added as their inventories land.

| Condition | Was | Now |
|---|---|---|
| W5-43 (ST5-07, ST5-08) | Partial: ST5-08 not reached in the browser | ST5-07 ✓; ST5-08 decided in the browser for a constant token function (Q2) |
| SEL-14 (screen gate) | "?" in the browser | Decided for a constant token function (Q2) |

## Hand-off (2026-12-04, after Q2)

**Exact next step:** Phase 1-close step 1, Q5: the five inferred rows
(D-03 / SCR-09/4x, D-18, D-22, SCR-03/5x, SCR-14/4x) report as
candidates, with the "inferred → candidate" rule in one place (today
`scripts-group.ts` `INFERRED`). Then Q6 (the `dapty-check` test's
follow-up question) and the `perf-budgets` / `panel-layout` E2E causes.
Q1 and Q2 are done.

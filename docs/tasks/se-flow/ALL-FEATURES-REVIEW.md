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
| P1c Q1 | the commit after `2e351b7` | SCR-15 / SCR-02: a script the redaction cut is "?", never a parse fault (owner Q1) |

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

## 4. Owner decisions as answered

The 2026-12-04 answers are in `ALL-FEATURES.md` §5 (Q1 to Q6, branch,
Ask Dapty, Ask AI anyway). Phase 1's decisions (PHASE-1-REVIEW §4,
PHASE-1-COMPLETION §5) stand.

## 5. Facts found changed

## 6. Test changes

| File | Change |
|---|---|
| `tooling/e2e/se-flow-5x.e2e.test.mjs` ("SCR-07/5x, SCR-15/5x…") | **Migrated (owner Q1, 2026-12-04, approved):** the broken `domConfig` function moved from `screenTokenFunction` to `partialSelectorsFunction`, so the expected text names that field. The loader redacts every key holding "token", so the old case passed only on `<REDACTED>`. Added: a second function holding an email, which Standard redaction cuts, must be a "?" row in the not-checked list, and the email must not show |

## 7. Partial, and why

## 8. Not run

## 9. Every condition and its rule

Phase 1: PHASE-1-REVIEW §9, updated here as Phase 1-close changes rows.
Phases 2 and 3 are added as their inventories land.

## Hand-off (2026-12-04, start of ALL-FEATURES)

**Exact next step:** Phase 1-close step 1, Q2 (keep `screenToken` and
`screenTokenFunction` for the local check only; a test that they stay
redacted on every model, Ask Dapty and Copy-for-support path), then Q5
and Q6. Q1 is done.

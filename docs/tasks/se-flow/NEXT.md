# SE flow: next step

Read this first. Then read only the step of `CONTINUE.md` §6 named below,
and `CONTINUE.md` §3 (rules). Open other docs by section only; never read
`docs/development/coverage-manifest.json` whole (query it with `node -e`).

## Head

`phase1-4x` after C15 push 4: the parity table (review doc "C15
parity"), 4.x S-DAPTY → `notInVersion` (`askDapty`, P4-Q2), and the
`parity` step in `walkCase` / `walkWidget` (`se-flow-kit.mjs`
`versionParity`, `widgetParity`). Open: P4-Q1 (5.x S-LOGS and
LD5-W5-06), P4-Q2 (review §7). Push 3e: owner 3d-Q1/Q2, 3e-1..3.

## Exact next step

D (CONTINUE step 9): full E2E with budgets (`report:se-flow-budgets`),
full preflight, `npm run audit:apty-coverage`; review §9 (4.x S-SAVE
included), the parity and walk tables, §6–§8, hand-off, the hand-test
script (~25 cases); final REPORT listing the owner-run steps as not run.

## Open owner items (CONTINUE.md §6)

1–7. ~~C9-1, C11-1, A2, B7, C12, C13, C14~~ done and verified. C12
   F1/F2/F3: KEEP (review §4); F1's hide done.
8. C15 (U-7): done (pushes 1–4); P4-Q1 and P4-Q2 open.
9. D: full E2E with budgets, preflight, coverage audit, §9, hand-test.

## Doc sections

- `ALL-FEATURES-REVIEW.md` "B7 hardening", "C12 (U-4) inventory",
  "C14 (U-6)", "C15 parity", §4, §6, §7.

## Facts to keep (CONTINUE.md §4)

- Never stash, edit or rebuild while a push's pre-push preflight runs.
  Batch 2–3 commits per push.
- Rebuild `@apty/agent-core` before browser-runtime tests. Run tsc alone
  if memory runs out. Run timing E2E files on their own.
- The typos hook rewrites regex fragments and real Apty misspellings;
  check every rewrite; allowlist in `.typos.toml` with the Apty line.
- E2E browsers get a give-up from `https://api.app.apty.ai/**`; the fake
  KB only via the seam key `apty-e2e-ask-dapty` (production build fails
  if it contains it).
- New rule families: no `FAMILY_LAYER` exists in code; register in
  `types.ts` `RuleId`, `phase3-coverage.test.ts`, `RULE_LABELS`, the
  version's group list (`case-4x.ts` `GROUPS_4X`) and the manifest.
- `npm run audit:apty-coverage` must pass (reach audit included).
- Run E2E files whole: tests share one browser's storage. A test whose
  SE types IDs deletes its own chat (`forgetChatsWith`).
- Knip: test-only exports get `@internal`; never delete them.
- `BUILT_IN_ASK_DAPTY` (agent-core `config/org-policy.ts`) is the only KB.
- Extension ID `bpiondflhhdplemamgggcdajclmoeple`.
- 5.x unpublished file: `200` with `{"status":404,"message":"Not Found"}`;
  4.x NOT VERIFIED.
- The kept checklist rides on the completed `run_diagnosis` output,
  masked, stored without customer text.
- Apty pins: apty-dap `3f3adba8` (= `rc-5.2.4` ranges), apty-assist
  `bbb4cbc5`. Read with `git show <pin>:<path>`.

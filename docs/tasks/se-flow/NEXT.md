# SE flow: next step

Read this first. Then read only the step of `CONTINUE.md` §6 named below,
and `CONTINUE.md` §3 (rules). Open other docs by section only; never read
`docs/development/coverage-manifest.json` whole (query it with `node -e`).

## Head

`phase1-4x` at the commit that adds this file (after `b4d37499`).

## Exact next step

Step 1, C9-1: stored checklist rows keep each rule's generic, name-free
label (the rule's description key), area and status; never item, segment,
environment or user names. Fail-then-pass on `conversation-storage` and
`keptChecklist`; extend the reload E2E in `se-flow-5x` and `se-flow-4x`
with the D-2 storage scan.

## Open owner items (CONTINUE.md §6)

1. C9-1 generic stored labels.
2. C11-1 remove `kbToModel` (fails closed, named message).
3. A2 check: where the 4.x `getAptyID()` runs (top page vs isolation
   iframe); never write `apty-user-id`.
4. B7 hardening: measure the 500 ms in the panel.
5. C12 (U-4) unused UI: inventory REPORT first; one question for
   fallback-only UI.
6. C13 (U-5) English only.
7. C14 (U-6) flow walk, symptom × version × step.
8. C15 (U-7) parity, S-SAVE on 4.x, `notInVersion`.
9. D: full E2E with budgets, preflight, coverage audit, §9, hand-test.

## Doc sections for step 1

- `ALL-FEATURES-REVIEW.md` "Owner C9 (U-1): the checklist stays"
  (`grep -n 'Owner C9' docs/tasks/se-flow/ALL-FEATURES-REVIEW.md`).
- `ALL-FEATURES-REVIEW.md` §6 (test changes) to add rows.
- Code: `packages/browser-runtime/src/apty/case-run/rows.ts`
  (`keptChecklist`), `conversation-storage.ts`.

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
- New rule families: a `FAMILY_LAYER` entry and a manifest entry.
- `npm run audit:apty-coverage` must pass (reach audit included).
- Knip: test-only exports get `@internal`; never delete them.
- `BUILT_IN_ASK_DAPTY` (agent-core `config/org-policy.ts`) is the only KB.
- Extension ID `bpiondflhhdplemamgggcdajclmoeple`.
- 5.x unpublished file: `200` with `{"status":404,"message":"Not Found"}`;
  4.x NOT VERIFIED.
- The kept checklist rides on the completed `run_diagnosis` output,
  masked, stored without customer text.
- Apty pins: apty-dap `3f3adba8` (= `rc-5.2.4` ranges), apty-assist
  `bbb4cbc5`. Read with `git show <pin>:<path>`.

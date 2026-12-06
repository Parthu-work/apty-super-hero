# SE flow: next step

Read this first. Then read only the step of `CONTINUE.md` §6 named below,
and `CONTINUE.md` §3 (rules). Open other docs by section only; never read
`docs/development/coverage-manifest.json` whole (query it with `node -e`).

## Head

`phase1-4x` after C15 push 3c: owner 3b answers (review §4 3b-Q1, 3b-Q2,
3b-F1..F3): 4.x not-published rows D-42 for six kinds
(`item-gates-4x.ts` `notPublishedRows4x`; KC and onboarding candidates
when publishing is off), `manual4x` removed (`caseOnPage4x`,
`evidence4x` + Get evidence), Re-check keeps the chosen kind
(`case-answer.ts` `chosenKindOf`), reopen keeps the version note
(`conversation-storage.ts` `storedVersionNotes`). Push 3b: the kind
question (router `kindChoicesIn`), 4.x `noData4x` own file.

## Exact next step

C15 push 3d:
- 4.x S-SAVE rows: research is in review "C15 S-SAVE 4.x: research"
  (users/{id}.json read and sanitize, merge, silent save failure, star
  behind clientFavoriteContent). Rows, phase 3 manifest, labels, unit
  fail-then-pass, E2E. Read-only: never replay the POST.
Push 4: the parity table (symptom × version, the name mappings, C15-R1/R2,
the 3b kind question, D-42) and one parity E2E per symptom × version.
Then D.

## Open owner items (CONTINUE.md §6)

1–7. ~~C9-1, C11-1, A2, B7, C12, C13, C14~~ done and verified. C12
   F1/F2/F3: KEEP (review §4); F1's hide done.
8. C15 (U-7): in progress (pushes 1, 2, 3a, 3b, 3c done).
9. D: full E2E with budgets, preflight, coverage audit, §9, hand-test.

## Doc sections

- `ALL-FEATURES-REVIEW.md` "B7 hardening", "C12 (U-4) inventory",
  "C14 (U-6)", §4, §6.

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

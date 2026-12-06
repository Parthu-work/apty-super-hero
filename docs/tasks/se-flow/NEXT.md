# SE flow: next step

Read this first. Then read only the step of `CONTINUE.md` §6 named below,
and `CONTINUE.md` §3 (rules). Open other docs by section only; never read
`docs/development/coverage-manifest.json` whole (query it with `node -e`).

## Head

`phase1-4x` during C15 push 3b: owner 3b (an unquoted message naming two
kinds asks "Which kind of item is it?"; router `kindChoicesIn`,
`Intake.kindChoices`; review §4 "3b", "3b-1"). Push 3a: C15-R1, C15-R2.
Push 2: the version names (agent-core `apty/coverage/version-names.ts`).

## Exact next step

C15 push 3b, after the owner-3b commit:
- 4.x edge-case E2E in `se-flow-phase3-4x` (empty file, over 5 MB, an
  app-urls override no environment matches; 4.x environments use `url`,
  e.g. `appUrls[0].environments["1"].url`), mirroring "owner C14: edge
  cases, 5.x" in `se-flow-phase3-5x`.
- "5.x only" texts and comments: en.json `version4x` (about line 1915) and
  `harCheck.version4x` (about 2705), `element-not-found.ts:936`,
  `content-not-visible-4x.ts:201-214` (now unreachable for checklists but
  still for other kinds), responder/apty-files/lookup comments, the
  browser-runtime README (about line 141). `grep -rn "5.x only"`.
- `checkPack.getFiles` ("A 4.x tenant's files can still be read") on 5.x
  pages (get-evidence.tsx:517).
- 4.x S-SAVE rows (users/{id}.json favourites, completed items, a failed
  read or write; cite bbb4cbc5), phase 3 manifest, FAMILY_LAYER, E2E.
Push 4: the parity table (symptom × version, with the name mappings, the
C15-R1/R2 cases and the 3b kind question) and one parity E2E per symptom × version. Then D.

## Open owner items (CONTINUE.md §6)

1–7. ~~C9-1, C11-1, A2, B7, C12, C13, C14~~ done and verified. C12
   F1/F2/F3: KEEP (review §4); F1's hide done.
8. C15 (U-7): in progress (pushes 1 and 2 done).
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

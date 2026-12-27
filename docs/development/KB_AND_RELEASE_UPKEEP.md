# Keeping the checks true

The Agent's checks mirror what the Apty players do. When Apty ships a new
player, or a KB page changes, a check can become wrong without anything in
this repository changing. This page says who looks, how often, and by when a
change is in.

## Roles

Nobody is assigned yet. Gate B of
[READINESS.md](../release/READINESS.md) needs a name and a deputy for each.

| Role | Does | Assigned |
| --- | --- | --- |
| Check owner | Weekly triage, the audits, corrections to rules | not assigned |
| KB owner | The Confluence pages the rules cite, and Ask Dapty's KB | not assigned |
| Release owner | Versions, the packages, the store listing | not assigned |
| Policy owner (IT) | The managed policy, and pausing a check | not assigned |

## Every week

1. Collect each SE's **Copy verdict report** (Options → General → Feedback)
   and the feedback exports ([support-runbook.md](../support-runbook.md)).
   The verdict report holds rule ids, versions and counts only.
2. Any rule marked wrong: find the case with the SE, compare the rule with
   the player's code, and decide the same day whether to
   [pause it](#when-a-check-is-wrong).
3. Run the rule registry on the precision exports
   ([se-flow-rule-registry.md](se-flow-rule-registry.md)).
4. Read the answers without a rule (`NONE`) and the "not covered" outcomes:
   the most frequent symptom is the next check to write.
5. The KB owner lists the pages changed this week that a rule cites. Rules
   cite pages by id only (`cardPageId`); compare the page's meaning with the
   check, and never copy its text here.

## When Apty releases a player

A new 4.x or 5.x release is covered **within 5 working days**:

| Day | Do |
| --- | --- |
| 1 | Fetch the release branches into the read-only apty-dap and apty-assist checkouts. Run `npm run audit:apty-drift` with `APTY_DAP_DIR` and `APTY_ASSIST_DIR` set. It names each cited range that moved or changed |
| 1 | Pause a rule the release makes wrong (`disabledRules`) |
| 2–3 | Re-read each changed range. Same behavior: cite the new lines. Changed: gate the rule on the release (`packages/agent-core/src/apty/releases.ts`), with both sides tested |
| 3–4 | Add a golden case for each changed behavior, one for the last release before it and one for the first with it. Break the rule once and see the case fail |
| 4 | `npm run faults`: each field of each content file broken once, on a synthetic tenant of each version. An answer that differs from the reviewed one in `tooling/golden/fault-answers.json` fails. Read it against the product, then record it with `npm run faults -- --write` |
| 4 | `npm run preflight`, `npm run golden`, `npm run audit:apty-coverage`, and the browser tests |
| 5 | Release ([release.md](release.md)); take the rule out of `disabledRules` once the version is installed |

When the 5 days do not suffice, the rule stays paused; it does not stay
wrong.

## Every release of the Agent

- [ ] The [release checklist](release.md), the audits first.
- [ ] `npm run golden`: nothing confidently wrong, at least 90% right.
- [ ] The live tickets, if this release counts for a gate
      ([ACCURACY.md](../release/ACCURACY.md)).
- [ ] [READINESS.md](../release/READINESS.md) says what was measured.
- [ ] `CHANGELOG.md` tells an SE what they will see that is new.
- [ ] [DATA_FLOW.md](../security/DATA_FLOW.md) and
      [PERMISSIONS.md](../security/PERMISSIONS.md) match the code (tests
      fail when they do not).

## When a check is wrong

1. The policy owner adds its id to `disabledRules`
   ([ORG_POLICY.md](../security/ORG_POLICY.md#pausing-a-check)). Every SE
   under the policy then sees "This check is paused; collect: …".
2. An SE without a policy still sees the answer: tell them.
3. The check owner corrects the rule, with a golden case that fails on the
   old code, marked `trap` so that it runs in every preflight.
4. After the release is installed, the policy owner takes the id out.

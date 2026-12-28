# What only people can finish

One page for the owner. Everything here stays **open** in
[READINESS.md](READINESS.md) until someone has done it and written down the
result. No automated test can close any of these.

## Before the SE pilot (Gate A)

| Done | What | Who | Bar | How, and where the result goes |
| --- | --- | --- | --- | --- |
| [ ] | Review and merge WP0 to WP10, in order | A maintainer | CI green on `main` after the last one | GitHub |
| [ ] | Run 50 closed tickets, at least 20 for each version | Two SEs: one knows the cause, the other asks | At least 85% right, at most 2% wrong | [ACCURACY.md](ACCURACY.md#2-live-tickets-by-hand), counts only |
| [ ] | Use the feedback buttons on real answers for a week | The pilot SEs | Each exports a report | [se-guide.md](../se-guide.md#was-this-verdict-right) |
| [ ] | Switch one check off through a real managed policy, and on again | IT and an SE | The answer says "This check is paused" | [ORG_POLICY.md](../security/ORG_POLICY.md) |
| [ ] | Run the smoke test on Chrome and on Edge | One SE each | No ✗ left unexplained | [SMOKE_TEST.md](SMOKE_TEST.md#results) |

## Before the whole organization (Gate B)

| Done | What | Who | Bar | How, and where the result goes |
| --- | --- | --- | --- | --- |
| [ ] | Review the security record | Someone who did not write it | Every finding answered | [SECURITY_AUDIT.md](../security/SECURITY_AUDIT.md), [DATA_FLOW.md](../security/DATA_FLOW.md) |
| [ ] | Install by policy on a managed Chrome and a managed Edge | IT | The guide works as written | [ENTERPRISE_DEPLOY.md](ENTERPRISE_DEPLOY.md) |
| [ ] | Name the upkeep owners: KB, releases, rules | The owner | A name in every role | [KB_AND_RELEASE_UPKEEP.md](../development/KB_AND_RELEASE_UPKEEP.md#roles) |
| [ ] | Run live tickets for two releases in a row | As above | At least 90% right, under 1% wrong, on 100 tickets or more together | [ACCURACY.md](ACCURACY.md#2-live-tickets-by-hand) |

## With every wrong answer

Press the thumbs down, copy the report into an issue, and switch the check off
by policy if it can mislead others before it is fixed. Correct the rule from the
product's code, then add the case to the golden set as a trap.

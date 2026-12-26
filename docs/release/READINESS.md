# Readiness record

What has been measured, and what has not. A line is **met** only with
evidence someone can repeat; an estimate is never evidence. Update it in the
pull request that changes the evidence.

Last updated: 2026-12-26, in PR 5 of 5, on top of PR 1 of 5. PRs 2 to 4 are
not in this tree.

**Gate A: not met. Gate B: not met.**

## Gate A: the SE pilot

| Condition | State | Evidence |
| --- | --- | --- |
| PRs 1 to 3 merged, CI green | not met | PR 1 is open; PRs 2 and 3 are being built |
| The routing corpus meets its bar | not measured | The corpus comes with PR 2 |
| Golden set: nothing confidently wrong, at least 90% right | partial | `npm run golden`: 95 of 97 right (97.9%), 2 safe misses, 0 confidently wrong. 20 hand-off cases are not yet run: they need PR 2. Synthetic tenants only |
| Live tickets: at least 85% right, at most 2% wrong | not measured | No live run yet; [ACCURACY.md](ACCURACY.md#results) is empty |
| Feedback on every diagnosis answer | partial | Built; unit tests and `feedback.e2e` pass. No SE has used it, and hand-off answers (PR 2) are not there to vote on |
| Kill switch | partial | Built; unit tests cover the card, the streamed rows, the result and the model's transcript. Not yet used through a real managed policy |
| Support runbook with the intake template | met | [support-runbook.md](../support-runbook.md#intake-template) |
| SE guide | met | [se-guide.md](../se-guide.md), for the checks in this tree; PRs 2 to 4 add to it |

### The two safe misses

| Case | What happens |
| --- | --- |
| `5x-log-question-names-console` | "what do the Apty logs in the console say?" goes to the model, not to the log check |
| `5x-application-script-syntax` | The syntax error is found and listed, but the case still says "Could not read Apty's data": a 5.x script question also needs the Client's log, which the default `aptyClientRecord: "off"` leaves unread |

### That the set can fail

Each rule was broken by hand in the working tree, the set was run, and the
rule was restored:

| Broken | Result |
| --- | --- |
| A 4.x launcher's name looked up among the workflows again | 3 confidently wrong, exit 1 |
| The two loader messages (LOG-03a, LOG-03b) made one | 2 confidently wrong, exit 1 |
| The invalid-pattern gate moved from 5.2.5 to 5.2.4 | 1 confidently wrong, exit 1 |

## Gate B: the whole organization

| Condition | State | Evidence |
| --- | --- | --- |
| Gate A, and PR 4 merged | not met | See above |
| `allowPersonalKeys: false` tested, and the example policy validates | met | `org-policy.e2e`: a stored personal key sends no request. `policy.test.mjs` validates [the example](enterprise-policy.example.json) in every generated format |
| The security record reviewed | not met | Written ([DATA_FLOW.md](../security/DATA_FLOW.md#data-that-leaves-the-browser), [SECURITY_AUDIT.md](../security/SECURITY_AUDIT.md)); no second person has reviewed it |
| The deployment guide tested on managed Chrome and Edge | not met | [ENTERPRISE_DEPLOY.md](ENTERPRISE_DEPLOY.md) has not been followed on a managed machine |
| Upkeep roles assigned | not met | [KB_AND_RELEASE_UPKEEP.md](../development/KB_AND_RELEASE_UPKEEP.md#roles) names no one |
| Live tickets: at least 90% right, under 1% wrong, in two releases in a row | not measured | No live run yet |

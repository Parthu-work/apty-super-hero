# Readiness record

What has been measured, and what has not. A line is **met** only with
evidence someone can repeat; an estimate is never evidence. Update it in the
pull request that changes the evidence.

Last updated: 2026-12-26, after PRs 1 to 5 of 5 were merged.

**Gate A: not met. Gate B: not met.**

## Gate A: the SE pilot

| Condition | State | Evidence |
| --- | --- | --- |
| PRs 1 to 3 merged, CI green | met | [PR 1](https://github.com/Parthu-work/apty-super-hero/pull/155), [PR 2](https://github.com/Parthu-work/apty-super-hero/pull/156) and [PR 3](https://github.com/Parthu-work/apty-super-hero/pull/157) are merged; CI passed on `main` after each of the last two (b5cc459, 3136a9c) |
| The routing corpus meets its bar | met | `kb-phrasings` in the unit tests: no wording misrouted, and the direct share above its floor |
| Golden set: nothing confidently wrong, at least 90% right | partial | `npm run golden`: 121 of 121 right, 0 safe misses, 0 confidently wrong. Synthetic tenants only, and the wordings are known: see below |
| Live tickets: at least 85% right, at most 2% wrong | not measured | No live run yet; [ACCURACY.md](ACCURACY.md#results) is empty |
| Feedback on every diagnosis answer | partial | Built; unit tests and `feedback.e2e` pass. No SE has used it |
| Kill switch | partial | Built; unit tests cover the card, the streamed rows, the result and the model's transcript. Not yet used through a real managed policy |
| Support runbook with the intake template | met | [support-runbook.md](../support-runbook.md#intake-template) |
| SE guide | met | [se-guide.md](../se-guide.md), for the checks in this tree |

### Hand-offs on wording nobody tuned for

The golden set's wordings were in view while the patterns were written, so its
score says little about new ones. Three sets of made-up support questions were
written by a model that saw neither the code nor the patterns, and each was
scored once before the patterns changed because of it:

| Set | Topics the page cannot show: right topic | Wrong topic | Page problems wrongly handed off |
| --- | --- | --- | --- |
| 1 (85 questions), before any change | 10 of 60 | 1 | 2 of 25 |
| 2 (90 questions), after the first change | 35 of 60 | 2 | 4 of 30 |
| 3 (60 page problems), after the second | not asked | not asked | 6 of 60 |

One more rule was added after set 3 (what is seen on the page wins over a topic
word), so the current rate on new wording is not measured. The rest of the
questions mostly went to the model, or without a key to the guided picker;
the runs above do not include either.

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
| Gate A, and PR 4 merged | not met | [PR 4](https://github.com/Parthu-work/apty-super-hero/pull/158) is merged; Gate A is not met, see above |
| `allowPersonalKeys: false` tested, and the example policy validates | met | `org-policy.e2e`: a stored personal key sends no request. `policy.test.mjs` validates [the example](enterprise-policy.example.json) in every generated format |
| The security record reviewed | not met | Written ([DATA_FLOW.md](../security/DATA_FLOW.md#data-that-leaves-the-browser), [SECURITY_AUDIT.md](../security/SECURITY_AUDIT.md)); no second person has reviewed it |
| The deployment guide tested on managed Chrome and Edge | not met | [ENTERPRISE_DEPLOY.md](ENTERPRISE_DEPLOY.md) has not been followed on a managed machine |
| Upkeep roles assigned | not met | [KB_AND_RELEASE_UPKEEP.md](../development/KB_AND_RELEASE_UPKEEP.md#roles) names no one |
| Live tickets: at least 90% right, under 1% wrong, in two releases in a row | not measured | No live run yet |

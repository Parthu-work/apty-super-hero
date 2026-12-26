# Apty Agent: the support runbook

For the KB owner and IT during the pilot. The SE's side is in
[se-guide.md](se-guide.md); the policy keys in
[security/ORG_POLICY.md](security/ORG_POLICY.md).

Ask Dapty, Apty's built-in KB, is the only KB the Agent uses (owner U-3,
2026-12-05). There are no local KB packs to build, sign or deliver. The KB
owner keeps the KB cards in Confluence; a check rule links to its card's
page, never its text.

## Reading the feedback exports (KB owner)

SEs send Options → General → Feedback weekly. Every export holds ids,
numbers and codes only, and is shown in full before Copy or Download.

**Export tracking sheet (CSV)**: one row per closed case. Its columns:
date, case id, Apty version, card shown (the finding's KB card id, from the
check rule), right card, outcome (resolved, escalated, not_covered,
abandoned), note (the SE's own words, Strict-redacted).

| A row with | What to do |
| --- | --- |
| A **right card** | The check named the wrong cause, or its rule cites the wrong card: check the rule and the card it links to |
| outcome `not_covered` | A real symptom no check covers and Ask Dapty did not answer: note it for a new check or a card in Ask Dapty's KB |
| Many rows with the same card shown | That card does a lot of work: make sure it is verified |

**Export pilot measures (CSV)**: counts by Apty version and outcome, and
the median time to a first verdict.

**Export rule precision (CSV)**: one row per rule the SEs marked "Was this
right?": rule id, marks, marks that said right, precision.

**Export symptom resolution (CSV)**: one row per symptom: cases a check ran
for it, cases resolved.

**Copy verdict report**: a table of rule id, status, Apty version, Client
version, Agent version, right and wrong, from the thumbs under the answers.
Any rule marked wrong is looked at that week
([KB_AND_RELEASE_UPKEEP.md](development/KB_AND_RELEASE_UPKEEP.md#every-week)).

## Intake template

Ask for these before you open the Agent. Fill it in the ticket, not here;
use `customer-a` for the customer and leave out passwords, tokens and
screenshots with personal data.

```text
What the user sees, in their words:
What they expected:
Item name and kind (workflow, tooltip, launcher, announcement, ...):
Apty version (4.x or 5.x) and Client version:
Extension or Injected:
Browser and version:
Page (path only, no query):
Tenant / application / environment IDs, if the page does not show them:
One user or everyone? If one: the user's ID as Apty has it:
Since when, and what changed (publish, release, policy):
Works in a private window? In another browser?
```

| If the ticket is about | Also collect |
| --- | --- |
| The widget not loading | A HAR of the page load, and the console from the start |
| An item missing for one user | The segments the user should be in |
| A step or element | The element's HTML and the step's name |
| A script | The script's name and the console's errors |
| Ask Dapty | The question, the time, and the answer shown |

Then type the first line into the Agent as it stands. If it says a check is
paused, or that it cannot check the topic, the lines it asks for go into the
same ticket.

## Escalation path

1. The SE works the verdict or Ask Dapty's guidance, and the next check it
   names.
2. Still stuck: the SE asks the KB owner, with the case id and a copied
   "Why this answer".
3. A cause Apty must fix, or a product bug: the SE files an Apty support
   ticket with the support bundle (Strict redaction, customer host shown as
   `customer-app`). Support replies on the ticket; the SE closes the case
   as resolved or escalated.
4. Anything about the extension itself, the policy or AI keys goes to IT.

## A policy that still sets a removed key

A managed policy written for the KB packs may still set `trustedPackKeys`,
`revokedPackKeyIds`, `allowUnsignedPacks`, `maxPackAgeDays`,
`kbPackSources`, `kbPackCheckHours`, `allowManualPackImport`, `kbToMcp` or
`auditRetentionDays`. The extension treats it as invalid and makes no AI
request; Preflight shows
`Invalid: "<key>" was removed with the local KB packs: Ask Dapty is the only KB`.
IT removes the key from the policy and pushes it.

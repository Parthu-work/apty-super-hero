# Apty Agent: the SE's guide

One page for solution engineers in the pilot. The Agent asks Ask Dapty,
Apty's built-in KB, and reads the Apty Client's files on the customer's
tab; nothing else leaves your browser unless you copy or download it, or
your organization's policy approves an AI model.

## Before the first message

The side panel shows **Before you start** until it has what it needs: an AI
key or **Use without an AI key**, Apty found on the page, the Apty Client
connected, and your organization's policy. Each row
has a button to the Options page that fixes it.

## What to put in the first message

- The symptom in one sentence, in the user's words: "the tooltip balloon
  flickers", "workflow X is not showing in the widget".
- The name of the item (workflow, tooltip, launcher, segment) when there is
  one, in quotes: `workflow "Take a tour"`. Quotes tell the Agent that the
  name is exact. Without them it looks for the published name nearest to your
  words, and asks when it is not sure.
- Open the customer's tab first. The Agent reads the Apty version from the
  Client's files ("4.x, from the Client's files" in the context bar); if it
  asks "Which version does this tenant run?", answer once for that site.
- One site per case. Two problems in one message are both answered: the
  Agent checks one and offers the other as a button.

## Checks: what to type for each symptom

Type the symptom as the user said it, with the item's name in quotes. The
Agent picks the checks, reads only the files the player reads, with GET and
no cookies, and runs no model until you ask.

| The user's problem | Type, for example |
| --- | --- |
| The widget does not show | `the Apty widget is not appearing` |
| A workflow is missing from the widget list | `workflow 'Create a lead' is not in the widget` |
| A workflow should start by itself | `workflow 'Create a lead' doesn't start automatically` |
| A workflow does not open | `the 'Create a lead' workflow doesn't open when I click it` |
| A workflow stops at a step | `workflow 'Create a lead' step 1 is stuck` |
| A tooltip, launcher or validation | `My tooltip 'Lead source help' isn't showing`, `the 'Start: Create a lead' launcher is not visible`, `the 'Email format' validation is not firing` |
| An announcement, checklist or knowledge content | `the announcement 'Quarter close reminder' isn't showing`, `the checklist 'Getting started' isn't showing`, `the knowledge content 'Sales playbook' isn't showing` |
| A popup keeps coming back | `the 'Quarter close reminder' popup keeps showing` (runs the announcement and the auto-start checks together) |
| The wrong language | `the workflow 'Create a lead' shows in English instead of German` |
| An Apty link does nothing | `the Apty link to the announcement 'Quarter close reminder' doesn't open` |
| Saved workflows or reminders | `the workflow 'Create a lead' doesn't stay in saved workflows`, `the reminder for 'Create a lead' never showed` |
| Onboarding tasks (4.x) | `the onboarding task 'New starter' doesn't show` |
| Shown to too many people, or too often | `everyone can see the 'Lead source help' tooltip`, `the 'Quarter close reminder' announcement comes back every time` |
| The wrong place, or covered by the page | `the 'Lead source help' tooltip is in the wrong place`, `the widget is hidden behind our header` |
| Colours, fonts, logo, theme | `the 'Lead source help' tooltip has the wrong colour`, `our custom CSS is not applied` |
| Everything twice, or an old and a new widget | `there are two Apty widgets on the page` |
| Something broke in the move from 4.x to 5.x | `since we moved to 5.x the 'Create a lead' workflow doesn't show` |
| A custom script | `our custom script is not running on the page` |
| Dapty (Ask Dapty) | `Dapty is not answering my user` |
| Console errors | `any errors in the console?` |
| A question, not a problem | `How do I create an announcement?` (no check runs) |

**IDs.** On the customer's tab the Agent finds the tenant, application and
environment from the page. Give all three only when the page cannot tell,
for example a link that opens on another site:
`…isn't showing, tenant <id> application <id> environment <id>`. With all
three, the Agent skips matching the page address and says so under **Not
checked**. **User ID**: when the problem is one user's, the Agent reads
that user's own file once, read-only. On 5.x it finds the user on the page;
on 4.x, or for another user, give it in the intake (or "for user ID <id>").
Without it, the user-history rows say "not read".

**What it can and cannot check** is listed in Options → General → **What I can
and cannot check**. Signing in, single sign-on, mobile, desktop apps,
analytics numbers, exports, change history and publishing errors cannot be
seen from a page. For those the Agent shows a **Not checked here** card: why,
what to collect, and who can fix it. **Check it anyway** runs the page check
when the Agent took your words for the wrong topic.

**Follow-ups.** "What about the other tooltip?", "same for the launcher",
"and on this page?" and "I published it, check again" keep the item and the
problem of your last question. The answer shows the question it took them for.

**Without an AI key** the checks and Ask Dapty work the same. Where your
organization provides the key, Settings → AI says so and you cannot add your
own.

## Reading a check

| You see | It means |
| --- | --- |
| **Which item?** | Your words fit no published name, or several. Pick one, search the list, or choose "It's not in this list" |
| A list of problems to pick from | Your words did not say what goes wrong. One click starts the check |
| ✓ | The player's own rule passes for this item on this page |
| ✗ | The player's rule fails: this is a cause, with the fix under it |
| ? | The Agent cannot tell from what it may read (for example a value only the user's browser holds); the row says why |
| **Possible causes to check** | Causes the files allow but cannot prove; check each one on the page or in Studio |
| "This check is paused; collect: …" | Apty switched this check off because it was found wrong; ask the customer for what it lists and decide by hand |
| **Not checked (n)** | What the Agent did not check, and why: open it before you tell the customer "nothing is wrong" |

**Re-check** after the customer or Studio changes something: it asks the
host once per file whether it changed (a conditional request) and shows the
case again with the new answers. A follow-up question about the same case reads
nothing again.

**Ask AI anyway** is offered when the checks found nothing and Ask Dapty
gave up, errored or is not set up. It sends your question and the checks'
result as text only, through redaction, never the page or the files, and
only to a model your organization's policy allows. No Ask Dapty or KB text
goes with it.

## How to read the answer

The line above each answer, and **Why this answer** under it, say where the
answer came from.

| You see | It means | Do this |
| --- | --- | --- |
| A check verdict (cause found, rules, evidence) | A check read the Client's files and found the cause | Apply the fix; **Prepare support bundle** if Apty has to act |
| A check with no cause | The rules read the files correctly and found nothing | Open **Not checked**, then the next check it names |
| Ask Dapty's answer | Guidance from Apty's built-in KB; it may be wrong | Check it against the page or Studio before you rely on it |
| A cause's "KB card <id>" link, or **Open in Confluence** in the result card's ⋯ menu | The KB card that explains the cause | Open it in Confluence for the full explanation |
| "AI answer, not from the KB or a check" | The AI model answered with no KB source; it was told not to describe Apty settings | Treat it as general advice; marked phrases were not found in any source |
| "Explains the checks above" | The AI model explained the checks earlier in the chat | Rely on the checks; the model adds no Apty facts |

## Was this verdict right?

Under every check result, press the thumbs up or down once you know. It
counts on your device only. After a thumbs down, **Copy report** gives the
rule ids and versions to paste into an issue: no question, item, site or
user. A verdict you never confirmed is better left unmarked.

## Prepare support bundle

On a verdict or in the case strip. It holds the case's ids, version, checks,
finding and its KB card link, with Strict redaction and the customer's host
replaced by `customer-app`. Review it in the dialog, then copy or download
it. It is disabled until the case has a check or a finding.

## Pasting into a ticket or a chat

- Replace customer names with `customer-a`, `customer-b`. Options →
  General → Cases → **Show sites as customer-a, customer-b** does this in
  the panel too.
- Copy **Why this answer** with its Copy button: it holds ids and codes,
  never your question.
- Do not paste KB card text outside Apty.

## Who to contact

- A wrong or missing KB card, or a wrong Ask Dapty answer: the KB owner.
- The extension, the policy, AI keys: IT.
- A cause the Agent found that Apty must fix: Apty support, with the support
  bundle.
- Send the Feedback exports (Options → General → Feedback: **Copy verdict
  report**, the tracking sheet and the pilot measures) to the KB owner every week of the pilot.

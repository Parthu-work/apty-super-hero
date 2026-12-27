# Manual smoke test: branded Chrome and Edge

The automated end-to-end suite (`npm run test:e2e`) runs on Chromium only.
Branded Google Chrome 137 and later ignore `--load-extension`, so the
suite cannot load the Agent there, and Edge is not automated either. Before
a release, run this checklist by hand on **Chrome stable** and **Microsoft
Edge stable** with the release package (`apty-agent-vX.Y.Z.zip`, from the
Release workflow's artifacts or `tooling/scripts/release-dry-run.sh`).

Use a fresh browser profile. About 35 minutes per browser.

## Steps

| # | Step | Expected |
|---|---|---|
| 1 | Unzip the package. `chrome://extensions` (Edge: `edge://extensions`) → Developer mode → **Load unpacked** → the folder | The Agent loads with no errors on its card |
| 2 | Read the ID on the card | Unpacked zip: `bpiondflhhdplemamgggcdajclmoeple` (pinned by the manifest `key`). Web Store install: the store's ID, which must match the one recorded in [Extension IDs](../integrations/apty/README.md#extension-ids). The Apty Client must allow-list the ID shown |
| 3 | Open the side panel (toolbar icon) | The welcome screen; the composer shows "Set up AI provider" and the bar under the header "1 to set up" |
| 4 | Settings → AI: provider, API key, **Fetch models**, pick a model, **Test Connection**, **Save Settings** | "Connection test successful · Tool calling: yes" |
| 5 | Open `https://example.com`, side panel: "what is the title of this page?" | An answer that names the page title, after a visible tool call (the thinking section lists it) |
| 6 | Same tab: "open a new tab at https://www.wikipedia.org" | An approval prompt "Allow create_new_tab?" with the full URL; **Deny** → no tab opens; ask again, **Allow once** → the tab opens |
| 7 | Open a page with frames (for example an internal app or `https://www.w3schools.com/html/tryit.asp?filename=tryhtml_iframe`), open **DOM health** from the side panel's menu and click **Check this page** | A result whose **Full breakdown** has a frames section listing every frame with a role; no "none of the frames responded" |
| 8 | Settings → Connection → Apty Client: Detect or paste the Client's ID → **Connect** | "Answering" (needs a Client build that allow-lists the ID in step 2; otherwise the exact fix is shown) |
| 9 | Settings → Connection → Preflight → **Run all checks** | Every row pass, or a fail with its fix; note any warning |
| 10 | Side panel Connections page (menu → **Connections**) after steps 4 and 8 | AI provider ready; Apty Client connected |
| 11 | Settings → General → Stored conversations → **Delete** (or Preflight → **Reset demo data**) | "Deleted"; the side panel menu's recent chats are empty |
| 12 | A 4.x tenant in Injected mode (or a test page whose script fetches synthetic 4.x files from a `tenant-…` path), with no Apty Client: "the widget is not showing", then **Capture and reload** on the verdict card | The page reloads; "Captured N Apty calls"; a second verdict "Read from the page's network capture" with 4.x rules (`W4X-…`) and 4.x card links |
| 13 | A HAR saved from a 4.x Client's service worker (the steps on the verdict card): Menu › Check a HAR file, choose it, What is missing? → the widget, tick "Use the page open in this tab", **Check** | A 4.x widget verdict against the tab's page |
| 14 | Settings → AI: an Anthropic key and a model with tool use; side panel: `how do I turn the banner glow on in Studio?` | An answer, no "tools.0.custom … maximum, minimum are not supported" error (KB-RAG K25, A1); the reply is labelled "AI answer, not from the KB or a check" |
| 15 | With a key: `how much does an Apty licence cost per seat` | The reply is labelled "AI answer, not from the KB or a check" and names no price (the model is told it has no KB source); "Why this answer" lists the route and the Apty version |
| 16 | On a verdict with a cause, the result card's ⋯ menu → **Open in Confluence**, and a cause's "KB card <id>" link | Each opens the KB card's Confluence page; the panel shows no card text |
| 17 | Ask a symptom that runs a check; note the case id in the bar; close and reopen the side panel and open the chat from the menu | The same case id; Settings → General → Cases lists it with its check |
| 18 | On the case (Cases → Open, or a verdict's support step), **Prepare support bundle** | The review dialog with the JSON, the missing fields, Copy, Download (`apty-support-<case id>.json`) and Copy as text; no KB card text, email or token in it |
| 19 | With a managed policy (or the E2E policy build, `tooling/e2e/policy-build.mjs`) that sets a removed key, for example `{"kbPackSources": {"5.x": "https://example.com/5x.json"}}`; Settings → Connection → Preflight → **Run all checks** | "Organization policy" fails with `"kbPackSources" was removed with the local KB packs: Ask Dapty is the only KB`; no AI request is made |
| 20 | K27: fresh profile, open the side panel | "Before you start" lists the AI model, Apty on this page, the Apty Client and the policy; **Use without an AI key** turns the AI row ready |
| 21 | K27: with an Anthropic key, ask "what does flow.json mean" | An answer, not "Too many strict tools" |
| 22 | K27: ask a symptom on one site, switch the tab to another site, ask again | Two case ids; Options → Cases shows both with a Site column; **Show sites as customer-a, customer-b** hides the hosts |
| 23 | K27: open a chat of 300 or more turns (`tooling/e2e/fixtures/long-chat.mjs`), scroll up for a minute and stop | The chat stays still when you stop; **Show earlier messages** keeps your place; **Scroll to the latest message** goes to the bottom |
| 24 | K27: under a reply, press Copy beside "Why this answer" with it closed | The clipboard holds "Why this answer" and its lines, no question text |
| 25 | K27: Options → General → Feedback after a few cases | "Pilot measures on this device" shows counts by version and the median time; **Export pilot measures (CSV)** holds numbers only |
| 26 | On a page of an Apty tenant, with no AI key: "a workflow does not start" | **Which item?** with the tenant's workflows; a pick starts the check of that one. No "not published" before the pick |
| 27 | Name an item that is not published, in quotes: `the 'Zebra parade' tooltip is not showing` | The answer says that no tooltip of that name is published |
| 28 | "the usage numbers do not match our own count" | A **Not checked here** card: why, what to collect, who can fix it. No file is read |
| 29 | "the widget is hidden behind our header", on a page whose header covers the widget | The answer names the page's element that lies over Apty |
| 30 | Two problems in one message, then "and what about the other tooltip?" | One is answered and the other is a button; the follow-up shows the question it was taken for |

## Results

Record one row per browser and release, in this file, in the release's
pull request (prepared; no row has been recorded yet). Run it twice per
browser for a store release: once with the unpacked zip and once installed
from the unlisted Web Store listing, and note which in the Notes column
with the ID from step 2. Mark a step ✗ with a note on what happened; any ✗
blocks the release until understood. Screenshots of a ✗ go in the pull
request, never with customer data in them.

| Release | Browser and version | OS | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | Tester | Date | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| | Chrome stable | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | |
| | Edge stable | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | | |

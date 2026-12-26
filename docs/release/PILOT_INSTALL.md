# Apty Agent pilot: install, update and report a problem

**Pilot only.** An organization installs the Agent by policy, with no
Developer mode and no personal API keys:
[ENTERPRISE_DEPLOY.md](ENTERPRISE_DEPLOY.md).

For SEs in the pilot. Using the Agent is covered in
[se-guide.md](../se-guide.md); what it reads and sends is in
[PRIVACY.md](../../PRIVACY.md).

## Install

1. Unzip `apty-agent-vX.Y.Z.zip` into a folder you keep, such as
   `Documents/apty-agent`. Chrome loads the extension from that folder each
   time it starts, so don't delete or move it.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on
   **Developer mode**.
3. **Load unpacked** → choose the folder. The card shows Apty Agent and the
   ID `bpiondflhhdplemamgggcdajclmoeple`; the Apty Client allow-lists that
   ID.
4. Pin the toolbar icon and click it to open the side panel.

## Install from the Chrome Web Store

Once Apty publishes the listing (private to Apty accounts), open its link
in Chrome signed in with your Apty account and click **Add to Chrome**.
Chrome then updates it by itself. The store version cannot run page
JavaScript the model writes or skill scripts. It is a separate extension
from a copy loaded unpacked: add your AI key to it, then remove the
unpacked copy.

## First run

1. Settings → AI: choose the provider, paste your own API key, **Fetch
   models**, pick a model, **Test Connection**, **Save Settings**. Checks
   that need no model run without a key.
2. Settings → Connection → Apty Client: **Detect** → **Connect**, if your
   Client build allow-lists the Agent's ID.
3. Settings → Connection → Preflight → **Run all checks**. Each row passes
   or names its fix.

Keep these settings as they ship:

| Setting | Keep it | Why |
| --- | --- | --- |
| Settings → General → Data handling → Redaction | Strict | Masks names, emails, IDs and page context before anything reaches a model |
| Settings → AI → Request size → Summarize earlier turns | Off | A summary request sends the chat's earlier turns again in one request |
| Settings → General → Skill execution (experimental) | Off | Skill scripts run in a sandbox with network access through a bridge (not in the store version) |

## Update to a new version

1. Unzip the new zip and copy its contents **over the same folder**,
   replacing every file.
2. `chrome://extensions` → the Apty Agent card → **Reload** (the circular
   arrow).
3. Close and reopen the side panel. The card shows the new version.

Never **Remove** the extension to update it. Removing it deletes everything
it stores: your AI key and settings, your cases and chats, and the
feedback measures.

## Report a problem

1. On the case (Settings → General → Cases → **Open**, or the support step
   on the verdict card): **Prepare support bundle**.
2. Read the bundle in the review dialog. It holds no KB card text, email or
   token; if anything in it is the customer's own data, don't send it.
3. **Download** (`apty-support-<case id>.json`) and send it to the
   extension team with one line: what you asked, what you expected, and
   what the Agent said.
4. A wrong answer: press the thumbs down under it and copy the report it
   shows (rule ids and version numbers only) into your message.
5. Weekly: Options → General → Feedback → **Copy verdict report** and
   **Export tracking sheet (CSV)** to the KB owner ([support-runbook.md](../support-runbook.md)).

## Known limitations

These are partial; [STATUS.md](../STATUS.md#open) tracks each one.

- **Checks have not yet been confirmed on a real tenant with a known
  cause.** They match the player's code and the recorded fixtures. Rules
  about segment membership and runtime state stay "Not decided" open
  checks until the Apty Client reports them.
- **Widget network calls from the real Apty Client.** Until the Client
  adopts the reference handlers, the panel names the Client's failure
  instead of listing its calls. **Capture and reload** reads the page's
  own network capture instead.
- **Ask Dapty check on live chats.** Not yet run against the real widget's
  chat panel.
- **A name that only part of one published name matches** is checked
  under that published name, and the card says so ("No tooltip is named
  …: this checks …"). Give the full name if you meant another item.
- **The organization policy** has not been deployed to SE machines yet;
  the shipped defaults above apply.
- **DOM Config** has open questions about the maximum z-index and Apty's
  noise entries ([dom-config.md](../development/dom-config.md#open-questions)).
- **Branded Chrome and Edge** are checked by hand
  ([SMOKE_TEST.md](SMOKE_TEST.md)); the automated tests run on Chromium.

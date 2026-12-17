# Chrome Web Store submission

Answers for the Chrome Web Store "Privacy practices" tab, ready to paste.
Keep them in step with `apps/browser-extension/manifest.json`.
[`docs/security/PERMISSIONS.md`](../security/PERMISSIONS.md) holds the
code-level justification for each permission; the manifest validator fails
the build if that file and the manifest drift apart, but doesn't check
this one.

## Single purpose

Paste this exactly; it is also `description` in
`apps/browser-extension/manifest.json`, and the two must stay identical:

> Debugs web applications and Apty's products in the browser: reads the page, console and network, and answers with your AI provider.

## Store description

Apty Agent is a browser debugging assistant for engineers who build and
support web applications and Apty's digital adoption products.

Open the side panel on the application you are working on and ask in plain
language. The agent reads the page's structure, console output and network
requests, and Apty's own extension logs, and answers with evidence: which
element is wrong, which request failed, what the Apty widget saw. It can
run a DOM Health audit of a page or a whole application, compare selectors,
and record an investigation you can export.

You choose the AI provider (OpenAI, Anthropic, Google or any
OpenAI-compatible endpoint) and use your own API key, which stays on your
device. Nothing on a page leaves the browser until you ask about it, and
then only to your provider. Strict mode, on by default, masks secrets,
personal data, URL parameters and page titles first. Typing, risky clicks,
opening a tab on another site, closing a tab the agent didn't open and
sending a screenshot each ask for your approval.

For Apty's own teams, the agent also asks Ask Dapty, Apty's built-in
knowledge base, and shows its answer in the side panel as guidance; it is
not sent to your AI provider. Each
debugging session becomes a case on your device, and a support bundle for
Apty support is built there with Strict redaction, for you to review, copy
or download.

Apty Agent sends no telemetry and has no server of its own.

## Store images

- **Screenshots** (1280×800, synthetic demo data only):
  [`screenshots/`](screenshots/). Regenerate after a UI change with
  `npm run build && node tooling/e2e/screenshot-harness.mjs --store`.
- **Icons and promo tile:** the Apty "a". The store icon is
  [`assets/store-icon-128.png`](assets/store-icon-128.png) (96 px artwork,
  16 px clear margin) and the promo tile is
  [`assets/promo-440x280.png`](assets/promo-440x280.png). The toolbar icons
  are `apps/browser-extension/assets/icon16.png`, `icon48.png` and
  `icon128.png`. All were rendered by
  `node tooling/scripts/rasterize-icons.mjs <artwork>` from the 148×148
  brand PNG, masked to a circle with transparent corners. The promo tile
  draws the mark at 160 px, a slight upscale. Re-run the script with an SVG
  or a 512×512 PNG for a sharper tile.

## Permission justifications

| Permission | Justification for reviewers |
|---|---|
| `tabs` | Reads the URL and title of the tab being debugged, and opens, switches and closes tabs when the user asks. |
| `windows` | Focuses the window before taking a screenshot the user asked for; opens the side panel in the right window. |
| `tabGroups` | Lets the user ungroup tabs the agent organised. |
| `activeTab` | Screenshot capture of the tab the user is looking at. |
| `scripting` | Reads the page's DOM and console output in every frame for the diagnostics the user requests. |
| `commands` | The keyboard shortcut that opens the command menu. |
| `storage` | Saves settings, the user's own API key and remembered approvals on the device (conversations and screenshots use the extension's IndexedDB). |
| `sidePanel` | The extension's main interface is a side panel. |
| `downloads` | Saves evidence, chat transcripts and screenshots the user chooses to download. |
| `debugger` | Reads network requests, uncaught errors and console output through the Chrome DevTools Protocol, which no other API exposes. Attached when a diagnostic or a network capture the user asked for starts, and detached when it ends or after 30 s without use. |
| `webNavigation` | Lists a page's frames so diagnostics cover iframes and framesets. |
| `webRequest` | Passive, non-blocking listeners only: the response headers of the page's main document, to read its Content Security Policy when the user asks why Apty's script did not load; and the Apty widget's own Ask Dapty chat requests on the tab being debugged, kept in memory for that tab. Nothing is blocked or changed. |
| `alarms` | Keeps a network capture and the optional local MCP connection alive while they are in use. |
| `clipboardWrite` | Copy buttons on messages, evidence and code. |
| Optional `bookmarks`, `history` | Off by default; the user can let the agent use bookmarks or recent history as context. |
| Optional `management` | Off by default; detects the installed Apty Client extension so the user doesn't have to look up its ID. |
| Host permission `<all_urls>` | The extension debugs the web application the user has open, and Apty's customers run those on their own domains, so there is no fixed list to narrow it to. Its scripts on each page answer the extension's own diagnostic requests, keep recent console output in the page's memory, and draw the command menu and the agent's pointer in the top frame; no page data leaves the browser until the user asks the agent about that page. |

## Remote code

**Answer: No.**

> All of the extension's JavaScript and WebAssembly ship in the package,
> and it runs no code from anywhere else. The Chrome Web Store package is
> built without the two features that would: it has no tool that runs a
> JavaScript expression the AI model writes, and it never runs the scripts
> of an imported skill (a skill's text can still be read).

The package proves it: `tooling/scripts/build-store-package.mjs` builds it
with `APTY_STORE_BUILD=1` and fails if either tool is defined in it, and CI
runs the same check on every pull request. The unpacked and enterprise
package (`apty-agent-vX.Y.Z.zip`) keeps both features, off or approved
each time as before; never upload that one to the store.

## Data usage

Tick these categories. Data is sent only to the AI provider the user
configures, only when the user asks the agent something, and after the
masking of the selected redaction mode (Strict by default; see
[`PRIVACY.md`](../../PRIVACY.md)).

| Category | What the code sends |
|---|---|
| Health information | The extension is used on applications that hold patient records. Page text, form values and screenshots can contain health data; Strict masks recognised identifiers, not every word of prose. |
| Personally identifiable information | Names, email addresses and IDs that appear on a page or in a request the user asks about. |
| Authentication information | The user's own AI provider API key, stored on the device and sent only to that provider. The MCP bridge token stays on the device. |
| Personal communications | The messages the user types into the chat. |
| Web history | The URL (masked by mode) and, outside Strict, the title of tabs the agent lists or works on. |
| User activity | Network requests, console output and errors of the page being debugged, and the clicks and typing the agent performs when the user approves them. |
| Website content | Page text and structure, element attributes, screenshots the user allows, and response bodies when body capture is turned on. |

While a case runs, the user's question about it (masked the same way, with
no user ID, chat ID or page data) also goes to Apty's ai-service
(`https://api.app.apty.ai`, Apty's built-in KB), for Ask Dapty's guidance;
it falls under "Personal communications" above.

Certify all three disclosures: data is not sold to third parties, not used
or transferred for purposes unrelated to the single purpose, and not used
or transferred to determine creditworthiness or for lending.

Privacy policy URL: the store needs a public URL. Publish
[`PRIVACY.md`](../../PRIVACY.md) as a page on an Apty site (for example
apty.ai) and paste its address; the repository itself is not public.

## Before each submission

1. Push a version tag; the release workflow builds, tests and packages
   the extension (see [`docs/development/RELEASING.md`](../development/RELEASING.md)).
2. Upload `apty-agent-vX.Y.Z-webstore.zip` from the release, after checking
   it against the release's `.sha256` file. That package has no manifest
   `key`, which the store rejects; the other zip keeps it so unpacked and
   enterprise installs get the fixed extension ID.

## Visibility for Apty's own SEs

Choose **Private** in the Distribution tab and make it visible to the
Google Workspace domain the SEs sign in to Chrome with, so only Apty
accounts can find and install it; **Unlisted** (anyone with the link) is
the fallback if the developer account is not in that domain. Check the
options the store shows when you submit, as they change.

## After the first upload

1. The store assigns the listing's own extension ID. Record it in
   [Extension IDs](../integrations/apty/README.md#extension-ids) and set
   `AGENT_WEB_STORE_ID` in `tooling/scripts/check-extension-id.mjs`.
2. Add it to the Apty Client's and Apty Studio's
   `externally_connectable.ids` next to the pinned ID; until then a store
   install cannot connect to the Client.
3. A store install is a different extension from an unpacked one: it does
   not see the unpacked copy's AI key, settings or cases. An SE who moves
   to the store version adds the AI key again, then removes the unpacked
   copy.

# Deploying the Agent to an organization

For IT. This installs the Agent by policy, so that nobody turns on Developer
mode or pastes an API key. [PILOT_INSTALL.md](PILOT_INSTALL.md) is for the
pilot only.

**Not tested yet on managed browsers.** The policy parser, the generated
files and the Agent's behavior under a policy are tested automatically; the
delivery by a real Windows domain, Intune or MDM is not. Do the
[check](#5-check-one-machine) on one machine of each kind first.

## 1. Choose the package

| Package | ID | Use it when |
| --- | --- | --- |
| Chrome Web Store, private listing | The store's own ID, once Apty publishes the listing | You can reach the store. It has no tool that runs JavaScript the model writes, and no skill scripts |
| `apty-agent-vX.Y.Z.zip`, packed as a `.crx` and hosted by you | `bpiondflhhdplemamgggcdajclmoeple` | You cannot. Chrome and Edge then need a domain-joined or MDM-enrolled machine |

Check the zip against `apty-agent-vX.Y.Z.sha256` from the GitHub release.
How to host and force-install each is in
[ORG_POLICY.md](../security/ORG_POLICY.md#installing-the-extension-by-policy).

## 2. Write the policy

Start from
[`enterprise-policy.example.json`](enterprise-policy.example.json), which a
test keeps valid. Replace the gateway's address, the model and the key.

| Key in the example | Why |
| --- | --- |
| `allowPersonalKeys: false` | A key an SE typed is never used, and none can be added |
| `allowedProviders`, `allowedOrigins` | The model's requests go to your gateway and nowhere else |
| `preset` | The gateway, the model and its key, read-only for the SE |
| `redactionFloor: "strict"` | Names, emails, IDs and page context are masked before a model sees them |
| `allowMcpBridge: false` | No tool results to a local MCP client |
| `aptyClientRecord: "off"` | The Agent does not read the Apty Client's record; it reads Apty's published files itself |
| `caseRetentionDays` | How long cases and verdict counters stay on the machine |
| `disabledRules` | Empty; the switch in [section 7](#7-pause-a-check-that-is-wrong) |

**The key in `preset.aiToken` can be read** by anyone at the machine, in
chrome://policy. Use a key for your gateway that works only from your
network, only for the model, and with a spending limit; not a key of the
model's provider. The Agent sends a model request only when it has some key,
so a gateway that needs none still gets a word there, such as `none`.

**Without a model**: leave `preset` out and keep `allowPersonalKeys: false`.
The checks and Ask Dapty work; other questions are answered with "no AI
key", and nothing goes to a model.

On-premises content hosts go in `aptyContentOrigins`; without that the Agent
reads only `*.apty.ai` and `*.apty.io`.

## 3. Generate the files

```bash
pnpm install
```

```bash
pnpm policy:generate --config my-policy.json --out ./apty-policy
```

```bash
pnpm policy:check ./apty-policy/windows/chrome.reg
```

`policy:check` prints each key with its effect, and warns about a key
visible in chrome://policy, a key that could be sent to a host the user
chooses, and a paused rule this version does not have. Keep the config out
of version control: it holds the key.

## 4. Network

Allow HTTPS from the browser to:

| Host | For |
| --- | --- |
| `*.apty.ai` (5.x), `*.apty.io` (4.x), or your content host | Apty's published files, GET without cookies |
| `api.app.apty.ai` | Ask Dapty |
| Your gateway | The model |
| `clients2.google.com`, `clients2.googleusercontent.com` | Installing and updating from the Chrome Web Store |

Everything the Agent can send is in
[DATA_FLOW.md](../security/DATA_FLOW.md#data-that-leaves-the-browser).

## 5. Check one machine

1. Deploy the policy and the force-install to one machine; restart the
   browser.
2. `chrome://policy` (`edge://policy`) → **Reload policies**: the
   extension's policy is listed with no error.
3. `chrome://extensions`: Apty Agent is there and cannot be removed.
4. Options → Connection → **Preflight** → **Run all checks**: "Organization
   policy" is active and "AI destination" is your gateway.
5. Options → AI: the fields say "Set by your organization".
6. On a page with Apty: `the Apty widget is not appearing` gives an answer.
7. Repeat in the other browser, and on each operating system you have.

Write down the browser, its version, the operating system and the date for
[READINESS.md](READINESS.md), Gate B.

## 6. Update and roll back

- **Web Store**: browsers update by themselves, usually within hours. The
  store does not serve an older version: to go back, Apty publishes the
  older code under a higher version number.
- **Hosted by you**: put the new `.crx` and update manifest in place. To go
  back, publish the older code with a higher version, for the same reason.
- Pilot group first, for a week, then everyone.
- A policy change needs no new version. An older Agent refuses a policy with
  a key it does not know (it then makes no AI request), so **update the
  Agent everywhere before you use a new key**. `allowPersonalKeys` and
  `disabledRules` are such keys.

## 7. Pause a check that is wrong

Put the rule's id (on the result card, "Rule …") in `disabledRules` and push
the policy:

```json
{ "disabledRules": ["AN4-A4-11"] }
```

The Agent then says "This check is paused; collect: …" in place of that
rule's answer. The next question uses the new policy; nothing is
reinstalled. Take the id out again when the corrected version is installed.

## 8. Remove it

Take the ID out of `ExtensionInstallForcelist` and delete the extension's
policy. The browser then removes the extension with everything it stored.

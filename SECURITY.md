# Security

This extension requests broad permissions (`<all_urls>` host permissions,
`debugger`) because its job is debugging arbitrary pages in a live browser
on behalf of an Apty engineer. That's a deliberately wide surface — treat
any change that widens it further (new host permissions, new
`externally_connectable` entries, new `debugger` usage) as security-relevant
and call it out explicitly in the PR/commit description.

Current, deliberate constraints on that surface:

- **BYOK only**: the extension talks directly to the AI provider you
  configure. There is no login/proxy mode and no third-party backend in the
  loop.
- **`externally_connectable` is `{"ids": []}`**: no web origin and no other
  extension can message this extension. Don't widen this to a wildcard
  host/port pattern; if external messaging is ever needed, allowlist a
  specific extension ID.
- **Diagnostic log output is redacted** before being returned to the model —
  the pages this extension inspects are untrusted and may contain secrets in
  console output or a host application's own logs.
- **Apty's published files are read through one host gate**: every content
  host, however it arrives (the page's Apty config, the SE, a tool call, a
  pinned case or Re-check), must be `https://*.apty.ai` (5.x) or
  `https://*.apty.io` (4.x) on the default port, or an origin the
  organization policy's `aptyContentOrigins` lists. IP literals, userinfo,
  queries and fragments are refused; only catalogue paths are requested,
  GET only, with no credentials and no redirects. Each read has a 10 s
  whole-body limit, 5 MB per file and 25 MB per case, and closing the case
  aborts every read in flight.
- **The user's own file is read, never written**: a check of one user's
  history reads `users/{id}.json` from the same host, through the same
  gate, at most once per case (Re-check asks once more, conditionally),
  and the ID must be a plain path segment.
- **Page reads are bounded and narrow**: the tab's read of an Apty
  Client's web-accessible config gives up after 3 s, refuses a body over
  256 KB and sends no credentials; from the page's storage only Apty's own
  keys are read (the "Later" and dismissed announcement IDs, and the user
  ID where the player takes it: on 5.x where the tenant's settings put
  it, on 4.x `apty-user-id` or the injected player's segment-script
  key), reduced before they leave the page.
- **No customer code runs**: the page readers parse scripts (acorn) and
  read data properties only, never a getter; a custom script's text never
  reaches a check row or a model. What a case read from the page or the
  content files stays in memory and is never written to storage; only the
  stripped case record (rule IDs, statuses, citations) is kept. Changes to
  this are security-relevant, as with permissions above.

## Reporting a vulnerability

Report security issues to Apty engineering directly rather than filing a
public issue. Include the affected component, a reproduction, and the
potential impact.

## Findings log

The detailed, per-finding security audit (severity, affected component,
risk, mitigation, status) lives in
[`docs/security/SECURITY_AUDIT.md`](docs/security/SECURITY_AUDIT.md). It's a
living document — update it whenever a finding is fixed or a new one is
discovered, rather than only appending.

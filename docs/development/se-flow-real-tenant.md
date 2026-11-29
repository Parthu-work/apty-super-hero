# SE flow: real-tenant smoke test (WP13)

`tooling/scripts/smoke-real-tenant.mjs` checks that a real content host
serves a tenant's files the way the Agent reads them (master prompt WP13,
AUDIT-CORRECTIONS A3–A5). GET only, no cookies or credentials, catalogue
paths only. It records status, the Agent's name for the response
(`ok`, `not_published`, `auth_required`, `http_error`, `unparsable`,
`network`, `timeout`) and shape (type and size) only: never file
contents, user IDs or item names. The tenant and host are arguments,
never committed.

```bash
node tooling/scripts/smoke-real-tenant.mjs --version 5.x --host https://<content host> --tenant <id> --app <id> --env <id>
```

Per run (5.x):

| Check | How |
| --- | --- |
| Files read | `content-config.json`, `app-urls.json`, `app-data.json` and `workflow.json`, each with the player's `?timestamp=` (from content-config, else the nearest `latest`, else now) |
| No authentication | All four read `ok` with no cookie or credentials sent |
| Missing file | A steps file for a nil workflow ID must read `not_published` (the 200 `{message, status: 404}` body) |
| Access denied | A path under a nil tenant ID: 5.x CloudFront answers 403 and 404 with the same 200 body (A3), so it reads `not_published`. A 401/403 status, or a body with `status` 401/403, reads `auth_required` (covered by the unit test against the fake host) |
| Timestamps | The item file again with another `?timestamp=` and with none: accepted, and same body (compared by hash, never shown) |

Unit test: `tooling/scripts/smoke-real-tenant.test.mjs`, against a fake
content host (part of `npm run test:scripts`).

## Results

| Version | Tenant | Date | Result |
| --- | --- | --- | --- |
| 5.x | the owner's 5.x test tenant, host `https://client.app.apty.ai` | 2026-11-29 | **Not run: network.** The cloud session's network policy denied the host (the proxy refused the CONNECT tunnel with 403), so every request ended as `network`. Re-run from a machine or environment that can reach the host |
| 4.x | — | — | **Not run: no 4.x tenant given.** The script does not cover 4.x yet: the SSO-gated files (A4) and the `token=` / header comparison (A5) need a 4.x tenant to check against |

Until a run passes, "the real content host serves without
authentication" stays "not run" (IMPLEMENTATION-PROMPT §3).

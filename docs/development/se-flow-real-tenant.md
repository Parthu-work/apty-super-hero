# SE flow: the owner's live checks (WP13, Phase 4 step 6)

Scripts the owner runs by hand against a real tenant, an Ask Dapty
backend or a model provider. None runs in CI, none is part of
`npm run test:scripts` except its unit test against a fake host, and none
prints file contents, answers, user IDs or item names.

## Real-tenant smoke test (WP13)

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

Per run (4.x, built in D-1 and tested against a fake host only):

```bash
node tooling/scripts/smoke-real-tenant.mjs --version 4.x --host https://<content host> --tenant <tenant key> --app <number> --env <number>
```

| Check | How |
| --- | --- |
| Files read | The tenant and application `content-config.json`, `feature-flag.json`, `properties.json`, `tenant-config.json`, `app-urls.json`, `app-data.json` and `flow.json`, each with the player's `?timestamp={ts}&token=` (`getFileTimeStamp` over the merged content-config; `app-urls.json` with an ISO date) |
| No authentication (A4) | The six files the SSO Lambda serves without the `apty_client_token` cookie (`widget-authentication-lambda/src/lambda/handler.ts:51-68@bbb4cbc`) read `ok` with no cookie sent |
| SSO (A4) | Whether the tenant turns widget SSO on (`widgetSSO` flag and `widgetSSOConfig.enabled`, as booleans) and whether `flow.json` reads `auth_required` without the cookie |
| Missing file | `flow-0.json` must read `not_published` |
| `token=` (A5) | `flow.json` (or `app-data.json` when the flow is gated) again without `&token=`: the same answer (status and body hash)? |
| Player header (A5) | The same file with the player's `AptyCustomHeaderKey: AptyCustomHeaderValue` (`send-request.ts:9-20@bbb4cbc`): the same answer? A different one goes to decision D-4XHEADERS. `x-referer` and `Referer` are never sent |

### Every content kind (`--every-kind`)

Add `--every-kind` to either version's command to read the file for each
content kind the Agent reads at the application and environment scopes,
once each, with the player's stamp:

- 5.x: `application-locales.json`, then `tooltip.json`, `workflow.json`,
  `launcher.json`, `announcement.json`, `validation.json`, `checklist.json`,
  `knowledge-content.json`, `segment.json`, `rule.json`, `tag.json`,
  `application-script.json`, `validation-disable-element.json`,
  `theme.json`, `baseline-journey.json`, `popup.json`, `labels.json` and
  `most-used-content.json`;
- 4.x: `segments.json`, `rules.json`, `langs.json`, `tags.json`,
  `keywords.json`, `styles.json`, `themes.json`, then `tooltip.json`,
  `flow.json`, `launcher.json`, `validation.json`, `announcement.json`,
  `form.json`, `onboarding.json`, `knowledge-content.json`,
  `smart-canvas-templates.json`, `activities.json`, `segment-js.js`,
  `custom-js.js` and `custom-css.css`.

The report gains `contentKinds`: each file's status, the Agent's name for
the response and its shape. A script or style sheet is never parsed: it
reports its length only. A kind the tenant has not published reads
`not_published`. On an SSO 4.x tenant, every file past the six public ones
reads `auth_required` (A4). The unit test keeps both lists equal to the
Agent's catalogue (`replay/catalogue.ts`).

```bash
node tooling/scripts/smoke-real-tenant.mjs --version 5.x --host https://<content host> --tenant <id> --app <id> --env <id> --every-kind
```

Unit test: `tooling/scripts/smoke-real-tenant.test.mjs`, against a fake
content host (part of `npm run test:scripts`).

### Results

| Version | Tenant | Date | Result |
| --- | --- | --- | --- |
| 5.x | the owner's KB tenant, host `https://client.app.apty.ai` | 2026-11-30 | **Run, partly passed.** `content-config.json`, `app-urls.json` and `app-data.json` read 200 `ok` with no cookie or credentials. A missing file answered 200 `{status: 404}` and read `not_published`. A path under a wrong tenant answered the same 200 page (A3 confirmed). `workflow.json` read `not_published` because that tenant has no workflows, so the item-file and timestamp checks still need a tenant with published workflows |
| 5.x | a live 5.x customer tenant (owner's hand test, Extension mode) | 2026-11-30 | **Read with no credentials.** The Agent found the tenant, application and environment from the page and read `workflow.json` and a 35-step `workflow-{id}.json` from the CDN with no login. Not a scripted run: no file contents, IDs or names recorded |
| 5.x | the owner's 5.x test tenant | 2026-11-29 | Not run: network. The cloud session's network policy denied the host (the proxy refused the CONNECT tunnel with 403), so every request ended as `network` |
| 4.x | — | — | **Not run: no 4.x tenant given.** The 4.x mode is built (D-1) and passes against the fake host, including an SSO Lambda in front and a host that needs the player's header; it waits for a 4.x tenant, and an SSO one (A4) |

"The real content host serves without authentication" is confirmed for
the 5.x root, application and environment files (2026-11-30). The item
file (`workflow-{id}.json`) and the timestamp checks still need a
scripted run against a tenant with published workflows.

### Running it behind a proxy

Node's `fetch` ignores `HTTPS_PROXY` unless told to use it. Behind a
proxy, set `NODE_USE_ENV_PROXY=1`. If the proxy re-signs TLS, also set
`NODE_EXTRA_CA_CERTS` to its CA bundle:

```bash
NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<proxy CA bundle> node tooling/scripts/smoke-real-tenant.mjs --version 5.x --host https://<content host> --tenant <id> --app <id> --env <id>
```

## Ask Dapty: status and timing (opt-in)

`tooling/scripts/live-ask-dapty.mjs` sends one question to Ask Dapty the
way the Agent does:
- the stream route first;
- then the one-shot route, when the stream does not open in 5 s or
  answers 4xx (`ask-dapty/client.ts`); never once the stream was accepted
  with 2xx headers (owner A4, 2026-12-05);
- POST, JSON, no credentials, no referrer, no redirects.

It prints, for each route it called:
- the HTTP status;
- whether the body was an event stream;
- milliseconds to the headers, the first byte and the end;
- the byte count;
- whether a final answer came.

It never prints or stores the question or the answer. It runs only with
`APTY_LIVE_ASK_DAPTY=1`; without it, it exits 2 and sends nothing.

Ask a synthetic question only (the default is "How do I create a
workflow?"). The script is not the Agent, and nothing in it redacts.

```bash
APTY_LIVE_ASK_DAPTY=1 node tooling/scripts/live-ask-dapty.mjs --built-in --version 5.x
```

`--built-in` reads the built-in KB (`BUILT_IN_ASK_DAPTY`, agent-core
`config/org-policy.ts`). For another KB:

```bash
APTY_LIVE_ASK_DAPTY=1 node tooling/scripts/live-ask-dapty.mjs --backend https://<ai backend> --kb-tenant <uuid> --app <uuid> --env <id> --type GENERIC --version 4.x
```

Unit test: `tooling/scripts/live-ask-dapty.test.mjs`, against a fake
backend: the request matches the client's (the test also reads
`client.ts`), the 4xx fallback, and that neither the question nor the
answer reaches the report.

## Model A and Model B (opt-in)

`tooling/scripts/live-model-ab.mjs` checks Ask AI anyway's two slots
(WP12) with the owner's own keys:
1. It builds the Agent's prompt (agent-core `askAiPrompt`) for one
   synthetic 5.x case with no issue.
2. It sends that prompt to Model A, the organization's OpenAI or Azure
   model (OpenAI-compatible chat API), and to Model B, the Agent's
   Anthropic model (Messages API).
3. It grades each answer with agent-core's `qualityCheck`, and names a
   failed call with `fallbackReasonOf`, as the chain does.

It prints:
- each slot's HTTP status, milliseconds and token counts;
- the reason the slot would give way (`no_key`, `model_unavailable`,
  `auth`, `rate_limited`, `server`, `timeout`, `quality_failed`);
- the quality result as counts per reason;
- what the chain would do ("answered by A", "answered by B" or
  `not_enough_evidence`).

It never prints the prompt, an answer or a key. It runs only with
`APTY_LIVE_MODELS=1`, and needs `npm run build` first: the prompt and the
quality check are agent-core's compiled code, not copies.

Keys come from the environment only and are never written to disk:

| Variable | Meaning |
| --- | --- |
| `MODEL_A_PROVIDER` | `openai` (default) or `azure` |
| `MODEL_A_HOST` | The API base; required for Azure (`https://<resource>.openai.azure.com/openai/v1`) |
| `MODEL_A_KEY` | Model A's key (else `OPENAI_API_KEY`) |
| `MODEL_A_MODEL` | Model A's model, or the Azure deployment's name |
| `MODEL_B_KEY` | Model B's key (else `ANTHROPIC_API_KEY`) |
| `MODEL_B_MODEL` | The Agent's configured Anthropic model |

```bash
APTY_LIVE_MODELS=1 MODEL_A_MODEL=<model> MODEL_B_MODEL=<model> node tooling/scripts/live-model-ab.mjs
```

Unit test: `tooling/scripts/live-model-ab.test.mjs`, against fake
providers:
- each slot's request and headers;
- a refused model and a missing key, named as the chain names them;
- no key, prompt or answer in the report;
- that the agent-core functions it uses exist.

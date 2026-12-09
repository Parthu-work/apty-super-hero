#!/usr/bin/env node
/**
 * SE flow WP13 real-tenant smoke test (AUDIT-CORRECTIONS A3–A5): does a
 * real content host serve a tenant's files the way the Agent reads them?
 *
 * GET only, no cookies or credentials, catalogue paths only. It records
 * status and shape (type and size) only: no file contents, user IDs or item
 * names are printed or stored. The tenant and host come from arguments,
 * never from the repository.
 *
 *   node tooling/scripts/smoke-real-tenant.mjs --version 5.x \
 *     --host https://client.example --tenant <id> --app <id> --env <id>
 *
 *   node tooling/scripts/smoke-real-tenant.mjs --version 4.x \
 *     --host https://cdn.example --tenant <key> --app <number> --env <number>
 *
 * With `--every-kind`, it also reads each content kind's file once (the
 * Agent's catalogue, `replay/catalogue.ts`), with the player's stamp, and
 * reports its status and shape; a script or style sheet only its length.
 *
 * 4.x (A4, A5) is built and tested against a fake host only, until the
 * owner gives a 4.x tenant: it reports whether the six files the SSO
 * Lambda lets through are public, whether a flow file needs the login
 * cookie, what `&token=` changes, and whether the player's custom header
 * changes the answer. It never sends a cookie or a page origin.
 */
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_ITEM = "00000000-0000-7000-8000-000000000000";
const REQUEST = {
  method: "GET",
  credentials: "omit",
  redirect: "error",
  cache: "no-store",
};
const TIMEOUT_MS = 15_000;
const TENANT_KEY_4X = /^[A-Za-z0-9_-]{1,64}$/;
const NUMBER_4X = /^\d{1,9}$/;
/** The 4.x player's one custom header (apty-assist:player3.0/src/background-scripts/send-request.ts:9-20@bbb4cbc). */
const PLAYER_HEADER_4X = { AptyCustomHeaderKey: "AptyCustomHeaderValue" };

const isRec = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** The player's not-found test (`ApiErrorSchema`, A3): `{message: string, status}` with a numeric status. */
function errorStatusOf(json) {
  if (!isRec(json) || typeof json.message !== "string") return undefined;
  const status = Number(json.status);
  return Number.isFinite(status) ? status : undefined;
}

/** How the Agent names a response (A3): `auth_required` is never folded into `not_published`. */
export function classify(httpStatus, json) {
  if (httpStatus === 401 || httpStatus === 403) return "auth_required";
  if (httpStatus !== 200) return "http_error";
  if (json === undefined) return "unparsable";
  const status = errorStatusOf(json);
  if (status === 401 || status === 403) return "auth_required";
  if (status === 404) return "not_published";
  return "ok";
}

/** Type and size only, never values or keys. */
export function shapeOf(json) {
  if (Array.isArray(json)) return { type: "array", length: json.length };
  if (isRec(json)) return { type: "object", keys: Object.keys(json).length };
  return { type: json === null ? "null" : typeof json };
}

/** `fileTimestamp5x`: the deepest number on the path, else the nearest `latest`, else now. */
export function timestamp5x(config, path, now) {
  const root = isRec(config) && isRec(config.payload) ? config.payload : config;
  if (!isRec(root)) return now;
  let current = root;
  let latest = typeof root.latest === "number" ? root.latest : undefined;
  for (const key of path) {
    if (!isRec(current)) return latest ?? now;
    if ("latest" in current) {
      latest = typeof current.latest === "number" ? current.latest : undefined;
    }
    if (!(key in current)) return latest ?? now;
    current = current[key];
  }
  return typeof current === "number" ? current : (latest ?? now);
}

/** The catalogue paths the smoke test may ask for (5.x `cdn-path.builder.ts`). */
export function paths5x({ tenant, app, env }) {
  const t = `/tenant-${tenant}`;
  const a = `${t}/app-${app}`;
  const e = `${a}/env-${env}`;
  return {
    contentConfig: { path: `${t}/content-config.json`, stamp: null },
    appUrls: { path: `${t}/app-urls.json`, stamp: ["app-urls.json"] },
    appData: {
      path: `${a}/app-data.json`,
      stamp: [`app-${app}`, "app-data.json"],
    },
    item: {
      path: `${e}/workflow.json`,
      stamp: [`app-${app}`, `env-${env}`, "workflow.json"],
    },
    missing: {
      path: `${e}/workflow-${NIL_ITEM}.json`,
      stamp: [`app-${app}`, `env-${env}`, `workflow-${NIL_ITEM}.json`],
    },
  };
}

/**
 * Every content kind the Agent reads at the application and environment
 * scopes, by version: the JSON files of `replay/catalogue.ts` (FILES_5X,
 * FILES_4X) without a per-item or per-user name, and on 4.x the three text
 * bodies. The unit test keeps these equal to the catalogue.
 */
export const KINDS_5X = {
  application: ["application-locales.json"],
  environment: [
    "tooltip.json",
    "workflow.json",
    "launcher.json",
    "announcement.json",
    "validation.json",
    "checklist.json",
    "knowledge-content.json",
    "segment.json",
    "rule.json",
    "tag.json",
    "application-script.json",
    "validation-disable-element.json",
    "theme.json",
    "baseline-journey.json",
    "popup.json",
    "labels.json",
    "most-used-content.json",
  ],
};

export const KINDS_4X = {
  application: [
    "segments.json",
    "rules.json",
    "langs.json",
    "tags.json",
    "keywords.json",
    "styles.json",
    "themes.json",
  ],
  environment: [
    "tooltip.json",
    "flow.json",
    "launcher.json",
    "validation.json",
    "announcement.json",
    "form.json",
    "onboarding.json",
    "knowledge-content.json",
    "smart-canvas-templates.json",
    "activities.json",
    "segment-js.js",
    "custom-js.js",
    "custom-css.css",
    "most-used-content.json",
  ],
};

const isText = (file) => /\.(?:js|css)$/.test(file);

const stamp5x = (query) => (query === undefined ? "" : `?timestamp=${query}`);

async function get(fetchImpl, host, path, query, headers, text = false) {
  const suffix = typeof query === "object" ? query.suffix : stamp5x(query);
  const url = `${host}${path}${suffix}`;
  try {
    const response = await fetchImpl(url, {
      ...REQUEST,
      ...(headers ? { headers } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.text();
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      json = undefined;
    }
    // A script or style sheet is never parsed for its content: a 200 that
    // is not the JSON not-found page is the file, kept as its length.
    const named =
      text && response.status === 200 && errorStatusOf(json) === undefined
        ? "ok"
        : classify(response.status, json);
    return {
      httpStatus: response.status,
      named,
      json: text ? { textLength: body.length } : json,
      hash: createHash("sha256").update(body).digest("hex"),
    };
  } catch (error) {
    const timedOut = error?.name === "TimeoutError";
    return { httpStatus: 0, named: timedOut ? "timeout" : "network" };
  }
}

const row = (read, stamped) => ({
  httpStatus: read.httpStatus,
  named: read.named,
  ...(stamped === undefined ? {} : { timestamp: stamped }),
  ...(read.named === "ok"
    ? {
        shape:
          typeof read.json?.textLength === "number"
            ? { type: "text", length: read.json.textLength }
            : shapeOf(read.json),
      }
    : {}),
});

/** Runs the smoke test; the report holds statuses, names and shapes only. */
export async function smoke({
  version,
  host,
  tenant,
  app,
  env,
  everyKind = false,
  fetchImpl = fetch,
  now = Date.now(),
}) {
  if (version === "4.x") {
    return smoke4x({ host, tenant, app, env, everyKind, fetchImpl, now });
  }
  if (version !== "5.x") {
    return { version, run: false, reason: `${version}: not run (4.x or 5.x)` };
  }
  for (const [name, id] of Object.entries({ tenant, app, env })) {
    if (!UUID.test(id ?? "")) throw new Error(`--${name} is not a 5.x ID`);
  }
  const base = originOf(host);
  const p = paths5x({ tenant, app, env });
  const config = await get(fetchImpl, base, p.contentConfig.path, now);
  const configJson = config.named === "ok" ? config.json : undefined;
  const stampOf = (spec) => timestamp5x(configJson, spec.stamp, now);
  const read = async (spec) => {
    const stamped = stampOf(spec);
    return { stamped, result: await get(fetchImpl, base, spec.path, stamped) };
  };
  const appUrls = await read(p.appUrls);
  const appData = await read(p.appData);
  const item = await read(p.item);
  const missing = await read(p.missing);
  const otherTenant = paths5x({ tenant: NIL_ITEM, app, env }).item;
  const denied = await get(fetchImpl, base, otherTenant.path, now);

  const files = {
    "content-config.json": row(config, now),
    "app-urls.json": row(appUrls.result, appUrls.stamped),
    "app-data.json": row(appData.result, appData.stamped),
    "workflow.json": row(item.result, item.stamped),
  };
  const reads = Object.values(files);

  let timestamps = { checked: false };
  if (item.result.named === "ok") {
    const other = await get(fetchImpl, base, p.item.path, now + 1);
    const none = await get(fetchImpl, base, p.item.path, undefined);
    const same = (r) => r.named === "ok" && r.hash === item.result.hash;
    timestamps = {
      checked: true,
      playerStampFromConfig: item.stamped !== now,
      otherValueAccepted: other.named === "ok",
      otherValueSameBody: same(other),
      noTimestampAccepted: none.named === "ok",
      noTimestampSameBody: same(none),
    };
  }

  let contentKinds;
  if (everyKind) {
    contentKinds = {};
    const scopes = [
      ["application", `/tenant-${tenant}/app-${app}`, [`app-${app}`]],
      [
        "environment",
        `/tenant-${tenant}/app-${app}/env-${env}`,
        [`app-${app}`, `env-${env}`],
      ],
    ];
    for (const [scope, dir, keys] of scopes) {
      for (const file of KINDS_5X[scope]) {
        const stamped = timestamp5x(configJson, [...keys, file], now);
        const read =
          file === "workflow.json"
            ? item.result
            : await get(fetchImpl, base, `${dir}/${file}`, stamped);
        contentKinds[file] = row(read, stamped);
      }
    }
  }

  return {
    version,
    run: true,
    files,
    ...(contentKinds ? { contentKinds } : {}),
    noAuthentication: {
      ok: reads.every((r) => r.named === "ok"),
      sentCredentials: false,
      authRequired: reads.filter((r) => r.named === "auth_required").length,
    },
    missingFile: {
      ...row(missing.result),
      readsAsNotPublished: missing.result.named === "not_published",
    },
    otherTenantPath: {
      ...row(denied),
      note: "5.x CloudFront answers 403 and 404 with the same 200 body (A3), so a denied path reads as not_published; auth_required is for a 401/403 status or body",
    },
    timestamps,
  };
}

/** The host as an origin: https, or a loopback host for the tests. */
function originOf(host) {
  const base = String(host ?? "").replace(/\/+$/, "");
  const url = new URL(base);
  const loopback = ["127.0.0.1", "localhost"].includes(url.hostname);
  if (url.protocol !== "https:" && !loopback) {
    throw new Error("--host must be https");
  }
  if (url.pathname !== "/" || url.search || url.username) {
    throw new Error("--host is an origin only");
  }
  return base;
}

/**
 * The files the 4.x SSO Lambda serves without the `apty_client_token`
 * cookie (apty-assist:widget-authentication-lambda/src/lambda/handler.ts:51-68@bbb4cbc);
 * every other file needs it (A4).
 */
export const PUBLIC_4X = [
  "content-config.json",
  "feature-flag.json",
  "properties.json",
  "app-urls.json",
  "app-data.json",
  "tenant-config.json",
];

/** The catalogue paths the 4.x smoke test may ask for (`catalogue.ts` `FILES_4X`). */
export function paths4x({ tenant, app, env }) {
  const t = `/tenant-${tenant}`;
  const a = `${t}/app-${app}`;
  const e = `${a}/env-${env}`;
  return {
    "content-config.json": `${t}/content-config.json`,
    "feature-flag.json": `${t}/feature-flag.json`,
    "properties.json": `${t}/properties.json`,
    "tenant-config.json": `${t}/tenant-config.json`,
    "app-urls.json": `${t}/app-urls.json`,
    "app/content-config.json": `${a}/content-config.json`,
    "app-data.json": `${a}/app-data.json`,
    "flow.json": `${e}/flow.json`,
    missing: `${e}/flow-0.json`,
  };
}

/**
 * `getFileTimeStamp` over the merged content-config: `cc[app][env][file] ||
 * cc.latest || now` (apty-assist:player3.0/src/shared/content-config.helper.ts:5-29;
 * main.bootstrap.ts:172-178@bbb4cbc; agent-core `fileTimestamp4x`).
 */
export function timestamp4x(tenantCc, appCc, { scope, env, file }, now) {
  // The player's getTodayTimeStamp (src/api/backend.ts:373-377@bbb4cbc).
  if (file === "most-used-content.json") {
    return String(new Date(now).setHours(0, 0, 0, 0));
  }
  const t = isRec(tenantCc) ? tenantCc : {};
  const a = isRec(appCc) ? appCc : {};
  const num = (v) => (typeof v === "number" ? v : 0);
  const latest = Math.max(num(a.latest), num(t.latest)) || now;
  const holder =
    scope === "tenant"
      ? t
      : scope === "application"
        ? a
        : isRec(a[`env-${env}`])
          ? a[`env-${env}`]
          : {};
  return String(holder[file] || latest);
}

/** `?timestamp={ts}&token=` on every 4.x content GET (common-helpers.ts:90-95@bbb4cbc). */
const query4x = (stamp, token = true) => ({
  suffix: `?timestamp=${stamp}${token ? "&token=" : ""}`,
});

const flagOn = (flags, name) =>
  isRec(flags) && isRec(flags[name]) && Boolean(flags[name].status);

/** The 4.x smoke test: status, named failure and shape only. */
export async function smoke4x({
  host,
  tenant,
  app,
  env,
  everyKind = false,
  fetchImpl,
  now,
}) {
  if (!TENANT_KEY_4X.test(tenant ?? "")) {
    throw new Error("--tenant is not a 4.x tenant key");
  }
  for (const [name, id] of Object.entries({ app, env })) {
    if (!NUMBER_4X.test(id ?? "")) throw new Error(`--${name} is not a 4.x ID`);
  }
  const base = originOf(host);
  const p = paths4x({ tenant, app, env });
  const at = (name, stamp, token, headers) =>
    get(fetchImpl, base, p[name], query4x(stamp, token), headers);

  const tenantConfig = await at("content-config.json", now);
  const appConfig = await at("app/content-config.json", now);
  const tenantCc = tenantConfig.named === "ok" ? tenantConfig.json : undefined;
  const appCc = appConfig.named === "ok" ? appConfig.json : undefined;
  const reads = {
    "content-config.json": { read: tenantConfig, stamp: String(now) },
    "app/content-config.json": { read: appConfig, stamp: String(now) },
    "app-urls.json": { stamp: new Date(now).toISOString() },
  };
  // feature-flag.json and properties.json are stamped before the application is known (main.bootstrap.ts:152-156).
  for (const file of ["feature-flag.json", "properties.json"]) {
    reads[file] = {
      stamp: timestamp4x(tenantCc, {}, { scope: "tenant", file }, now),
    };
  }
  reads["tenant-config.json"] = {
    stamp: timestamp4x(
      tenantCc,
      appCc,
      { scope: "tenant", file: "tenant-config.json" },
      now,
    ),
  };
  reads["app-data.json"] = {
    stamp: timestamp4x(
      tenantCc,
      appCc,
      { scope: "application", file: "app-data.json" },
      now,
    ),
  };
  reads["flow.json"] = {
    stamp: timestamp4x(
      tenantCc,
      appCc,
      { scope: "environment", env, file: "flow.json" },
      now,
    ),
  };
  for (const [name, entry] of Object.entries(reads)) {
    entry.read ??= await at(name, entry.stamp);
  }
  const missing = await at("missing", now);

  const files = Object.fromEntries(
    Object.entries(reads).map(([name, { read, stamp }]) => [
      name,
      row(read, stamp),
    ]),
  );
  const publicRows = Object.entries(files)
    .filter(([name]) => PUBLIC_4X.includes(name.replace(/^app\//, "")))
    .map(([, r]) => r);
  const flags = reads["feature-flag.json"].read;
  const tenantFile = reads["tenant-config.json"].read;
  const ssoGated =
    flags.named === "ok" &&
    tenantFile.named === "ok" &&
    flagOn(flags.json, "widgetSSO") &&
    isRec(tenantFile.json?.widgetSSOConfig) &&
    tenantFile.json.widgetSSOConfig.enabled === true;

  const flow = reads["flow.json"];
  const probe = flow.read.named === "ok" ? "flow.json" : "app-data.json";
  const probed = reads[probe];
  const same = (r) =>
    r.named === probed.read.named && r.hash === probed.read.hash;
  const noToken = await at(probe, probed.stamp, false);
  const playerShaped = await at(probe, probed.stamp, true, PLAYER_HEADER_4X);

  let contentKinds;
  if (everyKind) {
    contentKinds = {};
    const t = `/tenant-${tenant}`;
    const scopes = [
      ["application", `${t}/app-${app}`],
      ["environment", `${t}/app-${app}/env-${env}`],
    ];
    for (const [scope, dir] of scopes) {
      for (const file of KINDS_4X[scope]) {
        const stamp = timestamp4x(tenantCc, appCc, { scope, env, file }, now);
        const read =
          file === "flow.json"
            ? flow.read
            : await get(
                fetchImpl,
                base,
                `${dir}/${file}`,
                query4x(stamp),
                undefined,
                isText(file),
              );
        contentKinds[file] = row(read, stamp);
      }
    }
  }

  return {
    version: "4.x",
    run: true,
    files,
    ...(contentKinds ? { contentKinds } : {}),
    noAuthentication: {
      publicFilesOk: publicRows.every((r) => r.named === "ok"),
      sentCredentials: false,
      authRequired: publicRows.filter((r) => r.named === "auth_required")
        .length,
    },
    sso: {
      gated: ssoGated,
      flowNeedsLogin: flow.read.named === "auth_required",
      note: "A4: only the six public files are served without the apty_client_token cookie; the Agent never sends it",
    },
    missingFile: {
      ...row(missing),
      readsAsNotPublished: missing.named === "not_published",
    },
    token: {
      file: probe,
      withoutTokenSameAnswer: same(noToken),
      withoutTokenNamed: noToken.named,
    },
    playerHeader: {
      file: probe,
      header: Object.keys(PLAYER_HEADER_4X)[0],
      sameAnswer: same(playerShaped),
      playerShapedNamed: playerShaped.named,
      note: "A5: the Agent omits the player's custom header and never sends x-referer; a different answer goes to decision D-4XHEADERS",
    },
  };
}

/** `--name value` pairs; a `--flag` with no value is true. */
export function argsOf(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i]?.replace(/^--/, "");
    if (!key) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = argsOf(process.argv.slice(2));
  smoke({
    version: args.version ?? "5.x",
    host: args.host,
    tenant: args.tenant,
    app: args.app,
    env: args.env,
    everyKind: args["every-kind"] === true,
  })
    .then((report) => {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    })
    .catch((error) => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    });
}

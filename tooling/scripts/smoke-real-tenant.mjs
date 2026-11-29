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
 * 4.x is not covered yet: its SSO-gated files (A4) and request shape (A5)
 * need a 4.x tenant to check against.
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

async function get(fetchImpl, host, path, query) {
  const url = `${host}${path}${query === undefined ? "" : `?timestamp=${query}`}`;
  try {
    const response = await fetchImpl(url, {
      ...REQUEST,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return {
      httpStatus: response.status,
      named: classify(response.status, json),
      json,
      hash: createHash("sha256").update(text).digest("hex"),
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
  ...(read.named === "ok" ? { shape: shapeOf(read.json) } : {}),
});

/** Runs the smoke test; the report holds statuses, names and shapes only. */
export async function smoke({
  version,
  host,
  tenant,
  app,
  env,
  fetchImpl = fetch,
  now = Date.now(),
}) {
  if (version !== "5.x") {
    return { version, run: false, reason: `${version}: not run (5.x only)` };
  }
  for (const [name, id] of Object.entries({ tenant, app, env })) {
    if (!UUID.test(id ?? "")) throw new Error(`--${name} is not a 5.x ID`);
  }
  const base = String(host ?? "").replace(/\/+$/, "");
  const url = new URL(base);
  const loopback = ["127.0.0.1", "localhost"].includes(url.hostname);
  if (url.protocol !== "https:" && !loopback) {
    throw new Error("--host must be https");
  }
  if (url.pathname !== "/" || url.search || url.username) {
    throw new Error("--host is an origin only");
  }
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

  return {
    version,
    run: true,
    files,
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

function argsOf(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, "");
    if (key) out[key] = argv[i + 1];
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
  })
    .then((report) => {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    })
    .catch((error) => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    });
}

import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import {
  classify,
  shapeOf,
  smoke,
  timestamp4x,
  timestamp5x,
} from "./smoke-real-tenant.mjs";

const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const SECRET_NAME = "Create a lead";
const SECRET_USER = "user-42@example.com";
const NOT_FOUND = JSON.stringify({ message: "No data found", status: 404 });

const t = `/tenant-${TENANT}`;
const a = `${t}/app-${APP}`;
const e = `${a}/env-${ENV}`;
const routes = {
  [`${t}/content-config.json`]: JSON.stringify({
    payload: {
      latest: 5,
      [`app-${APP}`]: {
        "app-data.json": 7,
        [`env-${ENV}`]: { "workflow.json": 1234 },
      },
    },
  }),
  [`${t}/app-urls.json`]: JSON.stringify([{ id: APP, environments: [] }]),
  [`${a}/app-data.json`]: JSON.stringify({ config: { user: SECRET_USER } }),
  [`${e}/workflow.json`]: JSON.stringify([{ name: SECRET_NAME }]),
};

let server;
let host;
let seen = [];
let deny = false;

before(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    seen.push({
      method: req.method,
      path: url.pathname,
      query: url.search,
      cookie: req.headers.cookie,
      auth: req.headers.authorization,
    });
    if (deny) {
      res.writeHead(403);
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(routes[url.pathname] ?? NOT_FOUND);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  host = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const run = () =>
  smoke({
    version: "5.x",
    host,
    tenant: TENANT,
    app: APP,
    env: ENV,
    now: 1000,
  });

describe("smoke-real-tenant (WP13)", () => {
  it("reads the four files with the player's timestamps, GET only, with no credentials", async () => {
    seen = [];
    deny = false;
    const report = await run();
    assert.equal(report.noAuthentication.ok, true);
    assert.deepEqual(
      Object.fromEntries(
        Object.entries(report.files).map(([n, f]) => [
          n,
          [f.named, f.timestamp],
        ]),
      ),
      {
        "content-config.json": ["ok", 1000],
        "app-urls.json": ["ok", 5],
        "app-data.json": ["ok", 7],
        "workflow.json": ["ok", 1234],
      },
    );
    assert.deepEqual(report.files["workflow.json"].shape, {
      type: "array",
      length: 1,
    });
    assert.ok(seen.every((r) => r.method === "GET" && !r.cookie && !r.auth));
    const allowed = [
      ...Object.keys(routes),
      `${e}/workflow-00000000-0000-7000-8000-000000000000.json`,
      `/tenant-00000000-0000-7000-8000-000000000000/app-${APP}/env-${ENV}/workflow.json`,
    ];
    assert.ok(
      seen.every((r) => allowed.includes(r.path)),
      "catalogue paths only",
    );
  });

  it("names a missing file not_published and reports the timestamp behaviour", async () => {
    deny = false;
    const report = await run();
    assert.equal(report.missingFile.readsAsNotPublished, true);
    assert.equal(report.otherTenantPath.named, "not_published");
    assert.deepEqual(report.timestamps, {
      checked: true,
      playerStampFromConfig: true,
      otherValueAccepted: true,
      otherValueSameBody: true,
      noTimestampAccepted: true,
      noTimestampSameBody: true,
    });
  });

  it("reads an access-denied host as auth_required, never not_published", async () => {
    deny = true;
    const report = await run();
    deny = false;
    assert.equal(report.noAuthentication.ok, false);
    assert.equal(report.files["content-config.json"].named, "auth_required");
    assert.equal(report.noAuthentication.authRequired, 4);
    assert.equal(report.missingFile.readsAsNotPublished, false);
  });

  it("never puts file contents, user IDs or item names in the report", async () => {
    const text = JSON.stringify(await run());
    assert.ok(!text.includes(SECRET_NAME));
    assert.ok(!text.includes(SECRET_USER));
    assert.ok(!text.includes('"config"'));
  });

  it("refuses a non-https host, a host with a path, a bad ID, and 5.x IDs for 4.x", async () => {
    const args = { version: "5.x", tenant: TENANT, app: APP, env: ENV };
    await assert.rejects(
      smoke({ ...args, host: "http://cdn.example" }),
      /https/,
    );
    await assert.rejects(smoke({ ...args, host: `${host}/x` }), /origin/);
    await assert.rejects(smoke({ ...args, host, tenant: "t1" }), /tenant/);
    await assert.rejects(
      smoke({ ...args, version: "4.x", host }),
      /--app is not a 4\.x ID/,
    );
  });
});

describe("classify, shapeOf, timestamp5x", () => {
  it("follows the player's not-found test and names auth separately (A3)", () => {
    assert.equal(classify(401, undefined), "auth_required");
    assert.equal(
      classify(200, { message: "x", status: "403" }),
      "auth_required",
    );
    assert.equal(
      classify(200, { message: "x", status: "404" }),
      "not_published",
    );
    assert.equal(classify(200, { status: 404 }), "ok");
    assert.equal(classify(502, undefined), "http_error");
    assert.equal(classify(200, undefined), "unparsable");
  });

  it("keeps type and size only", () => {
    assert.deepEqual(shapeOf({ a: 1, b: 2 }), { type: "object", keys: 2 });
    assert.deepEqual(shapeOf("x"), { type: "string" });
  });

  it("falls back to the nearest latest, then now", () => {
    assert.equal(timestamp5x({ latest: 9, a: {} }, ["a", "f"], 1), 9);
    assert.equal(timestamp5x({ a: { latest: 3 } }, ["a", "f"], 1), 3);
    assert.equal(timestamp5x(undefined, ["f"], 1), 1);
  });
});

describe("smoke-real-tenant 4.x (WP13 D-1: A4, A5; not yet run on a real tenant)", () => {
  const KEY = "zq8Tenant";
  const t4 = `/tenant-${KEY}`;
  const a4 = `${t4}/app-12`;
  const e4 = `${a4}/env-3`;
  const files4 = {
    [`${t4}/content-config.json`]: JSON.stringify({
      latest: 40,
      "feature-flag.json": 41,
    }),
    [`${t4}/feature-flag.json`]: JSON.stringify({
      widgetSSO: { status: true },
    }),
    [`${t4}/properties.json`]: JSON.stringify({ name: SECRET_NAME }),
    [`${t4}/tenant-config.json`]: JSON.stringify({
      widgetSSOConfig: { enabled: true },
    }),
    [`${t4}/app-urls.json`]: JSON.stringify([{ id: 12 }]),
    [`${a4}/content-config.json`]: JSON.stringify({
      latest: 50,
      "app-data.json": 51,
      "env-3": { "flow.json": 52 },
    }),
    [`${a4}/app-data.json`]: JSON.stringify({ user: SECRET_USER }),
    [`${e4}/flow.json`]: JSON.stringify([{ name: SECRET_NAME }]),
  };
  let server4;
  let host4;
  let seen4 = [];
  let lambda = false;
  let needsHeader = false;

  before(async () => {
    server4 = createServer((req, res) => {
      const url = new URL(req.url, "http://x");
      seen4.push({
        method: req.method,
        path: url.pathname,
        query: url.search,
        cookie: req.headers.cookie,
        referer: req.headers["x-referer"] ?? req.headers.referer,
        custom: req.headers.aptycustomheaderkey,
      });
      const name = url.pathname.split("/").pop();
      const isPublic = [
        "content-config.json",
        "feature-flag.json",
        "properties.json",
        "app-urls.json",
        "app-data.json",
        "tenant-config.json",
      ].includes(name);
      if (
        (lambda && !isPublic) ||
        (needsHeader && !req.headers.aptycustomheaderkey)
      ) {
        res.writeHead(403);
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(files4[url.pathname] ?? NOT_FOUND);
    });
    server4.listen(0, "127.0.0.1");
    await once(server4, "listening");
    host4 = `http://127.0.0.1:${server4.address().port}`;
  });

  after(() => server4.close());

  const run4 = () =>
    smoke({
      version: "4.x",
      host: host4,
      tenant: KEY,
      app: "12",
      env: "3",
      now: 1000,
    });

  it("reads the six public files and flow.json with the player's ?timestamp=…&token=, GET only, no cookie or referer", async () => {
    seen4 = [];
    lambda = false;
    needsHeader = false;
    const report = await run4();
    assert.equal(report.noAuthentication.publicFilesOk, true);
    assert.deepEqual(
      Object.fromEntries(
        Object.entries(report.files).map(([n, f]) => [
          n,
          [f.named, f.timestamp],
        ]),
      ),
      {
        "content-config.json": ["ok", "1000"],
        "app/content-config.json": ["ok", "1000"],
        "app-urls.json": ["ok", new Date(1000).toISOString()],
        "feature-flag.json": ["ok", "41"],
        "properties.json": ["ok", "40"],
        "tenant-config.json": ["ok", "50"],
        "app-data.json": ["ok", "51"],
        "flow.json": ["ok", "52"],
      },
    );
    assert.deepEqual(report.sso, {
      gated: true,
      flowNeedsLogin: false,
      note: report.sso.note,
    });
    assert.equal(report.missingFile.readsAsNotPublished, true);
    assert.ok(
      seen4.every((r) => r.method === "GET" && !r.cookie && !r.referer),
    );
    const allowed = [...Object.keys(files4), `${e4}/flow-0.json`];
    assert.ok(
      seen4.every((r) => allowed.includes(r.path)),
      "catalogue paths only",
    );
    const withoutToken = seen4.filter((r) => !/&token=$/.test(r.query));
    assert.ok(seen4.every((r) => /^\?timestamp=[^&]+/.test(r.query)));
    assert.deepEqual(
      withoutToken.map((r) => [r.path, r.query]),
      [[`${e4}/flow.json`, "?timestamp=52"]],
      "only the token probe leaves out token=",
    );
    assert.equal(seen4.filter((r) => r.custom).length, 1);
  });

  it("A4: with the SSO Lambda in front, the public files read and flow.json is auth_required", async () => {
    lambda = true;
    const report = await run4();
    lambda = false;
    assert.equal(report.noAuthentication.publicFilesOk, true);
    assert.equal(report.files["flow.json"].named, "auth_required");
    assert.equal(report.sso.flowNeedsLogin, true);
    assert.equal(report.token.file, "app-data.json");
  });

  it("A5: compares an Agent GET with a player-shaped one, and a GET without token=", async () => {
    let report = await run4();
    assert.deepEqual(
      [report.token.withoutTokenSameAnswer, report.playerHeader.sameAnswer],
      [true, true],
    );
    assert.equal(report.playerHeader.header, "AptyCustomHeaderKey");
    needsHeader = true;
    report = await run4();
    needsHeader = false;
    assert.equal(report.playerHeader.sameAnswer, false);
    assert.equal(report.files["content-config.json"].named, "auth_required");
  });

  it("never puts file contents, user IDs or item names in the report, and takes only 4.x IDs", async () => {
    const text = JSON.stringify(await run4());
    assert.ok(!text.includes(SECRET_NAME) && !text.includes(SECRET_USER));
    const args = {
      version: "4.x",
      host: host4,
      tenant: KEY,
      app: "12",
      env: "3",
    };
    await assert.rejects(smoke({ ...args, tenant: "a/b" }), /tenant key/);
    await assert.rejects(smoke({ ...args, env: "x" }), /--env/);
  });
});

describe("timestamp4x", () => {
  it("takes the file's own stamp at its scope, else the larger latest, else now", () => {
    assert.equal(
      timestamp4x(
        { latest: 5 },
        { latest: 9 },
        { scope: "tenant", file: "f" },
        1,
      ),
      "9",
    );
    assert.equal(
      timestamp4x({ f: 3 }, {}, { scope: "tenant", file: "f" }, 1),
      "3",
    );
    assert.equal(
      timestamp4x(
        {},
        { "env-2": { f: 7 } },
        { scope: "environment", env: "2", file: "f" },
        1,
      ),
      "7",
    );
    assert.equal(
      timestamp4x(undefined, undefined, { scope: "application", file: "f" }, 1),
      "1",
    );
  });
});

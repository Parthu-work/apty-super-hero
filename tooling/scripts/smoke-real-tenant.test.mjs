import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { classify, shapeOf, smoke, timestamp5x } from "./smoke-real-tenant.mjs";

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

  it("refuses a non-https host, a host with a path, a bad ID, and does not run 4.x", async () => {
    const args = { version: "5.x", tenant: TENANT, app: APP, env: ENV };
    await assert.rejects(
      smoke({ ...args, host: "http://cdn.example" }),
      /https/,
    );
    await assert.rejects(smoke({ ...args, host: `${host}/x` }), /origin/);
    await assert.rejects(smoke({ ...args, host, tenant: "t1" }), /tenant/);
    assert.equal((await smoke({ ...args, version: "4.x", host })).run, false);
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

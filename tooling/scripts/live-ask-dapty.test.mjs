import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  askDaptyRequest,
  builtInPolicy,
  liveAskDapty,
  OPT_IN,
  SYNTHETIC_QUESTION,
} from "./live-ask-dapty.mjs";

const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const SECRET_ANSWER = "SECRET-ANSWER-zq81";

let server;
let backend;
let seen = [];
/** How the fake backend answers the stream route. */
let streamMode = "sse";

before(async () => {
  server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, "http://x");
    seen.push({
      method: req.method,
      path: url.pathname,
      query: url.search,
      body: JSON.parse(body || "null"),
      cookie: req.headers.cookie,
      referer: req.headers.referer,
      type: req.headers["content-type"],
    });
    if (url.pathname.endsWith("/stream")) {
      if (streamMode === "404") {
        res.writeHead(404);
        res.end();
        return;
      }
      if (streamMode === "html") {
        res.writeHead(200, { "content-type": "text/html" });
        res.end("<html>proxy</html>");
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ type: "token", text: "Sec" })}\n\n`);
      res.end(
        `data: ${JSON.stringify({ type: "done", reply: SECRET_ANSWER, suggestions: [] })}\n\n`,
      );
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ reply: SECRET_ANSWER }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  backend = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const policy = () => ({
  aiBackendURL: backend,
  kbTenantId: TENANT,
  kbApplicationIds: { "5.x": APP },
  envId: "env-1",
  applicationType: "GENERIC",
});

describe("live-ask-dapty (Phase 4 step 6)", () => {
  it("sends the Agent's request to the stream route and prints status and timing only", async () => {
    seen = [];
    streamMode = "sse";
    const report = await liveAskDapty({ policy: policy(), version: "5.x" });
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, "POST");
    assert.equal(
      seen[0].path,
      `/ai-service/api/v1/ai/${TENANT}/widget/chat/stream`,
    );
    assert.equal(seen[0].query, `?applicationId=${APP}`);
    assert.deepEqual(seen[0].body, {
      message: SYNTHETIC_QUESTION,
      context: [],
      envId: "env-1",
      applicationType: "GENERIC",
    });
    assert.equal(seen[0].cookie, undefined);
    assert.equal(seen[0].referer, undefined);
    assert.equal(report.stream.status, 200);
    assert.equal(report.stream.eventStream, true);
    assert.equal(report.stream.answered, true);
    assert.ok(report.stream.bytes > 0);
    for (const key of ["headersMs", "firstByteMs", "endMs"]) {
      assert.equal(typeof report.stream[key], "number", key);
    }
    assert.equal(report.oneShot, undefined);
    const text = JSON.stringify(report);
    assert.ok(!text.includes(SECRET_ANSWER), "no answer in the report");
    assert.ok(!text.includes(SYNTHETIC_QUESTION), "no question in the report");
  });

  it("times the one-shot route when the stream gives a 4xx, as the client falls back", async () => {
    seen = [];
    streamMode = "404";
    try {
      const report = await liveAskDapty({
        policy: policy(),
        version: "5.x",
        question: "Synthetic: where is the publish button?",
      });
      assert.equal(report.fallback, "stream HTTP 404");
      assert.deepEqual(
        seen.map((r) => r.path.split("/").pop()),
        ["stream", "chat"],
      );
      assert.equal(report.oneShot.status, 200);
      assert.equal(report.oneShot.answered, true);
      assert.ok(!JSON.stringify(report).includes(SECRET_ANSWER));
    } finally {
      streamMode = "sse";
    }
  });

  it("never calls the one-shot route once the stream was accepted, as the client does (owner A4)", async () => {
    seen = [];
    streamMode = "html";
    try {
      const report = await liveAskDapty({
        policy: policy(),
        version: "5.x",
        question: "Synthetic: where is the publish button?",
      });
      assert.equal(report.fallback, undefined);
      assert.equal(report.oneShot, undefined);
      assert.deepEqual(
        seen.map((r) => r.path.split("/").pop()),
        ["stream"],
      );
    } finally {
      streamMode = "sse";
    }
  });

  it("refuses a non-https backend, a path on it and a missing application ID", () => {
    const p = policy();
    assert.throws(
      () =>
        askDaptyRequest(
          { ...p, aiBackendURL: "http://ai.example" },
          "5.x",
          "q",
        ),
      /https/,
    );
    assert.throws(
      () => askDaptyRequest({ ...p, aiBackendURL: `${backend}/x` }, "5.x", "q"),
      /origin/,
    );
    assert.throws(() => askDaptyRequest(p, "4.x", "q"), /4\.x application/);
  });

  it("reads the built-in KB from agent-core and mirrors the client's request", () => {
    const built = builtInPolicy();
    assert.match(built.aiBackendURL, /^https:\/\//);
    assert.match(built.kbTenantId, /^[0-9a-f-]{36}$/);
    assert.match(built.kbApplicationIds["4.x"], /^[0-9a-f-]{36}$/);
    assert.match(built.kbApplicationIds["5.x"], /^[0-9a-f-]{36}$/);
    const client = readFileSync(
      new URL(
        "../../packages/browser-runtime/src/apty/ask-dapty/client.ts",
        import.meta.url,
      ),
      "utf8",
    );
    // The client's own source text, whose template placeholders are literal here.
    const $ = (expression) => `$\{${expression}}`;
    for (const part of [
      `/ai-service/api/v1/ai/${$("encodeURIComponent(policy.kbTenantId)")}/widget/chat`,
      `streamUrl: \`${$("base")}/stream${$("query")}\``,
      `?applicationId=${$("encodeURIComponent(applicationId)")}`,
      "context: [],",
      "envId: policy.envId,",
      "applicationType: policy.applicationType,",
      'credentials: "omit",',
      'referrerPolicy: "no-referrer",',
      "openMs: 5_000,",
      "idleMs: 20_000,",
    ]) {
      assert.ok(client.includes(part), `client.ts no longer has ${part}`);
    }
  });

  it(`does nothing without ${OPT_IN}=1`, () => {
    const script = fileURLToPath(
      new URL("./live-ask-dapty.mjs", import.meta.url),
    );
    const env = { ...process.env };
    delete env[OPT_IN];
    let status = 0;
    let stderr = "";
    try {
      execFileSync("node", [script, "--built-in"], {
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      status = error.status;
      stderr = String(error.stderr);
    }
    assert.equal(status, 2);
    assert.match(stderr, /never in CI/);
  });
});

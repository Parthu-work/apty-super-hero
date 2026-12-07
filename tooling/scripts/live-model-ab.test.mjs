import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  liveModelAB,
  OPT_IN,
  requestFor,
  SYNTHETIC_CASE,
  SYNTHETIC_QUESTION,
  slotsFrom,
} from "./live-model-ab.mjs";

const KEY_A = "sk-test-a-zq81";
const KEY_B = "sk-ant-test-b-zq81";
const CITED = "The workflow is listed (check://LI5-W5-21).";
const UNCITED = "Open the admin settings menu.";

let server;
let host;
let seen = [];
/** What each fake provider answers: `ok` with `text`, or an HTTP error. */
let answers = {};

before(async () => {
  server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const path = new URL(req.url, "http://x").pathname;
    seen.push({ path, headers: req.headers, body: JSON.parse(body) });
    const which = path.endsWith("/messages") ? "B" : "A";
    const answer = answers[which];
    if (answer.status) {
      res.writeHead(answer.status, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: answer.message } }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify(
        which === "B"
          ? {
              content: [{ type: "text", text: answer.text }],
              usage: { input_tokens: 11, output_tokens: 7 },
            }
          : {
              choices: [{ message: { content: answer.text } }],
              usage: { prompt_tokens: 12, completion_tokens: 8 },
            },
      ),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  host = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

/** A stand-in for agent-core: an answer passes when every sentence cites a check. */
const core = {
  askAiPrompt: ({ question, caseRun }) => ({
    system: "SYSTEM",
    user: `${question} ${caseRun.rows.length}`,
  }),
  qualityCheck: ({ answer }) => {
    const claims = answer.split(/(?<=\.)\s+/).filter(Boolean);
    const unsupported = claims
      .filter((c) => !c.includes("check://"))
      .map((claim) => ({ claim, why: "uncited" }));
    return { passed: unsupported.length === 0, unsupported };
  },
  fallbackReasonOf: ({ statusCode, message, name }) =>
    statusCode === 401
      ? "auth"
      : statusCode === 404 && /model/.test(message ?? "")
        ? "model_unavailable"
        : name === "TimeoutError"
          ? "timeout"
          : "server",
  CODE_ALLOWLIST: [],
};

const env = (extra = {}) => ({
  MODEL_A_HOST: `${host}/v1`,
  MODEL_A_KEY: KEY_A,
  MODEL_A_MODEL: "model-a-test",
  MODEL_B_HOST: `${host}/v1`,
  MODEL_B_KEY: KEY_B,
  MODEL_B_MODEL: "model-b-test",
  ...extra,
});

describe("live-model-ab (Phase 4 step 6)", () => {
  it("asks both slots with the Agent's prompt and reports counts and timing, never a key, the prompt or an answer", async () => {
    seen = [];
    answers = { A: { text: CITED }, B: { text: `${CITED} ${UNCITED}` } };
    const report = await liveModelAB({ env: env(), core });
    const [a, b] = seen;
    assert.equal(a.path, "/v1/chat/completions");
    assert.equal(a.headers.authorization, `Bearer ${KEY_A}`);
    assert.deepEqual(
      a.body.messages.map((m) => m.role),
      ["system", "user"],
    );
    assert.equal(a.body.model, "model-a-test");
    assert.equal(b.path, "/v1/messages");
    assert.equal(b.headers["x-api-key"], KEY_B);
    assert.equal(b.headers["anthropic-version"], "2023-06-01");
    assert.equal(b.body.system, "SYSTEM");
    assert.equal(b.body.messages[0].content, `${SYNTHETIC_QUESTION} 2`);
    assert.equal(a.headers.cookie, undefined);

    assert.deepEqual(report.slots[0].quality, {
      passed: true,
      unsupported: {},
    });
    assert.deepEqual(report.slots[0].tokens, { input: 12, output: 8 });
    assert.deepEqual(report.slots[1].quality, {
      passed: false,
      unsupported: { uncited: 1 },
    });
    assert.equal(report.slots[1].reason, "quality_failed");
    assert.equal(report.chain, "answered by A");
    for (const slot of report.slots) assert.equal(typeof slot.ms, "number");
    const text = JSON.stringify(report);
    for (const secret of [
      KEY_A,
      KEY_B,
      CITED,
      UNCITED,
      "SYSTEM",
      SYNTHETIC_QUESTION,
    ]) {
      assert.ok(!text.includes(secret), `${secret} in the report`);
    }
  });

  it("names why a slot gives way: a refused model, then no key, as the chain does", async () => {
    seen = [];
    answers = {
      A: { status: 404, message: "The model does not exist" },
      B: { text: CITED },
    };
    const refused = await liveModelAB({ env: env(), core });
    assert.equal(refused.slots[0].status, 404);
    assert.equal(refused.slots[0].reason, "model_unavailable");
    assert.equal(refused.chain, "answered by B");

    seen = [];
    const noKey = await liveModelAB({
      env: env({ MODEL_A_KEY: undefined, MODEL_B_KEY: undefined }),
      core,
    });
    assert.deepEqual(
      noKey.slots.map((s) => [s.slot, s.called, s.reason]),
      [
        ["A", false, "no_key"],
        ["B", false, "no_key"],
      ],
    );
    assert.equal(noKey.chain, "not_enough_evidence");
    assert.equal(seen.length, 0, "no call without a key");
  });

  it("reads the slots from the environment: OpenAI by default, Azure with its host, https only", () => {
    const [a, b] = slotsFrom({ OPENAI_API_KEY: "k", ANTHROPIC_API_KEY: "j" });
    assert.equal(a.host, "https://api.openai.com/v1");
    assert.equal(a.key, "k");
    assert.equal(b.host, "https://api.anthropic.com/v1");
    assert.throws(
      () => slotsFrom({ MODEL_A_PROVIDER: "azure" }),
      /MODEL_A_HOST/,
    );
    assert.throws(
      () => slotsFrom({ MODEL_A_HOST: "http://models.example/v1" }),
      /https/,
    );
    const azure = slotsFrom({
      MODEL_A_PROVIDER: "azure",
      MODEL_A_HOST: "https://res.openai.azure.com/openai/v1/",
    })[0];
    assert.equal(
      requestFor(
        { ...azure, key: "k", model: "dep" },
        { system: "s", user: "u" },
      ).url,
      "https://res.openai.azure.com/openai/v1/chat/completions",
    );
  });

  it("uses agent-core's own prompt, quality check and fallback reasons, and a case of real rows", () => {
    const answer = readFileSync(
      new URL("../../packages/agent-core/src/answer/index.ts", import.meta.url),
      "utf8",
    );
    for (const name of [
      "askAiPrompt",
      "qualityCheck",
      "fallbackReasonOf",
      "CODE_ALLOWLIST",
    ]) {
      assert.match(answer, new RegExp(`\\b${name}\\b`), name);
    }
    const rows = readFileSync(
      new URL(
        "../../packages/agent-core/src/case-run/rows.ts",
        import.meta.url,
      ),
      "utf8",
    );
    for (const row of SYNTHETIC_CASE.rows) {
      assert.match(rows, new RegExp(`"${row.source}"`), row.source);
      assert.equal(row.version, "5.x");
    }
  });

  it(`does nothing without ${OPT_IN}=1`, () => {
    const script = fileURLToPath(
      new URL("./live-model-ab.mjs", import.meta.url),
    );
    const childEnv = { ...process.env };
    delete childEnv[OPT_IN];
    let status = 0;
    let stderr = "";
    try {
      execFileSync("node", [script], {
        env: childEnv,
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

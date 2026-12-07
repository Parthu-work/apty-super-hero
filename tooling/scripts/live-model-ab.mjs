#!/usr/bin/env node
/**
 * Phase 4 step 6: the owner's live check of Ask AI anyway's two slots
 * (SE flow WP12). Never in CI: it runs only with APTY_LIVE_MODELS=1 set.
 * It builds the Agent's own prompt for one synthetic case with no issue
 * (agent-core `askAiPrompt`), sends it to Model A (the organization's
 * OpenAI or Azure model, OpenAI-compatible chat API) and to Model B (the
 * Agent's Anthropic model, Messages API), and grades each answer with
 * agent-core's `qualityCheck`, naming a failed call with
 * `fallbackReasonOf`, as the chain does. It prints status, timing, token
 * counts, the reason a slot would give way and the quality result as
 * counts; never the prompt, the answer or a key.
 *
 * Keys come from the environment only and are never written to disk:
 *
 *   MODEL_A_PROVIDER  openai (default) or azure
 *   MODEL_A_HOST      the provider's API base; required for azure
 *                     (https://<resource>.openai.azure.com/openai/v1)
 *   MODEL_A_KEY       or OPENAI_API_KEY
 *   MODEL_A_MODEL     the model (or the Azure deployment's name)
 *   MODEL_B_KEY       or ANTHROPIC_API_KEY
 *   MODEL_B_MODEL     the Agent's configured Anthropic model
 *
 * agent-core must be built first (`npm run build`): the prompt and the
 * quality check are its compiled code, not copies.
 *
 *   APTY_LIVE_MODELS=1 MODEL_A_MODEL=… MODEL_B_MODEL=… node tooling/scripts/live-model-ab.mjs
 */
import { pathToFileURL } from "node:url";

export const OPT_IN = "APTY_LIVE_MODELS";
const TIMEOUT_MS = 60_000;
const MAX_TOKENS = 1024;
const AGENT_CORE = new URL(
  "../../packages/agent-core/dist/src/index.js",
  import.meta.url,
);

export const SYNTHETIC_QUESTION =
  "The workflow 'Create a lead' does not show in the widget. What else should I check?";

/** One synthetic 5.x case whose checks found nothing: two passing rows (`ChecklistRow`). */
export const SYNTHETIC_CASE = {
  status: "clear",
  headline: "No issue found in Apty's data",
  version: "5.x",
  symptoms: ["S-LIST"],
  issues: [],
  candidates: [],
  notChecked: [],
  rows: [
    {
      id: "5.x:LD5-W5-02:synthetic",
      group: "Load",
      status: "pass",
      label: "The content host serves the tenant's files",
      source: "agent",
      ruleId: "LD5-W5-02",
      version: "5.x",
    },
    {
      id: "5.x:LI5-W5-21:synthetic",
      group: "Item",
      status: "pass",
      label: "The workflow is in the environment's workflow list",
      source: "agent",
      ruleId: "LI5-W5-21",
      version: "5.x",
    },
  ],
};

function baseOf(url, what) {
  const parsed = new URL(String(url ?? ""));
  const loopback = ["127.0.0.1", "localhost"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !loopback) {
    throw new Error(`${what} must be https`);
  }
  if (parsed.search || parsed.username || parsed.password) {
    throw new Error(`${what} takes no query or credentials`);
  }
  return parsed.href.replace(/\/+$/, "");
}

/** The two slots as the environment describes them; a slot with no key or model says so. */
export function slotsFrom(env) {
  const provider = env.MODEL_A_PROVIDER ?? "openai";
  if (provider !== "openai" && provider !== "azure") {
    throw new Error("MODEL_A_PROVIDER is openai or azure");
  }
  if (provider === "azure" && !env.MODEL_A_HOST) {
    throw new Error("MODEL_A_HOST is required for azure");
  }
  return [
    {
      id: "A",
      provider,
      host: baseOf(
        env.MODEL_A_HOST ?? "https://api.openai.com/v1",
        "MODEL_A_HOST",
      ),
      key: env.MODEL_A_KEY ?? env.OPENAI_API_KEY,
      model: env.MODEL_A_MODEL,
    },
    {
      id: "B",
      provider: "anthropic",
      host: baseOf(
        env.MODEL_B_HOST ?? "https://api.anthropic.com/v1",
        "MODEL_B_HOST",
      ),
      key: env.MODEL_B_KEY ?? env.ANTHROPIC_API_KEY,
      model: env.MODEL_B_MODEL,
    },
  ];
}

/** The request for a slot: the OpenAI-compatible chat API, or Anthropic's Messages API. */
export function requestFor(slot, prompt) {
  if (slot.provider === "anthropic") {
    return {
      url: `${slot.host}/messages`,
      init: {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": slot.key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: slot.model,
          max_tokens: MAX_TOKENS,
          system: prompt.system,
          messages: [{ role: "user", content: prompt.user }],
        }),
      },
    };
  }
  return {
    url: `${slot.host}/chat/completions`,
    init: {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${slot.key}`,
      },
      body: JSON.stringify({
        model: slot.model,
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
      }),
    },
  };
}

/** The answer text, token counts and the error message, from either API's reply. */
function readReply(provider, json) {
  if (provider === "anthropic") {
    return {
      text: Array.isArray(json?.content)
        ? json.content
            .filter((part) => part?.type === "text")
            .map((part) => part.text)
            .join("")
        : undefined,
      tokens: {
        input: json?.usage?.input_tokens,
        output: json?.usage?.output_tokens,
      },
      message: json?.error?.message,
    };
  }
  return {
    text: json?.choices?.[0]?.message?.content ?? undefined,
    tokens: {
      input: json?.usage?.prompt_tokens,
      output: json?.usage?.completion_tokens,
    },
    message: json?.error?.message,
  };
}

/** Each unsupported claim's reason, counted; the claims themselves are not kept. */
function countWhy(unsupported) {
  const counts = {};
  for (const { why } of unsupported) counts[why] = (counts[why] ?? 0) + 1;
  return counts;
}

/**
 * Asks both slots and reports what the chain would do. `core` is agent-core
 * (`askAiPrompt`, `qualityCheck`, `fallbackReasonOf`, `CODE_ALLOWLIST`).
 */
export async function liveModelAB({
  env,
  core,
  fetchImpl = fetch,
  now = () => performance.now(),
}) {
  const prompt = core.askAiPrompt({
    question: SYNTHETIC_QUESTION,
    caseRun: SYNTHETIC_CASE,
  });
  const slots = [];
  for (const slot of slotsFrom(env)) {
    const base = { slot: slot.id, provider: slot.provider };
    if (!slot.key) {
      slots.push({ ...base, called: false, reason: "no_key" });
      continue;
    }
    if (!slot.model) {
      slots.push({ ...base, called: false, reason: "no_model" });
      continue;
    }
    const { url, init } = requestFor(slot, prompt);
    const started = now();
    let response;
    try {
      response = await fetchImpl(url, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      slots.push({
        ...base,
        called: true,
        ms: Math.round(now() - started),
        reason: core.fallbackReasonOf({ name: error?.name }),
      });
      continue;
    }
    let json;
    try {
      json = await response.json();
    } catch {
      json = undefined;
    }
    const ms = Math.round(now() - started);
    const reply = readReply(slot.provider, json);
    if (!response.ok || typeof reply.text !== "string") {
      slots.push({
        ...base,
        called: true,
        status: response.status,
        ms,
        reason: response.ok
          ? "server"
          : core.fallbackReasonOf({
              statusCode: response.status,
              message: reply.message,
            }),
      });
      continue;
    }
    const quality = core.qualityCheck({
      answer: reply.text,
      kbCards: new Map(),
      rows: SYNTHETIC_CASE.rows,
      codeAllowlist: core.CODE_ALLOWLIST,
      version: SYNTHETIC_CASE.version,
    });
    slots.push({
      ...base,
      called: true,
      status: response.status,
      ms,
      tokens: reply.tokens,
      answerChars: reply.text.length,
      quality: {
        passed: quality.passed,
        unsupported: countWhy(quality.unsupported),
      },
      ...(quality.passed ? {} : { reason: "quality_failed" }),
    });
  }
  const winner = slots.find((s) => s.quality?.passed);
  return {
    question: "synthetic",
    slots,
    chain: winner ? `answered by ${winner.slot}` : "not_enough_evidence",
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.env[OPT_IN] !== "1") {
    process.stderr.write(
      `Live calls, never in CI: set ${OPT_IN}=1 to ask Model A and Model B one synthetic question with your keys from the environment.\n`,
    );
    process.exit(2);
  }
  import(AGENT_CORE.href)
    .catch(() => {
      throw new Error("agent-core is not built: run npm run build first");
    })
    .then((core) => liveModelAB({ env: process.env, core }))
    .then((report) =>
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`),
    )
    .catch((error) => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    });
}

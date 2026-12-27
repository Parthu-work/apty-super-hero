/**
 * Runs one SE question through the Agent's own answer path: the router, the
 * intake's symptoms, the check packs and the case run, from source. Only
 * what the browser would supply is synthetic: the published files, the page
 * facts, the console, the chat. No network, no model, no browser.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const RUNTIME = join(ROOT, "packages/browser-runtime");

const ENTRY = `
export { createDiagnosisResponder, createGuideResponder } from "./src/apty/diagnosis/responder.ts";
export { withSchemaDrops } from "./src/apty/diagnosis/schema-drops.ts";
export { withRuleResults } from "./src/apty/diagnosis/rule-results.ts";
export { answerRegexRequest } from "./src/apty/regex/answer.ts";
export { daptyEvidenceFromCalls } from "./src/apty/diagnosis/dapty-parse.ts";
export { setOrgPolicySource } from "./src/runtime/org-policy.ts";
export { isLocalAnswer, groupsFor } from "@apty/agent-core";
`;

const source = (name) => join(ROOT, "packages", name, "src/index.ts");

let engine;
let loadedCore;
/** The answer path, bundled from the working tree's source, so no build is needed. */
export function loadEngine() {
  engine ??= bundle();
  return engine;
}

async function bundle() {
  const { build } = await import("esbuild");
  const dir = join(RUNTIME, "node_modules/.cache/golden");
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `engine-${process.pid}.mjs`);
  const result = await build({
    stdin: { contents: ENTRY, resolveDir: RUNTIME, loader: "ts" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    banner: {
      js: `import { createRequire } from "node:module"; const require = createRequire(import.meta.url);`,
    },
    alias: {
      "@apty/agent-core": source("agent-core"),
      "@apty/dom-snapshot": source("dom-snapshot"),
      "@apty/debug-contract": source("apty-debug-contract"),
    },
    logLevel: "error",
  });
  writeFileSync(out, result.outputFiles[0].text);
  try {
    globalThis.chrome ??= fakeChrome();
    globalThis.Worker ??= RegexWorker;
    loadedCore = await import(pathToFileURL(out).href);
    return loadedCore;
  } finally {
    rmSync(out, { force: true });
  }
}

/** The Apty Client's answers to the Agent, for the world being asked about; undefined when it has none installed. */
let client;

/** The policy keys a world sets; a Client is only asked when the policy allows it. */
const policyOf = (world) =>
  world.client || world.policy
    ? {
        ...(world.client ? { aptyClientRecord: "optional" } : {}),
        ...world.policy,
      }
    : {};

const CLIENT_ANSWERS = {
  "apty-debug-agent:list-observed-resources": () => ({
    resources: client.calls ?? [],
  }),
  "apty-debug-agent:get-service-worker-logs": () => ({
    logs: client.logs ?? [],
  }),
  "apty-debug-agent:get-service-worker-status": () => ({ running: true }),
};

/** The regex worker, answering in this process. */
class RegexWorker {
  postMessage(message) {
    const data =
      message === "ping" ? "pong" : loadedCore.answerRegexRequest(message);
    queueMicrotask(() => this.onmessage?.({ data }));
  }
  terminate() {}
}

const fakeChrome = () => ({
  runtime: {
    getURL: (path) => path,
    id: "golden",
    lastError: undefined,
    sendMessage(_extensionId, message, reply) {
      reply(client ? CLIENT_ANSWERS[message.type]?.() : undefined);
    },
  },
  storage: {
    local: { get: async () => ({}), set: async () => {} },
    onChanged: { addListener() {}, removeListener() {} },
  },
});

/** A file the host answers with 404, as it does for one that was never published. */
const notPublished = (name) => ({
  name,
  status: "http_error",
  httpStatus: 404,
});

const served = (name, json) =>
  json === undefined
    ? notPublished(name)
    : typeof json === "string"
      ? name.endsWith(".json")
        ? { name, status: "unparsable", httpStatus: 200 }
        : { name, status: "ok", httpStatus: 200, text: json }
      : json?.$status
        ? { name, status: json.$status, httpStatus: json.httpStatus }
        : {
            name,
            status: Array.isArray(json) && json.length === 0 ? "empty" : "ok",
            httpStatus: 200,
            json,
          };

const FOUND = {
  invalid: false,
  matchCount: 1,
  renderedCount: 1,
  brokenHostIndex: null,
  brokenHostCause: null,
  shadowMatches: 0,
  closedShadowMatches: 0,
  chosen: { rendered: true, inViewport: true },
};

const selectorOf = (target) => JSON.stringify(target);

/** The page's answer to a stored selector: found in the top frame, unless the world says otherwise. */
const probeOf = (world) => async (target) => {
  const text = selectorOf(target);
  const [, change] =
    Object.entries(world.elements ?? {}).find(([part]) =>
      text.includes(part),
    ) ?? [];
  const frames = change?.frames ?? [{ depth: 0, ...(change ?? {}) }];
  return {
    ok: true,
    frames: frames.map(({ depth = 0, answered = true, ...test }) => ({
      depth,
      sameOriginAsTop: answered,
      answered,
      ...(answered ? { test: { ...FOUND, ...test } } : {}),
    })),
  };
};

const NOTHING = {
  matchCount: 0,
  renderedCount: 0,
  chosen: null,
};
/** An element the page does not hold. */
export const MISSING = NOTHING;

const page4x = (world) => ({
  url: world.pageUrl,
  htmlLang: "en",
  browserLanguage: "en-US",
  storedLocale: null,
  persistentFractions: null,
  sessionFractions: null,
  elements: {},
  mode: "extension",
  playerRoot: "rendered",
  windowVarJs: true,
  configValidTill: null,
  dismissedAnnouncements: [],
  baseTagPresent: true,
  ...world.page4x,
});

function sourcesOf(core, world) {
  const base = {
    connection: { ok: true },
    observedNames: Object.keys(world.files),
    // A case pinned to given IDs says nothing of this page's own player.
    ...(world.presence ? { presence: world.presence } : { fromReplay: true }),
    ...(world.clientUpdate ? { clientUpdate: world.clientUpdate } : {}),
    fromCdn: true,
    envId: world.envId,
    replayVersion: world.version,
    ...(world.playerRelease ? { playerRelease: world.playerRelease } : {}),
  };
  return {
    clientExtensionId: async () => (world.client ? CLIENT_ID : undefined),
    pageUrlOf: async () => world.pageUrl,
    pageConsoleOf: async () => ({
      ok: true,
      lines: world.console ?? [],
      framesRead: 1,
      framesDisabled: 0,
    }),
    elementProbeOf: () => probeOf(world),
    domHealthOf: async () => undefined,
    filesOf: async (_context, _id, names) =>
      core.withSchemaDrops({
        ...base,
        files: Object.fromEntries(
          names.map((name) => [
            name,
            world.hostUnreachable
              ? { name, status: "failed" }
              : served(name, world.files[name]),
          ]),
        ),
      }),
    otherListOf: async () => undefined,
    page5xOf: async () => ({
      mode: "extension",
      pageUser: "found",
      widgetPresent: true,
      htmlLang: "en",
      later: [],
      openDialogs: [],
      ...world.page5x,
    }),
    page4xOf: async (_context, request) => {
      const page = page4x(world);
      return {
        ...page,
        elements: {
          ...Object.fromEntries(request.steps.map((s) => [s.id, "present"])),
          ...page.elements,
        },
      };
    },
    userFileOf: async () =>
      world.user
        ? { name: "users/{userId}.json", status: "ok", json: world.user }
        : undefined,
    ruleResultsOf: async (_context, evidence, pageUrl) =>
      world.storage
        ? core.withRuleResults(evidence, 1, pageUrl, {
            readPage: async () => ({
              page: { url: pageUrl, language: "en-US", title: "Golden" },
              userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/141.0.0.0",
              timezone: "UTC",
              window: world.window ?? {},
              localStorage: world.storage,
              sessionStorage: {},
              cookie: {},
            }),
            regex: {
              test: async (pattern, input) =>
                core.answerRegexRequest({ id: 0, pattern, input }).outcome,
            },
            probe: probeOf(world),
          })
        : evidence,
    scriptLookupsOf: async () => undefined,
    worldReadsOf: async () => undefined,
    salesforceFrameOf: async () => undefined,
    layersOf: async () => world.layers ?? { boxes: [] },
    daptyOf: async () =>
      core.daptyEvidenceFromCalls(world.daptyCalls ?? [], "page"),
    daptyFilesOf: async (_context, _id) => ({
      ...base,
      files: Object.fromEntries(
        Object.keys(world.files).map((n) => [n, served(n, world.files[n])]),
      ),
    }),
    askDaptyOf: async () => ({ kind: "gave_up", route: "stream" }),
    askFirstOf: async () => false,
    observedNamesOf: async () => undefined,
    sleep: async () => {},
    intakeOf: async (_context, request) => ({
      symptoms: [...request.symptoms],
      groups: core.groupsFor(request.symptoms),
      fields: [{ field: "version", value: world.version, from: "page" }],
      missing: [],
      openPage: false,
      userCopyStep: false,
      askFirst: false,
      ready: true,
    }),
  };
}

const CLIENT_ID = "abcdefghijklmnopabcdefghijklmnop";
let conversation = 0;

/**
 * What the Agent answered: the route it took and every rule's row and cause.
 * `guided` also runs what follows a message no pattern matched, with no AI
 * key: the guided picker ("guide") instead of "model". `model` stands for a
 * key: it gets each classifier prompt and returns the reply. `conversation`
 * keeps the turns of one chat together.
 */
export async function ask(
  question,
  world,
  { guided = false, runCheck, conversation: kept, model } = {},
) {
  const core = await loadEngine();
  conversation += 1;
  client = world.client;
  core.setOrgPolicySource({
    read: async () => policyOf(world),
    watch: () => () => {},
  });
  const sources = {
    ...sourcesOf(core, world),
    ...(model ? { askAiSlotsOf: async () => [{ complete: model }] } : {}),
  };
  const diagnose = core.createDiagnosisResponder(sources);
  const context = {
    runContext: { conversationId: kept ?? `golden-${conversation}` },
    ...(runCheck ? { runCheck } : {}),
  };
  let answer = await diagnose(question, context);
  if (guided && !core.isLocalAnswer(answer)) {
    answer = await core.createGuideResponder(
      diagnose,
      { hasKey: async () => model !== undefined },
      sources,
    )(question, context);
  }
  if (!core.isLocalAnswer(answer)) return { route: "model", rules: {} };
  // A how-to's answer streams, and is all in its last part.
  const { result } = answer.result ? answer : await answer.final;
  if (answer.toolName === "not_checked_here") {
    return {
      route: "handoff",
      handoffId: result.handoff.id,
      rules: {},
      result,
    };
  }
  if (answer.toolName !== "run_diagnosis") {
    return { route: answer.toolName, rules: {}, result, params: answer.params };
  }
  if (result.notInVersion) {
    return { route: "not-in-version", rules: {}, result };
  }
  const rules = {};
  const add = (id, status) => {
    rules[id] = (rules[id] ?? new Set()).add(status);
  };
  for (const gate of result.gates) add(gate.ruleId, gate.status);
  for (const row of result.caseRun?.rows ?? []) {
    if (row.ruleId) add(row.ruleId, row.status);
  }
  for (const cause of result.verdict.causes) {
    add(
      cause.ruleId,
      result.verdict.status === "cause_found" ? "issue" : "candidate",
    );
  }
  // With no data the card lists only the files that failed to load (aggregate.ts).
  const noData = result.caseRun?.status === "no_data";
  for (const cause of result.caseRun?.issues ?? []) {
    add(cause.ruleId, noData ? "unread" : "issue");
  }
  for (const cause of result.caseRun?.candidates ?? []) {
    add(cause.ruleId, "candidate");
  }
  return {
    route: result.packId,
    kind: result.subject.kind,
    item: result.subject.name ?? result.subject.query,
    symptoms: result.caseRun?.symptoms ?? [],
    rules: Object.fromEntries(
      Object.entries(rules).map(([id, set]) => [id, [...set].sort()]),
    ),
    result,
    params: answer.params,
    transcript: answer.transcript,
  };
}
